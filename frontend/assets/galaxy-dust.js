// Sample the photographed disk once, lifting its luminous pixels into a
// shallow volume. The lower strip (Earth) stays on the static CSS layer.
const dustCanvas=document.getElementById('dust');
const dustContext=dustCanvas.getContext('2d');
let dust,buffer,sourceURL;
const sourceDisk={x:.44,y:.35,side:-.11,rise:.19};
function prepareDust(w,h){
  const ratio=Math.min(1.5,Math.sqrt(790000/(w*h)));
  dustCanvas.width=Math.round(w*ratio);
  dustCanvas.height=Math.round(h*ratio);
  buffer=dustContext.createImageData(dustCanvas.width,dustCanvas.height);
  const mobile=matchMedia('(max-width:700px)').matches;
  sourceDisk.x=mobile ? .37 : .44;
  sourceDisk.y=mobile ? .31 : .35;
  const url=mobile?'assets/galaxy-mobile.png':'assets/galaxy.png';
  if(sourceURL===url)return;
  sourceURL=url;
  dust=null;
  const image=new Image();
  image.onload=()=>{
    if(sourceURL!==url)return;
    const tmp=document.createElement('canvas');
    const W=tmp.width=mobile?600:960,H=tmp.height=mobile?1066:540;
    const ctx=tmp.getContext('2d');
    ctx.drawImage(image,0,0,W,H);
    const pixels=ctx.getImageData(0,0,W,H).data;
    const points=[];
    let seed=42;
    function random(){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      return seed/4294967296;
    }
    for(let j=0;j<H*.865;j++)for(let i=0;i<W;i++){
      const k=(j*W+i)*4;
      const light=(pixels[k]+pixels[k+1]*2+pixels[k+2])/4;
      if(light<19)continue;
      const x=(i/W-(mobile ? .481 : .494))*(mobile?1.11:1.08);
      const y=(j/H-(mobile ? .463 : .47))*(mobile?1.36:1.57);
      // Invert the initial oblique projection to recover disk coordinates.
      const z=(sourceDisk.x*y-sourceDisk.y*x)/(sourceDisk.x*sourceDisk.rise-sourceDisk.y*sourceDisk.side);
      const u=(x-sourceDisk.side*z)/sourceDisk.x;
      const fade=Math.min(1,(1.15-Math.hypot(u,z))*4);
      if(fade<=0)continue;
      // Wind the elongated photographic dust lanes around the nucleus.
      const r=Math.hypot(u,z);
      const phi=Math.atan2(z,u)+3.8*r;
      points.push(r*Math.cos(phi),(random()+random()-1)*.035,r*Math.sin(phi),(light-14)*fade);
    }
    // A faint second pair of arms fills the space between bright clusters.
    for(let i=0;i<68000;i++){
      const r=Math.sqrt(random());
      const phi=(i%2)*Math.PI+3.8*r+1.45+(random()+random()-1)*1.65;
      points.push(r*Math.cos(phi),(random()+random()-1)*.04,r*Math.sin(phi),
        (14+random()**5*115)*Math.min(1,(1-r)*6));
    }
    dust=new Float32Array(points);
    paint();
  };
  image.src=url;
}
function drawDust(horizontal,vertical,foreshorten){
  if(!dust)return;
  const {width:w,height:h,data}=buffer;
  data.fill(0);
  // Reduce exposure as the disk compresses into a dense edge-on band.
  const exposure=Math.min(1,.09+2.8*foreshorten);
  const gain=exposure*Math.min(w*h,2*h*h,1.4*w*w)/210000;
  // Bilinear splats keep subpixel motion smooth without thousands of draw calls.
  for(let i=0;i<dust.length;i+=4){
    const u=dust[i],v=dust[i+1],z=dust[i+2];
    const x=(.5+horizontal[0]*u+horizontal[1]*v+horizontal[2]*z)*w;
    const y=(.5+vertical[0]*u+vertical[1]*v+vertical[2]*z)*h;
    if(x<0||y<0||x>=w-1||y>=h-1)continue;
    const dx=x-(x|0),dy=y-(y|0),k=4*((y|0)*w+(x|0))+3;
    const intensity=dust[i+3]*gain;
    data[k]+=intensity*(1-dx)*(1-dy);
    data[k+4]+=intensity*dx*(1-dy);
    data[k+w*4]+=intensity*(1-dx)*dy;
    data[k+w*4+4]+=intensity*dx*dy;
  }
  for(let k=3;k<data.length;k+=4){
    if(!data[k])continue;
    data[k-3]=172; data[k-2]=205; data[k-1]=255;
  }
  dustContext.putImageData(buffer,0,0);
}
