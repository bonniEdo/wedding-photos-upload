const crypto=require('crypto');
module.exports=function attachAdmin(app,{guest,password,secureCookie,faceURL,driveSync,backupStatus}){
  const express=require('express');
  const configured=typeof password==='string' && Array.from(password).length>=12;
  const passwordHash=crypto.createHash('sha256').update(password||'').digest();
  const internalKey=crypto.createHash('sha256').update('wedding-face-admin:'+(password||'')).digest('hex');
  const sessions=new Map(), attempts=new Map();
  const ttl=8*60*60*1000;
  const cookieOptions={httpOnly:true,sameSite:'strict',secure:secureCookie,path:'/api/admin',maxAge:ttl};
  function token(req){
    const bearer=(req.get('Authorization')||'').match(/^Bearer ([a-f0-9]{64})$/);
    if(bearer)return bearer[1];
    const raw=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('wedding_admin='));
    const value=raw?.slice('wedding_admin='.length);
    return /^[a-f0-9]{64}$/.test(value||'')?value:null;
  }
  app.use('/api/admin',(req,res,next)=>{res.set('Cache-Control','no-store');next();});
  function header(req,res,next){
    if(req.get('X-Admin-Request')!=='1')return res.status(403).json({ok:false,message:'管理請求驗證失敗'});
    next();
  }
  app.post('/api/admin/login',header,express.json({limit:'8kb'}),(req,res)=>{
    if(!configured)return res.status(503).json({ok:false,message:'請先在 .env 設定至少 12 字元的 ADMIN_PASSWORD，並重啟兩個服務'});
    const now=Date.now(), ip=req.ip;
    for(const [key,value] of attempts)if(value.until<=now)attempts.delete(key);
    if(attempts.size>=1000 && !attempts.has(ip))return res.status(429).json({ok:false,message:'登入人數較多，請稍後再試'});
    const record=attempts.get(ip)||{count:0,until:now+60000};
    if(record.count>=5){res.set('Retry-After',String(Math.max(1,Math.ceil((record.until-now)/1000))));return res.status(429).json({ok:false,message:'嘗試次數較多，請稍後再試'});}
    record.count++;attempts.set(ip,record);
    const input=typeof req.body?.password==='string'?req.body.password:'';
    if(!crypto.timingSafeEqual(crypto.createHash('sha256').update(input).digest(),passwordHash))return res.status(401).json({ok:false,message:'管理密碼不正確'});
    const old=token(req);if(old)sessions.delete(old);
    const id=crypto.randomBytes(32).toString('hex');sessions.set(id,now+ttl);
    res.cookie('wedding_admin',id,cookieOptions);
    guest?.issue(res);
    res.json({ok:true,adminToken:id,expiresIn:ttl/1000});
  });
  app.use('/api/admin',header,(req,res,next)=>{
    if(!configured)return res.status(503).json({ok:false,message:'請先設定 ADMIN_PASSWORD'});
    const id=token(req), expires=sessions.get(id);
    if(!expires||expires<=Date.now()){
      if(id)sessions.delete(id);return res.status(401).json({ok:false,message:'請先登入管理頁面'});
    }
    req.adminSession=id;next();
  });
  app.get('/api/admin/backup/status',(req,res)=>res.json(backupStatus()));
  app.get('/api/admin/drive/status',(req,res)=>res.json(driveSync.status()));
  app.post('/api/admin/drive/sync',(req,res)=>{const result=driveSync.requestScan();res.status(result.ok?202:503).json(result);});
  app.get('/api/admin/session',(req,res)=>res.json({ok:true}));
  app.post('/api/admin/logout',(req,res)=>{
    guest?.revoke(req,res);sessions.delete(req.adminSession);res.clearCookie('wedding_admin',{...cookieOptions,maxAge:undefined}).json({ok:true});
  });
  async function forward(req,res,route,image=false){
    try{
      const options={method:req.method,headers:{'X-Admin-Key':internalKey},signal:AbortSignal.timeout(120000)};
      if(req.method==='POST'){options.headers['Content-Type']='application/json';options.body=JSON.stringify(req.body);}
      const upstream=await fetch(faceURL+route,options);
      res.status(upstream.status).type(upstream.headers.get('content-type')||'application/json');
      res.send(image?Buffer.from(await upstream.arrayBuffer()):await upstream.text());
    }catch(e){res.status(503).json({ok:false,message:'人臉服務暫時無法使用，請確認 Python 服務已啟動'});}
  }
  app.post('/api/admin/people/visibility',express.json({limit:'64kb'}),(req,res)=>forward(req,res,'/admin/people/visibility'));
  app.get('/api/admin/people/:id/photos',(req,res)=>forward(req,res,'/admin/people/'+encodeURIComponent(req.params.id)+'/photos'));
  app.get('/api/admin/people',(req,res)=>forward(req,res,'/admin/people'));
  for(const action of ['preview','apply','restore']){
    const route='/admin/regroup/'+action;
    app.post('/api'+route,express.json({limit:'8kb'}),(req,res)=>forward(req,res,route));
  }
  app.post('/api/admin/merge',express.json({limit:'16kb'}),(req,res)=>forward(req,res,'/admin/merge'));
  app.post('/api/admin/undo',express.json({limit:'8kb'}),(req,res)=>forward(req,res,'/admin/undo'));
  app.get('/api/admin/face-reviews',(req,res)=>{
    const params=new URLSearchParams();
    for(const key of ['kind','offset','limit'])if(typeof req.query[key]==='string')params.set(key,req.query[key]);
    return forward(req,res,'/admin/face-reviews?'+params);
  });
  app.post('/api/admin/face-reviews/:id/resolve',express.json({limit:'16kb'}),(req,res)=>forward(req,res,'/admin/face-reviews/'+encodeURIComponent(req.params.id)+'/resolve'));
  app.post('/api/admin/face-constraints/:id/revoke',express.json({limit:'8kb'}),(req,res)=>forward(req,res,'/admin/face-constraints/'+encodeURIComponent(req.params.id)+'/revoke'));
  app.get('/api/admin/photos/:id/faces',(req,res)=>forward(req,res,'/admin/photos/'+encodeURIComponent(req.params.id)+'/faces'));
  app.get('/api/admin/faces/:id/crop',(req,res)=>forward(req,res,'/admin/faces/'+encodeURIComponent(req.params.id)+'/crop',true));
  app.post('/api/admin/faces/reassign',express.json({limit:'16kb'}),(req,res)=>forward(req,res,'/admin/faces/reassign'));
  app.post('/api/admin/face-corrections/undo',express.json({limit:'8kb'}),(req,res)=>forward(req,res,'/admin/face-corrections/undo'));
  app.get('/api/admin/face-backfill',(req,res)=>{
    const params=new URLSearchParams();
    for(const key of ['offset','limit'])if(typeof req.query[key]==='string')params.set(key,req.query[key]);
    return forward(req,res,'/admin/face-backfill?'+params);
  });
  app.post('/api/admin/face-backfill/start',express.json({limit:'128kb'}),(req,res)=>forward(req,res,'/admin/face-backfill/start'));
  app.post('/api/admin/face-backfill/pause',express.json({limit:'8kb'}),(req,res)=>forward(req,res,'/admin/face-backfill/pause'));
  app.get('/api/admin/face-backfill/candidates/:id',(req,res)=>forward(req,res,'/admin/face-backfill/candidates/'+encodeURIComponent(req.params.id)));
  app.get('/api/admin/face-backfill/candidates/:id/image',(req,res)=>forward(req,res,'/admin/face-backfill/candidates/'+encodeURIComponent(req.params.id)+'/image',true));
  app.get('/api/admin/face-backfill/candidates/:id/faces/:face/crop',(req,res)=>forward(req,res,'/admin/face-backfill/candidates/'+encodeURIComponent(req.params.id)+'/faces/'+encodeURIComponent(req.params.face)+'/crop',true));
  app.post('/api/admin/face-backfill/candidates/:id/accept',express.json({limit:'16kb'}),(req,res)=>forward(req,res,'/admin/face-backfill/candidates/'+encodeURIComponent(req.params.id)+'/accept'));
  setInterval(()=>{
    const now=Date.now();for(const [id,expires] of sessions)if(expires<=now)sessions.delete(id);
  },60000).unref();
};
