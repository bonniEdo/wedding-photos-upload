import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import tunnel from '../quick-tunnel.js';

const {compareDNS,supervise,safeLine}=tunnel;
class Resolver {
  setServers([ip]){this.ip=ip;}
  async resolve4(){return [this.ip];}
  async resolve6(){throw new Error();}
}
assert.deepEqual(await compareDNS('host',async()=>{throw {code:'ENOTFOUND'};},Resolver),
  ['本機 ENOTFOUND','Google 8.8.8.8','Cloudflare 1.1.1.1']);
assert(!safeLine('ERR connection failed token=private').includes('private'));

let launches=0,kills=0;
const events=[];
function launch(){
  const n=++launches;
  const child=Object.assign(new EventEmitter(),{
    pid:n,exitCode:null,stdout:new PassThrough(),stderr:new PassThrough(),
    kill(){kills++;this.exitCode=0;this.emit('close',0);}
  });
  queueMicrotask(()=>{
    if(n===2){child.exitCode=1;child.emit('close',1);return;}
    child.stderr.write('INF https://test-'+n+'.trycloud');
    child.stderr.write('flare.com |\n');
    child.stdout.write('Registered tunnel connection\n');
  });
  return child;
}
const controller=new AbortController();
await supervise({launch,signal:controller.signal,
  setOrigin:url=>events.push(url),diagnose:async()=>['test'],
  sleep:async ms=>{if(ms===60000)controller.abort();},
  check:async url=>{if(url.includes('test-1'))throw new Error('DNS');},
  publish:url=>events.push('ready '+url)
});
assert.deepEqual(events,['https://test-1.trycloudflare.com',null,null,
  'https://test-3.trycloudflare.com','ready https://test-3.trycloudflare.com',null]);
assert.equal(kills,2);
launches=3;
await supervise({launch,signal:new AbortController().signal,diagnose:async()=>[],sleep:async()=>{},
  setOrigin:()=>{},check:async()=>{throw new Error('HTTP 502');},publish:assert.fail});
assert.equal(launches,6);
assert.equal(kills,5);
console.log('PASS DNS comparison, log filtering, reconnect, stop and retry cap');
