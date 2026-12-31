"""Replay automatic assignments without changing photo or face identities."""
from core import add_photo, empty_state
from face_state import advance, face_id, face_map, revision


def protected_people(state, lookup):
    frozen = {pid for pid, person in state['people'].items()
              if person.get('thumbnail_locked') or person.get('manually_merged') or not person['photo_ids']}
    frozen.update(state.get('hidden_people', []))
    frozen.update(state.get('aliases', {}).values())
    for op in state.get('admin_history', []):
        frozen.update(op.get('affected_ids', []))
        frozen.update(op.get('person_ids', []))
    for op in state.get('merge_history', []):
        frozen.add(op['target_id'])
    for constraint in state.get('face_constraints', {}).values():
        for fid in constraint['face_ids']:
            if fid in lookup:
                frozen.add(lookup[fid][2]['person_id'])
    for _, _, face in lookup.values():
        if face.get('manual_confirmed') or face.get('backfill_candidate'):
            frozen.add(face['person_id'])
    return frozen & state['people'].keys()


def plan_groups(state, mode, threshold, margin, config):
    lookup = face_map(state)
    frozen = protected_people(state, lookup)
    replay = empty_state()
    changes = {}
    groups = {}
    for photo_id, photo in state['photos'].items():
        faces = []
        for i, face in enumerate(photo['faces']):
            if face['person_id'] in frozen:
                continue
            if not face.get('thumbnail') or not face.get('embedding'):
                raise ValueError('舊索引缺少頭像或特徵，無法安全重新分群')
            if mode == 'enhanced' and 'quality_metrics' not in face:
                raise ValueError('舊人臉缺少品質資料，請使用 legacy 模式重新分群')
            item = dict(face, face_id=face_id(photo_id, i, face), quality=face.get('quality', 0))
            item.pop('matching', None)
            faces.append(item)
        if not faces:
            continue
        add_photo(replay, photo_id, photo['name'], faces, threshold, margin,
                  mode='enhanced' if mode == 'enhanced' else 'legacy', match_config=config)
        for item in replay['photos'].pop(photo_id)['faces']:
            pid = item['person_id']
            changes[item['face_id']] = [pid, item.get('matching')]
            groups.setdefault(pid, []).append(item['thumbnail'])
    if not changes:
        raise ValueError('沒有可重新分群的自動分類人臉')
    kept = sum(bool(state['people'][pid]['photo_ids']) for pid in frozen)
    return {'people': replay['people'], 'changes': changes}, {
        'before': sum(bool(p['photo_ids']) for p in state['people'].values()),
        'after': kept + len(groups), 'protected': kept, 'groups': list(groups.values())}


def swap_groups(state, plan):
    lookup = face_map(state)
    previous = {}
    removed = {}
    for fid, (pid, matching) in plan['changes'].items():
        face = lookup[fid][2]
        old = face['person_id']
        removed[old] = state['people'][old]
        previous[fid] = [old, face.pop('matching', None)]
        face['person_id'] = pid
        if matching is not None:
            face['matching'] = matching
    for pid in removed:
        del state['people'][pid]
    state['people'].update(plan['people'])
    advance(state)
    return {'people': removed, 'changes': previous, 'revision': revision(state)}


def apply_groups(state, plan):
    state['regroup_backup'] = swap_groups(state, plan)
    return {}


def restore_groups(state):
    backup = state.get('regroup_backup')
    if not backup or backup['revision'] != revision(state):
        raise ValueError('索引已更新或沒有備份，無法安全還原')
    swap_groups(state, state.pop('regroup_backup'))
    return {}
