import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {mkdtemp,rm,mkdir,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const data=await mkdtemp(join(tmpdir(),'wedding-public-'));
const code=randomUUID();
Object.assign(process.env,{NODE_ENV:'production',DRIVE_ENABLED:'false',ADMIN_COOKIE_SECURE:'true',
  GUEST_CODE:code,ADMIN_PASSWORD:randomUUID(),DATA_DIR:data,FACE_MAX_PIXELS:'1000000'});
const require=createRequire(import.meta.url);
const {app}=require('../server');
const entry=require('../public-entry');
const origin='https://wedding.example';
let provider='cloudflared';
const server=http.createServer(entry(app,()=>origin,'test-instance',()=>provider));
server.listen(0,'127.0.0.1');
await once(server,'listening');
const headers={host:'wedding.example',origin,'cf-connecting-ip':'192.0.2.1','x-forwarded-proto':'https'};
function send(path,body,overrides={}){
  return new Promise((resolve,reject)=>{
    const req=http.request({host:'127.0.0.1',port:server.address().port,path,method:body?'POST':'GET',
      headers:{...headers,...overrides}},res=>{
      res.resume();
      res.on('end',()=>resolve(res));
    });
    req.on('error',reject);
    req.end(body);
  });
}
const login=async()=>{
  const result=await send('/api/guest/login',JSON.stringify({code}),{'Content-Type':'application/json'});
  assert.equal(result.statusCode,200);
  const cookie=result.headers['set-cookie'][0];
  assert.match(cookie,/HttpOnly; Secure/);
  return cookie.split(';')[0];
};
try{
  for(const dir of ['jobs','originals'])await mkdir(join(data,dir));
  const page=await send('/photos.html');
  assert.equal(page.statusCode,200);
  assert.equal(page.headers['x-wedding-instance'],'test-instance');
  assert.equal(page.headers['x-content-type-options'],'nosniff');
  assert.equal((await send('/api/config')).statusCode,401);
  assert.equal((await send('/photos.html',null,{'x-forwarded-proto':'http'})).statusCode,403);
  assert.equal((await send('/api/guest/login','{}',{origin:'https://other.example'})).statusCode,403);
  const cookie=await login();
  for(const path of ['/admin-people.html','/api/admin/session','/internal/face-backfill/original/test','/api/health'])
    assert.equal((await send(path,null,{cookie})).statusCode,404);
  assert.equal((await send('/api/config',null,{cookie})).statusCode,200);
  const upload=(bytes,mime='image/png')=>send('/api/photos/upload',Buffer.concat([
    Buffer.from('--test\r\nContent-Disposition: form-data; name="photos"; filename="test.png"\r\nContent-Type: '+mime+'\r\n\r\n'),
    bytes,Buffer.from('\r\n--test--\r\n')
  ]),{cookie,'Content-Type':'multipart/form-data; boundary=test'});
  const qr=require('qrcode');
  const png=await qr.toBuffer('wedding');
  assert.equal((await upload(png,'image/jpeg')).statusCode,422);
  assert.equal((await upload(await qr.toBuffer('large',{width:1100}))).statusCode,422);
  assert.equal((await upload(Buffer.from('not an image'))).statusCode,422);
  assert.equal((await upload(png)).statusCode,200);
  assert.equal((await readdir(join(data,'originals'))).length,1);
  for(let i=0;i<10;i++)assert.equal((await send('/api/face/find',' ',{cookie})).statusCode,400);
  assert.equal((await send('/api/face/find',' ',{cookie})).statusCode,429);
  assert.equal((await send('/api/face/find',' ',{cookie:await login()})).statusCode,400);
  provider='ngrok';
  delete headers['cf-connecting-ip'];
  headers['x-forwarded-for']='192.0.2.5';
  assert.equal((await send('/photos.html')).statusCode,200);
  assert.equal((await send('/api/config')).statusCode,401);
  assert.equal((await send('/api/config',null,{cookie:await login()})).statusCode,200);
  assert.equal((await send('/api/admin/session',null,{cookie})).statusCode,404);
  assert.equal((await send('/photos.html',null,{'x-forwarded-proto':'http'})).statusCode,403);
  console.log('PASS production guest entry, session quotas, image validation and local-only management');
}finally{
  server.close();
  await rm(data,{recursive:true,force:true});
}

const waitForTunnel=require('../tunnel-ready');
let calls=0;
const request=async()=>{
  if(++calls===1)throw new Error('lookup',{cause:{code:'ENOTFOUND'}});
  if(calls===2)return new Response(null,{status:503});
  return new Response(null,{headers:{'x-wedding-instance':calls===3?'old':'current'}});
};
await waitForTunnel(origin,'current',{request,sleep:async()=>{},attempts:4});
assert.equal(calls,4);
calls=0;
await assert.rejects(waitForTunnel(origin,'current',{request,attempts:1}),/DNS/);
console.log('PASS delayed DNS, HTTP retry, instance check and persistent DNS failure');
