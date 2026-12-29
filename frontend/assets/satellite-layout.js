/* Geometry shared by the canvas tracks and the moving portrait buttons. */
function satelliteLayout(width, height, count) {
  const cx = width / 2, cy = height * .47;
  const core = Math.min(width * .27, height * .267, 202) * Math.min(1, Math.sqrt(36 / Math.max(count,1)));
  const unit = Math.min(width * .68, height * .82);
  const diameter = Math.min(127, unit * .24, unit * 1.15 / Math.sqrt(Math.max(1,count)),
    (width + height) * 4 / Math.max(count,1));
  const rx = cx - diameter * .55 - 7;
  const ry = cy - diameter * .48 - 22;
  const tracks = [
    {x:1, y:.96, slant:-.83, speed:1},
    {x:.93, y:1, slant:.82, speed:-.81},
    {x:.76, y:.86, slant:-.06, speed:.63}
  ];

  function point(track, angle) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const {x,y,slant} = track;
    return {x:cx + rx*x*cos, y:cy + ry*y*(slant*cos + Math.sqrt(1-slant*slant)*sin),
      depth:(sin+1)/2};
  }

  // Sample by arc length so the ends of a narrow ellipse don't bunch up.
  const steps = 512, turn = 2*Math.PI;
  tracks.forEach((track,j) => {
    const lengths = [0];
    let prev = point(track,0);
    for (let i=1; i<=steps; i++) {
      const p = point(track,turn*i/steps);
      lengths.push(lengths[i-1]+Math.hypot(p.x-prev.x,p.y-prev.y));
      prev = p;
    }
    track.count = Math.ceil((count-j)/3);
    track.spacing = lengths[steps]/Math.max(1,track.count);
    track.angles = [0];
    let i=1;
    for (let k=1; k<=steps; k++) {
      const arc = lengths[steps]*k/steps;
      while (lengths[i]<arc) i++;
      track.angles.push(turn*(i-1+(arc-lengths[i-1])/(lengths[i]-lengths[i-1]))/steps);
    }
  });

  const gap = Math.min(6,diameter*.14);
  const sorted = [];
  function layout(nodes, rotation, zoom, focus, dt) {
    const keep = Math.exp(-dt/65);
    sorted.length = 0;
    for (const node of nodes) {
      if (node === focus) continue;
      const track = tracks[node.index%3];
      const phase = (Math.floor(node.index/3)+.27)/track.count + rotation*track.speed/turn + node.index%3*.23;
      const f = (phase-Math.floor(phase))*steps, i = Math.floor(f);
      const p = point(track,track.angles[i]+(track.angles[i+1]-track.angles[i])*(f-i));
      node.depth = p.depth;
      node.r = Math.min(diameter*(.56+.44*p.depth**2)*zoom,track.spacing*.9,diameter*1.45)/2;
      node.x = p.x + (node.dx || 0)*keep;
      node.y = p.y + (node.dy || 0)*keep;
      node.anchor = p;
      sorted.push(node);
    }
    // Retain a short-lived offset between frames so passing satellites glide
    // past one another. Sweep in x to skip distant pairs on large albums.
    const exclusion = focus ? Math.min(width*.38,176)/2 + 33 : core/2+6;
    const maxSpan = diameter*1.45 + gap;
    for (let pass=0; pass<6; pass++) {
      let moved = false;
      for (const p of sorted) {
        const dx=p.x-cx, dy=p.y-cy, distance=Math.hypot(dx,dy);
        const limit=exclusion+p.r+gap;
        if (!distance) p.x=cx+limit;
        else if (distance<limit) {
          p.x=cx+dx*limit/distance;
          p.y=cy+dy*limit/distance;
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
            // At a crowded intersection fit the remaining gap without moving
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
      p.dx=p.x-p.anchor.x;
      p.dy=p.y-p.anchor.y;
    }
  }
  function clamp(x,min,max) { return Math.max(min,Math.min(x,max)); }
  return {point,tracks,core,layout};
}
