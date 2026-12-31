let data={people:[],connections:[]}, graph, signature='', selected=null, page=0;
let busy=false, request, download, selfieURL, coupleURL;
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
  button.onclick=e=>selectGuest(person.id,e.currentTarget);
  return button;
}
function path(svg,x,y,u,v,weight){
  const line=document.createElementNS(svg.namespaceURI,'path');
  line.style.strokeWidth=Math.min(1.8,.65+Math.log2(weight)*.28);
  const bend=Math.min(26,Math.hypot(x-u,y-v)*.1);
  line.setAttribute('d','M'+x+' '+y+' Q'+((x+u)/2+bend)+' '+((y+v)/2-bend)+' '+u+' '+v);
  svg.append(line);
}
function drawFriends(){
  const guest=graph.byId.get(selected);
  if(!guest)return;
  const w=detail.clientWidth,h=detail.clientHeight;
  const mobile=w<660;
  const x=w/2,y=Math.max(150,Math.min(h-150,innerHeight/2-detail.getBoundingClientRect().top));
  const primary=$('primary');
  primary.style.left=x+'px'; primary.style.top=y+'px';
  $('rays').replaceChildren();$('friends').replaceChildren();
  const group=guest.neighbors.slice(page*3,page*3+3);
  group.forEach(({guest:other,count},i)=>{
    const spread=i-(group.length-1)/2;
    const u=mobile?w*(.5+.31*spread):w*.79;
    const v=mobile?y*.4:h*(.47+.27*spread);
    path($('rays'),x,y,u,v,count);
    const button=tile(other.person,'同框 '+count+' 張');
    button.style.left=u+'px'; button.style.top=v+'px';
    $('friends').append(button);
  });
  $('more').hidden=guest.neighbors.length<=3;
  $('more').textContent='更多合照夥伴 '+(page+1)+' / '+Math.ceil(guest.neighbors.length/3)+' →';
}
$('more').onclick=()=>{
  page=(page+1)%Math.ceil(graph.byId.get(selected).neighbors.length/3);
  drawFriends();
};
function zoomFrom(origin,image){
  if(!origin||reduced.matches)return;
  const target=image.getBoundingClientRect();
  const dx=origin.left+origin.width/2-target.left-target.width/2;
  const dy=origin.top+origin.height/2-target.top-target.height/2;
  image.animate([
    {transform:`translate(${dx}px,${dy}px) scale(${origin.width/target.width})`},
    {transform:'none'}
  ],{duration:300,easing:'cubic-bezier(.2,.75,.25,1)'});
}
function selectGuest(id,source){
  const guest=graph.byId.get(id);
  if(!guest)return;
  const origin=(source?.querySelector("img")||source)?.getBoundingClientRect();
  if(!history.state?.guestView)history.pushState({guestView:id},'',location.href);
  else if(history.state.guestView!==id)history.replaceState({guestView:id},'',location.href);
  pauseHelix();request?.abort();selected=id;page=0;
  list.hidden=true;
  $('listView').textContent='人物列表';
  $('listView').setAttribute('aria-expanded','false');
  stage.className='focused';helix.inert=true;
  if(source?.classList.contains('guest'))source.classList.add('focusOrigin');
  face($('portrait'),guest.person);
  $('memory').textContent='一起的回憶 · '+guest.person.count+' 張';
  detail.hidden=false;
  drawFriends();
  const portrait=$('portrait');
  if(origin){
    const center=portrait.parentElement.getBoundingClientRect();
    const bounds=stage.getBoundingClientRect();
    const scale=1.65;
    const dx=center.left+center.width/2-bounds.left-scale*(origin.left+origin.width/2-bounds.left);
    const dy=center.top+center.height/2-bounds.top-scale*(origin.top+origin.height/2-bounds.top);
    helix.style.transform=`translate(${dx}px,${dy}px) scale(${scale})`;
    zoomFrom(origin,portrait);
  }
  portrait.parentElement.focus({preventScroll:true});
}
function resize(){
  finishListMotion();
  if(!stage.clientWidth||!stage.clientHeight)return;
  resizeHelix();
  if(selected)drawFriends();
}
new ResizeObserver(resize).observe(stage);
function clearFocus(){
  selected=null;
  detail.hidden=true;
  $('friends').replaceChildren();
  delete $('portrait').dataset.id;
  $('portrait').removeAttribute('src');
}
function overview(showList=false){
  request?.abort();download?.abort();
  if(selfieURL) URL.revokeObjectURL(selfieURL);
  selfieURL=null;
  clearFocus();
  album.hidden=true;stage.hidden=false;
  delete $('albumFace').dataset.id;
  $('albumFace').removeAttribute('src');
  $('photos').replaceChildren();
  helix.querySelector('.focusOrigin')?.classList.remove('focusOrigin');
  helix.style.transform='';
  stage.className='';
  setListMode(showList);
  list.hidden=!showList;
  helix.inert=showList;
  pauseHelix();
  resize();
}
function setListMode(showList){
  stage.classList.toggle('listing',showList);
  $('listView').textContent=showList?'關閉列表':'人物列表';
  $('listView').setAttribute('aria-expanded',String(showList));
  const url=new URL(location.href);
  if(showList)url.searchParams.set('view','list');else url.searchParams.delete('view');
  history.replaceState(showList?{list:true}:null,'',url);
}

