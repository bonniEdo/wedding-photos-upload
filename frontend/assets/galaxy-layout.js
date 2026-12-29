/* Rotate a Fibonacci sphere, then resolve screen-space collisions. */
function galaxyLayout(width, height, count) {
  const cx=width/2, cy=height*.47;
  const unit=Math.min(width*.68,height*.82);
  const core=Math.min(width*.27,height*.27,202);
  const diameter=Math.min(115,unit*.22,unit*.95/Math.sqrt(Math.max(1,count)));
  const rx=cx-diameter*.55-10, ry=cy-diameter*.55-31;
  const points=Array.from({length:count},(_,i)=>{
    const y=(2*i+1)/count-1;
    const r=Math.sqrt(1-y*y);
    const angle=i*Math.PI*(3-Math.sqrt(5))+.39;
    return {x:r*Math.sin(angle),y,z:r*Math.cos(angle)};
  });
  const horizontal=width>height;
  const portrait=Math.min(width*.33,height*.225,168);
  const reach=core/2+portrait/2+Math.min(88,(horizontal?width:height)*.09);
  const gap=Math.min(12,diameter*.18);
  const sorted=[];

  function layout(nodes,yaw,pitch,zoom,focus,dt) {
    const keep=Math.exp(-dt/60);
    const sy=Math.sin(yaw), cosY=Math.cos(yaw);
    const sp=Math.sin(pitch), cosP=Math.cos(pitch);
    if(focus) {
      focus.x=cx-(horizontal?reach:0);
      focus.y=cy-(horizontal?0:reach);
      focus.r=portrait/2;
      focus.dx=focus.dy=0;
    }
    sorted.length=0;
    for(const node of nodes) {
      if(node===focus) continue;
      const v=points[node.index];
      const x=v.x*cosY+v.z*sy, z=v.z*cosY-v.x*sy;
      const y=v.y*cosP-z*sp;
      node.depth=(z*cosP+v.y*sp+1)/2;
      node.r=diameter*(.44+.56*node.depth**1.6)*Math.min(zoom,1.45)/2;
      // Ease the projection inward near the limb, where front and back meet.
      const spread=.83+.17*Math.abs(2*node.depth-1);
      node.ax=cx+x*rx*spread;
      node.ay=cy+y*ry*spread;
      node.x=node.ax+(node.dx||0)*keep;
      node.y=node.ay+(node.dy||0)*keep;
      sorted.push(node);
    }
    // Retain a short-lived offset between frames so portraits glide
    // past one another. Sweep in x to skip distant pairs on large albums.
    // Keep the selected face and its entire connecting thread unobstructed.
    const exclusion=focus ? Math.max(core,portrait)/2+7 : core/2+7;
    const maxSpan = diameter*1.45 + gap;
    for (let pass=0; pass<6; pass++) {
      let moved = false;
      for (const p of sorted) {
        const ox=focus ? clamp(p.x,focus.x,cx) : cx;
        const oy=focus ? clamp(p.y,focus.y,cy) : cy;
        const dx=p.x-ox, dy=p.y-oy, distance=Math.hypot(dx,dy);
        const limit=exclusion+p.r+gap;
        if (distance<limit) {
          const vx=distance ? dx/distance : Number(!horizontal);
          const vy=distance ? dy/distance : Number(horizontal);
          p.x=ox+vx*limit;
          p.y=oy+vy*limit;
        }
        p.x=clamp(p.x,p.r+2,width-p.r-2);
        p.y=clamp(p.y,p.r+2,height-49-p.r);
      }
      sorted.sort((a,b)=>a.x-b.x);
      const last=pass===5;
      for (let i=0;i<sorted.length;i++) {
        const a=sorted[i];
        for (let j=i+1;j<sorted.length;j++) {
          const b=sorted[j], dx=b.x-a.x, dy=b.y-a.y;
          if (dx>maxSpan) break;
          const limit=a.r+b.r+gap;
          if (Math.abs(dy)>=limit || dx*dx+dy*dy>=limit*limit) continue;
          const dist=Math.hypot(dx,dy);
          if (last) {
            // In a dense group fit the remaining gap without moving
            // centers again, so already checked pairs stay disjoint.
            const ratio=Math.min(1,dist*.96/(a.r+b.r));
            a.r*=ratio; b.r*=ratio;
          } else {
            const shift=(limit-dist)*.505;
            const sx=dist ? dx/dist*shift : shift, sy=dist ? dy/dist*shift : 0;
            a.x-=sx; a.y-=sy; b.x+=sx; b.y+=sy;
            moved=true;
          }
        }
      }
      if (!moved) break;
    }
    for (const p of sorted) {
      p.dx=p.x-p.ax;
      p.dy=p.y-p.ay;
    }
  }
  function clamp(x,min,max) { return Math.max(min,Math.min(x,max)); }
  return {core,layout};
}
