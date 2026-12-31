const express=require('express');
const fs=require('node:fs');
const path=require('node:path');

module.exports=function twins(app,data,atomicJSON){
  const file=path.join(data,'twins.json');
  const stored=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):[null,null];
  // Legacy files contain just the two independent portraits.
  let current=Array.isArray(stored)?{slots:stored,shared:null,joined:false}:stored;
  const jpeg=(value,max)=>typeof value==='string' && value.length<=max &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value);
  const valid=item=>item===null || (item && jpeg(item.source,1500000) && jpeg(item.crop,450000)
    && [item.x,item.y,item.zoom].every(Number.isFinite)
    && Math.abs(item.x)<=1 && Math.abs(item.y)<=1 && item.zoom>=1 && item.zoom<=4);
  app.get('/api/admin/twins',(req,res)=>res.json(current));
  app.post('/api/admin/twins',express.json({limit:'6mb'}),async(req,res)=>{
    const {slots,shared=null,joined=false}=req.body||{};
    const next={slots,shared,joined};
    if(!Array.isArray(slots)||slots.length!==2||!slots.every(valid)||!valid(shared)||typeof joined!=='boolean'||(joined&&!shared))
      return res.status(400).json({message:'請確認兩張照片的大小和位置'});
    try {
      await atomicJSON(file,next);
      current=next;
      res.json({ok:true});
    }catch{
      res.status(500).json({message:'儲存失敗，請稍後再試'});
    }
  });
  // Only the active crops go to guests. Keep editable sources private.
  app.get('/api/photos/twins',(req,res)=>res.json(current.joined
    ? {shared:current.shared.crop}
    : {images:current.slots.map(slot=>slot?.crop??null)}));
};
