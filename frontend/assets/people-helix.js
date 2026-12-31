const $=id=>document.getElementById(id);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const helix=$('helix'),canvas=helix.querySelector('canvas'),ctx=canvas.getContext('2d');
const pointers=new Map();
let layout,buttons=[],copies=[],visible=new Set(),zoom=1,travel=0,phase=.28;
let resumeAt=0,lastTick=0,moved=false,pending=0;
let wheelFrame=0,wheelRemaining=0;
const idleDelay=4000,idleRowMs=3200;

function drawGuests(guests){
  buttons=guests.map(({person},i)=>{
    const button=document.createElement('button');
    button.hidden=true;
    button.className='guest';
    button.dataset.person=person.id;
    button.setAttribute('aria-label','第 '+(i+1)+' 位賓客，'+person.count+' 張照片');
    button.onclick=e=>selectGuest(person.id,e.currentTarget);
    button.textContent=i+1;
    if(person.thumbnail){
      const img=document.createElement('img');
      img.alt='';img.draggable=false;img.loading='lazy';
      img.onerror=()=>img.remove();
      img.src=WeddingAPI.url(person.thumbnail);
      button.append(img);
    }
    return button;
  });
  copies=[];
  visible.clear();
  $('portraits').replaceChildren(...buttons);
}

