const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const qr = require('qrcode');

module.exports = function wall(app,{jobs,data,atomicJSON}) {
  const file = path.join(data,'wall.json');
  const approved = new Set(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : []);
  const ready = id => jobs.has(id) && fs.existsSync(path.join(data,'previews',id+'.jpg'));
  const published = () => [...approved].filter(id=>jobs.has(id));
  app.get('/api/wall',(req,res)=>res.json({ids:published(),publicUploadConfigured:!!process.env.PUBLIC_UPLOAD_URL,
    qrVersion:process.env.PUBLIC_UPLOAD_URL?require('node:crypto').createHash('sha256').update(process.env.PUBLIC_UPLOAD_URL).digest('hex').slice(0,16):null}));
  // Only the protected admin router can mutate the projection list.
  app.get('/api/admin/wall',(req,res)=>{
    const offset = Math.max(0,parseInt(req.query.offset,10)||0);
    const items = [...jobs.values()].sort((a,b)=>b.createdAt-a.createdAt);
    res.json({total:items.length,items:items.slice(offset,offset+24).map(({id,name})=>({
      id,name,ready:ready(id),approved:approved.has(id)
    }))});
  });
  let saving=false;
  app.post('/api/admin/wall',express.json({limit:'4kb'}),async(req,res)=>{
    const {id,show}=req.body||{};
    if (!jobs.has(id)||typeof show!=='boolean'||(show&&!ready(id)))
      return res.status(400).json({message:'請等待預覽完成'});
    if (saving) return res.status(409).json({message:'正在儲存，請稍後重試'});
    saving=true;
    try {
      const next=new Set(approved);
      if(show) next.add(id); else next.delete(id);
      await atomicJSON(file,[...next]);
      if(show) approved.add(id); else approved.delete(id);
      res.json({ok:true});
    } catch {
      res.status(500).json({message:'無法儲存審核結果'});
    } finally {saving=false;}
  });
  app.get('/api/wall/qr',async(req,res)=>{
    try {
      const url=new URL(process.env.PUBLIC_UPLOAD_URL || req.query.url);
      if(!['http:','https:'].includes(url.protocol)||url.username||url.password||
         url.search||url.hash||url.href.length>500||!url.pathname.endsWith('/photos.html')||
         (!process.env.PUBLIC_UPLOAD_URL && url.host!==req.get('host'))) return res.sendStatus(400);
      res.type('png').send(await qr.toBuffer(url.href,{width:300,margin:3}));
    } catch {res.sendStatus(400);}
  });
};
