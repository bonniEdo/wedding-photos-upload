import {createRequire} from 'node:module';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const data=await mkdtemp(path.join(tmpdir(),'guest-wall-'));
const code=randomUUID(),password=randomUUID();
Object.assign(process.env,{DATA_DIR:data,DRIVE_ENABLED:'false',GUEST_CODE:code,ADMIN_PASSWORD:password,ADMIN_COOKIE_SECURE:'false'});
for(const dir of ['jobs','originals','previews'])await mkdir(path.join(data,dir));
const {app}=createRequire(import.meta.url)('../server');
const server=app.listen(0,'127.0.0.1');
await new Promise(resolve=>server.once('listening',resolve));
const base='http://127.0.0.1:'+server.address().port;
const call=(route,headers={},body)=>fetch(base+'/api/'+route,body===undefined?{headers}:{
  method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)
});
try {
  for(const route of ['wall','config','photos/twins','photos/x/original','photos/x/image','face/people','face/people/x/portrait','face/thumbs/x.jpg'])
    assert.equal((await call(route)).status,401);
  for(const route of ['photos/upload','face/find'])assert.equal((await call(route,{},{})).status,401);
  assert.equal((await call('guest/login',{},{code:'no'})).status,401);
  const login=await call('guest/login',{},{code});
  assert.equal(login.status,200);
  assert.match(login.headers.get('set-cookie'),/HttpOnly/);
  const guest={cookie:login.headers.get('set-cookie').split(';')[0]};
  const form=new FormData();
  form.append('photos',new Blob(['fixture'],{type:'image/jpeg'}),'photo.jpg');
  const upload=await fetch(base+'/api/photos/upload',{method:'POST',headers:guest,body:form});
  const {id}=(await upload.json()).files[0];
  assert.equal(await (await call('photos/'+id+'/original',guest)).text(),'fixture');
  const header={'X-Admin-Request':'1'};
  assert.equal((await call('admin/wall',{...guest,...header},{id,show:true})).status,401);
  const session=await call('admin/login',header,{password});
  const admin={...header,Authorization:'Bearer '+(await session.json()).adminToken};
  assert.equal((await call('admin/wall',admin,{id,show:true})).status,400);
  await writeFile(path.join(data,'previews',id+'.jpg'),'preview');
  for(const show of [true,false]){
    assert.equal((await call('admin/wall',admin,{id,show})).status,200);
    const expected=show?[id]:[];
    assert.deepEqual((await (await call('wall',guest)).json()).ids,expected);
    assert.deepEqual(JSON.parse(await readFile(path.join(data,'wall.json'))),expected);
  }
  const source='data:image/jpeg;base64,/9j/AA==',crop='data:image/jpeg;base64,/9j/AQ==';
  const slots=[{source,crop,x:-.25,y:.2,zoom:2},null];
  assert.equal((await call('admin/twins',{...guest,...header},{slots})).status,401);
  assert.equal((await call('admin/twins',admin,{slots:[{...slots[0],zoom:20},null]})).status,400);
  assert.equal((await call('admin/twins',admin,{slots})).status,200);
  assert.deepEqual((await (await call('admin/twins',admin)).json()).slots,slots);
  assert.deepEqual(await (await call('photos/twins',guest)).json(),{images:[crop,null]});
  assert.deepEqual(JSON.parse(await readFile(path.join(data,'twins.json'))).slots,slots);
  const joined={slots,shared:slots[0],joined:true};
  assert.equal((await call('admin/twins',admin,joined)).status,200);
  assert.deepEqual(await (await call('photos/twins',guest)).json(),{shared:crop});
  assert.deepEqual(await (await call('admin/twins',admin)).json(),joined);
  const visibility='admin/photos/visibility';
  const second=new FormData();
  second.append('photos',new Blob(['another'],{type:'image/jpeg'}),'second.jpg');
  const result=await fetch(base+'/api/photos/upload',{method:'POST',headers:guest,body:second});
  const ids=[id,(await result.json()).files[0].id];
  assert.equal((await call(visibility,{...guest,...header},{ids,hide:true})).status,401);
  assert.equal((await call(visibility,admin,{ids:[id,'unknown'],hide:true})).status,400);
  await call('admin/wall',admin,{id,show:true});
  assert.equal((await call(visibility,admin,{ids,hide:true})).status,200);
  assert.deepEqual(JSON.parse(await readFile(path.join(data,'hidden-photos.json'))),ids);
  assert.equal((await (await call('admin/wall?hidden=true',admin)).json()).total,2);
  assert.equal((await (await call('admin/wall',admin)).json()).total,0);
  assert.equal((await (await call('config',guest)).json()).hideDriveLink,true);
  assert.equal((await call('admin/wall',admin,{id,show:true})).status,400);
  assert.equal(await (await call('admin/wall/'+id+'/preview',admin)).text(),'preview');
  assert.equal((await call('admin/wall/'+id+'/preview',{...guest,...header})).status,401);
  for(const key of ids)for(const kind of ['original','image'])
    assert.equal((await call('photos/'+key+'/'+kind,guest)).status,404);
  assert.equal((await call(visibility,admin,{ids,hide:false})).status,200);
  assert.equal(await (await call('photos/'+id+'/original',guest)).text(),'fixture');
  assert.equal(await (await call('photos/'+ids[1]+'/original',guest)).text(),'another');
  assert.deepEqual((await (await call('wall',guest)).json()).ids,[]);
  const qr=await call('wall/qr?url='+encodeURIComponent(base+'/photos.html'),guest);
  assert.equal(qr.headers.get('content-type'),'image/png');
  await call('guest/logout',guest,{});
  assert.equal((await call('wall',guest)).status,401);
  for(let i=0;i<8;i++)assert.equal((await call('guest/login',{},{code:'wrong'})).status,401);
  assert.equal((await call('guest/login',{},{code:'wrong'})).status,429);
  console.log('PASS guest access, local download, moderation, QR, logout, rate limit');
} finally {
  server.close();
  await rm(data,{recursive:true,force:true});
}
