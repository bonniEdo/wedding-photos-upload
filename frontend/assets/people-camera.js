// Keep the dust, stars, portraits and paths in the same projected sky coordinates.
// A camera move changes only translation and magnification, never the disk axes.
function createCamera(panel){
  const field=$('journey'),primary=$('primary'),friends=$('friends'),rays=$('rays'),more=$('companions');
  const resting=()=> 'scale('+scale+')';
  const motion={duration:800,easing:'cubic-bezier(.45,0,.18,1)'};
  let active=null,previous=null,anchor;
  function fly(to,animate,origin){
    const from=getComputedStyle(map).transform;
    for(const layer of [map,field]){
      layer.getAnimations().forEach(a=>a.cancel());
      layer.style.transform=to;
      const start=layer===field&&origin?origin:from;
      if(animate&&!reduced.matches)layer.animate([{transform:start},{transform:to}],motion);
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
  function bendHorizon(){
    if(!more.clientWidth)return;
    const center=more.scrollLeft+more.clientWidth/2;
    for(const button of more.children){
      const distance=(button.offsetLeft+button.offsetWidth/2-center);
      button.style.translate='0 '+Math.min(18,18*(distance/Math.max(145,more.clientWidth/2))**2)+'px';
    }
  }
  more.addEventListener('scroll',bendHorizon);
  more.addEventListener('wheel',e=>{
    if(Math.abs(e.deltaY)<=Math.abs(e.deltaX)||more.scrollWidth<=more.clientWidth)return;
    e.preventDefault();
    more.scrollLeft+=e.deltaY;
  },{passive:false});
  function layout(animate=false,source=null){
    if(!active||!width||!height)return;
    const {px,py,neighbors}=active;
    const mobile=width<660;
    const zoom=scale*(mobile?1.54:1.78);
    const ranked=[...neighbors].sort((a,b)=>b.count-a.count);
    const total=Math.min(ranked.length,mobile?3:6);
    const room=height-(ranked.length>total?100:0);
    const diameter=Math.min(mobile?104:148,room*.31,width*.28);
    const small=mobile?44:56;
    // Keep the selected star on its original side as the camera moves in.
    // Only constrain the framing enough to fit the album action and neighbors.
    const direction=anchor.x<.5?1:-1;
    const edge=Math.max(mobile?86:112,width*.21);
    const inset=Math.min(width*.36,Math.max(edge,width*Math.min(anchor.x,1-anchor.x)));
    const x=direction===1?inset:width-inset;
    const y=Math.min(room-diameter/2-90,Math.max(diameter/2+50,room*(.22+.44*anchor.y)));
    function slot(i){
      const outer=!mobile&&i>=3;
      const rows=outer?total-3:Math.min(total,3);
      const t=i%3-(rows-1)/2;
      const span=direction===1?width-x:x;
      const reach=mobile?span-46:span*(outer ? .86 : total>3 ? .50 : .68);
      const step=Math.min(144,(room-150)/(rows-1||1));
      return [x+direction*reach*(1-.08*Math.abs(t)),room*.5+t*step+(outer?12:0)];
    }
    const dx=x-width/2-(px-width/2)*zoom;
    const dy=y-height/2-(py-height/2)*zoom;
    const transform='translate('+dx+'px,'+dy+'px) scale('+zoom+')';
    // A partner may be displayed away from their original projected star.
    // Start the portrait at the tapped face while the map travels beneath it.
    let origin;
    if(source && panel.contains(source)){
      const face=source.getBoundingClientRect(),bounds=panel.getBoundingClientRect();
      const left=face.left+face.width/2-bounds.left-x;
      const top=face.top+face.height/2-bounds.top-y;
      origin='translate('+(dx+left)+'px,'+(dy+top)+'px) scale('+zoom+')';
    }
    panel.style.setProperty('--face',diameter+'px');
    field.style.setProperty('--inverse',1/zoom);
    friends.style.setProperty('--face',small+'px');
    primary.style.left=px+'px';primary.style.top=py+'px';
    friends.replaceChildren();rays.replaceChildren();more.replaceChildren();
    ranked.forEach((entry,i)=>{
      const button=partner(entry);
      if(i>=total){
        more.append(button);
        return;
      }
      const [sx,sy]=slot(i);
      const u=px+(sx-x)/zoom,v=py+(sy-y)/zoom;
      button.style.left=u+'px';button.style.top=v+'px';
      const caption=document.createElement('span');
      caption.textContent='同框 '+entry.count+' 張';
      button.append(caption);
      friends.append(button);
      path(rays,px,py,u,v,entry.count);
    });
    more.parentElement.hidden=!more.childElementCount;
    more.scrollLeft=0;
    bendHorizon();
    fly(transform,animate,origin);
    if(animate&&!reduced.matches){
      primary.getAnimations().forEach(a=>a.cancel());
      primary.animate([{opacity:.3,scale:'.48'},{opacity:1,scale:'1'}],motion);
      for(const layer of [friends,rays,more.parentElement]){
        layer.getAnimations().forEach(a=>a.cancel());
        layer.animate([{opacity:0,offset:0},{opacity:0,offset:.48},{opacity:1}],motion);
      }
    }
  }
  function show(star,lastId,source){
    const animate=active?.person.id!==star.person.id;
    if(animate){
      const rect=source && panel.contains(source) ? source.getBoundingClientRect() : star.button.getBoundingClientRect();
      const bounds=panel.getBoundingClientRect();
      anchor=rect.width ? {
        x:(rect.left+rect.width/2-bounds.left)/bounds.width,
        y:(rect.top+rect.height/2-bounds.top)/bounds.height
      } : {x:star.px/width,y:star.py/height};
    }
    active=star;previous=lastId;
    $('previousGuest').hidden=!previous;
    layout(animate,source);
  }
  return {clear,layout,show};
}