// Keep both layouts in the same stage while the live helix buttons move.
let listMotion=[],listVisited=false;
const listTiles=new Map();
function finishListMotion(){
  if(!listMotion.length)return;
  for(const animation of listMotion)animation.cancel();
  listMotion=[];
  stage.classList.remove('switching');
  const showing=stage.classList.contains('listing');
  list.hidden=!showing;
  list.inert=false;
  helix.inert=showing;
}
function toggleList(){
  const opening=!stage.classList.contains('listing');
  if(reduced.matches||!listTiles.size){
    overview(opening);
    return;
  }
  if(listMotion.length){
    setListMode(opening);
    for(const animation of listMotion)animation.reverse();
    return;
  }
  pauseHelix();
  stage.classList.add('switching');
  list.hidden=false;
  helix.inert=list.inert=true;
  const bounds=stage.getBoundingClientRect();
  const panel=list.getBoundingClientRect();
  // A short helix repeats guests. Move only the largest visible copy.
  const sources=new Map();
  for(const button of visible){
    const rect=button.getBoundingClientRect();
    if(rect.bottom<=bounds.top||rect.top>=bounds.bottom||rect.right<=bounds.left||rect.left>=bounds.right)continue;
    const id=button.dataset.person;
    if(!sources.has(id)||sources.get(id).width<rect.width)sources.set(id,{button,width:rect.width});
  }
  if(opening&&!listVisited&&sources.size){
    const [id]=[...sources].sort((a,b)=>b[1].width-a[1].width)[0];
    const tile=listTiles.get(id);
    if(tile)list.scrollTop=tile.offsetTop+(tile.offsetHeight-list.clientHeight)/2;
  }
  listVisited=true;
  const targets=new Map();
  for(const [id,{button}] of sources){
    const rect=listTiles.get(id)?.querySelector('img').getBoundingClientRect();
    if(rect&&rect.bottom>panel.top&&rect.top<panel.bottom)targets.set(button,rect);
  }
  setListMode(opening);
  // One shared duration lets a second click reverse every track in place.
  function play(element,frames){
    const animation=element.animate(frames,{duration:600,fill:'both'});
    if(!opening)animation.reverse();
    listMotion.push(animation);
    return animation;
  }
  const fade=[{opacity:1},{opacity:0,offset:.25},{opacity:0}];
  // After scrolling far away the two views may have no visible guests in common.
  const timeline=play(list,targets.size
    ? [{opacity:0},{opacity:0,offset:.68},{opacity:1}]
    : [{opacity:0,transform:'translateY(20px)',easing:'ease-out'},{opacity:1,transform:'none'}]);
  play(canvas,fade);
  play(document.querySelector('.mast'),fade);
  if(targets.size){
    for(const button of visible)if(!targets.has(button))play(button,fade);
  }else{
    play($('portraits'),[{opacity:1},{opacity:0,offset:.65},{opacity:0}]);
  }
  let index=0;
  for(const [button,rect] of targets){
    const x=rect.left+rect.width/2-bounds.left,y=rect.top+rect.height/2-bounds.top;
    const transform=`translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(${rect.width/button.offsetWidth})`;
    const start=.08+(index++%7)*.018;
    const from={transform:button.style.transform,filter:button.style.filter,opacity:1};
    const to={transform,filter:'brightness(1)',opacity:1};
    play(button,[from,{...from,offset:start,easing:'cubic-bezier(.22,.74,.24,1)'},
      {...to,offset:start+.6},{...to,opacity:0}]);
  }
  timeline.onfinish=finishListMotion;
}
async function refresh(){
  if(busy)return;
  busy=true;
  try{
    const result=await get('/api/face/people');
    const next=JSON.stringify(result);
    if(next!==signature){
      finishListMotion();
      data=result;signature=next;
      $('personTotal').textContent=data.people.length+' 位賓客';
      $('empty').hidden=!!data.people.length;
      $('empty').textContent='正在等待第一張照片';
      listTiles.clear();
      for(const person of data.people)listTiles.set(person.id,tile(person,person.count+' 張'));
      $('people').replaceChildren(...listTiles.values());
      graph=guestGraph(data.people,data.connections||[]);
      drawGuests(graph.guests);
      // The guest endpoint omits people hidden by an administrator.
      // Apply removals even while their album or portrait is open.
      if(selected && !graph.byId.has(selected)){
        if(viewer.open){
          viewer.close();
          preview.removeAttribute('src');
        }
        overview(new URLSearchParams(location.search).get('view')==='list');
      }else{
        if(selected){
          const {person,neighbors}=graph.byId.get(selected);
          page=Math.min(page,Math.max(0,Math.ceil(neighbors.length/3)-1));
          $('memory').textContent='一起的回憶 · '+person.count+' 張';
        }
        resize();
      }
    }
    $('queue').textContent='';
  }catch(e){$('queue').textContent='無法更新賓客名單，請重新整理。'+e.message;}
  finally{busy=false;}
}
function showAlbum(items,person,note){
  download?.abort();pauseHelix();
  stage.hidden=true;
  if(person)face($('albumFace'),person);
  else {
    delete $('albumFace').dataset.id;
    $('albumFace').src=selfieURL;
  }
  $('greeting').textContent=person?'我們的相遇':items.length?'在照片裡找到你了':'還沒找到你';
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
  clearFocus();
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
    link.download='our-connections.zip';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }catch(e){if(!controller.signal.aborted)$('resultNote').textContent=e.message;}
  finally{if(download===controller){button.disabled=false;button.textContent='⇩ 全部下載';}}
}
const peopleLink=document.querySelector('.gallery-nav a[href="people.html"]');
peopleLink.href='people-2.html';
peopleLink.textContent='我們的連結';
peopleLink.setAttribute('aria-current','page');
document.querySelector('.gallery-nav a[href="selfie.html"]').addEventListener('click',event=>{
  if(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
  event.preventDefault();
  $('finder').showModal();
});
$('dismiss').onclick=()=>$('finder').close();
const viewer=$('viewer'),preview=$('previewImage');
const photoLinks=()=>Array.from($('photos').querySelectorAll('.photo a:first-child'));
function showPreview(key,origin){
  const isPhoto=typeof key==='number';
  const links=isPhoto?photoLinks():[];
  const image=isPhoto?links[key]?.querySelector('img'):$(key);
  if(!image?.getClientRects().length)return;
  preview.getAnimations().forEach(animation=>animation.cancel());
  preview.src=image.src;
  preview.alt=image.alt;
  viewer.querySelector('nav').hidden=!isPhoto;
  if(isPhoto){
    $('photoPosition').textContent=(key+1)+' / '+links.length;
    $('downloadPhoto').href=links[key].nextElementSibling.href;
    $('prevPhoto').hidden=$('nextPhoto').hidden=links.length<2;
  }
  if(!viewer.open)viewer.showModal();
  zoomFrom(origin,preview);
}
function openPreview(key,image){
  history.pushState({...history.state,preview:key},'',location.href);
  showPreview(key,image.getBoundingClientRect());
}
document.querySelectorAll('.zoomFace').forEach(button=>{
  const image=button.querySelector('img');
  button.onclick=()=>openPreview(image.id,image);
});
$('photos').addEventListener('click',event=>{
  const link=event.target.closest('.photo a:first-child');
  if(!link||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  openPreview(photoLinks().indexOf(link),link.querySelector('img'));
});
function stepPhoto(delta){
  const index=history.state?.preview;
  if(typeof index!=='number')return;
  const count=photoLinks().length;
  const next=(index+delta+count)%count;
  history.replaceState({...history.state,preview:next},'',location.href);
  showPreview(next);
}
$('prevPhoto').onclick=()=>stepPhoto(-1);
$('nextPhoto').onclick=()=>stepPhoto(1);
viewer.onkeydown=event=>{
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
    event.preventDefault();
    stepPhoto(event.key==='ArrowLeft'?-1:1);
  }
};
viewer.oncancel=event=>{event.preventDefault();history.back();};
$('closeViewer').onclick=$('previewArea').onclick=()=>history.back();
function returnToHelix(){
  if(history.state?.guestView)history.back();
  else overview();
}
window.addEventListener('popstate',event=>{
  if(event.state?.preview!=null){
    showPreview(event.state.preview);
    return;
  }
  if(viewer.open){
    viewer.close();
    preview.removeAttribute('src');
    return;
  }
  const id=event.state?.guestView;
  if(id && graph?.byId.has(id))selectGuest(id);
  else overview(!!event.state?.list);
});
$('back').onclick=returnToHelix;
detail.addEventListener('click',event=>{
  if(!event.target.closest('button'))returnToHelix();
});
$('listView').onclick=toggleList;
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
  if(stage.classList.contains('listing')&&!stage.hidden)toggleList();
  else returnToHelix();
});
const couple=$('coupleImage');
couple.onload=()=>couple.hidden=false;
couple.onerror=()=>couple.hidden=true;
if(window.WEDDING_CONFIG?.COUPLE_PHOTO_URL)couple.src=window.WEDDING_CONFIG.COUPLE_PHOTO_URL;
$('couplePreview').onclick=()=>$('coupleFile').click();
$('coupleFile').onchange=e=>{
  const file=e.target.files[0];
  if(!file)return;
  if(coupleURL)URL.revokeObjectURL(coupleURL);
  couple.src=coupleURL=URL.createObjectURL(file);
};
overview(new URLSearchParams(location.search).get('view')==='list');
refresh();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
setInterval(()=>{if(!document.hidden)refresh();},8000);
startHelix();
