'use strict';
const {isIP}=require('node:net');

// Only the dedicated tunnel listener can mark requests as public.
// Match raw paths before Express routing or static file decoding.
const pages=/^\/(?:|(?:people|photos|wall|selfie)\.html|config\.js|assets\/(?!admin-)(?:vendor\/)?[\w-][\w.-]*\.(?:js|css|svg|png|jpg|webp))$/;
const reads=/^\/api\/(?:config|wall(?:\/qr)?|photos\/(?:status|twins|[\w-]+\/(?:original|image))|face\/(?:people(?:\/[\w-]+\/(?:portrait|photos))?|thumbs\/[\w-]+\.jpg))$/;
const writes=new Set(['/api/guest/login','/api/guest/logout','/api/photos/upload','/api/face/find']);

function publicEntry(app,getOrigin,instance,getProvider=()=>'cloudflared'){
  return (req,res)=>{
    const origin=getOrigin();
    const route=req.url.split('?')[0];
    const reject=status=>{res.writeHead(status,{'Cache-Control':'no-store'});res.end();};
    const ngrok=getProvider()==='ngrok';
    // ngrok appends its own value after any client-supplied entries.
    const last=value=>value?.split(',').at(-1).trim();
    const proto=req.headers['x-forwarded-proto'];
    if(!origin || 'https://'+req.headers.host!==origin ||
       (ngrok?last(proto):proto)!=='https')return reject(403);
    if(instance && !process.env.PUBLIC_UPLOAD_URL && route.startsWith('/api/wall'))return reject(503);
    if(req.headers.origin && req.headers.origin!==origin)return reject(403);
    if(req.method==='POST'){
      if(!writes.has(route)||req.headers.origin!==origin)return reject(403);
    }else if(!['GET','HEAD'].includes(req.method)||!(pages.test(route)||reads.test(route)))return reject(404);
    const ip=ngrok?last(req.headers['x-forwarded-for']):req.headers['cf-connecting-ip'];
    if(!isIP(ip||''))return reject(403);
    req.headers['x-forwarded-for']=ip;
    delete req.headers['x-forwarded-host'];
    req.weddingPublic=true;
    if(instance && route==='/photos.html')res.setHeader('X-Wedding-Instance',instance);
    res.setHeader('Strict-Transport-Security','max-age=86400');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('Permissions-Policy','camera=(self), microphone=(), geolocation=()');
    app(req,res);
  };
}
module.exports=publicEntry;
