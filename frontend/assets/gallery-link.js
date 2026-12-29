(() => {
  const nav = document.querySelector('.gallery-nav');
  const footer = document.querySelector('.gallery-footer');
  const drive = nav.querySelector('[data-all-photos]');
  if (drive) {
    footer.prepend(drive);
    drive.hidden = true;
  }
  const links = [
    ['photos.html','上傳照片'],['people.html','相遇星球'],
    ['selfie.html','自拍找我'],['wall.html','照片牆'],
    ['https://bonniedo.github.io/yo-bo-invitation/','喜帖 ↗']
  ];
  const list = document.getElementById('listView');
  if (list) document.querySelector('.topbar-end').prepend(list);
  nav.replaceChildren(...links.map(([href,title])=>{
    const link=document.createElement('a');
    link.href=href;
    link.textContent=title;
    if (href.startsWith('https:')) {
      link.target='_blank';
      link.rel='noopener noreferrer';
    } else if (location.pathname.endsWith('/'+href) || (location.pathname==='/' && href==='photos.html')) {
      link.setAttribute('aria-current','page');
    }
    return link;
  }));

  const dialog=document.createElement('dialog');
  dialog.className='guest-gate';
  dialog.innerHTML=`<form>
    <small>OUR WEDDING · GUEST ACCESS</small>
    <h2>歡迎來到婚禮相簿</h2>
    <p>上傳的照片會進行人臉分組，供受邀賓客瀏覽與下載。若要移除照片，請聯絡新人。</p>
    <label>婚禮邀請碼<input type="password" required maxlength="128" autocomplete="off"></label>
    <p role="alert"></p><button>進入相簿</button>
  </form>`;
  document.body.append(dialog);
  const message=dialog.querySelector('[role=alert]');
  dialog.oncancel=e=>e.preventDefault();
  function gate(text='') {
    message.textContent=text;
    if (!dialog.open) dialog.showModal();
  }
  window.addEventListener('guest-required',()=>gate());
  dialog.querySelector('form').onsubmit=async event=>{
    event.preventDefault();
    const button=dialog.querySelector('button');
    button.disabled=true;
    try {
      const response=await WeddingAPI.request('/api/guest/login',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({code:dialog.querySelector('input').value})
      });
      if (response.ok) location.reload();
      else gate((await response.json()).message);
    } catch { gate('無法連線至照片服務，請稍後重試'); }
    finally {button.disabled=false;}
  };
  const notice=document.createElement('div');
  notice.className='connection-warning';
  notice.setAttribute('role','alert');
  notice.hidden=true;
  document.querySelector('.gallery-topbar').after(notice);
  async function connect() {
    try {
      const r=await WeddingAPI.request('/api/config',{cache:'no-store',signal:AbortSignal.timeout(8000)});
      const data=await r.json();
      if(data.guestRequired) return gate(data.message);
      if(!r.ok) throw new Error(data.message);
      notice.hidden=true;
      if(data.guestSession && !footer.querySelector('button')){
        const logout=document.createElement('button');
        logout.textContent='離開相簿';
        logout.onclick=async()=>{
          const result=await WeddingAPI.request('/api/guest/logout',{method:'POST'});
          if(result.ok)location.reload();
        };
        footer.append(logout);
      }
      const target=window.WEDDING_CONFIG?.ALL_PHOTOS_URL || data.allPhotosUrl;
      if (!target || !drive) return;
      let url;
      try { url=new URL(target); } catch { return; }
      if(url?.protocol==='https:' && url.hostname==='drive.google.com'){
        drive.href=url.href;
        drive.removeAttribute('aria-disabled');
        drive.hidden=false;
      }
    } catch(e) {
      notice.hidden=false;
      notice.textContent=(e.message.includes('Port') ? e.message : '照片服務暫時無法連線，請確認後端已啟動')+' · ';
      const retry=document.createElement('button');
      retry.textContent='重新連線';
      retry.onclick=connect;
      notice.append(retry);
    }
  }
  connect();
  document.querySelectorAll('[data-fullscreen]').forEach(button=>{
    button.hidden=!document.fullscreenEnabled;
    button.onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
    document.addEventListener('fullscreenchange',()=>button.textContent=document.fullscreenElement?'退出全螢幕':'全螢幕');
  });
})();
