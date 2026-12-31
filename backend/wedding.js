'use strict';
const http=require('node:http');
const path=require('node:path');
const fs=require('node:fs');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const publicEntry=require('./public-entry');
process.chdir(__dirname);
const local=process.argv.includes('--local');
const children=new Set();
const shutdownSignal=new AbortController();
let gateway,server,stopping=false;
const env=process.env;
const python=path.join(__dirname,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');

async function stop(error){
  if(stopping)return;
  stopping=true;
  shutdownSignal.abort();
  if(error)console.error('啟動或執行失敗：',error.message);
  const closed=[];
  for(const s of [gateway,server])if(s?.listening){
    closed.push(new Promise(resolve=>s.close(resolve)));
  }
  const shutdown=Promise.all(closed);
  await Promise.race([shutdown,delay(5000)]);
  for(const child of children){
    closed.push(once(child,'close').catch(()=>{}));
    child.kill();
  }
  await Promise.race([Promise.all(closed),delay(5000)]);
  for(const child of children)child.kill('SIGKILL');
  process.exit(error?1:0);
}
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>stop());
process.on('exit',()=>{for(const child of children)child.kill();});
function run(bin,args,service=false,pipe=false){
  const childEnv={...env};
  if(bin!=='ngrok')delete childEnv.NGROK_AUTHTOKEN;
  if(bin==='cloudflared'||bin==='ngrok'){
    for(const key of Object.keys(childEnv)){
      if(/^(GUEST_|ADMIN_|GOOGLE_|WEDDING_|FACE_|TUNNEL_|DATA_DIR$)/i.test(key))delete childEnv[key];
    }
  }
  const child=spawn(bin,args,{env:childEnv,stdio:pipe?['ignore','pipe','pipe']:'inherit',windowsHide:true});
  children.add(child);
  if(!pipe)child.once('error',()=>stop(new Error('無法啟動 '+path.basename(bin)+'，請確認已安裝並加入 PATH')));
  child.once('close',code=>{
    children.delete(child);
    if(service&&!stopping)stop(new Error(path.basename(bin)+' 已停止 ('+code+')'));
  });
  return child;
}
async function prepare(bin,args){
  const [code]=await once(run(bin,args),'close');
  if(code!==0)throw new Error(path.basename(bin)+' 準備失敗');
}
async function health(url){
  for(let i=0;i<90;i++){
    try{
      const r=await fetch(url,{signal:AbortSignal.timeout(1000)});
      if(r.ok && (await r.json()).ok)return;
    }catch{}
    await delay(500);
  }
  throw new Error('服務未就緒 '+url);
}
async function start(){
  if(Number(process.versions.node.split('.')[0])<22)throw new Error('需要 Node.js 22 以上');
  if(!fs.existsSync('node_modules/dotenv'))throw new Error('請先在專案根目錄執行 pnpm install');
  require('dotenv').config({path:path.join(__dirname,'.env')});
  if((env.GUEST_CODE||'').trim().length<8 || (env.ADMIN_PASSWORD||'').trim().length<12 ||
      env.ADMIN_PASSWORD===env.GUEST_CODE)throw new Error('請在 backend/.env 設定不同的 GUEST_CODE (8 字以上) 與 ADMIN_PASSWORD (12 字以上)');
  if(!/API_BASE\s*:\s*['"]['"]/.test(fs.readFileSync('../frontend/config.js','utf8')))
    throw new Error('請將 frontend/config.js 的 API_BASE 設為空字串');
  const port=Number(env.PORT||3001);
  if(!Number.isInteger(port)||port<1024||port>65535||port===5001)throw new Error('請確認 PORT，5001 保留給人臉服務');
  Object.assign(env,{NODE_ENV:'production',ADMIN_COOKIE_SECURE:'true',SERVE_FRONTEND:'true',PORT:String(port),
    DATA_DIR:path.resolve(env.DATA_DIR||'data'),FACE_SERVICE_URL:'http://127.0.0.1:5001',
    FACE_BACKFILL_SOURCE_URL:'http://127.0.0.1:'+port,PUBLIC_UPLOAD_URL:''});
  if(!env.DRIVE_ENABLED&&!env.GOOGLE_DRIVE_FOLDER_ID&&!env.GOOGLE_DRIVE_UPLOAD_FOLDER_ID)env.DRIVE_ENABLED='false';
  if(env.DRIVE_ENABLED==='false')console.warn('Google Drive 未啟用，照片只會保存在本機。');
  else if((env.GOOGLE_DRIVE_FOLDER_ID||'').includes('請填'))throw new Error('請填寫 Drive 資料夾 ID，或設定 DRIVE_ENABLED=false');
  for(const number of [port,5001]){
    const probe=require('node:net').createServer();
    probe.listen(number,'127.0.0.1');
    try{await once(probe,'listening');}
    catch{throw new Error('無法使用本機 Port '+number+'，請先停止 pnpm dev 或其他使用中的服務');}
    await new Promise(resolve=>probe.close(resolve));
  }
  console.log('檢查 Python 環境與人臉模型…');
  await prepare('uv',['sync','--locked']);
  await prepare(python,['face-service/download_models.py']);
  const api=require('./server');
  server=await api.main();
  run(python,['-m','uvicorn','app:app','--app-dir','face-service','--host','127.0.0.1','--port','5001','--workers','1','--no-access-log'],true);
  await health(env.FACE_SERVICE_URL+'/health');
  const base='http://127.0.0.1:'+port;
  await health(base+'/api/health');
  if(env.DRIVE_ENABLED!=='false'){
    console.log('正在確認 Google Drive 寫入權限，首次使用請完成 Google 授權。');
    const until=Date.now()+180000;
    while(true){
      const info=await (await fetch(base+'/api/health',{signal:AbortSignal.timeout(5000)})).json();
      if(info.driveConnectionState==='ready')break;
      if(info.driveConnectionState==='failed'||Date.now()>until)
        throw new Error('Google Drive 尚未就緒。請確認授權與資料夾，或明確使用 DRIVE_ENABLED=false 本機儲存。');
      await delay(1000);
    }
  }
  console.log('本機管理 '+base+'/admin-people.html');
  if(local)return console.log('僅本機測試 '+base+'/photos.html');
  let origin,provider;
  const instance=require('node:crypto').randomUUID();
  try{
    gateway=http.createServer({requestTimeout:180000,headersTimeout:15000},publicEntry(api.app,()=>origin,instance,()=>provider));
    gateway.listen(0,'127.0.0.1');
    await once(gateway,'listening');
    const target='http://127.0.0.1:'+gateway.address().port;
    await require('./quick-tunnel').supervise({
      instance,signal:shutdownSignal.signal,
      launch:()=>run('cloudflared',['tunnel','--no-autoupdate','--url',target],false,true),
      ngrokOnly:process.argv.includes('--ngrok'),
      launchNgrok:()=>run('ngrok',['http',target,'--inspect=false','--log=stdout','--log-format=json'],false,true),
      setOrigin(url,source){origin=url;provider=source;env.PUBLIC_UPLOAD_URL='';},
      async publish(url){
        env.PUBLIC_UPLOAD_URL=url+'/photos.html';
        console.log(await require('qrcode').toString(env.PUBLIC_UPLOAD_URL,{type:'terminal',small:true}));
        console.log('賓客測試網址 '+env.PUBLIC_UPLOAD_URL+'\n請私下分享邀請碼。按 Ctrl+C 關閉，請以本次顯示的網址為準。');
      }
    });
  }catch(error){
    if(!stopping)console.warn('無法建立公開入口',error.message);
  }finally{
    origin=null;
    env.PUBLIC_UPLOAD_URL='';
    if(gateway?.listening)gateway.close();
    if(!stopping)console.log('已切換為僅本機使用 '+base+'/photos.html，按 Ctrl+C 後重新啟動可再試。');
  }
}
start().catch(stop);
