import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

function scene(){
  const events={},reduced={matches:false};
  const helix={
    addEventListener(type,fn){events[type]=fn;},
    querySelector(selector){return selector==='canvas'?{getContext:()=>({})}:null;}
  };
  const ctx=vm.createContext({
    document:{getElementById:()=>helix,querySelector:()=>null},
    window:{addEventListener(){}},matchMedia:()=>reduced,
    performance:{now:()=>100},requestAnimationFrame:()=>1,cancelAnimationFrame(){}
  });
  for(const name of ['helix-layout','people-helix']){
    vm.runInContext(readFileSync(new URL('../assets/'+name+'.js',import.meta.url),'utf8'),ctx);
  }
  vm.runInContext('layout=helixLayout(900,580,1); buttons=Array(128); paint=()=>{}',ctx);
  return {ctx,events,reduced,helix,state:()=>vm.runInContext('({phase,travel,zoom})',ctx)};
}

test('wheel advances and rotates together, reverse restores the pose',()=>{
  const {events,state,reduced}=scene();
  reduced.matches=true;
  const wheel=(deltaY,ctrlKey=false)=>events.wheel({deltaY,deltaX:0,ctrlKey,preventDefault(){}});
  const initial=state();
  wheel(-120);
  assert(state().phase>initial.phase&&state().travel>initial.travel);
  wheel(120);
  assert(Math.abs(state().phase-initial.phase)<1e-8);
  assert.equal(state().travel,0);
  wheel(-120,true);
  assert(state().zoom>1);
  assert.equal(state().travel,0);
});

test('a short album keeps moving across many loops in both directions',()=>{
  const {ctx,state}=scene();
  vm.runInContext('buttons=Array(3)',ctx);
  const start=state();
  for(const steps of [100,-200,100]){
    const before=state().travel;
    vm.runInContext('advance('+steps+'*layout.spacing)',ctx);
    assert(Math.abs(state().travel-before-steps)<1e-8);
  }
  assert(Math.abs(state().phase-start.phase)<1e-8);
});

test('a swipe does not select a guest and the next tap selects exactly once',()=>{
  const {events,ctx,helix}=scene();
  let clicks=0,cancelled=0;
  const guest={setPointerCapture(){},closest:()=>guest,click(){clicks++;}};
  const press={target:guest,pointerId:1,button:0,clientX:80,clientY:250};
  const end={target:guest,touches:[],cancelable:true,preventDefault(){cancelled++;}};
  helix.setPointerCapture=()=>{};
  helix.onpointerdown(press);
  helix.onpointermove({...press,clientY:50});
  ctx.release(press);
  events.touchend(end);
  assert.equal(clicks,0);
  helix.onpointerdown(press);
  ctx.release(press);
  events.touchend(end);
  assert.equal(clicks,1);
  assert.equal(cancelled,1);
});

test('idle scrolling resumes after 4 seconds and respects detail and reduced motion',()=>{
  const {ctx,state,reduced,helix}=scene();
  const start=state();
  ctx.pauseHelix();
  ctx.idleTick(4099);
  assert.deepEqual(state(),start);
  ctx.idleTick(4132);
  const resumed=state();
  assert(resumed.phase>start.phase);
  assert(resumed.travel>start.travel);
  helix.inert=true;
  ctx.idleTick(4170);
  assert.deepEqual(state(),resumed);
  helix.inert=false;
  reduced.matches=true;
  ctx.idleTick(4210);
  assert.deepEqual(state(),resumed);
});

test('idle motion carries the full album through the center toward the upper right',()=>{
  const {ctx}=scene();
  vm.runInContext('buttons=Array(85)',ctx);
  const sample=()=>vm.runInContext(`visibleRows(layout,buttons.length,travel).map(r=>{
    const a=endpoint(layout,r.row,phase,1),b=endpoint(layout,r.row,phase,-1);
    return {...r,x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  })`,ctx);
  const initial=sample().find(r=>r.row===0);
  const seen=new Set();
  for(let ms=40;ms<=140000;ms+=40){
    ctx.idleTick(ms);
    if(ms%3200)continue;
    const rows=sample();
    if(ms===3200){
      const moved=rows.find(r=>r.first===initial.first);
      assert(moved.x>initial.x&&moved.y<initial.y);
    }
    const middle=rows.find(r=>Math.abs(r.row)<.01);
    seen.add(middle.first);
    seen.add(middle.second);
  }
  assert.equal(seen.size,85);
});
