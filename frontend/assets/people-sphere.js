/* Satellite gallery with a fixed-size visible orbit. */
(function () {
  const el = id => document.getElementById(id);
  const sphere = el('sphere');
  const canvas = el('connections');
  const ctx = canvas.getContext('2d');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2;
  let nodes = [], selected = null, hovered = null, listMode = false;
  let width = 0, height = 0, yaw = 0, pitch = 0;
  let targetYaw = yaw, targetPitch = pitch, zoom = 1, targetZoom = 1;
  let autoRotate = !reducedMotion.matches, dragging = false, moved = false;
  let lastTime = 0, frame = 0, visible = true, interactionTime = 0;
  let onSelect = () => {}, photoURL = null;
  const pointers = new Map();
  let lastPinch = 0, velocityX = 0, velocityY = 0, lastMove = 0;
  function stopMomentum() { velocityX = velocityY = 0; }
  function coasting() { return Math.abs(velocityX)+Math.abs(velocityY) > .00004; }
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
  const compact = matchMedia('(max-width: 800px), (pointer: coarse)');
  const visibleNodes = new Set();
  let rx, ry, tilt, diameter, focusProgress = 0;
  const sparks = Array.from({length: 5}, () => {
    const dot = document.createElement('i');
    dot.className = 'orbit-spark';
    sphere.prepend(dot);
    return dot;
  });

  // Orthographic projection of a tilted circular orbit. The track, dust and
  // portraits share this projection, including on tall, narrow screens.
  function orbitPoint(angle, factor = 1) {
    const x = Math.sin(angle)*rx*factor;
    const z = Math.cos(angle);
    return {x:width/2+x, y:height*.47+z*ry*factor-x*tilt, z};
  }
  function paintSky() {
    if (!ctx) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width*dpr);
    canvas.height = Math.round(height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const light = ctx.createLinearGradient(0,0,width,height);
    ['#ffc87333','#ffdb94cc','#d3b07044','#ffda9188','#ffd39544']
      .forEach((color,i)=>light.addColorStop(i/4,color));
    ctx.strokeStyle = light;
    for (const k of [1,.86]) {
      ctx.globalAlpha = k===1 ? .88 : .3;
      ctx.beginPath();
      for(let i=0;i<=360;i++) {
        const p=orbitPoint(TAU*i/360,k);
        ctx.lineTo(p.x,p.y);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.fillStyle='#ffdfa1';
    for(let i=0;i<110;i++) {
      const p=orbitPoint(i*2.4,1+.036*Math.sin(i*43));
      ctx.globalAlpha=.25+.55*Math.cos(i)**2;
      ctx.beginPath();
      ctx.arc(p.x,p.y,.4+.65*Math.sin(i)**4,0,TAU);
      ctx.fill();
    }
  }
  function sizeScene() {
    if (sphere.hidden) return;
    width=sphere.clientWidth; height=sphere.clientHeight;
    diameter=Math.min(width*.208,height*.212,154);
    rx=(width-diameter-18)*.48;
    ry=height*.293;
    tilt=Math.min(.21,height*.115/rx);
    sphere.style.setProperty('--core',Math.min(width*.29,height*.302,224)+'px');
    sphere.style.setProperty('--globe',Math.min(width*.97,height*.89)+'px');
    paintSky();
    wake();
  }

  function place(node, angle, emergence) {
    const {button,person}=node;
    const p=orbitPoint(angle);
    const focused=person.id===selected;
    const active=focused||person.id===hovered;
    const t=focused ? focusProgress : 0;
    const depth=(1+p.z)/2;
    const size=diameter*(.45+.55*depth)*zoom*(active&&!focused?1.1:1)*(active?1:emergence);
    const x=p.x+(width/2-p.x)*t, y=p.y+(height*.47-p.y)*t;
    if(button.hidden) button.hidden=false;
    button.classList.toggle('portrait',focused);
    button.classList.toggle('active',active);
    button.classList.toggle('distant',p.z<.32);
    if(focused) {
      const d=Math.round(size+(Math.min(width*.48,204)-size)*t);
      button.style.setProperty('--portrait-size',d+'px');
      button.style.transform='translate3d('+Math.round(x-d/2)+'px,'+Math.round(y-d/2)+'px,0)';
    } else {
      button.style.transform='translate3d('+(x-72)+'px,'+(y-72)+'px,0) scale('+size/144+')';
    }
    button.style.zIndex=active?'1800':String(1000+Math.round(p.z*400));
    // Keep the backing opaque so no part of the orbit crosses a face.
    node.image.style.opacity=active?'1':String((.28+.72*depth)*(selected ? .22 : 1));
    button.style.pointerEvents=emergence<.2&&!active?'none':'auto';
    visibleNodes.add(node);
  }

  function draw(time) {
    frame = 0;
    if (document.hidden || !visible || listMode) { lastTime = 0; return; }
    // Limit idle animation on touch devices; keep direct gestures responsive.
    if (compact.matches && !dragging && time-interactionTime>1600 && time-lastTime<32) {
      wake();
      return;
    }
    const dt = lastTime ? Math.min(time-lastTime, 50) : 16;
    lastTime = time;
    if (!dragging && coasting()) {
      const decay=Math.exp(-dt/245);
      targetYaw+=velocityX*245*(1-decay);
      targetPitch+=velocityY*245*(1-decay);
      velocityX*=decay;
      velocityY*=decay;
      if (!coasting()) stopMomentum();
    }
    const ease = reducedMotion.matches ? 1 : 1-Math.exp(-dt/(dragging?36:90));
    if (autoRotate && !dragging && !selected && !hovered && time-interactionTime > 1600) targetYaw += dt*.000055;
    yaw += (targetYaw-yaw)*ease; pitch += (targetPitch-pitch)*ease; zoom += (targetZoom-zoom)*ease;

    if(selected) focusProgress=reducedMotion.matches?1:Math.min(1,focusProgress+dt/280);
    const n=nodes.length;
    // Scroll an unbounded sequence past the back seam. Only six or seven
    // portraits need transforms even when the album has hundreds of people.
    const slots=Math.min(n,6.8);
    const phase=(yaw+pitch)*slots/TAU+(n===1?0:.5);
    const old=[...visibleNodes];
    visibleNodes.clear();
    if(n) {
      const first=Math.ceil(-slots/2-phase);
      // Load the next thumbnail on either side before it reaches the seam.
      if(n>7) for(const i of [first-1,first+7]) {
        const image=nodes[((i%n)+n)%n].image;
        if(image.loading==='lazy') image.loading='eager';
      }
      for(let i=first;i<slots/2-phase;i++) {
        const node=nodes[((i%n)+n)%n];
        const angle=(i+phase)*TAU/slots;
        const opacity=n<=6?1:clamp((Math.PI-Math.abs(angle))/.61,0,1);
        place(node,angle,opacity);
      }
    }
    if(selected) {
      const chosen=nodes.find(node=>node.person.id===selected);
      if(chosen && !visibleNodes.has(chosen)) place(chosen,0,1);
    }
    for(const node of old) if(!visibleNodes.has(node)) node.button.hidden=true;
    sparks.forEach((spark,i)=>{
      const p=orbitPoint(i*TAU/5+yaw+pitch);
      spark.style.transform='translate3d('+p.x+'px,'+p.y+'px,0)';
    });
    el('couple').style.opacity=selected?'0':'1';
    el('couple').inert=!!selected;
    const settling=Math.abs(targetYaw-yaw)+Math.abs(targetPitch-pitch)+Math.abs(targetZoom-zoom)>.0001;
    if ((autoRotate && n && !selected && !hovered) || settling || dragging || coasting() || (selected && focusProgress<1)) wake();
  }

  function wake() { if (!frame && !document.hidden && visible && !listMode) frame = requestAnimationFrame(draw); }
  let portraitImage = null;
  function clearPortrait() {
    if (!portraitImage) return;
    portraitImage.remove();
    portraitImage.removeAttribute('src');
    portraitImage = null;
  }
  async function loadPortrait(node) {
    clearPortrait();
    const image = new Image();
    portraitImage = image;
    image.alt = '';
    image.className = 'portrait-detail';
    image.src = WeddingAPI.url('/api/face/people/'+encodeURIComponent(node.person.id)+'/portrait');
    try {
      await image.decode();
      if (portraitImage !== image || image.naturalWidth <= 160) return;
      node.button.querySelector('.avatar-wrap').append(image);
    } catch {
      // A cancelled request or unavailable crop leaves the thumbnail in place.
    }
  }
  function reset() {
    clearPortrait();
    stopMomentum();
    selected = null; hovered = null; targetZoom = 1;
    sphere.parentElement.classList.remove('is-focused');
    el('focusCard').hidden = true;
    for (const node of nodes) node.button.setAttribute('aria-pressed', 'false');
    interactionTime = performance.now(); wake();
  }
  function focus(id) {
    if (listMode) return;
    const node = nodes.find(n => n.person.id === id);
    if (!node) return;
    stopMomentum();
    selected = id; hovered = null;
    loadPortrait(node);
    sphere.parentElement.classList.add('is-focused');
    focusProgress=reducedMotion.matches?1:0;
    targetYaw=yaw; targetPitch=pitch;
    el('focusCard').hidden = false;
    el('focusCount').textContent = `在 ${node.person.count} 張婚禮照片裡，找到你的身影。`;
    for (const n of nodes) n.button.setAttribute('aria-pressed', String(n === node));
    wake();
  }
  function render(people) {
    visibleNodes.clear();
    const existing = new Set(nodes.map(n=>n.person.id));
    const previousSelected = selected;
    nodes = [];
    const fragment = document.createDocumentFragment();
    people.forEach((person, index) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'sphere-person'; button.dataset.id = person.id;
      button.setAttribute('aria-label', `聚焦第 ${index+1} 個人物，${person.count} 張照片`);
      button.setAttribute('aria-pressed', 'false');
      const wrap = document.createElement('span'); wrap.className = 'avatar-wrap';
      const img = document.createElement('img'); img.loading="lazy"; img.src = WeddingAPI.url(person.thumbnail); img.alt = '人物大頭照'; img.draggable = false;
      img.onerror = () => button.classList.add('broken');
      const fallback = document.createElement('span'); fallback.className = 'avatar-fallback'; fallback.textContent = '✧'; fallback.setAttribute('aria-hidden', 'true');
      img.decoding='async';
      wrap.append(img, fallback);
      if(index<7 && !listMode && !existing.has(person.id) && !reducedMotion.matches){
        wrap.animate([{scale:'.1'},{scale:'1'}],
          {duration:440,delay:Math.min(index,12)*35,easing:'ease-out',fill:'backwards'});
      }
      const count = document.createElement('span'); count.className = 'count'; count.textContent = `${person.count} 張`;
      button.append(wrap, count);
      button.addEventListener('pointerenter', event => { if (event.pointerType === 'touch' || coasting() || dragging || selected || listMode) return; hovered = person.id; wake(); });
      button.addEventListener('pointerleave', () => { if (hovered === person.id) { hovered = null; interactionTime = performance.now(); wake(); } });
      button.addEventListener('focus', () => { if (!selected && !listMode) { hovered = person.id; wake(); } });
      button.addEventListener('blur', () => { if (hovered === person.id) { hovered = null; wake(); } });
      button.addEventListener('click', event => { if ((!listMode && moved && event.detail !== 0)) return; if (listMode) onSelect(person.id); else focus(person.id); });
      nodes.push({person,index,button,count,image:img});
      fragment.append(button);
    });
    el('spherePeople').replaceChildren(); el('people').replaceChildren();
    (listMode ? el('people') : el('spherePeople')).append(fragment);
    nodes.forEach(applyNodeView);
    el('personTotal').textContent = people.length ? `${people.length} 位相遇的人` : '';
    sphere.classList.toggle('has-empty', !people.length);
    hovered = null;
    if (!listMode && previousSelected && people.some(p => p.id === previousSelected)) focus(previousSelected); else reset();
    sizeScene();
  }
  function applyNodeView(node) {
    node.button.classList.toggle('sphere-person', !listMode);
    node.button.classList.toggle('person', listMode);
    node.button.classList.remove('active','portrait');
    node.button.removeAttribute('style');
    node.button.setAttribute('aria-label', listMode ? `查看人物相簿，${node.person.count} 張照片` : `聚焦第 ${node.index+1} 個人物，${node.person.count} 張照片`);
    node.image.style.removeProperty('opacity');
    node.button.hidden=!listMode;
    if (listMode) {
      node.button.style.transformOrigin = '50% 33px';
      node.count.style.fontSize = '11px'; node.count.style.lineHeight = '14px';
    }
  }
  function setList(value) {
    if (value===listMode) return;
    reset();
    cancelAnimationFrame(frame);
    frame=lastTime=0;
    targetYaw=yaw; targetPitch=pitch; zoom=1;
    pointers.clear(); dragging=moved=false;
    sphere.classList.remove('dragging');
    listMode=value;
    sphere.hidden=value;
    el('listPanel').hidden=!value;
    el('listView').textContent=value?'相遇星球':'人物列表';
    el('listView').setAttribute('aria-pressed',String(value));
    el('sceneTitle').textContent=value?'人物列表':'相遇星球';
    const destination=value?el('people'):el('spherePeople');
    const fragment=document.createDocumentFragment();
    visibleNodes.clear();
    for(const node of nodes) {
      applyNodeView(node);
      fragment.append(node.button);
    }
    destination.append(fragment);
    sizeScene();
    if(!reducedMotion.matches) destination.animate([{opacity:0},{opacity:1}],{duration:260});
  }

  function rotate(dx, dy) {
    if (!dragging) stopMomentum();
    if (listMode) return;
    if (selected) reset();
    hovered = null; targetYaw += dx; targetPitch += dy;
    interactionTime = performance.now(); wake();
  }
  function changeZoom(amount) { stopMomentum(); targetZoom = clamp(targetZoom+amount, .65, 1.7); interactionTime = performance.now(); wake(); }

  sphere.addEventListener('wheel', event => {
    event.preventDefault();
    if (event.ctrlKey) changeZoom(-event.deltaY*.005);
    else {
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
      rotate(clamp(event.deltaX*units,-200,200)*.0035, clamp(event.deltaY*units,-200,200)*.0035);
    }
  }, {passive:false});
  let lastScroll = window.scrollY;
  window.addEventListener('scroll', () => {
    const delta = window.scrollY-lastScroll; lastScroll = window.scrollY;
    if (visible && !listMode && !selected) rotate(0, delta*.0025);
  }, {passive:true});
  sphere.addEventListener('pointerdown', event => {
    if (listMode || event.button !== 0 || event.target.closest('#couplePhoto, a')) return;
    stopMomentum();
    lastMove=event.timeStamp;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    moved=pointers.size>1;
    dragging=true;
    lastPinch=0;
    sphere.classList.add('dragging');
    interactionTime=performance.now();
    wake();
  });
  sphere.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const dx = event.clientX-previous.x, dy = event.clientY-previous.y;
    // Measure the total distance from pointerdown, including very slow drags.
    if (!moved && Math.hypot(dx,dy)<4) return;
    moved=true;
    if (!sphere.hasPointerCapture(event.pointerId)) sphere.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if (pointers.size === 2) {
      const [a,b] = [...pointers.values()];
      const distance = Math.hypot(a.x-b.x,a.y-b.y);
      if (lastPinch) changeZoom((distance-lastPinch)*.006);
      lastPinch = distance;
    } else if (pointers.size===1) {
      const elapsed=Math.max(8,event.timeStamp-lastMove);
      const x=dx*.006, y=-dy*.005;
      rotate(x,y);
      const blend=1-Math.exp(-elapsed/35);
      velocityX+=(clamp(x/elapsed,-.004,.004)-velocityX)*blend;
      velocityY+=(clamp(y/elapsed,-.004,.004)-velocityY)*blend;
    }
    lastMove=event.timeStamp;
  });
  function endPointer(event) {
    if (!pointers.delete(event.pointerId)) return;
    lastPinch=0;
    if (sphere.hasPointerCapture(event.pointerId)) sphere.releasePointerCapture(event.pointerId);
    dragging = pointers.size > 0;
    if (dragging || event.type==='pointercancel' || reducedMotion.matches || event.timeStamp-lastMove>75) stopMomentum();
    sphere.classList.toggle('dragging',dragging);
    interactionTime=performance.now();
    wake();
  }
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  sphere.addEventListener('keydown', event => {
    const actions = {ArrowLeft:()=>rotate(-.15,0), ArrowRight:()=>rotate(.15,0), ArrowUp:()=>rotate(0,-.12), ArrowDown:()=>rotate(0,.12), '+':()=>changeZoom(.15), '=':()=>changeZoom(.15), '-':()=>changeZoom(-.15)};
    if (actions[event.key]) { event.preventDefault(); actions[event.key](); }
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && (selected || event.target.closest('.universe'))) { reset(); sphere.focus({preventScroll:true}); } });
  el('listView').onclick = () => {
    setList(!listMode);
    const url = new URL(location.href);
    if (listMode) url.searchParams.set('view', 'list');
    else url.searchParams.delete('view');
    history.replaceState(history.state, '', url);
  };
  el('closeFocus').onclick = () => { reset(); sphere.focus({preventScroll:true}); };
  el('openAlbum').onclick = () => { if (selected) onSelect(selected); };
  reducedMotion.addEventListener('change', () => { autoRotate = !reducedMotion.matches; if (reducedMotion.matches) { stopMomentum(); } wake(); });

  function coupleError(message = '') {
    el('coupleStatus').textContent = message;
    el('coupleStatus').hidden = !message;
  }
  function showCouple(url) {
    const img = el('coupleImage');
    img.onload = () => { img.hidden = false; el('couplePlaceholder').hidden = true; coupleError(); };
    img.onerror = () => { img.hidden = true; el('couplePlaceholder').hidden = false; coupleError('這張照片無法顯示，請選擇 JPG、PNG 或 WebP 照片。'); };
    img.src = url;
  }
  if (window.WEDDING_CONFIG?.COUPLE_PHOTO_URL) {
    try { showCouple(new URL(window.WEDDING_CONFIG.COUPLE_PHOTO_URL, location.href).href); }
    catch { coupleError('中央合照網址無法使用，可點選照片框更換圖片。'); }
  }
  el('couplePhoto').onclick = () => el('coupleFile').click();
  el('coupleFile').onchange = () => {
    const file = el('coupleFile').files[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 25*1024*1024) { coupleError('請選擇 25 MB 以內的圖片。'); return; }
    if (photoURL) URL.revokeObjectURL(photoURL);
    photoURL = URL.createObjectURL(file); showCouple(photoURL);
    coupleError();
    el('coupleFile').value = '';
  };
  window.addEventListener('pagehide', () => { if (photoURL) URL.revokeObjectURL(photoURL); });
  document.addEventListener('visibilitychange', () => { lastTime = 0; wake(); });
  new ResizeObserver(sizeScene).observe(sphere);
  new IntersectionObserver(entries => { visible = entries[0].isIntersecting; if (visible) wake(); }, {rootMargin:'100px'}).observe(sphere);
  window.WeddingSphere = Object.freeze({render, focus, reset, onSelect(callback) { onSelect = callback; }});
  if (new URLSearchParams(location.search).get('view') === 'list') setList(true);
  else sizeScene();
})();
