from contextlib import asynccontextmanager
from pathlib import Path
import asyncio, copy, json, logging, os, threading, time, hashlib, hmac, io, uuid
import cv2
from PIL import Image
from fastapi import FastAPI, UploadFile, File, HTTPException, Header, Depends
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from core import atomic_json, empty_state, add_photo, similarity, merge_people, undo_merge, resolve_person
from face_engine import EngineConfig, FaceEngine, persist_analysis
from matching import MatchConfig
from regroup import plan_groups, apply_groups, restore_groups
from face_state import advance, face_id, face_map, latest_operation, revision
from reviews import (build_reviews, face_view, fingerprint, operation_history, reassign_faces,
                     resolve_review, revoke_constraint, undo_correction)
from search_index import SearchCache
from backfill_jobs import (BackfillRunner, OriginalError, pipeline_key, recover_jobs, start_jobs,
                           pause_jobs, summary as backfill_summary, candidate_job, candidate_basis, accept_faces)
from typing import Literal

BASE = Path(__file__).resolve().parent.parent
load_dotenv(BASE/'.env')
DATA = Path(os.environ.get('DATA_DIR', str(BASE/'data'))).resolve()
for d in ('jobs', 'originals', 'thumbs', 'previews'): (DATA/d).mkdir(parents=True, exist_ok=True)
STATE_PATH = DATA/'face_index.json'
GROUP_THRESHOLD = float(os.environ.get('GROUP_THRESHOLD', '.50'))
SEARCH_THRESHOLD = float(os.environ.get('SEARCH_THRESHOLD', '.30'))
GROUP_MARGIN = float(os.environ.get('GROUP_MARGIN', '.06'))
FACE_PIPELINE = os.environ.get('FACE_PIPELINE', 'legacy')
GROUP_MODE = os.environ.get('GROUP_MODE', 'legacy')
SEARCH_MODE = os.environ.get('FACE_SEARCH_MODE', 'vectorized')
if SEARCH_MODE not in ('scalar', 'vectorized'):
    raise ValueError('FACE_SEARCH_MODE must be scalar or vectorized')
if FACE_PIPELINE not in ('legacy', 'shadow', 'enhanced') or GROUP_MODE not in ('legacy', 'shadow', 'enhanced'):
    raise ValueError('FACE_PIPELINE and GROUP_MODE must be legacy, shadow or enhanced')
ENGINE_CONFIG = EngineConfig(max_pixels=int(os.environ.get('FACE_MAX_PIXELS', '60000000')),
                             tile_size=int(os.environ.get('FACE_TILE_SIZE', '1024')),
                             overlap=float(os.environ.get('FACE_TILE_OVERLAP', '.25')),
                             max_tiles=int(os.environ.get('FACE_MAX_TILES', '32')),
                             tile_seconds=float(os.environ.get('FACE_TILE_SECONDS', '10')),
                             min_face_pixels=int(os.environ.get('FACE_MIN_PIXELS', '32')),
                             min_sharpness=float(os.environ.get('FACE_MIN_SHARPNESS', '20')))
MATCH_CONFIG = MatchConfig(threshold=float(os.environ.get('GROUP_V2_THRESHOLD', '.60')),
                           margin=float(os.environ.get('GROUP_V2_MARGIN', '.08')),
                           single_threshold=float(os.environ.get('GROUP_V2_SINGLE_THRESHOLD', '.65')),
                           sample_threshold=float(os.environ.get('GROUP_V2_SAMPLE_THRESHOLD', '.70')),
                           sample_margin=float(os.environ.get('GROUP_V2_SAMPLE_MARGIN', '.10')))
ADMIN_PASSWORD = os.environ.get('ADMIN_PASSWORD', '')
ADMIN_KEY = hashlib.sha256(('wedding-face-admin:' + ADMIN_PASSWORD).encode()).hexdigest()
MAX_BYTES = 25*1024*1024
state_lock = threading.RLock()
model_lock = threading.Lock()
stop = threading.Event()
state = empty_state()
detector = recognizer = None
engine = None
search_cache = SearchCache()
review_cache_lock = threading.Lock()
review_source = review_catalog = None
lookup_cache_lock = threading.Lock()
lookup_source = lookup_catalog = None
backfill_runner = None
log = logging.getLogger('uvicorn.error')

