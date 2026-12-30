(() => {
  const slides=document.getElementById('slides');
  const status=document.getElementById('wallStatus');
  const pause=document.getElementById('pause');
  const qr=document.getElementById('qr');
  const upload=new URL('photos.html',location.href);
  const local=['localhost','127.0.0.1','[::1]'].includes(upload.hostname);
  const caption=qr.previousElementSibling;
  qr.onload=()=>qr.hidden=false;
  qr.onerror=()=>caption.textContent='請確認 PUBLIC_UPLOAD_URL';
  let ids=[],start=0,paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile=matchMedia('(max-width:620px)');
  function render(){
    pause.hidden=ids.length<=(mobile.matches?1:3);
    pause.textContent=paused?'繼續輪播':'暫停輪播';
    if(!ids.length) {
      slides.replaceChildren('等待第一張通過審核的照片');
      return;
    }
    slides.replaceChildren(...Array.from({length:Math.min(ids.length,mobile.matches?1:3)},(_,i)=>{
      const img=new Image();
      img.alt='婚禮現場照片';
      img.src=WeddingAPI.url('/api/photos/'+ids[(start+i)%ids.length]+'/image');
      return img;
    }));
  }
  pause.onclick=()=>{paused=!paused;pause.textContent=paused?'繼續輪播':'暫停輪播';};
  mobile.addEventListener('change',render);
  setInterval(()=>{
    if (paused||document.hidden||pause.hidden||!ids.length) return;
    start=(start+slides.childElementCount)%ids.length;
    render();
  },8000);
  async function refresh(){
    try{
      const response=await WeddingAPI.request('/api/wall',{signal:AbortSignal.timeout(8000)});
      if(!response.ok) throw new Error();
      const data=await response.json();
      if(local&&!data.publicUploadConfigured){
        qr.hidden=true;
        qr.removeAttribute('src');
        caption.textContent='本機預覽 · 點此上傳';
      } else if(!qr.hasAttribute('src')||qr.dataset.version!==(data.qrVersion||'')){
        qr.hidden=true;
        caption.textContent='掃碼分享你的視角';
        qr.dataset.version=data.qrVersion||'';
        qr.src=WeddingAPI.url('/api/wall/qr?url='+encodeURIComponent(upload.href)+'&v='+qr.dataset.version);
      }
      if(!slides.hasChildNodes()||ids.join()!==data.ids.join()){
        ids=data.ids;start=0;render();
      }
      status.textContent='現場放映中 · '+ids.length+' 張照片';
    }catch{
      ids=[];render();
      status.textContent='暫停放映 · 正在重新連線';
    }finally{setTimeout(refresh,5000);}
  }
  refresh();
})();
