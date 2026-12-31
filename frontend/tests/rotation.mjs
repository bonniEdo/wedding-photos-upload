import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const element={addEventListener(){},style:{},clientWidth:900,clientHeight:450};
const ctx=vm.createContext({
  disk:{x:.44,y:.35,side:-.11,rise:.19},drawDust(){},
  document:{getElementById:()=>element},window:element,matchMedia:()=>({matches:false})
});
vm.runInContext(readFileSync(new URL('../assets/people-sphere.js',import.meta.url),'utf8'),ctx);
const star={u:0,v:0,z:1,button:{style:{}}};
ctx.star=star;
vm.runInContext('width=900;height=450;orbit={stars:[star],edges:[]};paint()',ctx);
const initial=star.button.style.opacity;
for(const direction of [1,-1]){
  for(let i=0;i<5;i++){
    for(const position of [450+396*direction,549,450-396*direction,351]){
      ctx.rotate(direction*Math.PI/2*900/2.8);
      ctx.paint();
      assert.ok(Math.abs(star.px-position)<1e-6);
    }
    assert.ok(Math.abs(star.button.style.opacity-initial)<1e-6);
  }
  vm.runInContext('layout=helixLayout(900,580,1); buttons=Array(128); paint=()=>{}',ctx);
  return {ctx,events,reduced,helix,state:()=>vm.runInContext('({phase,travel,zoom})',ctx)};
}

// After pitching 90 degrees, the front point reaches the lower pole.
// A sideways drag should still turn the globe around the screen's Y axis.
ctx.rotate(0,Math.PI/2*450/2.8);
ctx.paint();
assert.ok(Math.abs(star.py-450*.75)<1e-6);
ctx.rotate(Math.PI/2*900/2.8);
ctx.paint();
assert.ok(Math.abs(star.py-450*.75)<1e-6);
ctx.rotate(-Math.PI/2*900/2.8,-Math.PI/2*450/2.8);
ctx.paint();
assert.ok(Math.abs(star.depth-1)<1e-6);

ctx.performance={now:()=>100};
ctx.cancelAnimationFrame=ctx.requestAnimationFrame=()=>{};
ctx.document.querySelector=()=>null;
vm.runInContext('nextPreview=10000;stop()',ctx);
ctx.idleTick(1599);
assert.ok(Math.abs(star.px-351)<1e-6);
ctx.idleTick(1632);
assert.ok(star.px>351);
const afterResume=star.px;
element.inert=true;
ctx.idleTick(1670);
assert.equal(star.px,afterResume);

// A fading guest still reserves space until the transition finishes.
ctx.guests=Array.from({length:8},(_,id)=>({
  person:{id,thumbnail:'thumb'},px:75+id*100,py:65,depth:.5,
  button:{firstChild:{naturalWidth:128},replaceChildren(){},style:{setProperty(){}},
    classList:{add(){},remove(){}}}
}));
const previews=vm.runInContext('orbit={stars:guests};previews',ctx);
for(let i=1;i<=6;i++){
  ctx.previewGuest(i*1000);
  assert.equal(previews.size,i);
}
ctx.previewGuest(8000);
ctx.checkPreviews(8300);
assert.equal(previews.size,6);
ctx.checkPreviews(8500);
assert.equal(previews.size,5);
ctx.previewGuest(8600);
assert.equal(previews.size,6);
const [first,second]=previews.keys();
// The photos clear each other but the longer horizontal rays would touch.
second.px=first.px+60;
ctx.checkPreviews(8700);
assert.equal(previews.has(second),false);

vm.runInContext('width=390',ctx);
assert.equal(ctx.portraitLimit(),4);
vm.runInContext('width=1366',ctx);
assert.equal(ctx.portraitLimit(),6);
