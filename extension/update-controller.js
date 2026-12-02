/* Native helper executes only the pinned updater. No GDH content is sent to it. */
'use strict';
const GDH_NATIVE_HOST='com.yoshidak.gdh_search_updater';
let gdhUpdateState={phase:'idle'},gdhUpdatePort=null,gdhManualTransfer=null;
const GDH_MANUAL_LIMIT=100*1024*1024;
function gdhClearManualTransfer(){if(gdhManualTransfer?.timer)clearTimeout(gdhManualTransfer.timer);gdhManualTransfer=null;}
function gdhManualOwner(sender){return Number.isInteger(sender.tab?.id)&&new URL(sender.url).pathname==='/update.html';}
function gdhManualBusy(){return gdhUpdatePort||['preparing','installing','reloading'].includes(gdhUpdateState.phase)||typeof liveBusy!=='undefined'&&liveBusy;}
function gdhIsNewer(version){if(!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version||''))return false;const a=version.split('.').map(Number),b=chrome.runtime.getManifest().version.split('.').map(Number);const i=a.findIndex((v,i)=>v!==b[i]);return i>=0&&a[i]>b[i];}
function gdhUpdateClient(sender){
 if(sender.id!==chrome.runtime.id||!sender.url)return false;
 try{const url=new URL(sender.url);return url.protocol==='chrome-extension:'&&url.hostname===chrome.runtime.id&&['/popup.html','/viewer.html','/update.html'].includes(url.pathname);}catch{return false;}
}
function gdhNativeRequest(message,onProgress,bytes){
 let offset=0;
 function sendChunk(port){
  if(offset>=bytes.length){port.postMessage({action:'finish'});return;}
  const slice=bytes.subarray(offset,offset+192*1024);
  let binary='';for(let i=0;i<slice.length;i+=8192)binary+=String.fromCharCode(...slice.subarray(i,i+8192));
  offset+=slice.length;port.postMessage({action:'chunk',data:btoa(binary)});
 }
 return new Promise((resolve,reject)=>{
  let port,settled=false;
  const timer=setTimeout(()=>finish(null,'UPDATE_TIMEOUT'),250000);
  function finish(result,error){if(settled)return;settled=true;clearTimeout(timer);if(gdhUpdatePort===port)gdhUpdatePort=null;try{port?.disconnect();}catch{}error?reject(Error(error)):resolve(result);}
  try{
   port=chrome.runtime.connectNative(GDH_NATIVE_HOST);gdhUpdatePort=port;
   port.onMessage.addListener(result=>{if(result?.type==='progress'){onProgress?.();return;}if(bytes&&(result?.type==='ready'||result?.type==='ack')){try{sendChunk(port);}catch{finish(null,'HELPER_TRANSFER');}return;}finish(result);});
   port.onDisconnect.addListener(()=>{const error=chrome.runtime.lastError;finish(null,error?'HELPER_REQUIRED':'HELPER_DISCONNECTED');});
   port.postMessage(message);
  }catch{finish(null,'HELPER_REQUIRED');}
 });
}
async function gdhReadBrowserPackage(config,version){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),90000);
 try{
  const info=await gdhFetchUpdateRelease(config,controller.signal);
  if(info.version!==version)throw Error('RELEASE_CHANGED');
  const response=await gdhFetchResource(info.url,config,controller.signal,'PACKAGE');
  if(/text\/html/i.test(response.headers.get('Content-Type')||''))throw Error('PACKAGE_HTML');
  const max=100*1024*1024;
  if(Number(response.headers.get('Content-Length'))>max)throw Error('PACKAGE_TOO_LARGE');if(!response.body)throw Error('PACKAGE_NO_BODY');
  const reader=response.body.getReader(),chunks=[];let length=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>max)throw Error('PACKAGE_TOO_LARGE');chunks.push(value);}}catch(error){throw Error(controller.signal.aborted?'PACKAGE_TIMEOUT':error.message==='PACKAGE_TOO_LARGE'?'PACKAGE_TOO_LARGE':'PACKAGE_READ_FAILED');}finally{await reader.cancel().catch(()=>{});}
  if(length<4)throw Error('INVALID_PACKAGE');
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  if(bytes[0]!==80||bytes[1]!==75)throw Error('INVALID_PACKAGE');
  return {bytes,release:info.release};
 }finally{clearTimeout(timer);}
}
async function gdhStartNativeUpdate(message,manualTransfer){
 if(manualTransfer)return gdhNativeRequest({action:'updateManual',version:message.version,sha256:manualTransfer.sha256,length:manualTransfer.bytes.length},null,manualTransfer.bytes);
 const config=await gdhLoadUpdateConfig();
 if(config.environment!==message.environment)throw Error('ENVIRONMENT_CHANGED');
 if(config.environment==='personal')return gdhNativeRequest({action:'update',version:message.version,environment:message.environment});
 const {bytes,release}=await gdhReadBrowserPackage(config,message.version);
 return gdhNativeRequest({action:'updateBrowser',version:message.version,environment:message.environment,release,length:bytes.length},null,bytes);
}
function gdhUpdateWait(promise,ms=3000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('UPDATE_TIMEOUT')),ms);})]).finally(()=>clearTimeout(timer));}
let gdhApplyInFlight=null;
function gdhApplyPendingUpdate(){
 if(gdhApplyInFlight)return gdhApplyInFlight;
 gdhApplyInFlight=gdhApplyPendingUpdateOnce().finally(()=>{gdhApplyInFlight=null;});return gdhApplyInFlight;
}
async function gdhApplyPendingUpdateOnce(){
 const {gdhUpdatePending:pending}=await chrome.storage.local.get('gdhUpdatePending');
 if(!pending)return;
 // A worker restart during installation must not start a second update or reload pages.
 if(pending.phase!=='reload')return;
 gdhUpdateState={phase:'reloading',version:pending.version};
 await chrome.storage.local.remove('gdhUpdatePending');
 const current=chrome.runtime.getManifest().version;
 if(current!==pending.version||Date.now()-pending.createdAt>300000){gdhUpdateState={phase:'failed',code:'APPLY_FAILED',version:pending.version};await chrome.storage.local.set({gdhLastUpdateFailure:{code:'APPLY_FAILED',version:pending.version,at:Date.now()}});return;}
 const tabs=await chrome.tabs.query({url:['https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/*','https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/*']});let reloaded=0;
 for(const target of pending.targets||[]){
  if(!tabs.some(tab=>tab.id===target.tabId))continue;
  try{
   const check=await gdhUpdateWait(chrome.scripting.executeScript({target:{tabId:target.tabId,documentIds:[target.documentId]},func:()=>true}));
   if(check[0]?.documentId===target.documentId){await chrome.tabs.reload(target.tabId);reloaded++;}
  }catch{}
 }
 gdhUpdateState={phase:'done',version:current,reloaded,skipped:(pending.targetCount||0)-reloaded};
 try{
  const guide=await chrome.tabs.get(pending.guideTabId);
  if(guide.url?.startsWith(chrome.runtime.getURL('update.html')))await chrome.tabs.update(guide.id,{url:chrome.runtime.getURL('update.html?done=1&reloaded='+reloaded+'&skipped='+gdhUpdateState.skipped+'&lang='+(pending.language==='en'?'en':'ja'))});
 }catch{}
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(!gdhUpdateClient(sender)||!['GDH_UPDATE_START','GDH_UPDATE_STATUS','GDH_UPDATE_PING','GDH_UPDATE_MANAGER','GDH_UPDATE_SWITCH_ENVIRONMENT','GDH_UPDATE_MANUAL_BEGIN','GDH_UPDATE_MANUAL_CHUNK','GDH_UPDATE_MANUAL_START','GDH_UPDATE_MANUAL_ABORT'].includes(message?.type))return;
 (async()=>{
  let manualTransfer=null;
  if(message.type.startsWith('GDH_UPDATE_MANUAL_')){
   if(!gdhManualOwner(sender))return {ok:false,code:'INVALID_REQUEST'};
   if(message.type==='GDH_UPDATE_MANUAL_BEGIN'){
    if(gdhManualBusy()||gdhManualTransfer)return {ok:false,code:'BUSY'};
    if(!gdhIsNewer(message.version))return {ok:false,code:'UP_TO_DATE'};
    if(!Number.isInteger(message.length)||message.length<4||message.length>GDH_MANUAL_LIMIT||!/^[a-fA-F0-9]{64}$/.test(message.sha256||'')||message.confirmed!==true)return {ok:false,code:'INVALID_REQUEST'};
    const token=crypto.randomUUID();gdhManualTransfer={token,owner:sender.tab.id,version:message.version,sha256:message.sha256,bytes:new Uint8Array(message.length),offset:0,timer:setTimeout(gdhClearManualTransfer,180000)};return {ok:true,token};
   }
   const transfer=gdhManualTransfer;
   if(!transfer||transfer.owner!==sender.tab.id||transfer.token!==message.token)return {ok:false,code:'MANUAL_TRANSFER_LOST'};
   if(message.type==='GDH_UPDATE_MANUAL_ABORT'){gdhClearManualTransfer();return {ok:true};}
   if(message.type==='GDH_UPDATE_MANUAL_CHUNK'){
    if(typeof message.data!=='string'||message.data.length>262144)return {ok:false,code:'INVALID_REQUEST'};
    let data;try{data=atob(message.data);}catch{return {ok:false,code:'INVALID_REQUEST'};}
    if(!data.length||data.length>192*1024||transfer.offset+data.length>transfer.bytes.length)return {ok:false,code:'INVALID_REQUEST'};
    for(let i=0;i<data.length;i++)transfer.bytes[transfer.offset+i]=data.charCodeAt(i);transfer.offset+=data.length;return {ok:true};
   }
   if(message.confirmed!==true||transfer.offset!==transfer.bytes.length||!gdhIsNewer(transfer.version))return {ok:false,code:'INVALID_REQUEST'};
   if(gdhManualBusy())return {ok:false,code:'BUSY'};
   manualTransfer=transfer;gdhClearManualTransfer();message={...message,version:transfer.version,environment:'manual'};
  }
  if(message.type==='GDH_UPDATE_STATUS'){const last=(await chrome.storage.local.get('gdhLastUpdateFailure')).gdhLastUpdateFailure;return {...gdhUpdateState,currentVersion:chrome.runtime.getManifest().version,lastFailure:last};}
  if(message.type==='GDH_UPDATE_MANAGER'){
   if(!['Edge','Chrome'].includes(message.browser))return {ok:false};
   await chrome.tabs.create({url:message.browser==='Edge'?'edge://extensions/':'chrome://extensions/'});return {ok:true};
  }
  if(message.type==='GDH_UPDATE_SWITCH_ENVIRONMENT'){
   if(gdhUpdatePort||['preparing','installing','reloading'].includes(gdhUpdateState.phase)||typeof liveBusy!=='undefined'&&liveBusy)return {ok:false,code:'BUSY'};
   if(!['AdminDev','AdminGit'].includes(message.password))return {ok:false,code:'INVALID_REQUEST'};
   try{const result=await gdhNativeRequest({action:'switchMode',password:message.password});if(result?.ok&&message.password==='AdminDev'){await chrome.storage.local.set({gdhDeveloperModeChanged:Date.now()});await chrome.tabs.create({url:result.developmentMode?'https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/home':'https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/home'});}return result;}catch{return {ok:false,code:'HELPER_REQUIRED'};}
  }
  if(message.type==='GDH_UPDATE_PING'){
   if(gdhUpdatePort)return {ok:false,code:'BUSY'};
   try{return await gdhNativeRequest({action:'ping'});}catch{return {ok:false,code:'HELPER_REQUIRED'};}
  }
  if((!manualTransfer&&!['production','development','personal'].includes(message.environment))||message.confirmed!==true||!/^\d+\.\d+\.\d+$/.test(message.version||''))return {ok:false,code:'INVALID_REQUEST'};
  const targetVersion=message.version.split('.').map(Number),currentVersion=chrome.runtime.getManifest().version.split('.').map(Number);
  const different=targetVersion.findIndex((value,index)=>value!==currentVersion[index]);
  if(different<0||targetVersion[different]<currentVersion[different])return {ok:false,code:'UP_TO_DATE'};
  if(gdhUpdatePort||['preparing','installing','reloading'].includes(gdhUpdateState.phase)||typeof liveBusy!=='undefined'&&liveBusy)return {ok:false,code:'BUSY'};
  gdhUpdateState={phase:'preparing',version:message.version};await chrome.storage.local.remove('gdhLastUpdateFailure');
  const tabs=await chrome.tabs.query({url:['https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/*','https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/*']});
  const eligible=tabs.filter(tab=>tab.id===message.tabId),targets=[];
  for(const tab of eligible){try{const result=await gdhUpdateWait(chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>true}));if(typeof result[0]?.documentId==='string')targets.push({tabId:tab.id,documentId:result[0].documentId});}catch{}}
  const language=message.language==='en'?'en':'ja';
  const guide=manualTransfer?{id:sender.tab.id}:await chrome.tabs.create({url:chrome.runtime.getURL('update.html?lang='+language+'&sourceTab='+encodeURIComponent(message.tabId||''))});
  gdhUpdateState={phase:'installing',version:message.version};
  await chrome.storage.local.set({gdhUpdatePending:{phase:'installing',version:message.version,createdAt:Date.now()}});
  // The UI receives an immediate acknowledgement; the native port owns the long task.
  gdhStartNativeUpdate(message,manualTransfer).then(async result=>{
   if(result?.ok!==true||result.version!==message.version)throw Error(result?.code||'UPDATE_FAILED');
   gdhUpdateState={phase:'reloading',version:message.version};
   await chrome.storage.local.set({gdhUpdatePending:{phase:'reload',version:message.version,createdAt:Date.now(),targets,targetCount:eligible.length,guideTabId:guide.id,language}});
   chrome.runtime.reload();
  }).catch(async error=>{
   await chrome.storage.local.remove('gdhUpdatePending');
   gdhUpdateState={phase:error.message==='HELPER_REQUIRED'?'helper-required':'failed',code:gdhDiagnosticCode(error),environment:message.environment,version:message.version};
   await chrome.storage.local.set({gdhLastUpdateFailure:{code:gdhUpdateState.code,environment:message.environment,version:message.version,at:Date.now()}});
  });
  return {ok:true};
 })().then(value=>{try{respond(value);}catch{}},()=>{if(gdhUpdateState.phase==='preparing')gdhUpdateState={phase:'failed',code:'UPDATE_FAILED'};try{respond({ok:false,code:'UPDATE_FAILED'});}catch{}});
 return true;
});
chrome.runtime.onInstalled?.addListener(()=>gdhApplyPendingUpdate().catch(()=>{}));
chrome.runtime.onStartup?.addListener(()=>gdhApplyPendingUpdate().catch(()=>{}));
gdhApplyPendingUpdate().catch(()=>{});