def analyze(raw, photo_id=None):
    with model_lock:
        result = engine.analyze(raw, photo_id, 'enhanced' if FACE_PIPELINE == 'enhanced' else 'legacy')
        # Query selfies never incur shadow work or create persisted query records.
        if FACE_PIPELINE == 'shadow' and photo_id:
            try:
                shadow = engine.analyze(raw, photo_id, 'enhanced')
                result.metadata['shadow'] = {**shadow.metadata, 'face_count': len(shadow.faces),
                                            'original_bboxes': [f['original_bbox'] for f in shadow.faces]}
            except Exception as error:
                log.exception('Shadow detection failed; keeping legacy analysis')
                result.metadata['shadow'] = {'error': type(error).__name__}
    if photo_id:
        persist_analysis(result, DATA, photo_id)
    return result


def extract(raw, photo_id=None):
    return analyze(raw, photo_id).faces

def manifest(photo_id):
    if len(photo_id)!=64 or any(c not in '0123456789abcdef' for c in photo_id):
        raise HTTPException(404, '找不到照片')
    p = DATA/'jobs'/f'{photo_id}.json'
    if not p.exists(): raise HTTPException(404, '找不到照片')
    return json.loads(p.read_text(encoding='utf8'))

def worker():
    global state
    while not stop.is_set():
        for job_path in sorted((DATA/'jobs').glob('*.json'), key=lambda p: p.stat().st_mtime):
            if stop.is_set(): break
            photo_id = job_path.stem
            with state_lock:
                error = state['errors'].get(photo_id, {})
                if photo_id in state['photos'] or error.get('attempts',0)>=3 or error.get('retry_at',0)>time.time(): continue
            try:
                job = json.loads(job_path.read_text(encoding='utf8'))
                result = analyze((DATA/'originals'/job['file']).read_bytes(), photo_id)
                with state_lock:
                    updated = copy.deepcopy(state)
                    add_photo(updated, photo_id, job['name'], result.faces, GROUP_THRESHOLD, GROUP_MARGIN,
                              mode=GROUP_MODE, match_config=MATCH_CONFIG, analysis=result.metadata)
                    atomic_json(STATE_PATH, updated)
                    state = updated
                log.info('Indexed %s: %s faces (partial=%s)', photo_id[:8], len(result.faces), result.metadata['partial'])
            except Exception as e:
                log.exception('Analysis failed for %s', photo_id[:8])
                with state_lock:
                    attempts = state['errors'].get(photo_id,{}).get('attempts',0)+1
                    state['errors'][photo_id] = {'attempts': attempts, 'retry_at': time.time()+30*attempts, 'message': str(e)}
                    atomic_json(STATE_PATH, state)
        if not stop.is_set() and backfill_runner is not None:
            try:backfill_runner.step()
            except Exception:log.exception('Backfill state commit failed; preserving recoverable job')
        stop.wait(2)


def commit_backfill(handler):
    global state
    with state_lock:
        updated=copy.deepcopy(state);result=handler(updated)
        atomic_json(STATE_PATH,updated);state=updated
        return result


def backfill_original(photo_id):
    from urllib.request import Request, urlopen
    from urllib.parse import urlparse
    from urllib.error import HTTPError, URLError
    base=os.environ.get('FACE_BACKFILL_SOURCE_URL','http://127.0.0.1:'+os.environ.get('PORT','3001')).rstrip('/')
    parsed=urlparse(base)
    if parsed.scheme not in ('http','https') or parsed.hostname not in ('localhost','127.0.0.1','::1') or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise OriginalError('unavailable','回填來源必須是本機 Node 服務')
    request=Request(base+'/internal/face-backfill/original/'+photo_id,headers={'X-Admin-Key':ADMIN_KEY})
    try:
        with urlopen(request,timeout=240) as response:
            raw=response.read(int(os.environ.get('FACE_BACKFILL_MAX_BYTES',str(100*1024*1024)))+1)
            if len(raw)>int(os.environ.get('FACE_BACKFILL_MAX_BYTES',str(100*1024*1024))):
                raise OriginalError('unavailable','原圖超過回填大小限制')
            return raw,response.headers.get('X-Original-Sha256',''),response.headers.get('X-Original-Source','unknown')
    except HTTPError as error:
        try:body=json.loads(error.read(4096))
        except Exception:body={}
        raise OriginalError(body.get('code','retryable'),body.get('message','暫時無法取得回填原圖')) from error
    except (URLError,TimeoutError,OSError) as error:
        raise OriginalError('retryable','本機原圖服務未啟動或連線逾時') from error


def analyze_backfill(raw,seed):
    with model_lock:return engine.analyze(raw,seed,'enhanced')

