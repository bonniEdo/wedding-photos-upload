import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const create = runInNewContext(readFileSync(new URL('../assets/galaxy-layout.js',import.meta.url),'utf8')+';galaxyLayout');
for (const [width,height] of [[286,480],[365,604],[470,480],[552,540],[1240,664]]) {
  for (const count of [1,6,23,80,200]) {
    const scene=create(width,height,count);
    const nodes=Array.from({length:count},(_,index)=>({index}));

    let min=Infinity;
    for(let frame=0;frame<180;frame++) {
      const focus=frame>=160?nodes[0]:null;
      scene.layout(nodes,frame*.071,frame*.023,frame<90?1:1.7,focus,16);
      for(const a of nodes) {

        min=Math.min(min,2*a.r);
        assert(a.r>0 && a.x>=a.r && a.x+a.r<=width && a.y>=a.r && a.y+a.r<=height);
        const core=scene.core;
        assert(Math.hypot(a.x-width/2,a.y-height*.47)>=core/2+a.r);
        if(focus && a!==focus) {
          const dx=a.x-Math.min(width/2,Math.max(a.x,focus.x));
          const dy=a.y-Math.min(height*.47,Math.max(a.y,focus.y));
          assert(Math.hypot(dx,dy)>=a.r+6);
        }
        for(let i=0;i<a.index;i++) {
          const b=nodes[i];

          const dx=a.x-b.x, dy=a.y-b.y;
          assert(dx*dx+dy*dy>=(a.r+b.r)**2-1e-6);
        }
      }
    }
    console.log(width,count,min.toFixed(1));
  }
}
