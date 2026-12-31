const express=require('express');
const fs=require('node:fs');
const path=require('node:path');

module.exports=function twins(app,data,atomicJSON){
  const file=path.join(data,'twins.json');
  let slots=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):[null,null];
  const jpeg=(value,max)=>typeof value==='string' && value.length<=max &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value);
  const valid=item=>item===null || (item && jpeg(item.source,1500000) && jpeg(item.crop,250000)
    && [item.x,item.y,item.zoom].every(Number.isFinite)
    && Math.abs(item.x)<=1 && Math.abs(item.y)<=1 && item.zoom>=1 && item.zoom<=4);
  app.get('/api/admin/twins',(req,res)=>res.json({slots}));
  app.post('/api/admin/twins',express.json({limit:'4mb'}),async(req,res)=>{
    const next=req.body?.slots;
    if(!Array.isArray(next)||next.length!==2||!next.every(valid))
      return res.status(400).json({message:'請確認兩張照片的大小和位置'});
    try {
      await atomicJSON(file,next);
      slots=next;
      res.json({ok:true});
    }catch{
      res.status(500).json({message:'儲存失敗，請稍後再試'});
    }
  });
  // Only the rendered squares go to guests. Keep editable sources private.
  app.get('/api/photos/twins',(req,res)=>res.json({images:slots.map(slot=>slot?.crop??null)}));
};
