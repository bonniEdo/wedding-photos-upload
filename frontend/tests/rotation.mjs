import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const element={addEventListener(){},style:{},clientWidth:900,clientHeight:450};
const ctx=vm.createContext({
  document:{getElementById:()=>element},window:element,matchMedia:()=>({matches:false})
});
vm.runInContext(readFileSync(new URL('../assets/people-sphere.js',import.meta.url),'utf8'),ctx);
const star={u:0,v:0,z:1,button:{style:{}}};
ctx.star=star;
vm.runInContext('width=900;height=450;orbit={stars:[star],edges:[]};paint()',ctx);
const initial=star.button.style.opacity;
for(const direction of [1,-1]){
  for(let i=0;i<5;i++){
    for(const position of [450+414*direction,450,450-414*direction,450]){
      ctx.rotate(direction*Math.PI/2*900/2.8);
      ctx.paint();
      assert.ok(Math.abs(star.px-position)<1e-6);
    }
    assert.ok(Math.abs(star.button.style.opacity-initial)<1e-6);
  }
}
