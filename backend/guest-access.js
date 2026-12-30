const express = require('express');
const crypto = require('node:crypto');

module.exports = function guestAccess(app) {
  const code = process.env.GUEST_CODE || '';
  const secure = process.env.ADMIN_COOKIE_SECURE === 'true';
  const ttl = 12 * 3600 * 1000;
  const sessions = new Map();
  const buckets = new Map();
  const cookie = {httpOnly:true, sameSite:'lax', secure, path:'/api'};
  const hash = value => crypto.createHash('sha256').update(value).digest();
  const expected = hash(code);
  const token = req => req.headers.cookie?.match(/(?:^|;\s*)wedding_guest=([a-f0-9]{64})(?:;|$)/)?.[1];
  function prune() {
    const now = Date.now();
    for (const [key,end] of sessions) if (end <= now) sessions.delete(key);
    for (const [key,b] of buckets) if (b.end <= now) buckets.delete(key);
  }
  setInterval(prune,60000).unref();
  function limit(scope,max) {
    return (req,res,next) => {
      const key = scope + (req.guestSession || req.ip);
      let b = buckets.get(key);
      if (!b || b.end <= Date.now()) {
        if (!b && buckets.size >= 10000) return res.sendStatus(429);
        buckets.set(key,b={count:0,end:Date.now()+60000});
      }
      if (++b.count > max) return res.set('Retry-After','60').status(429).json({message:'請稍候一分鐘再試'});
      next();
    };
  }
  function issue(res) {
    const id = crypto.randomBytes(32).toString('hex');
    if (sessions.size >= 10000) sessions.delete(sessions.keys().next().value);
    sessions.set(id,Date.now()+ttl);
    res.cookie('wedding_guest',id,{...cookie,maxAge:ttl});
  }
  function revoke(req,res) {
    sessions.delete(token(req));
    res.clearCookie('wedding_guest',cookie);
  }
  app.use('/api',(req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
  const production=process.env.NODE_ENV==='production';
  app.post('/api/guest/login',limit('attempt',production?300:10),express.json({limit:'2kb'}),(req,res)=>{
    if (code.length < 8) return res.status(503).json({message:'請新人先設定至少 8 字元的 GUEST_CODE'});
    const failures=buckets.get('failed'+req.ip);
    if(production && failures?.end>Date.now() && failures.count>=20)
      return res.set('Retry-After','60').status(429).json({message:'請稍候一分鐘再試'});
    if (!crypto.timingSafeEqual(expected,hash(typeof req.body?.code==='string'?req.body.code:'')))
      return limit('failed',20)(req,res,()=>res.status(401).json({message:'邀請碼不正確'}));
    issue(res);
    res.json({ok:true});
  });
  app.post('/api/guest/logout',(req,res)=>{ revoke(req,res);res.json({ok:true}); });
  function requireGuest(req,res,next) {
    // Without a code only direct loopback development is available.
    const local = !code && process.env.NODE_ENV !== 'production' &&
      ['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.ip) &&
      ['localhost','127.0.0.1','[::1]'].includes(req.hostname) &&
      !req.get('Forwarded') && !req.get('X-Forwarded-Host');
    if(local)return next();
    const id=token(req);
    if(sessions.get(id)>Date.now()){
      req.guestSession=id;
      return next();
    }
    res.status(code.length >= 8 ? 401 : 503).json({guestRequired:true,
      message:code.length >= 8 ? '請輸入婚禮邀請碼' : '請新人在 backend/.env 設定至少 8 字元的 GUEST_CODE 並重啟'});
  }
  app.use(['/api/config','/api/photos','/api/face','/api/wall'],requireGuest);
  if(process.env.NODE_ENV==='production'){
    app.use(['/api/config','/api/photos','/api/face','/api/wall'],limit('guest',600));
    app.post('/api/photos/upload',limit('upload',20));
    app.post('/api/face/find',limit('search',10));
  }else app.post('/api/face/find',limit('search',30));
  return {issue,revoke};
};
