(() => {
  const panel=$('moderation'), grid=$('wallItems'), status=$('reviewStatus');
  let offset=0, revision=0;
  function card(item) {
    const box=document.createElement('article');
    const name=document.createElement('p');
    name.textContent=item.name;
    if(item.ready){
      const image=new Image();
      image.loading='lazy';
      image.src=WeddingAPI.url('/api/photos/'+item.id+'/image');
      image.alt=item.name;
      box.append(image);
    }
    const button=document.createElement('button');
    button.disabled=!item.ready&&!item.approved;
    button.textContent=item.approved?'已放映 · 撤下':item.ready?'核准放映':'等待分析';
    button.onclick=async()=>{
      button.disabled=true;
      try {
        await api('wall',{id:item.id,show:!item.approved});
        await load();
      } catch(e){status.textContent=e.message;button.disabled=false;}
    };
    box.append(name,button);
    return box;
  }
  async function load(){
    const ticket=++revision;
    try {
      const data=await api('wall?offset='+offset);
      if(ticket!==revision||!panel.open||!loggedIn)return;
      grid.replaceChildren(...data.items.map(card));
      status.textContent=data.total?'第 '+(offset+1)+'–'+(offset+data.items.length)+' 張，共 '+data.total+' 張':'尚未收到照片';
      $('wallPrev').disabled=!offset;
      $('wallNext').disabled=offset+24>=data.total;
    } catch(e){status.textContent=e.message;}
  }
  panel.ontoggle=()=>{if(panel.open){offset=0;load();}};
  $('wallReload').onclick=load;
  $('wallNext').onclick=()=>{offset+=24;load();};
  $('wallPrev').onclick=()=>{offset=Math.max(offset-24,0);load();};
})();
