function createRelay(panel){
  const friends=$('friends'),track=$('track'),trail=$('trail');
  const dust=$('orbitDust');
  const particles=Array.from({length:44},(_,i)=>{
    const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');
    dot.setAttribute('r',i%9===0?1.45:.55+(i%4)*.15);
    dust.append(dot);
    return dot;
  });
  let mobile,primaryY,nodes=[],points=[],slots,offset=0,spacing,cx,cy,ry;
  let frame=0,last=0,resume=0,speed=0,drag=null,moved=false;
  const wrap=(x,n)=>(x%n+n)%n;

  function clear(){
    cancelAnimationFrame(frame);
    drag=null;
    speed=last=0;
    nodes=[];
    friends.replaceChildren();
  }
  function show(star,previous,initial){
    clear();
    offset=initial;
    $('previousGuest').hidden=!previous;
    const group=star.neighbors.slice();
    // Start the previous guest on the left, even for a very large group.
    const index=group.findIndex(({star})=>star.person.id===previous);
    if(index>0)group.unshift(...group.splice(index,1));
    nodes=group.map(({star,count})=>{
      const button=document.createElement('button'),img=new Image();
      const returning=star.person.id===previous;
      button.classList.toggle('returning',returning);
      const label=(returning?'上一位 · ':'')+'同框 '+count+' 張';
      button.title=label;
      button.setAttribute('aria-label',label);
      img.alt=''; img.draggable=false;
      img.src=WeddingAPI.url(star.person.thumbnail);
      button.append(img);
      button.onclick=()=>selectStar(star.person.id,button);
      friends.append(button);
      return button;
    });
    layout();
    if(!reduced.matches)friends.animate([{opacity:0},{opacity:1}],{duration:420});
    resume=performance.now()+500;
    frame=requestAnimationFrame(tick);
  }
  function layout(){
    const w=panel.clientWidth,h=panel.clientHeight;
    if(!w||!h)return;
    mobile=w<660;
    const size=Math.round(Math.min(mobile?54:76,Math.max(44,Math.min(w*.135,h*.127))));
    cx=w/2;cy=h/2+19;
    const span=nodes.length<=1 ? .60 : nodes.length<=4 ? .73 : nodes.length<=10 ? .88 : 1;
    const rx=Math.min(w*.425*span,cx-size*.65-4);
    ry=mobile?Math.min(cx-size*.65-4,h*.39):h/2-29-size*.65;
    if(mobile)cy=h-ry-size*.65-18;
    const face=Math.min(mobile?116:180,w*.29,ry*.83);
    panel.style.setProperty('--face',face+'px');
    friends.style.setProperty('--face',size+'px');
    primaryY=mobile?(cy+10)/2:cy-36;
    $('primary').style.top=primaryY+'px';
    trail.style.display="none";
    track.style.display=nodes.length&&!mobile?'':'none';
    const half=$('halfTrack');
    half.style.display=nodes.length&&mobile?'':'none';

    if(mobile){
      half.setAttribute('d','M'+(cx-ry)+' '+cy+' a'+ry+' '+ry+' 0 0 0 '+2*ry+' 0');
      slots=Math.max(1,Math.min(nodes.length,Math.floor(Math.PI*ry/(size*1.32+5))));
      spacing=Math.PI*ry/slots;
      draw();
      return;
    }
    track.setAttribute('cx',cx);
    track.setAttribute('cy',cy);
    track.setAttribute('rx',rx);
    track.setAttribute('ry',ry);
    const degrees=-Math.min(12,Math.atan(ry*.42/rx)*180/Math.PI);
    track.setAttribute('transform','rotate('+degrees+' '+cx+' '+cy+')');
    // Sample equal arc lengths once so the ends of a wide ellipse don't bunch up.
    const length=track.getTotalLength();
    slots=Math.max(1,Math.min(nodes.length,Math.floor(length/(size*1.35+6))));
    spacing=length/(slots||1);
    const tilt=degrees*Math.PI/180,c=Math.cos(tilt),s=Math.sin(tilt);
    points=Array.from({length:512},(_,i)=>{
      const p=track.getPointAtLength(i*length/512),x=p.x-cx,y=p.y-cy;
      return [cx+x*c-y*s,cy+x*s+y*c,y/ry];
    });
    draw();
  }
  // Depth follows the orbit before screen tilt, so the left and right rims
  // stay at equal depth. Interpolate cached samples instead of measuring SVG per frame.
  function position(t){
    if(mobile){
      const angle=Math.PI*t;
      return [cx-ry*Math.cos(angle),cy+ry*Math.sin(angle),2*Math.sin(angle)-1];
    }
    const p=wrap(t,1)*points.length;
    const a=Math.floor(p),b=(a+1)%points.length,f=p-a;
    return points[a].map((v,k)=>v+(points[b][k]-v)*f);
  }
  function draw(){
    trail.style.display='none';
    particles.forEach((dot,i)=>{
      const t=wrap(i*.618034+offset/slots*(i%3+2)*.23,1);
      const [x,y,z]=position(t);
      const spread=3+(i%7)*1.8;
      dot.setAttribute('cx',x+Math.cos(i*13)*spread);
      dot.setAttribute('cy',y+Math.sin(i*17)*spread);
      dot.style.opacity=(.44+.27*z)*(mobile?Math.min(1,t*8,(1-t)*8):1);
    });
    nodes.forEach((button,i)=>{
      const pos=wrap(i+offset,nodes.length);
      const dense=nodes.length>slots;
      const solo=mobile&&nodes.length===1;
      // A lone satellite reverses gently at the ends of the mobile arc.
      const t=solo ? .5-.48*Math.cos(pos*Math.PI*2+.65):
        mobile?wrap(pos+.5,nodes.length):dense?wrap(pos+slots*.75,nodes.length):pos;
      const alpha=solo?1:mobile?Math.min(1,t*3,(slots-t)*3):dense?Math.min(1,t*1.7,(slots-t)*1.7):1;
      if(button.hidden!==(alpha<=0))button.hidden=alpha<=0;
      if(button.hidden)return;
      const [x,y,z]=position(t/slots+(mobile?0:dense ? .75 : .5));
      const scale=1/(1-.18*z);
      button.style.opacity=alpha;
      button.style.setProperty('--light',.91+.13*z);
      button.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) scale('+scale+')';
      if(button.classList.contains('returning')){
        trail.style.display='';
        trail.style.opacity=alpha;
        if(mobile){
          const side=x<cx?-1:1;
          trail.setAttribute('d','M'+cx+' '+primaryY+' Q'+(cx+side*ry*1.36)+' '+primaryY+' '+x+' '+y);
        }else positionLine(trail,cx,primaryY,x,y);
      }
    });
  }
  function tick(now){
    frame=requestAnimationFrame(tick);
    const dt=Math.min(40,now-last);
    last=now;
    if(drag||document.hidden||panel.parentElement.hidden||document.querySelector('dialog[open]'))return;
    if(Math.abs(speed)>.00004){
      offset+=speed*dt;
      speed*=Math.exp(-dt/230);
    }else if(now>resume&&!reduced.matches&&!friends.querySelector(':focus-visible')){
      const sparse=nodes.length<=4;
      offset+=dt*(sparse?slots/(mobile?24000:48000):.018/spacing);
    }else return;
    draw();
  }
  panel.onpointerdown=e=>{
    if(e.button!==0||drag||!nodes.length||e.target.closest('.close,.gold'))return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp};
    moved=false;speed=0;
  };
  panel.onpointermove=e=>{
    if(e.pointerId!==drag?.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!moved){
      if(Math.hypot(dx,dy)<6)return;
      moved=true;
      panel.setPointerCapture(e.pointerId);
      const box=panel.getBoundingClientRect();
      drag.horizontal=Math.abs(dx)>=Math.abs(dy);
      drag.sign=mobile?(drag.horizontal||drag.x-box.left<cx?1:-1):drag.horizontal?(drag.y-box.top<cy?1:-1):(drag.x-box.left<cx?-1:1);
    }
    const delta=(drag.horizontal?dx:dy)*drag.sign/spacing;
    let step=delta;
    if(mobile&&nodes.length===1){
      // Project the drag onto the arc even on the return leg of the orbit.
      const angle=wrap(offset*Math.PI*2+.65,Math.PI*2);
      const projected=Math.max(-1,Math.min(1,Math.cos(angle)-delta/.48));
      const next=Math.acos(projected);
      step=((angle>Math.PI?Math.PI*2-next:next)-angle)/(Math.PI*2);
    }
    offset+=step;
    speed=Math.max(-.018,Math.min(.018,step/Math.max(8,e.timeStamp-drag.time)));
    drag.x=e.clientX;drag.y=e.clientY;drag.time=e.timeStamp;
    draw();
  };
  panel.onpointerup=panel.onpointercancel=panel.onlostpointercapture=e=>{
    if(e.pointerId!==drag?.id)return;
    if(reduced.matches||e.type==='pointercancel'||e.timeStamp-drag.time>85)speed=0;
    drag=null;resume=performance.now()+idleDelay;
  };
  panel.addEventListener('click',e=>{
    if(moved&&e.detail&&!e.target.closest(".close,.gold")){e.stopPropagation();moved=false;}
  },true);
  panel.onkeydown=e=>{
    if(nodes.length<2||!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    const index=nodes.indexOf(document.activeElement);
    const next=wrap(index+(index<0?1:['ArrowLeft','ArrowUp'].includes(e.key)?-1:1),nodes.length);
    speed=0;offset=-next;draw();
    nodes[next].focus({preventScroll:true});
  };
  return {show,clear,layout,get offset(){return offset;}};
}
