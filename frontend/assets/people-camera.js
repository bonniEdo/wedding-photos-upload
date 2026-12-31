// Keep the dust, stars, portraits and paths in the same projected sky coordinates.
// A camera move changes only translation and magnification, never the disk axes.
function createCamera(panel){
  const field=$('journey'),primary=$('primary'),friends=$('friends'),rays=$('rays'),more=$('companions');
  const resting=()=> 'scale('+scale+')';
  const motion={duration:800,easing:'cubic-bezier(.45,0,.18,1)'};
  let active=null,previous=null;
  function fly(to,animate){
    const from=getComputedStyle(map).transform;
    for(const layer of [map,field]){
      layer.getAnimations().forEach(a=>a.cancel());
      layer.style.transform=to;
      if(animate&&!reduced.matches)layer.animate([{transform:from},{transform:to}],motion);
    }
  }
  function clear(){
    if(active)fly(resting(),!stage.hidden);
    active=null;
    friends.replaceChildren();
    more.replaceChildren();
    rays.replaceChildren();
  }
  function partner({star,count}){
    const button=document.createElement('button');
    const img=new Image();
    img.src=WeddingAPI.url(star.person.thumbnail);
    img.alt='';img.draggable=false;
    button.append(img);
    const label=(star.person.id===previous?'上一位 · ':'')+'同框 '+count+' 張';
    button.title=label;
    button.setAttribute('aria-label',label);
    button.classList.toggle('returning',star.person.id===previous);
    button.onclick=()=>selectStar(star.person.id,button);
    return button;
  }
  function layout(animate=false){
    if(!active||!width||!height)return;
    const {px,py,neighbors}=active;
    const mobile=width<660;
    const preferredZoom=scale*(mobile?1.54:1.78);
    const diameter=Math.min(mobile?104:148,height*.28,width*.28);
    const small=mobile?44:56;
    // Leave the larger side open toward the rest of the constellation.
    const side=px<width/2?-1:1;
    const offset=side*Math.max(0,Math.min(width*.18,width/2-93));
    const y=Math.max(54+diameter/2,height*.41-12);
    const r=small/2+6;
    let best;
    // Frame as many actual neighbors as possible without moving their stars.
    for(const zoom of [preferredZoom,scale*1.28,scale*2.1]){
      for(const x of [width/2+offset,width/2-offset]){
        const placed=[];
        for(const entry of neighbors){
          const u=(entry.star.px-px)*zoom,v=(entry.star.py-py)*zoom;
          const sx=x+u,sy=y+v;
          if(sx<r||sx>width-r||sy<48+r||sy>height-(neighbors.length>1?68:0)-r||
             Math.hypot(u,v)<diameter/2+r+5||
             (Math.abs(u)<(mobile?74:92)+r&&v>diameter/2-r&&v<diameter/2+84+r)||
             placed.some(p=>Math.hypot(u-p.u,v-p.v)<2*r))continue;
          placed.push({entry,u,v});
        }
        if(!best||placed.length>best.placed.length)best={x,zoom,placed};
      }
    }
    const {x,zoom,placed}=best;
    const visible=new Set(placed.map(p=>p.entry));
    const dx=x-width/2-(px-width/2)*zoom;
    const dy=y-height/2-(py-height/2)*zoom;
    const transform='translate('+dx+'px,'+dy+'px) scale('+zoom+')';
    panel.style.setProperty('--face',diameter+'px');
    field.style.setProperty('--inverse',1/zoom);
    friends.style.setProperty('--face',small+'px');
    primary.style.left=px+'px';primary.style.top=py+'px';
    friends.replaceChildren();rays.replaceChildren();more.replaceChildren();
    for(const entry of neighbors){
      const {star,count}=entry;
      const button=partner(entry);
      if(!visible.has(entry)){
        more.append(button);
        continue;
      }
      button.style.left=star.px+'px';button.style.top=star.py+'px';
      friends.append(button);
      path(rays,px,py,star.px,star.py,count);
    }
    more.parentElement.hidden=!more.childElementCount;
    more.scrollLeft=0;
    fly(transform,animate);
    if(animate&&!reduced.matches){
      primary.getAnimations().forEach(a=>a.cancel());
      primary.animate([{opacity:.3,scale:'.48'},{opacity:1,scale:'1'}],motion);
      for(const layer of [friends,rays,more.parentElement]){
        layer.getAnimations().forEach(a=>a.cancel());
        layer.animate([{opacity:0,offset:0},{opacity:0,offset:.48},{opacity:1}],motion);
      }
    }
  }
  function show(star,lastId){
    const animate=active?.person.id!==star.person.id;
    active=star;previous=lastId;
    $('previousGuest').hidden=!previous;
    layout(animate);
  }
  return {clear,layout,show};
}
