import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const create = runInNewContext(readFileSync(new URL('../assets/satellite-layout.js',import.meta.url),'utf8')+';satelliteLayout');
for (const [width,height] of [[286,480],[365,604],[1240,664]]) {
  for (const count of [1,6,21,80,200]) {
    const scene=create(width,height,count);
    const nodes=Array.from({length:count},(_,index)=>({index}));
    assert.equal(scene.tracks.reduce((sum,t)=>sum+t.count,0),count);
    let min=Infinity;
    for(let frame=0;frame<180;frame++) {
      const focus=frame>=160?nodes[0]:null;
      scene.layout(nodes,frame*.071,frame<90?1:1.7,focus,16);
      for(const a of nodes) {
        if(a===focus) continue;
        min=Math.min(min,2*a.r);
        assert(a.r>0 && a.x>=a.r && a.x+a.r<=width && a.y>=a.r && a.y+a.r<=height);
        const core=focus?Math.min(width*.38,176):scene.core;
        assert(Math.hypot(a.x-width/2,a.y-height*.47)>=core/2+a.r);
        for(let i=0;i<a.index;i++) {
          const b=nodes[i];
          if(b===focus) continue;
          const dx=a.x-b.x, dy=a.y-b.y;
          assert(dx*dx+dy*dy>=(a.r+b.r)**2-1e-6);
        }
      }
    }
    console.log(width,count,min.toFixed(1));
  }
}
