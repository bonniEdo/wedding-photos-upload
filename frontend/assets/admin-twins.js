(()=>{
  const panel=$('twinEditor'), slots=$('twinSlots'), save=$('saveTwins'), message=$('twinStatus');
  const size=384;
  let editors=[],generation=0;
  function editor(label,initial){
    const box=document.createElement('section');
    box.innerHTML=`<strong>${label}</strong>
      <canvas width="384" height="384" tabindex="0" aria-label="${label}，拖曳或使用方向鍵移動照片"></canvas>
      <input type="range" min="1" max="4" step=".01" value="1" aria-label="${label}縮放">
      <input type="file" hidden accept="image/jpeg,image/png,image/webp">
      <div class="actions"><button>選照片</button><button>置中</button><button>移除</button></div>`;
    slots.append(box);
    const canvas=box.querySelector('canvas'),ctx=canvas.getContext('2d');
    const [zoom,file]=box.querySelectorAll('input');
    const [pick,reset,remove]=box.querySelectorAll('button');
    let img=null,source,x=0,y=0,drag;
    function draw(){
      ctx.clearRect(0,0,size,size);
      zoom.disabled=reset.disabled=remove.disabled=!img;
      if(!img){
        ctx.fillStyle='#ffe1b6';ctx.font='90px serif';ctx.textAlign='center';
        ctx.fillText('✦',size/2,size/2+30);
        return;
      }
      // Offsets are fractions of the available overflow, independent of screen size.
      const scale=size*Number(zoom.value)/Math.min(img.width,img.height);
      const w=img.width*scale,h=img.height*scale;
      ctx.drawImage(img,(size-w)*(1-x)/2,(size-h)*(1-y)/2,w,h);
    }
    function move(dx,dy){
      if(!img)return;
      const scale=Number(zoom.value)/Math.min(img.width,img.height);
      const shift=(value,d,n)=>n>1?Math.max(-1,Math.min(1,value+2*d/(n-1))):0;
      x=shift(x,dx,img.width*scale);
      y=shift(y,dy,img.height*scale);
      draw();
    }
    canvas.onpointerdown=e=>{
      if(!img||!e.isPrimary)return;
      canvas.setPointerCapture(e.pointerId);
      drag=e;
    };
    canvas.onpointermove=e=>{
      if(!drag||drag.pointerId!==e.pointerId)return;
      const width=canvas.clientWidth;
      move((e.clientX-drag.clientX)/width,(e.clientY-drag.clientY)/width);
      drag=e;
    };
    canvas.onlostpointercapture=()=>{drag=null;};
    canvas.onkeydown=e=>{
      const delta={ArrowUp:[0,-.02],ArrowDown:[0,.02],ArrowLeft:[-.02,0],ArrowRight:[.02,0]}[e.key];
      if(delta){e.preventDefault();move(...delta);}
    };
    zoom.oninput=draw;
    reset.onclick=()=>{x=y=0;draw();};
    remove.onclick=()=>{img=null;zoom.value=1;draw();};
    pick.onclick=()=>file.click();
    file.onchange=async()=>{
      const photo=file.files[0];
      if(!photo)return;
      file.value='';
      const ticket=generation;
      slots.inert=save.disabled=true;
      message.textContent='正在準備照片…';
      try{
        if(photo.size>25*1024*1024)throw Error();
        const bitmap=await createImageBitmap(photo);
        const buffer=document.createElement('canvas');
        const scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
        buffer.width=Math.max(1,Math.round(bitmap.width*scale));
        buffer.height=Math.max(1,Math.round(bitmap.height*scale));
        buffer.getContext('2d').drawImage(bitmap,0,0,buffer.width,buffer.height);
        bitmap.close();
        const decoded=new Image();decoded.src=buffer.toDataURL('image/jpeg',.9);
        await decoded.decode();
        source=decoded.src;
        img=decoded;
        zoom.value=1.15;
        reset.onclick();
        if(ticket===generation)message.textContent='調整好後請儲存雙星';
      }catch{
        if(ticket===generation)message.textContent='無法讀取，請選擇 25 MB 內的 JPG、PNG 或 WebP。';
      }finally{
        if(ticket===generation)slots.inert=save.disabled=false;
      }
    };
    draw();
    return {
      async load(){
        if(!initial)return;
        source=initial.source;
        img=new Image();img.src=source;
        await img.decode();
        x=initial.x;y=initial.y;zoom.value=initial.zoom;draw();
      },
      value:()=>img?{source,x,y,zoom:Number(zoom.value),crop:canvas.toDataURL('image/jpeg',.92)}:null
    };
  }
  panel.ontoggle=async()=>{
    const ticket=++generation;
    editors=[];slots.replaceChildren();message.textContent='';
    if(!panel.open||!loggedIn)return;
    slots.inert=save.disabled=true;
    try{
      const data=await api('twins');
      if(ticket!==generation)return;
      editors=['左側 · 香檳金','右側 · 玫瑰金'].map((label,i)=>editor(label,data.slots[i]));
      await Promise.all(editors.map(e=>e.load()));
      if(ticket===generation)slots.inert=save.disabled=false;
    }catch{if(ticket===generation)message.textContent='讀取失敗，請重新展開雙星設定。';}
  };
  save.onclick=async()=>{
    const ticket=generation;
    slots.inert=save.disabled=true;
    message.textContent='儲存中…';
    try{
      await api('twins',{slots:editors.map(e=>e.value())});
      if(ticket===generation)message.textContent='已儲存，重新整理星空即可查看。';
    }catch(e){if(ticket===generation)message.textContent=e.message;}
    finally{if(ticket===generation)slots.inert=save.disabled=false;}
  };
})();