// A short album may appear multiple times in the viewport. Reuse its
// extra buttons across turns without duplicating the underlying guests.
function portraitButton(slot){
  if(slot<buttons.length)return buttons[slot];
  if(!copies[slot]){
    const original=buttons[slot%buttons.length];
    const copy=original.cloneNode(true);
    copy.onclick=original.onclick;
    const img=copy.querySelector('img');
    if(img)img.onerror=()=>img.remove();
    $('portraits').append(copy);
    copies[slot]=copy;
  }
  return copies[slot];
}
function resizeHelix(){
  const w=helix.clientWidth,h=helix.clientHeight;
  if(!w||!h)return;
  layout=helixLayout(w,h,zoom);
  const ratio=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.round(w*ratio);
  canvas.height=Math.round(h*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  paint();
}

// Split each strand at the points where it passes through the screen plane.
// Draw the far arcs first, then rungs, then the near arcs at every crossing.
function drawStrands(front){
  const {extent,spacing}=layout;
  const start=Math.floor((phase-extent*twist)/Math.PI);
  for(let i=start;i*Math.PI<phase+extent*twist;i++){
    const side=(i%2?-1:1)*(front?1:-1);
    const row=(i*Math.PI-phase)/twist;
    const a=endpoint(layout,row,phase,side);
    const b=endpoint(layout,row+4,phase,side);
    const fill=ctx.createLinearGradient(a.x,a.y,b.x,b.y);
    const colors=side>0?['#c58a45','#fff1b9','#ecc27c']:['#bb7066','#ffdbbe','#ed9d8b'];
    fill.addColorStop(0,colors[0]);
    fill.addColorStop(.46,colors[1]);
    fill.addColorStop(1,colors[2]);
    ctx.beginPath();
    ctx.moveTo(a.x,a.y);
    for(let j=1;j<=48;j++){
      const p=endpoint(layout,row+j/12,phase,side);
      ctx.lineTo(p.x,p.y);
    }
    ctx.globalAlpha=front?1:.62;
    ctx.lineWidth=Math.max(3,spacing*(front ? .146 : .082));
    ctx.strokeStyle=fill;
    ctx.stroke();
    ctx.lineWidth=1;
    ctx.strokeStyle='#fff4d777';
    ctx.stroke();
  }
  ctx.globalAlpha=1;
}
function paint(){
  if(!layout)return;
  const {width,height,diameter}=layout;
  ctx.clearRect(0,0,width,height);
  if(!buttons.length)return;
  ctx.lineJoin='round';
  ctx.lineCap='round';
  drawStrands(false);
  const next=new Set();
  function place(slot,p){
    if(p.x<-diameter||p.y<-diameter||p.x>width+diameter||p.y>height+diameter)return;
    const button=portraitButton(slot);
    next.add(button);
    const size=portraitDiameter(layout,p);
    button.hidden=false;
    button.tabIndex=p.x<0||p.x>width||p.y<0||p.y>height?-1:0;
    button.style.transform='translate3d('+p.x+'px,'+p.y+'px,0) translate(-50%,-50%) scale('+size/64+')';
    button.style.zIndex=Math.round(100+90*p.z);
    button.style.filter='brightness('+(1+.18*p.z)+')';
  }
  for(const {row,first,second} of visibleRows(layout,buttons.length,travel)){
    const a=endpoint(layout,row,phase,1),b=endpoint(layout,row,phase,-1);
    ctx.beginPath();
    ctx.moveTo(a.x,a.y);
    ctx.lineTo(b.x,b.y);
    ctx.strokeStyle='#ffda98';
    ctx.lineWidth=Math.max(1.4,diameter*.043);
    ctx.stroke();
    place(first,a);
    if(buttons.length>1)place(second,b);
    else {
      // A single unpaired person still gets a complete rung.
      ctx.beginPath();
      ctx.arc(b.x,b.y,diameter*.12,0,Math.PI*2);
      ctx.fillStyle='#ffdfaf';
      ctx.fill();
    }
  }
  drawStrands(true);
  for(const button of visible)if(!next.has(button))button.hidden=true;
  visible=next;
}

function pauseHelix(){
  resumeAt=performance.now()+idleDelay;
  cancelAnimationFrame(wheelFrame);
  wheelRemaining=0;
  pointers.clear();
}
function idleTick(now){
  requestAnimationFrame(idleTick);
  if(now-lastTick<30)return;
  const dt=Math.min(now-lastTick,50);
  lastTick=now;
  if(!buttons.length||document.hidden||$('stage').hidden||helix.inert||reduced.matches||
     pointers.size||now<resumeAt||document.querySelector('dialog[open]')||
     helix.querySelector(':focus-visible'))return;
  moveAlongHelix(dt/idleRowMs);
  paint();
}
function startHelix(){
  resumeAt=0;
  requestAnimationFrame(idleTick);
}
function schedulePaint(){
  if(!pending)pending=requestAnimationFrame(()=>{pending=0;paint();});
}
function moveAlongHelix(steps){
  travel+=steps;
  // Keep rotation independent of the album seam.
  phase+=steps*twist*.42;
}
function advance(pixels){
  moveAlongHelix(pixels/layout.spacing);
  schedulePaint();
}
function zoomBy(factor){
  zoom=Math.max(.8,Math.min(1.8,zoom*factor));
  layout=helixLayout(layout.width,layout.height,zoom);
  schedulePaint();
}
// Blend consecutive wheel notches without adding inertia to touch drags.
function scrollByPixels(pixels){
  const distance=wheelRemaining+pixels;
  pauseHelix();
  if(reduced.matches)return advance(distance);
  wheelRemaining=distance;
  const start=performance.now();
  function tick(now){
    const t=Math.max(0,Math.min(1,(now-start)/180));
    const remaining=distance*(1-t)**3;
    advance(wheelRemaining-remaining);
    wheelRemaining=remaining;
    if(t<1)wheelFrame=requestAnimationFrame(tick);
  }
  wheelFrame=requestAnimationFrame(tick);
}
helix.onpointerdown=e=>{
  if(e.button!==0)return;
  if(!pointers.size){pauseHelix();moved=false;}
  else moved=true;
  e.target.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,e);
};
helix.onpointermove=e=>{
  const prev=pointers.get(e.pointerId);
  if(!prev)return;
  const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
  if(!moved&&Math.hypot(dx,dy)<4)return;
  moved=true;
  helix.setPointerCapture(e.pointerId);
  const other=[...pointers.values()].find(p=>p.pointerId!==e.pointerId);
  if(other){
    const dist=p=>Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY);
    zoomBy(dist(e)/Math.max(1,dist(prev)));
  }else advance(dx*cosTilt-dy*sinTilt);
  pointers.set(e.pointerId,e);
};
function release(e){
  if(e.type==='pointercancel'&&pointers.has(e.pointerId))moved=true;
  if(pointers.delete(e.pointerId)&&!pointers.size)pauseHelix();
}
window.addEventListener('pointerup',release);
window.addEventListener('pointercancel',release);
// Some mobile browsers suppress the first synthetic click after a fast
// swipe. Handle a stationary tap once and cancel its compatibility click.
helix.addEventListener('touchend',e=>{
  const guest=e.target.closest('.guest');
  if(!guest||moved||e.touches.length||!e.cancelable)return;
  e.preventDefault();
  guest.click();
},{passive:false});
helix.addEventListener('click',e=>{
  if(moved&&e.detail)e.stopPropagation();
},true);
helix.addEventListener('wheel',e=>{
  if(pointers.size)return;
  e.preventDefault();
  const unit=e.deltaMode===1?16:e.deltaMode===2?layout.height:1;
  if(e.ctrlKey||e.metaKey){
    pauseHelix();
    zoomBy(Math.exp(-e.deltaY*unit*.005));
  }else scrollByPixels((Math.abs(e.deltaY)>=Math.abs(e.deltaX)?-e.deltaY:e.deltaX)*unit*.52);
},{passive:false});
helix.onkeydown=e=>{
  const keys={ArrowRight:1,ArrowLeft:-1,ArrowUp:1,ArrowDown:-1};
  if(!keys[e.key]&&!['+','=','-'].includes(e.key))return;
  e.preventDefault();
  pauseHelix();
  if(keys[e.key])advance(keys[e.key]*layout.spacing);
  else zoomBy(e.key==='-'?.8:1.25);
};
