import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const layout=vm.runInNewContext(readFileSync(new URL('../assets/galaxy-layout.js',import.meta.url),'utf8')+'\nconstellation');
for(const n of [0,1,23,80,200]){
  for(const [w,h] of [[320,420],[1320,580],[120,100]]){
    const people=Array.from({length:n},(_,id)=>({id}));
    const {stars,edges,byId}=layout(people,[[0,1,5],[1,2,3],[0,2,1],[1,1,1],[0,300,1]],w,h);
    assert.equal(stars.length,n);
    assert.equal(edges.length,n>=3?2:0);
    assert.equal(new Set(stars.map(s=>[s.x,s.y].join(','))).size,n);
    for(const s of stars)assert(s.x>=0&&s.x<w&&s.y>=0&&s.y<h);
    if(n>=3){
      assert.equal(edges[1].count,3);
      assert.equal(byId.get(0).neighbors.length,2);
      assert.equal(byId.get(3).neighbors.length,0);
    }
  }
}
