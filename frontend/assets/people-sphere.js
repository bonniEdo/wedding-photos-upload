const $=id=>document.getElementById(id);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function path(svg,x,y,u,v,weight=1) {
  const line=document.createElementNS(svg.namespaceURI,'path');
  line.style.strokeWidth=Math.min(1.8,.65+Math.log2(weight)*.28);
  svg.append(line);
  positionLine(line,x,y,u,v);
  return line;
}
function positionLine(line,x,y,u,v){
  const bend=Math.min(26,Math.hypot(x-u,y-v)*.1);
  line.setAttribute('d','M'+x+' '+y+' Q'+((x+u)/2+bend)+' '+((y+v)/2-bend)+' '+u+' '+v);
}

// Guests and dust share a tilted disk, with portraits kept upright.
const sky=$('sky'), map=$('map'), pointers=new Map();
let scale=1,vx=0,vy=0,frame=0,last=0,moved=false;
let orbit, width=1, height=1, pending=0;
// Rotate about screen axes, so dragging sideways still works after a quarter turn.
const axes=[[1,0,0],[0,1,0],[0,0,1]];
function turn(a,b,radians){
  const sin=Math.sin(radians),cos=Math.cos(radians);
  for(let i=0;i<3;i++){
    const x=a[i],z=b[i];
    a[i]=x*cos+z*sin;
    b[i]=z*cos-x*sin;
  }
}
function rotate(dx,dy=0){
  turn(axes[0],axes[2],dx*2.8/(width*scale));
  turn(axes[1],axes[2],dy*2.8/(height*scale));
}
function project(axis,s){
  return axis[0]*s.u+axis[1]*s.v+axis[2]*s.z;
}

