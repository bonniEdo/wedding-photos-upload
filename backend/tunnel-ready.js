'use strict';
const {setTimeout:delay}=require('node:timers/promises');
const {randomUUID}=require('node:crypto');

// A registered connector can precede DNS propagation. Confirm the public
// upload page belongs to this launch, without sending any guest credentials.
module.exports=async function waitForTunnel(origin,instance,{request=fetch,sleep=delay,attempts=24,signal,provider}={}){
  let reason='';
  for(let i=0;i<attempts;i++){
    signal?.throwIfAborted();
    try{
      const response=await request(origin+'/photos.html?ready='+randomUUID(),{
        headers:provider==='ngrok'?{'ngrok-skip-browser-warning':'1'}:{},
        redirect:'manual',cache:'no-store',signal:AbortSignal.any([AbortSignal.timeout(5000),signal].filter(Boolean))
      });
      await response.body?.cancel();
      if(response.status===200 && response.headers.get('x-wedding-instance')===instance)return;
      reason=response.status===200?'未確認是本次啟動的相簿':'HTTP '+response.status;
    }catch(error){
      signal?.throwIfAborted();
      const code=error.cause?.code;
      reason=['ENOTFOUND','EAI_AGAIN'].includes(code)?'DNS 尚未解析':code||'連線逾時或失敗';
    }
    if(i%5===0)console.log('等待公開上傳頁就緒（'+reason+'），自動重試中…');
    if(i+1<attempts)await sleep(4000,undefined,{signal});
  }
  throw new Error('公開上傳頁未就緒（'+reason+'）。請確認網路與 DNS。');
};
