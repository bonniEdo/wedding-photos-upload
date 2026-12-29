import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source=readFileSync(new URL('../assets/helix-layout.js',import.meta.url),'utf8');
const {guestGraph,helixLayout,endpoint,visibleRows,portraitDiameter}=vm.runInNewContext(source+'\n;({guestGraph,helixLayout,endpoint,visibleRows,portraitDiameter})');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7);

test('portraits keep their depth-adjusted size near center and taper toward every edge',()=>{
  for(const [width,height] of [[390,710],[1440,820]]){
    const layout=helixLayout(width,height,1);
    for(const z of [-1,0,1]){
      const full=layout.diameter*(1+.26*z);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1]]){
        const size=t=>portraitDiameter(layout,{x:width*(.5+t*dx),y:height*(.5+t*dy),z});
        close(size(0),full);
        close(size(.2),full);
        assert(size(.2)>size(.35)&&size(.35)>size(.5));
        close(size(.5),full*.52);
        close(size(.55),size(.5));
      }
    }
  }
});

test('each rung is centered on the 57 degree axis, with opposite depths',()=>{
  for(const [w,h] of [[320,480],[390,710],[1440,820]]){
    const layout=helixLayout(w,h,1);
    for(const phase of [0,.45,Math.PI/2,Math.PI]){
      for(const row of [-5,-1,0,1,6]){
        const a=endpoint(layout,row,phase,1),b=endpoint(layout,row,phase,-1);
        close(a.z,-b.z);
        close((a.x+b.x-w)/2,row*layout.spacing*Math.cos(57*Math.PI/180));
        close((a.y+b.y-h)/2,-row*layout.spacing*Math.sin(57*Math.PI/180));
      }
    }
  }
});

test('the strands cross and swap depth every half turn',()=>{
  const layout=helixLayout(1280,720,1);
  const front=row=>endpoint(layout,row,0,1);
  const back=row=>endpoint(layout,row,0,-1);
  const length=row=>Math.hypot(front(row).x-back(row).x,front(row).y-back(row).y);
  assert(length(2)<length(0)*.2);
  assert(front(0).x>back(0).x);
  assert(front(4).x<back(4).x);
  close(front(2).z,1);
  close(front(6).z,-1);
});

test('every endpoint wraps in both directions without gaps or slot collisions',()=>{
  for(const layout of [helixLayout(390,720,.8),helixLayout(1440,820,1.8)]){
    assert.equal(visibleRows(layout,0,0).length,0);
    for(const count of [1,2,3,23,36,80,85,201]){
      const seen=new Set();
      for(let travel=-count;travel<=count;travel+=.5){
        const frame=new Set();
        let previous;
        for(const {row,first,second} of visibleRows(layout,count,travel)){
          for(const slot of [first,second]){
            assert(slot>=0&&slot<count+4*layout.extent+2);
            assert(!frame.has(slot));
            frame.add(slot);
            if(previous!==undefined)assert.equal(slot%count,(previous+1)%count);
            previous=slot;
            if(Math.abs(row)<=.5)seen.add(slot%count);
          }
        }
      }
      assert.equal(seen.size,count);
    }
  }
});

test('crossing an album boundary preserves fractional scroll and reverses smoothly',()=>{
  const layout=helixLayout(390,720,1);
  for(const count of [3,36,85]){
    for(const direction of [1,-1]){
      const seam=Math.floor(count/4)+direction*count;
      const at=t=>visibleRows(layout,count,t).find(r=>Math.abs(r.row)<.5);
      const before=at(seam-.01),after=at(seam+.01);
      assert.equal(before.first,after.first);
      assert.equal(after.first%count,0);
      close(after.row-before.row,.02);
    }
  }
});

test('rungs never create fictional shared-photo relationships',()=>{
  const people=Array.from({length:4},(_,id)=>({id}));
  const {byId}=guestGraph(people,[[0,1,5],[1,2,3],[0,2,1],[1,1,1],[0,300,1]]);
  assert.equal(byId.get(0).neighbors.length,2);
  assert.equal(byId.get(1).neighbors[0].guest,byId.get(0));
  assert.equal(byId.get(1).neighbors[0].count,5);
  assert.equal(byId.get(3).neighbors.length,0);
});
