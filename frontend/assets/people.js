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
  button.onclick=()=>selectStar(person.id);
  return button;
}
function drawFriends(){
  const star=graph.byId.get(selected);
  if(!star)return;
  const w=detail.clientWidth,h=detail.clientHeight;
  const mobile=w<660;
  const x=w*(mobile?.5:.59),y=h*(mobile?.25:.38);
  const primary=$('primary');
  primary.style.left=x+'px'; primary.style.top=y+'px';
  $('rays').replaceChildren();$('friends').replaceChildren();
  const group=star.neighbors.slice(page*3,page*3+3);
  group.forEach(({star:other,count},i)=>{
    const spread=i-(group.length-1)/2;
    const u=mobile?w*(.5+.31*spread):w*.83;
    const v=mobile?h*.76:h*(.43+.29*spread);
    path($('rays'),x,y,u,v,count);
    const button=tile(other.person,'同框 '+count+' 張');
    button.style.left=u+'px'; button.style.top=v+'px';
    $('friends').append(button);
  });
  $('more').hidden=star.neighbors.length<=3;
  $('more').textContent='更多合照夥伴 '+(page+1)+' / '+Math.ceil(star.neighbors.length/3)+' →';
}
$('more').onclick=()=>{
  page=(page+1)%Math.ceil(graph.byId.get(selected).neighbors.length/3);
  drawFriends();
};
function selectStar(id){
  const star=graph.byId.get(id);
  if(!star)return;
  if(!history.state?.starView)history.pushState({starView:id},'',location.href);
  else if(history.state.starView!==id)history.replaceState({starView:id},'',location.href);
  stop();request?.abort();selected=id;page=0;
  list.hidden=true;
  $('listView').textContent='⠿ 人物列表';
  stage.className='focused';sky.inert=true;
  face($('portrait'),star.person);
  $('memory').textContent='一起的回憶 · '+star.person.count+' 張';
  reveal(detail);
  drawFriends();
  $('closeFocus').focus({preventScroll:true});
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
  if(selected)drawFriends();
  if(changed || !sky.inert){
    resizeSky();
    paint();
  }
}
new ResizeObserver(resize).observe(stage);
function overview(showList=false){
  request?.abort();download?.abort();
  if(selfieURL) URL.revokeObjectURL(selfieURL);
  selfieURL=null;
  selected=null;detail.hidden=true;album.hidden=true;stage.hidden=false;
  $('albumFace').removeAttribute('src');$('photos').replaceChildren();
  stage.className=showList?'listing':'';
  sky.inert=showList;
  list.hidden=!showList;
  $('listView').textContent=showList?'✦ 返回星空':'⠿ 人物列表';
  if(showList)reveal(list);
  else stop();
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
      if(selected)selectStar(selected);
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
$('back').onclick=$('closeFocus').onclick=returnToSky;
$('listView').onclick=()=>overview(list.hidden);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.querySelector('dialog[open]'))returnToSky();
});
const couple=$('coupleImage');
couple.onload=()=>couple.hidden=false;
couple.onerror=()=>couple.hidden=true;
if(window.WEDDING_CONFIG?.COUPLE_PHOTO_URL)couple.src=window.WEDDING_CONFIG.COUPLE_PHOTO_URL;
$('twins').onclick=()=>$('coupleFile').click();
$('coupleFile').onchange=e=>{
  const file=e.target.files[0];
  if(!file)return;
  if(coupleURL)URL.revokeObjectURL(coupleURL);
  couple.src=coupleURL=URL.createObjectURL(file);
};
overview(new URLSearchParams(location.search).get('view')==='list');
refresh();
setInterval(()=>{if(!document.hidden)refresh();},8000);
resumeAt=0;
requestAnimationFrame(idleTick);