@asynccontextmanager
async def lifespan(app):
    global state, detector, recognizer, engine, search_cache, backfill_runner
    # OS lock is released even after a crash. JSON mode requires one process.
    guard = (DATA/'face-worker.lock').open('a+b')
    try:
        if os.name == 'nt':
            import msvcrt
            guard.seek(0); guard.write(b'0'); guard.flush(); guard.seek(0)
            msvcrt.locking(guard.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(guard.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        if STATE_PATH.exists(): state = json.loads(STATE_PATH.read_text(encoding='utf8'))
        search_cache = SearchCache()
        models = BASE/'models'
        detector = cv2.FaceDetectorYN.create(str(models/'face_detection_yunet_2023mar.onnx'), '', (320,320), .9, .3, 5000)
        recognizer = cv2.FaceRecognizerSF.create(str(models/'face_recognition_sface_2021dec.onnx'), '')
        engine = FaceEngine(detector, recognizer, ENGINE_CONFIG)
        key=pipeline_key(models,ENGINE_CONFIG)
        if any(j['status']=='processing' for j in state.get('backfill',{}).get('jobs',{}).values()):
            commit_backfill(lambda updated:recover_jobs(updated,key))
        backfill_runner=BackfillRunner(DATA,key,lambda:state,commit_backfill,backfill_original,analyze_backfill)
        stop.clear(); thread = threading.Thread(target=worker, daemon=True); thread.start()
        yield
        stop.set(); await asyncio.to_thread(thread.join)
    finally:
        guard.close()

app = FastAPI(title='Wedding People Albums', lifespan=lifespan)

@app.get('/health')
def health():
    with state_lock:
        ids = {p.stem for p in (DATA/'jobs').glob('*.json')}
        failed = sum(e.get('attempts',0)>=3 for e in state['errors'].values())
        return {'ok': True, 'photos': len(state['photos']), 'people': sum(1 for _ in public_people(state)),
                'pending': len(ids-set(state['photos']))-failed, 'failed': failed,
                'withoutFaces': sum(not p['faces'] for p in state['photos'].values()),
                'partialPhotos': sum(p.get('analysis', {}).get('partial', False) for p in state['photos'].values()),
                'facePipeline': FACE_PIPELINE, 'groupMode': GROUP_MODE, 'searchMode': SEARCH_MODE}

@app.get('/people')
def people():
    # Writers replace the index atomically. Read one consistent snapshot
    # outside the ingestion lock, including any recent manual corrections.
    with state_lock:
        source = state
    return constellation(guest_view(source))


def hidden_photos():
    try:
        return set(json.loads((DATA/'hidden-photos.json').read_text(encoding='utf8')))
    except FileNotFoundError:
        return set()


def guest_person(source, pid, hidden):
    person = source['people'].get(pid)
    if not person or not hidden:
        return person
    ids = [key for key in person['photo_ids'] if key not in hidden]
    if not ids:
        return None
    if len(ids) == len(person['photo_ids']):
        return person
    covers = [f['thumbnail'] for key in ids for f in source['photos'][key]['faces']
              if f.get('person_id') == pid and f.get('thumbnail')]
    if not covers:
        return None
    cover = person['thumbnail'] if person['thumbnail'] in covers else covers[0]
    return dict(person, photo_ids=ids, thumbnail=cover)


def guest_view(source):
    hidden = hidden_photos()
    if not hidden:
        return source
    people = {pid: person for pid in source['people']
              if (person := guest_person(source, pid, hidden))}
    photos = {key: photo for key, photo in source['photos'].items() if key not in hidden}
    return dict(source, people=people, photos=photos)


def public_people(source):
    hidden = set(source.get('hidden_people', []))
    for pid, person in source['people'].items():
        if person['photo_ids'] and pid not in hidden:
            yield pid, person


def constellation(source):
    from collections import Counter
    from itertools import combinations
    people = [{'id': pid, 'thumbnail': f'/api/face/thumbs/{p["thumbnail"]}',
               'count': len(p['photo_ids'])}
              for pid, p in public_people(source)]
    visible = {p['id'] for p in people}
    counts = Counter()
    for photo in source['photos'].values():
        members = {face['person_id'] for face in photo['faces']} & visible
        counts.update(combinations(sorted(members), 2))
    return {'ok': True, 'people': people,
            'connections': [[a, b, n] for (a, b), n in counts.most_common()]}


@app.get('/people/{person_id}/portrait')
def portrait(person_id: str):
    """Only expose the crop matching the current album cover."""
    with state_lock:
        person = guest_person(state, person_id, hidden_photos())
        if person_id in state.get('hidden_people', []) or not person or not person['photo_ids'] or not person.get('thumbnail'):
            raise HTTPException(404, '找不到人物')
        cover = person['thumbnail']
        crop = next((face.get('crop') for pid in person['photo_ids']
                     for face in state['photos'].get(pid, {}).get('faces', [])
                     if face.get('person_id') == person_id and face.get('thumbnail') == cover), None)

    if isinstance(crop, str) and Path(crop).name == crop and crop.endswith('.jpg'):
        root = DATA / 'face_crops'
        path = root / crop
        if not root.is_symlink() and not path.is_symlink() and path.is_file():
            return FileResponse(path, media_type='image/jpeg', headers={'Cache-Control': 'private, no-store'})
    return thumbnail(cover)


@app.get('/people/{person_id}/photos')
def album(person_id: str):
    return read_album(person_id, allow_hidden=False)


def read_album(person_id, allow_hidden):
    with state_lock:
        person_id = resolve_person(state, person_id)
        person = state['people'].get(person_id)
        if not allow_hidden:
            person = guest_person(state, person_id, hidden_photos())
        if not person or (not allow_hidden and person_id in state.get('hidden_people', [])):
            raise HTTPException(404, '找不到人物相簿')
        return {'ok': True, 'photos': [{'id': pid, 'name': state['photos'][pid]['name'],
                 'url': f'/api/photos/{pid}/image'} for pid in person['photo_ids']]}

@app.get('/thumbs/{filename}')
def thumbnail(filename: str):
    if Path(filename).name != filename or not filename.endswith('.jpg'): raise HTTPException(404)
    hidden = hidden_photos()
    if filename.split('_', 1)[0] in hidden or any(
        face.get('thumbnail') == filename for key in hidden
        for face in state['photos'].get(key, {}).get('faces', [])
    ):
        raise HTTPException(404)
    p = DATA/'thumbs'/filename
    if not p.is_file(): raise HTTPException(404)
    return FileResponse(p, media_type='image/jpeg')

@app.get('/photo/{photo_id}/image')
def photo_image(photo_id: str):
    if photo_id in hidden_photos():
        raise HTTPException(404)
    job = manifest(photo_id)
    preview = DATA/'previews'/f'{photo_id}.jpg'
    if not preview.exists(): raise HTTPException(409, '照片正在分析中')
    return FileResponse(preview, media_type='image/jpeg')

@app.post('/find')
async def find(file: UploadFile=File(...), threshold: float=SEARCH_THRESHOLD):
    if not 0<=threshold<=1: raise HTTPException(400, 'threshold 必須介於 0 到 1')
    try:
        raw = await file.read(MAX_BYTES+1)
    finally:
        await file.close()
    if len(raw)>MAX_BYTES: raise HTTPException(413, '照片最多 25 MB')
    try:
        query = await asyncio.to_thread(analyze, raw)
        faces = query.faces
    except Exception: raise HTTPException(400, '無法讀取照片，請換 JPG、PNG 或 HEIC')
    if not faces: raise HTTPException(400, '查不到人臉，請換一張清楚正面照')
    if len(faces)>1: raise HTTPException(400, '這張照片有多張人臉，請用單人照或自拍')
    def compare():
        with state_lock:
            source = state
        if SEARCH_MODE == 'vectorized':
            return search_cache.get(source).search(faces[0]['embedding'], threshold)
        matches = []
        for pid, p in source['photos'].items():
            score = max((similarity(faces[0]['embedding'], f['embedding']) for f in p['faces']), default=-1)
            if score>=threshold:
                matches.append({'id': pid, 'name': p['name'], 'score': round(score,4), 'url': f'/api/photos/{pid}/image'})
        matches.sort(key=lambda p:p['score'], reverse=True)
        return matches
    results = await asyncio.to_thread(compare)
    hidden = hidden_photos()
    return {'ok': True, 'threshold': threshold, 'matches': [m for m in results if m['id'] not in hidden],
            'searchMode': SEARCH_MODE, 'qualityLimited': not faces[0].get('quality_metrics', {}).get('sample_eligible', True),
            'queryPartial': query.metadata.get('partial', False)}


def require_admin(x_admin_key: str = Header(default='')):
    if len(ADMIN_PASSWORD) < 12: raise HTTPException(503, '尚未設定管理密碼，請在 .env 設定至少 12 字元的 ADMIN_PASSWORD')
    if not hmac.compare_digest(x_admin_key.encode(), ADMIN_KEY.encode()): raise HTTPException(401, '請先登入管理頁面')

class MergeRequest(BaseModel):
    person_ids: list[str] = Field(min_length=2, max_length=100)
    target_id: str
    revision: int | None = Field(default=None, ge=0)
    request_id: str | None = Field(default=None, min_length=16, max_length=100, pattern=r'^[A-Za-z0-9_-]+$')

class UndoRequest(BaseModel):
    merge_id: str
    revision: int | None = Field(default=None, ge=0)
    request_id: str | None = Field(default=None, min_length=16, max_length=100, pattern=r'^[A-Za-z0-9_-]+$')


class VersionedRequest(BaseModel):
    revision: int = Field(ge=0)
    request_id: str = Field(min_length=16, max_length=100, pattern=r'^[A-Za-z0-9_-]+$')


class ReviewRequest(VersionedRequest):
    action: Literal['merge', 'different', 'skip', 'approve']
    target_id: str | None = None


class ReassignRequest(VersionedRequest):
    face_ids: list[str] = Field(min_length=1, max_length=100)
    target_id: str | None = None


class CorrectionUndoRequest(VersionedRequest):
    correction_id: str


class BackfillStartRequest(VersionedRequest):
    photo_ids: list[str] | None = Field(default=None,max_length=1000)
    retry: bool = False


class BackfillAcceptRequest(VersionedRequest):
    face_ids: list[str] = Field(min_length=1,max_length=100)


def mutate(body, name, handler):
    """Receipt, revision, data and history are persisted in ONE index transaction."""
    global state
    payload = body.model_dump(exclude={'revision', 'request_id'})
    request_hash = fingerprint([name, payload])
    with state_lock:
        receipt = state.get('request_receipts', {}).get(body.request_id) if body.request_id else None
        if receipt is not None:
            if receipt['hash'] != request_hash:
                raise HTTPException(409, '同一請求編號不能用於不同操作')
            return {**receipt['response'], 'revision': revision(state), 'replayed': True}
        if body.revision is not None and body.revision != revision(state):
            raise HTTPException(409, '人物資料已更新，請重新整理後再操作')
        updated = copy.deepcopy(state)
        try:
            result = handler(updated)
        except ValueError as error:
            raise HTTPException(409, str(error))
        response = {'ok': True, **result, 'revision': revision(updated)}
        if body.request_id:
            updated.setdefault('request_receipts', {})[body.request_id] = {'hash': request_hash, 'response': response}
        atomic_json(STATE_PATH, updated)
        state = updated
        return response


def review_snapshot():
    global review_source, review_catalog
    with state_lock:
        source = state
    with review_cache_lock:
        if review_source is not source:
            review_catalog = build_reviews(source)
            review_source = source
        return source, review_catalog


def lookup_snapshot():
    global lookup_source, lookup_catalog
    with state_lock:
        source = state
    with lookup_cache_lock:
        if lookup_source is not source:
            lookup_catalog = face_map(source)
            lookup_source = source
        return source, lookup_catalog

@app.get('/admin/people/{person_id}/photos', dependencies=[Depends(require_admin)])
def admin_album(person_id: str):
    return read_album(person_id, allow_hidden=True)


@app.get('/admin/people', dependencies=[Depends(require_admin)])
def admin_people():
    with state_lock:
        hidden = set(state.get('hidden_people', []))
        return {'ok': True, 'regroup': regroup_info(), 'people': [{'id': pid, 'thumbnail': f'/api/face/thumbs/{p["thumbnail"]}',
                'count': len(p['photo_ids']), 'merged': p.get('manually_merged', False), 'hidden': pid in hidden,
                'provisional': p.get('provisional', False)} for pid,p in state['people'].items() if p['photo_ids']],
                'revision': revision(state), 'operations': operation_history(state),
                'history': [{'id': e['id'], 'created_at': e['created_at'], 'merged_count': len(e['people']),
                             'can_undo': bool(latest_operation(state) and latest_operation(state)['id']==e['id'])}
                            for e in state.get('merge_history', [])]}

class VisibilityRequest(VersionedRequest):
    person_ids: list[str] = Field(min_length=1, max_length=500)
    hidden: bool = Field(strict=True)


@app.post('/admin/people/visibility', dependencies=[Depends(require_admin)])
def admin_visibility(body: VisibilityRequest):
    def apply(updated):
        ids = set(body.person_ids)
        if len(ids) != len(body.person_ids) or any(
                not updated['people'].get(pid, {}).get('photo_ids') for pid in ids):
            raise ValueError('人物重複或已變更，請重新整理後再選擇')
        hidden = set(updated.get('hidden_people', []))
        changed = ids - hidden if body.hidden else ids & hidden
        if changed:
            updated['hidden_people'] = sorted(hidden | ids if body.hidden else hidden - ids)
            advance(updated)
        return {'changed': len(changed), 'hidden': body.hidden}
    return mutate(body, 'visibility', apply)


@app.post('/admin/merge', dependencies=[Depends(require_admin)])
def admin_merge(body: MergeRequest):
    return mutate(body, 'merge', lambda updated: merge_people(updated, body.person_ids, body.target_id))

@app.post('/admin/undo', dependencies=[Depends(require_admin)])
def admin_undo(body: UndoRequest):
    return mutate(body, 'undo-merge', lambda updated: undo_merge(updated, body.merge_id))


@app.get('/admin/face-reviews', dependencies=[Depends(require_admin)])
def admin_reviews(kind: Literal['all', 'duplicate', 'pending']='all', offset: int=0, limit: int=30):
    if offset < 0 or not 1 <= limit <= 100:
        raise HTTPException(400, '無效的分頁參數')
    _, catalog = review_snapshot()
    rows = [r for r in catalog['reviews'] if kind == 'all' or r['kind'] == kind]
    return {'ok': True, 'revision': catalog['revision'], 'reviews': rows[offset:offset+limit],
            'total': len(rows), 'next_offset': offset+limit if offset+limit < len(rows) else None,
            'constraints': catalog['constraints']}


@app.post('/admin/face-reviews/{review_id}/resolve', dependencies=[Depends(require_admin)])
def admin_resolve_review(review_id: str, body: ReviewRequest):
    _, catalog = review_snapshot()
    def apply(updated):
        if catalog['revision'] != revision(updated):
            raise ValueError('複核建議已更新，請重新整理')
        return resolve_review(updated, review_id, body.action, body.target_id, catalog)
    return mutate(body, 'review:'+review_id, apply)


@app.post('/admin/face-constraints/{constraint_id}/revoke', dependencies=[Depends(require_admin)])
def admin_revoke(constraint_id: str, body: VersionedRequest):
    return mutate(body, 'revoke:'+constraint_id, lambda updated: revoke_constraint(updated, constraint_id))


@app.post('/admin/faces/reassign', dependencies=[Depends(require_admin)])
def admin_reassign(body: ReassignRequest):
    return mutate(body, 'reassign', lambda updated: reassign_faces(updated, body.face_ids, body.target_id))


@app.post('/admin/face-corrections/undo', dependencies=[Depends(require_admin)])
def admin_undo_correction(body: CorrectionUndoRequest):
    return mutate(body, 'undo-correction', lambda updated: undo_correction(updated, body.correction_id))


def require_backfill_runner():
    if backfill_runner is None:raise HTTPException(503,'回填模型尚未就緒')
    return backfill_runner


@app.get('/admin/face-backfill',dependencies=[Depends(require_admin)])
def admin_backfill_status(offset: int=0,limit: int=30):
    if offset<0 or not 1<=limit<=100:raise HTTPException(400,'無效的分頁參數')
    with state_lock:return {'ok':True,**backfill_summary(state,offset,limit)}


@app.post('/admin/face-backfill/start',dependencies=[Depends(require_admin)])
def admin_backfill_start(body: BackfillStartRequest):
    runner=require_backfill_runner()
    return mutate(body,'backfill-start',lambda updated:start_jobs(updated,runner.key,body.photo_ids,body.retry))


@app.post('/admin/face-backfill/pause',dependencies=[Depends(require_admin)])
def admin_backfill_pause(body: VersionedRequest):
    return mutate(body,'backfill-pause',pause_jobs)


def backfill_candidate_snapshot(candidate_id):
    with state_lock:source=state
    try:return source,candidate_job(source,candidate_id)
    except ValueError as error:raise HTTPException(404,str(error)) from error


@app.get('/admin/face-backfill/candidates/{candidate_id}',dependencies=[Depends(require_admin)])
def admin_backfill_candidate(candidate_id: str):
    source,job=backfill_candidate_snapshot(candidate_id);candidate=job['candidate']
    try:candidate_basis(source,job);stale=(job['status']!='ready' or backfill_runner is None or job['pipeline_key']!=backfill_runner.key)
    except ValueError:stale=True
    faces=[]
    for proposal in candidate['new_faces']:
        face=proposal['face'];size=face.get('image_size');box=face['bbox'];fid=proposal['candidate_face_id']
        faces.append({'face_id':fid,'crop_url':f'/api/admin/face-backfill/candidates/{candidate_id}/faces/{fid}/crop',
                      'normalized_bbox':[box[0]/size[0],box[1]/size[1],box[2]/size[0],box[3]/size[1]] if size else None,
                      'accepted':fid in job.get('accepted',{}),'qualityLimited':not face.get('quality_metrics',{}).get('sample_eligible',False)})
    return {'ok':True,'revision':revision(source),'candidate_id':candidate_id,'photo_id':candidate['photo_id'],
            'photo_url':f'/api/admin/face-backfill/candidates/{candidate_id}/image','faces':faces,
            'mapped_count':len(candidate['mapped']),'ambiguous_count':len(candidate['ambiguous']),
            'partial':candidate['analysis'].get('partial',False),'stale':stale}


def candidate_asset(directory,name):
    if not isinstance(name,str) or Path(name).name!=name or not name.endswith('.jpg'):
        raise HTTPException(404,'找不到回填影像')
    root=DATA/'face-backfill'/directory;path=root/name
    if not root.resolve().is_relative_to(DATA.resolve()) or path.is_symlink() or not path.is_file() or path.resolve().parent!=root.resolve():
        raise HTTPException(404,'找不到回填影像')
    return path


@app.get('/admin/face-backfill/candidates/{candidate_id}/image',dependencies=[Depends(require_admin)])
def admin_backfill_image(candidate_id: str):
    _,job=backfill_candidate_snapshot(candidate_id)
    return FileResponse(candidate_asset('previews',job['candidate']['id']+'.jpg'),media_type='image/jpeg',headers={'Cache-Control':'no-store'})


@app.get('/admin/face-backfill/candidates/{candidate_id}/faces/{key}/crop',dependencies=[Depends(require_admin)])
def admin_backfill_crop(candidate_id: str,key: str):
    _,job=backfill_candidate_snapshot(candidate_id)
    face=next((f['face'] for f in job['candidate']['new_faces'] if f['candidate_face_id']==key),None)
    if face is None:raise HTTPException(404,'找不到回填人臉')
    return FileResponse(candidate_asset('crops',face.get('crop')),media_type='image/jpeg',headers={'Cache-Control':'no-store'})


def promote_asset(directory,name,target_directory):
    source=candidate_asset(directory,name);target=DATA/target_directory/name
    try:
        if source.stat().st_size>4*1024*1024:raise ValueError('oversize crop')
        payload=source.read_bytes()
        if len(payload)>4*1024*1024:raise ValueError('oversize crop')
        with Image.open(io.BytesIO(payload)) as image:
            if image.format!='JPEG' or max(image.size)>512:raise ValueError('invalid crop format')
            image.verify()
        with Image.open(io.BytesIO(payload)) as image:image.load()
    except (OSError,ValueError,SyntaxError) as error:
        raise HTTPException(409,'回填裁切損壞，請重新回填') from error
    target.parent.mkdir(parents=True,exist_ok=True)
    if target.parent.is_symlink() or not target.parent.resolve().is_relative_to(DATA.resolve()) or target.is_symlink():
        raise HTTPException(409,'回填產物路徑異常')
    if target.exists():
        if not target.is_file() or target.read_bytes()!=payload:raise HTTPException(409,'既有產物同名但內容不同，保留原檔')
        return
    temporary=target.with_name(target.name+'.'+uuid.uuid4().hex+'.tmp')
    try:
        with temporary.open('xb') as stream:stream.write(payload);stream.flush();os.fsync(stream.fileno())
        try:os.link(temporary,target)
        except FileExistsError:
            if target.is_symlink() or target.read_bytes()!=payload:raise HTTPException(409,'既有產物同名但內容不同，保留原檔')
    finally:temporary.unlink(missing_ok=True)


@app.post('/admin/face-backfill/candidates/{candidate_id}/accept',dependencies=[Depends(require_admin)])
def admin_backfill_accept(candidate_id: str,body: BackfillAcceptRequest):
    runner=require_backfill_runner()
    def apply(updated):
        result=accept_faces(updated,candidate_id,body.face_ids,runner.key)
        job=candidate_job(updated,candidate_id)
        for proposal in job['candidate']['new_faces']:
            if proposal['candidate_face_id'] in body.face_ids:
                face=proposal['face'];promote_asset('thumbs',face['thumbnail'],'thumbs');promote_asset('crops',face['crop'],'face_crops')
        return result
    return mutate(body,'backfill-accept:'+candidate_id,apply)


@app.get('/admin/photos/{photo_id}/faces', dependencies=[Depends(require_admin)])
def admin_photo_faces(photo_id: str):
    source, _ = lookup_snapshot()
    photo = source['photos'].get(photo_id)
    if photo is None:
        raise HTTPException(404, '找不到照片')
    preview_size = photo.get('analysis', {}).get('preview_size')
    if preview_size is None and len(photo_id)==64 and all(c in '0123456789abcdef' for c in photo_id):
        try:
            with Image.open(DATA/'previews'/f'{photo_id}.jpg') as image:
                preview_size = list(image.size)
        except OSError:
            pass
    result = []
    for index, face in enumerate(photo['faces']):
        view = face_view(face_id(photo_id, index, face), photo_id, face)
        pending_id = fingerprint(['pending', view['face_id'], face['person_id']])
        needs_review = (not face.get('manual_confirmed') and
                        (source['people'].get(face['person_id'], {}).get('provisional') or
                         face.get('matching', {}).get('reason') in ('low_quality', 'ambiguous', 'same_photo_conflict')))
        view['review_id'] = pending_id if needs_review and pending_id not in source.get('ignored_reviews', {}) else None
        size = view['image_size'] if view['coordinate_space']=='original-exif' else (view['preview_size'] or preview_size)
        view['normalized_bbox'] = ([face['bbox'][0]/size[0], face['bbox'][1]/size[1],
                                    face['bbox'][2]/size[0], face['bbox'][3]/size[1]] if size and min(size)>0 else None)
        result.append(view)
    return {'ok': True, 'revision': revision(source), 'photo_id': photo_id,
            'photo_url': f'/api/photos/{photo_id}/image', 'faces': result}


@app.get('/admin/faces/{key}/crop', dependencies=[Depends(require_admin)])
def admin_face_crop(key: str):
    _, lookup = lookup_snapshot()
    if key not in lookup:
        raise HTTPException(404, '找不到人臉')
    face = lookup[key][2]
    # Supplemental original-size crops never replace the existing public thumbnail.
    for metadata in reversed(list(face.get('backfill_metadata',{}).values())):
        try:
            return FileResponse(candidate_asset('crops',metadata.get('crop')),media_type='image/jpeg',headers={'Cache-Control':'no-store'})
        except HTTPException:pass
    for directory, name in [('face_crops', face.get('crop')), ('thumbs', face.get('thumbnail'))]:
        if name and Path(name).name == name and name.endswith('.jpg'):
            candidate = DATA/directory/name
            if candidate.is_file():
                return FileResponse(candidate, media_type='image/jpeg', headers={'Cache-Control': 'no-store'})
    raise HTTPException(404, '沒有可用裁切，請查看原照片')


# One bounded preview per single-worker service. Apply consumes exactly the
# reviewed assignments, including random IDs and any matching tie breaks.
regroup_preview = None


def regroup_info():
    enhanced = GROUP_MODE == 'enhanced'
    return {'photos': len(state['photos']), 'mode': GROUP_MODE,
            'threshold': MATCH_CONFIG.threshold if enhanced else GROUP_THRESHOLD,
            'margin': MATCH_CONFIG.margin if enhanced else GROUP_MARGIN,
            'can_restore': state.get('regroup_backup', {}).get('revision') == revision(state)}


class RegroupApply(VersionedRequest):
    token: str = Field(min_length=32, max_length=32)


@app.post('/admin/regroup/preview', dependencies=[Depends(require_admin)])
def preview_regroup(body: VersionedRequest):
    global regroup_preview
    with state_lock:
        source = state
        if body.revision != revision(source):
            raise HTTPException(409, '人物已更新，請重新整理')
    try:
        plan, summary = plan_groups(source, GROUP_MODE, GROUP_THRESHOLD, GROUP_MARGIN, MATCH_CONFIG)
    except ValueError as error:
        raise HTTPException(409, str(error))
    with state_lock:
        if revision(state) != body.revision:
            raise HTTPException(409, '分析期間人物已更新，請重新整理')
        token = uuid.uuid4().hex
        regroup_preview = (token, body.revision, plan)
    return {'ok': True, 'token': token, **summary}


@app.post('/admin/regroup/apply', dependencies=[Depends(require_admin)])
def apply_regroup(body: RegroupApply):
    def commit(updated):
        if not regroup_preview or regroup_preview[:2] != (body.token, body.revision):
            raise ValueError('預覽已失效，請重新預覽')
        return apply_groups(updated, regroup_preview[2])
    return mutate(body, 'regroup-apply', commit)


@app.post('/admin/regroup/restore', dependencies=[Depends(require_admin)])
def restore_regroup(body: VersionedRequest):
    return mutate(body, 'regroup-restore', restore_groups)
