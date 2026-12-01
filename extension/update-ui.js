/* Non-blocking startup check: pinned public metadata, no cookies or GDH data. */
(function(){
 'use strict';
 let config=null;
 const tr=(ja,en)=>document.documentElement.lang==='en'?en:ja;
 const compare=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i]?1:-1;return 0;};
 const current=chrome.runtime.getManifest().version;
 let latest=null,banner=null,busy=false;
 const panel=document.createElement('section');panel.className='gdh-update-check';
 const status=document.createElement('p');status.setAttribute('role','status');
 const retry=document.createElement('button');retry.type='button';
 const manual=document.createElement('a');manual.href=chrome.runtime.getURL('update.html');manual.target='_blank';manual.rel='noopener';
 const selector=document.createElement('select');selector.className='gdh-environment-select';selector.hidden=true;
 const switchStatus=document.createElement('span');switchStatus.setAttribute('role','status');
 selector.addEventListener('change',async()=>{
  const target=selector.value;selector.disabled=true;switchStatus.textContent='';
  try{
   const result=await chrome.runtime.sendMessage({type:'GDH_UPDATE_SWITCH_ENVIRONMENT',environment:target});
   if(!result?.ok)throw Error('SWITCH_FAILED');
   await check(true);
  }catch{switchStatus.textContent=tr('環境変更に失敗しました。更新ヘルパーと設定ファイルを確認してください。','Unable to switch environment. Check the update helper and configuration.');}
  finally{show();}
 });
 panel.append(status,retry,manual,selector,switchStatus);document.body.append(panel);
 let state='checking',detail='';
 function show(){
  const labels={checking:tr('最新版を確認中…','Checking for updates…'),current:tr('最新版です。','Up to date.'),available:tr('最新版があります。','Update available.'),failed:tr('更新確認に失敗しました。','Update check failed.')};
  status.textContent=(config?.environment==='personal'?tr('個人開発 · ','Personal · '):config?.environment==='development'?tr('開発環境 · ','Development · '):'')+'v'+current+' · '+labels[state]+(detail?' ('+detail+')':'');
  retry.textContent=tr('再確認','Check again');retry.disabled=busy;
  manual.textContent=tr('更新・設定','Updates and setup');
  selector.hidden=!(config?.role>=2);selector.disabled=busy;
  if(!selector.hidden){
   selector.setAttribute('aria-label',tr('利用環境','Update environment'));
   selector.replaceChildren(...gdhAllowedEnvironments(config.role).map(value=>{const option=document.createElement('option');option.value=value;option.textContent=value==='personal'?tr('個人開発','Personal'):value==='development'?tr('開発環境','Development'):tr('本番環境','Production');return option;}));
   selector.value=config.environment;
  }
 }
 retry.addEventListener('click',()=>check(true));
 function draw(){
  if(!latest||compare(latest,current)<=0){banner?.remove();banner=null;return;}
  banner?.remove();banner=document.createElement('section');banner.className='gdh-update-banner';banner.setAttribute('role','status');
  const text=document.createElement('p');text.textContent=tr('最新版があります。バージョンアップしますか？','A newer version is available. Update now?')+' '+current+' → '+latest;
  const note=document.createElement('p');note.className='gdh-update-note';note.textContent=tr('更新後、このGDH画面を自動で再読み込みします。','This GDH page will reload automatically after updating.');
  const actions=document.createElement('div');actions.className='gdh-update-actions';
  const yes=document.createElement('button');yes.type='button';yes.textContent=tr('はい','Yes');yes.addEventListener('click',async()=>{
   yes.disabled=true;
   try{
    let tab=await chrome.tabs.getCurrent();if(!tab)[tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(location.pathname==='/viewer.html'){const source=await chrome.runtime.sendMessage({type:'GDH_VIEWER_CONTEXT'});tab=source?.ok?{id:source.sourceTabId}:null;}
    const result=await chrome.runtime.sendMessage({type:'GDH_UPDATE_START',confirmed:true,version:latest,environment:config.environment,language:document.documentElement.lang==='en'?'en':'ja',tabId:tab?.id});
    if(!result?.ok){text.textContent=tr('取得・点検中は更新できません。完了後にお試しください。','Finish the current retrieval before updating.');yes.disabled=false;}
   }catch{text.textContent=tr('更新案内を開き直してください。','Reopen the update guide.');yes.disabled=false;}
  });
  const no=document.createElement('button');no.type='button';no.className='secondary';no.textContent=tr('後で','Later');no.addEventListener('click',()=>{banner.remove();banner=null;latest=null;});
  actions.append(yes,no);banner.append(text,note,actions);document.body.prepend(banner);
 }
 async function check(force=false){
  if(busy)return;busy=true;state='checking';detail='';show();
  try{config=null;await load(force);}catch(error){latest=null;banner?.remove();banner=null;state='failed';detail=error.name==='AbortError'?'TIMEOUT':/^HTTP \d{3}$/.test(error.message)?error.message:error.name==='SyntaxError'||['INVALID_RESPONSE','INVALID_CONFIG'].includes(error.message)?'INVALID_RESPONSE':'NETWORK';}
  finally{busy=false;show();}
 }
 function received(){state=compare(latest,current)>0?'available':'current';draw();}
 async function load(force){
  config=await gdhLoadUpdateConfig();
  const {[config.cacheKey]:cached}=await chrome.storage.local.get(config.cacheKey);
  if(!force&&cached&&Date.now()-cached.checkedAt<300000&&/^\d+\.\d+\.\d+$/.test(cached.version)){latest=cached.version;received();return;}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
  try{
   const response=await fetch(config.endpoint,{credentials:'omit',redirect:config.environment==='personal'?'follow':'error',cache:'no-store',signal:controller.signal,headers:{Accept:'application/json'}});
   if(!response.ok)throw Error('HTTP '+response.status);
   const release=await response.json();
   latest=gdhValidateUpdateRelease(release,config).version;
   await chrome.storage.local.set({[config.cacheKey]:{checkedAt:Date.now(),version:latest}});received();
  }finally{clearTimeout(timer);}
 }
 new MutationObserver(()=>{show();draw();}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 check().catch(()=>{});
})();
