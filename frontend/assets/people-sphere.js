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

// Rotate around the vertical axis. Cache each guest's initial coordinates
// and update the same buttons and SVG edges throughout the gesture.
const sky=$('sky'), map=$('map'), pointers=new Map();
let angle=0,y=0,scale=1,vx=0,vy=0,frame=0,last=0,moved=false;
let orbit, width=1, height=1, pending=0;
function rotate(dx){
  angle=(angle+dx*2.8/(width*scale))%(2*Math.PI);
}
function paint(){
  if(!orbit)return;
  const limit=height*(scale-.65)/2;
  y=Math.max(-limit,Math.min(y,limit));
  map.style.transform='translate3d(0,'+y+'px,0) scale('+scale+')';
  const sin=Math.sin(angle),cos=Math.cos(angle);
  for(const s of orbit.stars){
    const depth=s.z*cos-s.u*sin;
    s.px=width*(.5+.46*(s.u*cos+s.z*sin));
    s.py=height*(.5+.39*s.v+.065*depth);
    s.button.style.transform='translate3d('+s.px+'px,'+s.py+'px,0) translate(-50%,-50%) scale('+(1+.28*depth)+')';
    s.button.style.opacity=.76+.24*depth;
    s.button.style.zIndex=Math.round(100+depth*100);
  }
  for(const {a,b,line} of orbit.edges)positionLine(line,a.px,a.py,b.px,b.py);
}
function schedulePaint(){
  if(!pending)pending=requestAnimationFrame(()=>{pending=0;paint();});
}
function stop(){
  cancelAnimationFrame(frame);
  vx=vy=0;
  pointers.clear();
}
function coast(now){
  const dt=Math.min(40,now-last);
  last=now;
  const decay=Math.exp(-dt/210);
  rotate(vx*210*(1-decay)); y+=vy*210*(1-decay);
  vx*=decay; vy*=decay;
  paint();
  if(!reduced.matches && Math.hypot(vx,vy)>.015) frame=requestAnimationFrame(coast);
}
function zoomBy(factor){
  scale=Math.min(4,Math.max(1,scale*factor));
  paint();
}
// The couple button sits above the sky. Handle both at their common parent.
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
    rotate(dx);y+=dy;schedulePaint();
  }
  pointers.set(e.pointerId,e);
  last=e.timeStamp;
};
window.addEventListener('pointerup',e=>{
  if(!pointers.delete(e.pointerId)||pointers.size)return;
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
  const prevY=y;
  rotate(-e.deltaX*unit);
  y-=e.deltaY*unit;
  paint();
  // Let the page scroll once the map reaches its vertical limit.
  if(e.deltaX || y!==prevY)e.preventDefault();
},{passive:false});
surface.onkeydown=e=>{
  if(sky.inert)return;
  const keys={ArrowRight:[-36,0],ArrowLeft:[36,0],ArrowUp:[0,36],ArrowDown:[0,-36]};
  if(keys[e.key]){
    e.preventDefault();
    rotate(keys[e.key][0]);y+=keys[e.key][1];paint();
  }
  if(['+','=','-'].includes(e.key)) zoomBy(e.key==='-'?.8:1.25);
};
function drawStars(graph){
  $('lines').replaceChildren();
  $('stars').replaceChildren();
  orbit=graph;
  width=sky.clientWidth;
  height=sky.clientHeight;
  for(const edge of graph.edges)edge.line=path($('lines'),0,0,0,0,edge.count);
  for(const [i,s] of graph.stars.entries()){
    const button=document.createElement('button');
    button.className='star';
    button.style.left=button.style.top='0';
    s.button=button;
    s.v=s.y/height*2-1;
    const radius=Math.sqrt(Math.max(0,1-s.v*s.v));
    s.u=radius*Math.sin((s.x/width-.5)*Math.PI);
    s.z=(i%2?-1:1)*Math.sqrt(Math.max(0,radius*radius-s.u*s.u));
    button.style.setProperty('--size',Math.min(width<600?7:11,2+Math.log2(s.person.count+1)*1.15)+'px');
    button.style.animationDelay=-(i%13)*.37+'s';
    button.setAttribute('aria-label','第 '+(i+1)+' 位賓客，'+s.person.count+' 張照片');
    button.onclick=()=>selectStar(s.person.id);
    $('stars').append(button);
  }
}
