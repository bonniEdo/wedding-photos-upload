let data={people:[],connections:[]}, graph, signature='', selected=null;
let busy=false, request, download, selfieURL;
const stage=$('stage'), detail=$('detail'), album=$('results'), list=$('listPanel');
function reveal(element){
  element.hidden=false;
  if(!reduced.matches) element.animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],
    {duration:350,easing:'ease-out'});
}
async function get(url,signal){
  const response=await WeddingAPI.request(url,{cache:'no-store',signal});
  const result=await response.json();
  if(!response.ok) throw new Error(result.detail||result.message||'無法讀取照片');
  return result;
}
function face(img,person){
  img.onerror=null;
  img.src=WeddingAPI.url(person.thumbnail);
  const full=new Image();
  full.onload=()=>{if(img.dataset.id===person.id && full.naturalWidth>160)img.src=full.src;};
  img.dataset.id=person.id;
  full.src=WeddingAPI.url('/api/face/people/'+encodeURIComponent(person.id)+'/portrait');
}
function tile(person,label){
  const button=document.createElement('button'),img=document.createElement('img');
  img.src=WeddingAPI.url(person.thumbnail);img.alt='';img.loading='lazy';
  button.append(img,document.createTextNode(label));
  button.onclick=()=>selectStar(person.id);
  return button;
}
const camera=createCamera(detail);
const visits=[];
$('previousGuest').onclick=()=>{
  const previous=visits.pop();
  if(previous)selectStar(previous);
};
function selectStar(id,source=null){
  const star=graph.byId.get(id);
  if(!star)return;
  if(!history.state?.starView)history.pushState({starView:id},'',location.href);
  else if(history.state.starView!==id)history.replaceState({starView:id},'',location.href);
  const switching=selected && selected!==id;
  if(switching && source)visits.push(selected);
  stop();request?.abort();selected=id;
  list.hidden=true;
  syncNavigation();
  stage.className='focused';sky.inert=true;
  face($('portrait'),star.person);
  $('memory').textContent='一起的回憶 · '+star.person.count+' 張';
  detail.hidden=false;
  if(width!==sky.clientWidth||height!==sky.clientHeight){
    resizeSky();
    paint();
  }
  camera.show(star,visits.at(-1),source);
  $('openAlbum').focus({preventScroll:true});
}
let renderedData;
function resize(){
  if(!stage.clientWidth||!stage.clientHeight)return;
  // Reuse the live portrait nodes when returning from a detail or album.
  const changed=renderedData!==data;
  if(changed){
    graph=constellation(data.people,data.connections||[],stage.clientWidth,stage.clientHeight);
    drawStars(graph);
    renderedData=data;
  }
  if(selected && !graph.byId.has(selected)) overview();
  const resized=width!==sky.clientWidth||height!==sky.clientHeight;
  resizeSky();
  paint();
  if(selected&&!changed&&resized)camera.layout();
}
new ResizeObserver(resize).observe(stage);
function overview(showList=false){
  request?.abort();download?.abort();
  if(selfieURL) URL.revokeObjectURL(selfieURL);
  selfieURL=null;
  camera.clear();visits.length=0;
  selected=null;detail.hidden=true;album.hidden=true;stage.hidden=false;
  $('albumFace').removeAttribute('src');$('photos').replaceChildren();
  stage.className=showList?'listing':'';
  sky.inert=showList;
  list.hidden=!showList;
  syncNavigation();
  if(showList)reveal(list);
  else {
    stop();
    resumeAt=0;
  }
  const url=new URL(location.href);
  if(showList)url.searchParams.set('view','list');else url.searchParams.delete('view');
  history.replaceState(showList?{list:true}:null,'',url);
  resize();
}
async function refresh(){
  if(busy||!album.hidden)return;
  busy=true;
  try{
    const result=await get('/api/face/people');
    const next=JSON.stringify(result);
    if(next!==signature && album.hidden){
      data=result;signature=next;
      $('personTotal').textContent=data.people.length+' 位賓客';
      $('empty').hidden=!!data.people.length;
      $('empty').textContent='星空正等待第一張照片';
      $('people').replaceChildren(...data.people.map(p=>tile(p,p.count+' 張')));
      resize();
      if(selected){
        for(let i=visits.length-1;i>=0;i--)if(!graph.byId.has(visits[i]))visits.splice(i,1);
        selectStar(selected);
      }
    }
    $('queue').textContent='';
  }catch(e){$('queue').textContent='無法更新星空，請重新整理。'+e.message;}
  finally{busy=false;}
}
function showAlbum(items,person,note){
  download?.abort();stop();
  stage.hidden=true;
  if(person)face($('albumFace'),person);
  else {
    delete $('albumFace').dataset.id;
    $('albumFace').src=selfieURL;
  }
  $('greeting').textContent=person?'我們的相遇':items.length?'在星空裡，找到你了':'還沒找到你';
  renderPhotos(items,'一起的回憶 · '+items.length+' 張',note);
  const zip=$('zip');
  zip.disabled=!items.length;zip.textContent='⇩ 全部下載';
  zip.onclick=()=>saveAll(items);
  reveal(album);
  $('back').focus({preventScroll:true});
}
$('openAlbum').onclick=async()=>{
  const person=graph.byId.get(selected).person;
  request?.abort();
  const controller=request=new AbortController();
  try{
    const result=await get('/api/face/people/'+encodeURIComponent(person.id)+'/photos',controller.signal);
    if(!controller.signal.aborted)showAlbum(result.photos,person,'自動分類可能有誤，請確認照片中的人物。');
  }catch(e){if(!controller.signal.aborted)$('memory').textContent=e.message;}
};
window.showSelfieAlbum=(items,file,note)=>{
  request?.abort();
  $('finder').close();
  if(selfieURL)URL.revokeObjectURL(selfieURL);
  selfieURL=URL.createObjectURL(file);
  showAlbum(items,null,'依相似度排序，請確認是否為本人。'+note);
};
async function saveAll(items){
  const button=$('zip'), controller=download=new AbortController();
  const chunks=[];
  button.disabled=true;
  try{
    const archive=new fflate.Zip((error,chunk)=>{
      if(error)throw error;
      chunks.push(chunk);
    });
    let total=0;
    for(const [i,item] of items.entries()){
      button.textContent='下載中 '+(i+1)+' / '+items.length;
      const response=await WeddingAPI.request('/api/photos/'+encodeURIComponent(item.id)+'/original',{signal:controller.signal});
      if(!response.ok)throw new Error('部分原圖尚未備妥，請稍後再試或逐張下載。');
      const ext=item.name?.match(/\.(jpe?g|png|webp|heic|heif|avif)$/i)?.[0]||'.jpg';
      const entry=new fflate.ZipPassThrough('wedding-'+(i+1)+ext);
      archive.add(entry);
      const reader=response.body.getReader();
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        total+=value.length;
        if(total>512*1024*1024){
          await reader.cancel();
          throw new Error('相簿超過 512 MB，請逐張下載。');
        }
        entry.push(value);
      }
      entry.push(new Uint8Array(),true);
    }
    archive.end();
    if(controller.signal.aborted)return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob(chunks,{type:'application/zip'}));
    link.download='our-universe.zip';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }catch(e){if(!controller.signal.aborted)$('resultNote').textContent=e.message;}
  finally{if(download===controller){button.disabled=false;button.textContent='⇩ 全部下載';}}
}
document.querySelector('.gallery-nav a[href="selfie.html"]').addEventListener('click',event=>{
  if(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
  event.preventDefault();
  $('finder').showModal();
});
$('dismiss').onclick=()=>$('finder').close();
function returnToSky(){
  if(history.state?.starView)history.back();
  else overview();
}
window.addEventListener('popstate',event=>{
  const id=event.state?.starView;
  if(id && graph?.byId.has(id))selectStar(id);
  else overview();
});
$('back').onclick=returnToSky;
// Only a short tap on the backdrop dismisses the focused guest.
let backdropTap;
detail.addEventListener('pointerdown',e=>{
  backdropTap=e.target===detail && e.isPrimary && e.button===0 ? e : null;
});
detail.addEventListener('pointermove',e=>{
  if(backdropTap && Math.hypot(e.clientX-backdropTap.clientX,e.clientY-backdropTap.clientY)>8)backdropTap=null;
});
detail.addEventListener('pointercancel',()=>backdropTap=null);
detail.addEventListener('click',e=>{
  if(e.target===detail && backdropTap && e.timeStamp-backdropTap.timeStamp<550)returnToSky();
  backdropTap=null;
});
const bottomBar=matchMedia('(max-width:800px)');
const galaxyLink=document.querySelector('.gallery-nav [href="people.html"]');
const listLink=document.querySelector('.gallery-nav [href="people.html?view=list"]');
function syncNavigation(){
  const current=bottomBar.matches&&!list.hidden?listLink:galaxyLink;
  for(const link of [galaxyLink,listLink]){
    if(link===current)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  $('listView').textContent=list.hidden?'⠿ 人物列表':'✦ 返回星空';
}
bottomBar.addEventListener('change',syncNavigation);
for(const link of [galaxyLink,listLink]){
  link.onclick=e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    e.preventDefault();
    overview(link===listLink);
  };
}
document.querySelector('.guests').onclick=()=>overview(true);
$('listView').onclick=()=>overview(list.hidden);
sky.addEventListener('pointerdown',()=>sky.classList.add('pointer-focus'));
sky.addEventListener('blur',()=>sky.classList.remove('pointer-focus'));
sky.addEventListener('keydown',()=>sky.classList.remove('pointer-focus'));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.querySelector('dialog[open]'))returnToSky();
});
const mobileHeader=matchMedia('(max-width:700px)');
function positionTwins(){
  const twins=$('twins');
  if(mobileHeader.matches)document.querySelector('.mast h1').after(twins);
  else sky.after(twins);
}
mobileHeader.addEventListener('change',positionTwins);
positionTwins();

async function loadTwins(){
  const {images,shared}=await get('/api/photos/twins').catch(()=>({}));
  twinPortraits=Boolean(shared||images?.some(Boolean));
  if(shared){
    const photo=$('joinedPhoto');
    photo.onload=()=>photo.hidden=false;
    photo.src=shared;
  }else if(images?.some(Boolean)){
    document.querySelectorAll('#twins i img').forEach((img,i)=>{
      if(!images[i])return;
      img.onload=()=>img.hidden=false;
      img.src=images[i];
    });
  }else if(window.WEDDING_CONFIG?.COUPLE_PHOTO_URL){
    const couple=$('coupleImage');
    couple.onload=()=>couple.hidden=false;
    couple.src=window.WEDDING_CONFIG.COUPLE_PHOTO_URL;
  }
}
loadTwins();
overview(new URLSearchParams(location.search).get('view')==='list');
refresh();
setInterval(()=>{if(!document.hidden)refresh();},8000);
resumeAt=0;
requestAnimationFrame(idleTick);