const idleDelay=1500;
let resumeAt=0,previousTick=0,nextPreview=0,previousGuest,loadingGuest;
const previews=new Map();
const fadeTime=450;
function portraitSize(){
  return Math.min(52,Math.max(36,width*.04));
}
const rayScale=1.6;
function portraitLimit(){
  return width<700 ? 4 : 6;
}
function bounds(s){
  return {x:(s.px-width/2)*scale,y:(s.py-height/2)*scale,
    // Reserve the full tip-to-tip diameter, including during fade-out.
    r:portraitSize()*(1+.28*s.depth)*rayScale/2+2};
}
let twinPortraits=false;
function clearance({x,y,r},others){
  const center=width<700?54:80;
  // Reserve the two-lobed silhouette without wasting space above and below.
  const ratio=window.innerWidth<=700 ? .66 : 1;
  const middle=twinPortraits
    ? Math.hypot(Math.max(0,Math.abs(x)-66*ratio),y)-71*ratio
    : Math.hypot(x,y)-center;
  let gap=Math.min(width/2-Math.abs(x),height/2-Math.abs(y),middle)-r;
  for(const other of others)gap=Math.min(gap,Math.hypot(x-other.x,y-other.y)-r-other.r);
  return gap;
}
function retire(s,now){
  s.button.classList.remove('previewing');
  previews.set(s,now+fadeTime);
  previousGuest=s.person.id;
}
// Keep fading portraits in the collision check. A fast swipe can close
// the gap faster than a CSS fade, so remove the obstructed image then.
function checkPreviews(now){
  const occupied=[];
  for(const [s,until] of previews){
    const box=bounds(s);
    const gap=clearance(box,occupied);
    if(now>=until || gap<3){
      s.button.classList.remove('previewing');
      if(gap<3)s.button.replaceChildren();
      previews.delete(s);
      continue;
    }
    if(until===Infinity && gap<(width<700?6:11))retire(s,now);
    s.button.style.setProperty('--preview-size',portraitSize()/scale+'px');
    occupied.push(box);
  }
}
function previewGuest(now){
  nextPreview=now+300;
  const occupied=Array.from(previews.keys(),bounds);
  const candidates=orbit.stars.filter(s=>s.person.thumbnail && !s.failed &&
    !previews.has(s) && clearance(bounds(s),occupied)>(width<700?9:16));
  const fresh=candidates.filter(s=>s.person.id!==previousGuest);
  const pool=fresh.length?fresh:candidates;
  if(!pool.length)return;
  if(previews.size>=portraitLimit()){
    if([...previews.values()].every(t=>t===Infinity)){
      retire(previews.keys().next().value,now);
      nextPreview=now+fadeTime;
    }
    return;
  }
  const front=pool.filter(s=>s.depth>0);
  const choices=front.length?front:pool;
  const s=pool.includes(loadingGuest)?loadingGuest:choices[Math.floor(Math.random()*choices.length)];
  const button=s.button;
  if(!button.firstChild){
    const img=document.createElement('img');
    img.alt='';img.draggable=false;
    img.onerror=()=>{s.failed=true;img.remove();};
    img.src=WeddingAPI.url(s.person.thumbnail);
    const rays=document.createElement('span');
    rays.className='portrait-rays';
    rays.setAttribute('aria-hidden','true');
    button.append(img,rays);
  }
  // Start each fade on a separate tick even if several downloads finish together.
  if(!button.firstChild.naturalWidth){loadingGuest=s;nextPreview=now+100;return;}
  loadingGuest=null;
  previews.set(s,Infinity);
  button.style.setProperty('--preview-size',portraitSize()/scale+'px');
  button.classList.add('previewing');
  nextPreview=now+(previews.size>=portraitLimit()?1200:500)+Math.random()*350;
}
function idleTick(now){
  requestAnimationFrame(idleTick);
  if(now-previousTick<30)return;
  const dt=Math.min(50,now-previousTick);
  previousTick=now;
  if(!orbit?.stars.length || document.hidden || surface.hidden || sky.inert ||
     pointers.size || now<resumeAt || reduced.matches || document.querySelector('dialog[open]'))return;
  turn(axes[0],axes[2],dt*2*Math.PI/120000);
  paint();
  if(now>=nextPreview)previewGuest(now);

}
function paint(){
  if(!orbit)return;
  if(!sky.inert)map.style.transform='scale('+scale+')';
  const horizontal=axes[0].map((x,i)=>disk.x*x+disk.side*axes[2][i]);
  const vertical=axes[0].map((x,i)=>disk.y*x+disk.rise*axes[2][i]+.25*axes[1][i]);
  drawDust(horizontal,vertical);
  for(const s of orbit.stars){
    const depth=s.depth=project(axes[2],s);
    s.px=width*(.5+project(horizontal,s));
    s.py=height*(.5+project(vertical,s));
    s.button.style.transform='translate3d('+s.px+'px,'+s.py+'px,0) translate(-50%,-50%) scale('+(1+.28*depth)+')';
    s.button.style.opacity=.76+.24*depth;
    s.button.style.zIndex=Math.round(100+depth*100);
  }
  if(previews.size)checkPreviews(performance.now());
}
function schedulePaint(){
  if(!pending)pending=requestAnimationFrame(()=>{pending=0;paint();});
}
function stop(){
  resumeAt=performance.now()+idleDelay;
  cancelAnimationFrame(frame);
  vx=vy=0;
  pointers.clear();
}
function coast(now){
  const dt=Math.min(40,now-last);
  last=now;
  const decay=Math.exp(-dt/210);
  rotate(vx*210*(1-decay),vy*210*(1-decay));
  vx*=decay; vy*=decay;
  paint();
  if(!reduced.matches && Math.hypot(vx,vy)>.015) frame=requestAnimationFrame(coast);
}
function zoomBy(factor){
  scale=Math.min(4,Math.max(1,scale*factor));
  paint();
}
// The couple portrait sits above the sky. Handle both at their common parent.
const surface=$('stage');
surface.onpointerdown=e=>{
  if(sky.inert)return;
  if(e.button!==0)return;
  if(!pointers.size){stop(); moved=false;}
  e.target.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,e);
  last=e.timeStamp;
};
surface.onpointermove=e=>{
  const prev=pointers.get(e.pointerId);
  if(!prev)return;
  const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
  if(!moved && Math.hypot(dx,dy)<4)return;
  moved=true;
  surface.setPointerCapture(e.pointerId);
  const other=[...pointers.values()].find(p=>p.pointerId!==e.pointerId);
  if(other){
    const dist=p=>Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY);
    zoomBy(dist(e)/Math.max(1,dist(prev)));
    vx=vy=0;
  }else{
    const dt=Math.max(8,e.timeStamp-last);
    vx=.5*(vx+dx/dt); vy=.5*(vy+dy/dt);
    rotate(dx,dy);schedulePaint();
  }
  pointers.set(e.pointerId,e);
  last=e.timeStamp;
};
window.addEventListener('pointerup',e=>{
  if(!pointers.delete(e.pointerId)||pointers.size)return;
  resumeAt=performance.now()+idleDelay;
  if(!reduced.matches && moved && e.timeStamp-last<80) {
    last=performance.now();
    frame=requestAnimationFrame(coast);
  }
});
window.addEventListener('pointercancel',stop);
surface.addEventListener('click',e=>{
  if(!sky.inert && moved && e.detail) e.stopPropagation();
},true);
surface.addEventListener('wheel',e=>{
  if(sky.inert || pointers.size)return;
  stop();
  if(e.ctrlKey || e.metaKey){
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY*.005));
    return;
  }
  const unit=e.deltaMode===1?16:e.deltaMode===2?sky.clientHeight:1;
  rotate(-e.deltaX*unit,-e.deltaY*unit);
  schedulePaint();
  e.preventDefault();
},{passive:false});
surface.onkeydown=e=>{
  if(sky.inert)return;
  const keys={ArrowRight:[-36,0],ArrowLeft:[36,0],ArrowUp:[0,36],ArrowDown:[0,-36]};
  if(keys[e.key] || ['+','=','-'].includes(e.key)){stop();}
  if(keys[e.key]){
    e.preventDefault();
    rotate(...keys[e.key]);paint();
  }
  if(['+','=','-'].includes(e.key)) zoomBy(e.key==='-'?.8:1.25);
};
function resizeSky(force=false){
  if(!force && width===sky.clientWidth && height===sky.clientHeight)return;
  width=sky.clientWidth;
  height=sky.clientHeight;
  prepareDust(width,height);
  for(const s of orbit.stars){
    s.button.style.setProperty('--size',Math.min(width<600?7:11,2+Math.log2(s.person.count+1)*1.15)+'px');
  }
}
function drawStars(graph){
  previews.clear();
  loadingGuest=null;
  nextPreview=0;
  $('stars').replaceChildren();
  orbit=graph;
  map.style.setProperty('--ray-scale',rayScale);
  for(const [i,s] of graph.stars.entries()){
    const button=document.createElement('button');
    button.className='star';
    button.style.left=button.style.top='0';
    s.button=button;
    const phase=i*Math.PI*(3-Math.sqrt(5));
    const radius=.48+.5*((i*.41421356+.3)%1);
    s.v=.16*Math.sin(i*4.1);
    s.u=radius*Math.cos(phase);
    s.z=radius*Math.sin(phase);
    button.style.animationDelay=-(i%13)*.37+'s';
    button.setAttribute('aria-label','第 '+(i+1)+' 位賓客，'+s.person.count+' 張照片');
    button.onclick=()=>selectStar(s.person.id);
    $('stars').append(button);
  }
  resizeSky(true);
}
