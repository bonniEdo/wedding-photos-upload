import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const element={addEventListener(){},style:{},clientWidth:900,clientHeight:450};
const ctx=vm.createContext({
  drawDust(){},
  document:{getElementById:()=>element},window:element,matchMedia:()=>({matches:false})
});
vm.runInContext(readFileSync(new URL('../assets/people-sphere.js',import.meta.url),'utf8'),ctx);
const star={u:0,v:0,z:1,button:{style:{}}};
ctx.star=star;
vm.runInContext('width=900;height=450;orbit={stars:[star],edges:[]};paint()',ctx);
const initial=[star.px,star.py,star.depth];
const quarter=Math.PI/2*900/2.8;
for(const direction of [1,-1]){
  for(let i=0;i<5;i++){
    for(let j=0;j<4;j++){
      ctx.rotate(direction*quarter);
      ctx.paint();
      assert.ok(star.px>0 && star.px<900 && star.py>0 && star.py<450);
    }
    assert.ok(Math.abs(star.px-initial[0])<1e-6);
    assert.ok(Math.abs(star.py-initial[1])<1e-6);
    assert.ok(Math.abs(star.depth-initial[2])<1e-6);
  }
}

// Seen edge-on, every point on the midplane follows the same diagonal.
ctx.rotate(0,900);
for(let i=0;i<8;i++){
  ctx.rotate(quarter/2);
  ctx.paint();
  assert.ok(Math.abs(star.py-225-(star.px-450)*Math.tan(.22))<1e-6);
}
// Looking straight down, the projected radius stays constant.
ctx.rotate(0,-900);
for(let i=0;i<8;i++){
  ctx.rotate(quarter/2);
  ctx.paint();
  assert.ok(Math.abs(Math.hypot(star.px-450,star.py-225)-202.5)<1e-6);
}
const startX=star.px;
ctx.performance={now:()=>100};
ctx.cancelAnimationFrame=ctx.requestAnimationFrame=()=>{};
ctx.document.querySelector=()=>null;
vm.runInContext('nextPreview=10000;stop()',ctx);
ctx.idleTick(4099);
assert.ok(Math.abs(star.px-startX)<1e-6);
ctx.idleTick(4132);
assert.ok(star.px>startX);
const afterResume=star.px;
element.inert=true;
ctx.idleTick(4170);
assert.equal(star.px,afterResume);

// A fading guest still reserves space until the transition finishes.
ctx.guests=Array.from({length:8},(_,id)=>({
  person:{id,thumbnail:'thumb'},px:75+id*100,py:65,depth:.5,
  button:{firstChild:{naturalWidth:128,remove(){}},style:{setProperty(){}},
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
second.px=first.px;
ctx.checkPreviews(8700);
assert.equal(previews.has(second),false);
