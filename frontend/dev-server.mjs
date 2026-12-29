// Plain static development server. Node 22+, no frontend npm dependencies.
import {parseEnv} from 'node:util';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const env = await fs.readFile(path.join(root,'../backend/.env'),'utf8')
  .then(parseEnv).catch(error=>{if(error.code!=='ENOENT')throw error;return {};});
const port = Number((process.env.PORT ?? env.PORT) || 3001);
if (!Number.isInteger(port) || port<1 || port>65535 || port===5173)
  throw new Error('請設定有效的後端 PORT，5173 由前端使用');

function proxy(req,res) {
  const headers={...req.headers,'x-forwarded-for':req.socket.remoteAddress};
  const upstream=http.request({hostname:'127.0.0.1',port,path:req.url,method:req.method,headers},reply=>{
    res.writeHead(reply.statusCode,reply.headers);
    reply.on('error',()=>res.destroy()).pipe(res);
  });
  upstream.on('error',()=>{
    if (res.headersSent) return res.destroy();
    res.writeHead(502,{'Content-Type':'application/json'});
    res.end(JSON.stringify({message:'無法連線至照片服務，請確認後端已啟動（Port '+port+'）'}));
  });
  res.on('close',()=>{if(!res.writableEnded)upstream.destroy();});
  req.pipe(upstream);
}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url.startsWith('/api/')) return proxy(req,res);
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const target=path.resolve(root,'.'+(pathname==='/'?'/photos.html':pathname));
  if(!target.startsWith(root+path.sep))return res.writeHead(403).end();
  if(!(await fs.stat(target)).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream','Cache-Control':'no-store'});
  res.end(await fs.readFile(target));
 }catch{res.writeHead(404).end();}
});
server.listen(5173,'0.0.0.0',()=>console.log('Frontend: http://localhost:5173/photos.html\nAPI proxy: 127.0.0.1:'+port+'\nInvitation: https://bonniedo.github.io/yo-bo-invitation/\nPeople: http://localhost:5173/people.html\nAdmin: http://localhost:5173/admin-people.html'));
