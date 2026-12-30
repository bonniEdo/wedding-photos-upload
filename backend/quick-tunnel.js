'use strict';
const dns=require('node:dns/promises');
const {createInterface}=require('node:readline');
const {setTimeout:delay}=require('node:timers/promises');
const waitForTunnel=require('./tunnel-ready');

async function compareDNS(host,lookup=dns.lookup,Resolver=dns.Resolver){
  async function query(label,address){
    try{
      let records;
      if(!address){
        records=(await lookup(host,{all:true})).map(r=>r.address);
      }else{
        const resolver=new Resolver({timeout:2500,tries:1});
        resolver.setServers([address]);
        const answers=await Promise.allSettled([resolver.resolve4(host),resolver.resolve6(host)]);
        records=answers.flatMap(a=>a.value||[]);
        if(!records.length)throw answers.find(a=>a.reason)?.reason;
      }
      return label+' '+records.join(', ');
    }catch(e){return label+' '+(e?.code||'無法查詢');}
  }
  return Promise.all([['本機'],['Google','8.8.8.8'],['Cloudflare','1.1.1.1']].map(([label,ip])=>
    Promise.race([query(label,ip),delay(4000,label+' 查詢逾時',{ref:false})])));
}

function safeLine(line){
  return line.replace(/\x1b\[[0-9;]*m/g,'')
    .replace(/(authorization|bearer|token|secret|password|cookie|credentials?)\b.*/i,'[敏感內容已隱藏]')
    .replace(/\?\S+/g,'?[已隱藏]').slice(0,500);
}

function readConnector(child,signal,onURL){
  return new Promise((resolve,reject)=>{
    let origin,registered=false;
    const timeout=setTimeout(()=>reject(new Error('60 秒內未完成 Quick Tunnel 註冊')),60000);
    signal.addEventListener('abort',()=>{clearTimeout(timeout);reject(signal.reason);},{once:true});
    for(const input of [child.stdout,child.stderr]){
      createInterface({input,crlfDelay:Infinity}).on('line',raw=>{
        if(signal.aborted)return;
        const line=safeLine(raw);
        if(/\b(ERR|WRN|ERROR|WARN|failed|failure|fatal)\b|error[:=]/i.test(line))
          console.warn('[cloudflared]',line);
        if(!origin){
          origin=line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s|\||\/|$)/i)?.[0];
          if(origin)onURL(origin);
        }
        if(line.includes('Registered tunnel connection'))registered=true;
        if(origin&&registered){clearTimeout(timeout);resolve(origin);}
      });
    }
  });
}

function readNgrok(child,signal,onURL){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('ngrok 未在 60 秒內回報 HTTPS 網址')),60000);
    signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason);},{once:true});
    let found=false;
    for(const input of [child.stdout,child.stderr]){
      createInterface({input,crlfDelay:Infinity}).on('line',line=>{
        if(signal.aborted)return;
        // Never print raw agent logs. Authentication errors can contain the token.
        const code=line.match(/ERR_NGROK_\d+/)?.[0];
        if(code)console.warn('[ngrok]',code,'請確認帳號授權與連線額度');
        if(found)return;
        let event;
        try{event=JSON.parse(line);}catch{return;}
        if(event.msg!=='started tunnel'||typeof event.url!=='string')return;
        const match=event.url.match(/^https:\/\/([a-z0-9-]+\.ngrok(?:-free)?\.(?:dev|app|io))\/?$/i);
        if(!match)return;
        found=true;
        clearTimeout(timer);
        const origin='https://'+match[1].toLowerCase();
        onURL(origin);
        resolve(origin);
      });
    }
  });
}

async function supervise(options){
  if(!options.ngrokOnly)await monitor(options,'cloudflared',3,readConnector);
  if(options.signal.aborted||!options.launchNgrok)return;
  console.log(options.ngrokOnly?'使用 ngrok 測試':'Cloudflare 無法使用，自動切換至 ngrok 備援。');
  await monitor({...options,launch:options.launchNgrok},'ngrok',1,readNgrok);
}

async function monitor({launch,instance,setOrigin,publish,signal,check=waitForTunnel,
  diagnose=compareDNS,sleep=delay},provider,limit,connect){
  for(let attempt=1;attempt<=limit&&!signal.aborted;attempt++){
    const controller=new AbortController();
    const active=AbortSignal.any([signal,controller.signal]);
    const child=launch();
    const closed=new Promise(resolve=>child.once('close',code=>{
      controller.abort(new Error(provider+' 已停止，結束碼 '+code+(provider==='ngrok'?'，請確認 ngrok config add-authtoken 已設定':'')));
      resolve();
    }));
    let missing=false;
    child.once('error',error=>{
      missing=error.code==='ENOENT';
      controller.abort(new Error(provider+' '+error.code+'，請確認已安裝且可從 PATH 執行'));
    });
    try{
      const origin=await connect(child,active,url=>{
        setOrigin(url,provider);
        console.log('待驗證網址（暫勿分享） '+url+'/photos.html');
        const host=new URL(url).hostname;
        diagnose(host).then(results=>{
          if(!active.aborted)console.log('DNS 比對 '+host+'\n'+results.join('\n'));
        }).catch(()=>console.warn('DNS 比對暫時無法使用'));
      });
      await check(origin,instance,{provider,signal:active});
      active.throwIfAborted();
      await publish(origin);
      // Keep monitoring the registered process and the actual guest page.
      while(!active.aborted){
        await sleep(60000,undefined,{signal:active});
        active.throwIfAborted();
        await check(origin,instance,{provider,signal:active,attempts:5});
      }
      active.throwIfAborted();
    }catch(error){
      if(!signal.aborted)console.warn('公開連線失敗（'+attempt+'/'+limit+'）',active.reason?.message||error.message);
    }finally{
      controller.abort();
      setOrigin(null);
      if(child.pid && child.exitCode===null&&!child.signalCode){
        child.kill();
        await Promise.race([closed,delay(3000,undefined,{ref:false})]);
        if(child.exitCode===null&&!child.signalCode)child.kill('SIGKILL');
      }
    }
    if(missing||signal.aborted||attempt===limit)break;
    console.log('舊網址已停用，將自動重建 Tunnel。本機服務持續運作。');
    await sleep(attempt*5000,undefined,{signal});
  }
}
module.exports={supervise,compareDNS,safeLine};
