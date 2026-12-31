(() => {
  const panel=$('moderation'), grid=$('wallItems'), status=$('reviewStatus');
  const filter=$('photoState'), all=$('selectPage'), batch=$('batchVisibility');
  const hidden=()=>filter.value==='hidden';
  let offset=0, revision=0, saving=false;
  const checked=()=>Array.from(grid.querySelectorAll('input:checked'),node=>node.value);
  function update(){
    const n=checked().length;
    all.disabled=!grid.childElementCount;
    all.checked=n>0&&n===grid.childElementCount;
    all.indeterminate=n>0&&!all.checked;
    batch.disabled=!n;
    batch.textContent=(hidden()?'批次還原':'批次下架')+'（'+n+'）';
  }
  async function save(route,body){
    if(saving)return;
    saving=true;
    panel.inert=true;
    try {
      await api(route,body);
      await load();
    } catch(e){status.textContent=e.message;}
    finally {saving=false;panel.inert=false;}
  }
  // The people editor also shows archived faces and photos. Retry guest 404s
  // there through the authenticated admin API, never via a public exception.
  $('manager').addEventListener('error',event=>{
    const image=event.target;
    if(!loggedIn||!(image instanceof HTMLImageElement))return;
    const path=new URL(image.src,location.href).pathname;
    const photo=path.match(/^\/api\/photos\/([a-f0-9]{64})\/image$/);
    const thumb=path.match(/^\/api\/face\/thumbs\/([a-zA-Z0-9_-]+\.jpg)$/);
    if(photo||thumb)preview(image,photo?photo[1]+'/preview':'thumbs/'+thumb[1]);
  },true);
  async function preview(image,route){
    try {
      const r=await WeddingAPI.request('/api/admin/wall/'+route,{headers:{'X-Admin-Request':'1'}});
      if(!r.ok)throw Error();
      const blob=await r.blob();
      if(!loggedIn||!image.isConnected)return;
      const url=URL.createObjectURL(blob);
      const link=image.closest('a');
      if(link){
        link.href=url;
        const observer=new MutationObserver(()=>{
          if(!link.isConnected){observer.disconnect();URL.revokeObjectURL(url);}
        });
        observer.observe($('albumPhotos'),{childList:true});
      }else image.onload=image.onerror=()=>URL.revokeObjectURL(url);
      image.src=url;
    } catch {image.alt='預覽失敗，請重新整理';}
  }
  function card(item){
    const box=document.createElement('article'), label=document.createElement('label');
    const check=document.createElement('input');
    check.type='checkbox';check.value=item.id;check.onchange=update;
    label.append(check,' '+item.name);
    if(item.ready){
      const image=new Image();
      image.alt=item.name;
      preview(image,item.id+'/preview');
      label.prepend(image);
    } else label.append('（等待預覽）');
    box.append(label);
    if(!hidden()){
      const button=document.createElement('button');
      button.disabled=!item.ready&&!item.approved;
      button.textContent=item.approved?'僅撤下投影':'核准放映';
      button.onclick=()=>save('wall',{id:item.id,show:!item.approved});
      box.append(button);
    }
    return box;
  }
  async function load(){
    const ticket=++revision;
    grid.replaceChildren();update();
    $('wallNext').disabled=$('wallPrev').disabled=true;
    status.textContent='載入中…';
    try {
      const data=await api('wall?offset='+offset+'&hidden='+hidden());
      if(ticket!==revision||!panel.open||!loggedIn)return;
      if(offset&&offset>=data.total){
        offset=Math.max(0,Math.floor((data.total-1)/24)*24);
        return load();
      }
      grid.replaceChildren(...data.items.map(card));
      update();
      status.textContent=data.total?'第 '+(offset+1)+'–'+(offset+data.items.length)+' 張，共 '+data.total+' 張':'目前沒有照片';
      $('wallPrev').disabled=!offset;
      $('wallNext').disabled=offset+24>=data.total;
    } catch(e){if(ticket===revision)status.textContent=e.message;}
  }
  batch.onclick=async()=>{
    const ids=checked(),hide=!hidden(),ticket=revision;
    const note=hide?'會停止賓客瀏覽、下載及投影，原圖仍保留。':'賓客將可再次瀏覽與下載，照片牆需重新核准。';
    if(await confirmAction('確定'+(hide?'下架':'還原')+ids.length+' 張照片？'+note)
       &&ticket===revision&&loggedIn)await save('photos/visibility',{ids,hide});
  };
  all.onchange=()=>{grid.querySelectorAll('input').forEach(el=>el.checked=all.checked);update();};
  filter.onchange=()=>{offset=0;load();};
  panel.ontoggle=()=>{if(panel.open)filter.onchange();};
  $('wallReload').onclick=load;
  $('wallNext').onclick=()=>{offset+=24;load();};
  $('wallPrev').onclick=()=>{offset=Math.max(offset-24,0);load();};
})();
