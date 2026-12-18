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
 const manual=document.createElement('button');manual.type='button';manual.hidden=true;
 async function sourceTab(){let tab=await chrome.tabs.getCurrent();if(!tab)[tab]=await chrome.tabs.query({active:true,currentWindow:true});if(location.pathname==='/viewer.html'){const source=await chrome.runtime.sendMessage({type:'GDH_VIEWER_CONTEXT'});tab=source?.ok?{id:source.sourceTabId}:null;}return tab?.id;}
 manual.addEventListener('click',async()=>{let id;try{id=await sourceTab();}catch{}await chrome.tabs.create({url:chrome.runtime.getURL('update.html?manual=1&lang='+(document.documentElement.lang==='en'?'en':'ja')+'&sourceTab='+encodeURIComponent(id||''))});});
 const developerButton=document.createElement('button');developerButton.type='button';developerButton.className='gdh-developer-button';developerButton.hidden=true;
 const sourceLabel=document.createElement('label'),sourceName=document.createElement('span'),source=document.createElement('select');
 sourceLabel.append(sourceName,source);
 source.add(new Option('GitHub','UseGitHub'));source.add(new Option('','UseInternal'));
 source.addEventListener('change',async()=>{
  if(busy||!config)return;
  const target=source.value;
  source.disabled=true;switchStatus.textContent='';
  try{
   const result=await chrome.runtime.sendMessage({type:'GDH_UPDATE_SWITCH_ENVIRONMENT',password:target});
   if(!result?.ok)throw Error();
   if(!busy)await check(true);
  }catch{
   switchStatus.textContent=tr('更新先を変更できません。更新ヘルパーを確認してください。','Could not change source. Check the update helper.');
   show();
  }
 });
 const switchStatus=document.createElement('span');switchStatus.setAttribute('role','status');
 const dialog=document.createElement('dialog');dialog.className='gdh-access-dialog';
 const heading=document.createElement('h2'),passwordLabel=document.createElement('label'),password=document.createElement('input'),confirm=document.createElement('button'),cancel=document.createElement('button'),message=document.createElement('p');
 password.type='password';password.autocomplete='off';password.maxLength=32;message.setAttribute('role','status');
 passwordLabel.append(password);confirm.type=cancel.type='button';
 dialog.append(heading,passwordLabel,confirm,cancel,message);document.body.append(dialog);
 developerButton.addEventListener('click',()=>{
  if(!config)return;
  heading.textContent=tr('開発者用モード','Developer modes');
  if(passwordLabel.firstChild===password)passwordLabel.insertBefore(document.createTextNode(tr('切替コード：','Mode code: ')),password);
  password.setAttribute('aria-label',tr('パスワード','Password'));
  confirm.textContent=tr('切り替え','Switch');cancel.textContent=tr('閉じる','Close');message.textContent='';password.value='';dialog.showModal();password.focus();
 });
 cancel.addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{password.value='';message.textContent='';});
 confirm.addEventListener('click',async()=>{
  if(!password.value||confirm.disabled)return;
  confirm.disabled=true;const secret=password.value;password.value='';
  try{
   const result=await chrome.runtime.sendMessage({type:'GDH_UPDATE_SWITCH_ENVIRONMENT',password:secret});
   if(!result?.ok){message.textContent=tr('切替コードを確認してください。','Check the mode code.');return;}
   dialog.close();latest=null;draw();await check(true);
  }catch{message.textContent=tr('環境変更に失敗しました。','Unable to switch environment.');}
  finally{confirm.disabled=false;}
 });
 password.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();confirm.click();}});
 const diagnostic=document.createElement('details');diagnostic.className='gdh-update-diagnostic';diagnostic.hidden=true;const diagnosticSummary=document.createElement('summary'),diagnosticBody=document.createElement('div');diagnostic.append(diagnosticSummary,diagnosticBody);
 const statusLine=document.createElement('div');statusLine.className='gdh-update-status-line';statusLine.append(status,diagnostic);panel.append(statusLine,sourceLabel,retry,manual,developerButton,switchStatus);document.body.append(panel);
 let pending=false,state='checking',detail='';
 function show(){
  const labels={checking:tr('最新版を確認中…','Checking for updates…'),current:tr('最新版です。','Up to date.'),available:tr('最新版があります。','Update available.'),failed:tr('更新確認に失敗しました。','Update check failed.')};
  status.textContent=(config?.developmentMode?tr('開発環境 · ','Development · '):'')+(config?.environment==='personal'?'GitHub · ':'')+'v'+current+' · '+labels[state];
  diagnosticSummary.textContent=tr('詳細','Details');diagnostic.hidden=!detail;
  if(typeof gdhRenderUpdateDiagnostic==='function')gdhRenderUpdateDiagnostic(diagnosticBody,detail,config,'check',current,document.documentElement.lang==='en',latest);else if(detail)diagnosticBody.textContent=detail;
  if(!detail)diagnostic.open=false;
  retry.textContent=state==='failed'?tr('リトライ','Retry'):tr('更新','Update');retry.disabled=busy;retry.hidden=state==='available';
  manual.textContent=tr('手動更新','Manual update');manual.hidden=state!=='failed'&&!detail;
  document.querySelectorAll('[data-developer-only]').forEach(element=>{element.hidden=!(config?.developmentMode&&config.role>=2);});
  sourceName.textContent=tr('更新先 ','Update source ');
  source.options[1].textContent=config?.developmentMode?tr('社内サーバー（開発）','Internal (development)'):tr('社内サーバー','Internal server');
  source.disabled=busy||!config;
  if(config)source.value=config.environment==='personal'?'UseGitHub':'UseInternal';
  developerButton.hidden=false;developerButton.disabled=busy||!config;developerButton.textContent=config?.developmentMode?tr('開発環境モード','Development mode'):tr('開発者用','Developer');
 }
 retry.addEventListener('click',()=>check(true));
 function draw(){
  if(!latest||compare(latest,current)<=0){banner?.remove();banner=null;return;}
  banner?.remove();banner=document.createElement('section');banner.className='gdh-update-banner';banner.setAttribute('role','status');
  const text=document.createElement('p');text.textContent=tr('最新版があります。バージョンアップしますか？','A newer version is available. Update now?')+' '+current+' → '+latest;
  const note=document.createElement('p');note.className='gdh-update-note';note.textContent=tr('更新後、このGDH画面を自動で再読み込みします。','This GDH page will reload automatically after updating.');
  const actions=document.createElement('div');actions.className='gdh-update-actions';
  const yes=document.createElement('button');yes.type='button';yes.textContent=tr('更新','Update');yes.addEventListener('click',async()=>{
   yes.disabled=true;
   try{
    const tabId=await sourceTab();
    const result=await chrome.runtime.sendMessage({type:'GDH_UPDATE_START',confirmed:true,version:latest,environment:config.environment,language:document.documentElement.lang==='en'?'en':'ja',tabId});
    if(!result?.ok){detail=gdhDiagnosticCode(result?.code);text.textContent=gdhDiagnosticText(detail,document.documentElement.lang==='en');yes.disabled=false;show();}
   }catch{text.textContent=tr('更新案内を開き直してください。','Reopen the update guide.');yes.disabled=false;}
  });
  const no=document.createElement('button');no.type='button';no.className='secondary';no.textContent=tr('後で','Later');no.addEventListener('click',()=>{banner.remove();banner=null;latest=null;state='current';show();});
  actions.append(yes,no);banner.append(text,note,actions);document.body.prepend(banner);
 }
 async function check(force=false){
  if(busy)return;latest=null;draw();busy=true;state='checking';detail='';show();
  try{config=null;await load(force);}catch(error){latest=null;banner?.remove();banner=null;state='failed';detail=typeof gdhDiagnosticCode==='function'?gdhDiagnosticCode(error):'UI_SCRIPT_MISSING';}
  finally{busy=false;show();if(pending){pending=false;check(true);}}
 }
 function received(){state=compare(latest,current)>0?'available':'current';draw();}
 async function load(force){
  config=await gdhLoadUpdateConfig();
  const {[config.cacheKey]:cached}=await chrome.storage.local.get(config.cacheKey);
  if(!force&&cached&&Date.now()-cached.checkedAt<300000&&/^\d+\.\d+\.\d+$/.test(cached.version)){latest=cached.version;received();return;}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
  try{
   latest=(await gdhFetchUpdateRelease(config,controller.signal)).version;
   await chrome.storage.local.set({[config.cacheKey]:{checkedAt:Date.now(),version:latest}});received();
  }finally{clearTimeout(timer);}
 }
 chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(changes.gdhDeveloperModeChanged||changes.gdhUpdateSourceChanged)){if(busy)pending=true;else check(true);};});
 new MutationObserver(()=>{show();draw();}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 check().catch(()=>{});
})();
