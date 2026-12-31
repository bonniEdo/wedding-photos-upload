const path=require('node:path');
const {spawn}=require('node:child_process');
const {statfs}=require('node:fs/promises');
const python=path.join(__dirname,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
let checking=0;
async function checkUpload(files,data){
  if(process.env.NODE_ENV!=='production')return null;
  if(checking>=2)return 429;
  checking++;
  try{
    const disk=await statfs(data);
    if(disk.bavail*disk.bsize<2*1024**3+files.reduce((n,f)=>n+f.size,0))return 507;
    const pixels=Math.min(60000000,Number(process.env.FACE_MAX_PIXELS||60000000));
    if(!Number.isSafeInteger(pixels)||pixels<1)return 503;
    return await new Promise(resolve=>{
      const proc=spawn(python,[path.join(__dirname,'face-service/check_upload.py')],
        {stdio:['pipe','ignore','ignore'],timeout:60000,windowsHide:true});
      proc.once('error',()=>resolve(503));
      proc.once('close',code=>resolve(code===0?null:code===1?422:503));
      proc.stdin.on('error',()=>{});
      proc.stdin.end(JSON.stringify({pixels,files:files.map(f=>({path:f.path,mime:f.mimetype}))}));
    });
  }catch{return 503;}
  finally{checking--;}
}
async function validBatch(res,files,data){
  const status=await checkUpload(files,data);
  if(!status)return true;
  if(status===429)res.set('Retry-After','3');
  res.status(status).json({ok:false,message:status===422?'圖片格式、內容或解析度不符合限制':status===507?'儲存空間不足，請聯絡新人':'圖片檢查忙碌中，請稍後再試'});
  return false;
}
module.exports=validBatch;
