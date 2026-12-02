'use strict';
{
 const edge=/\bEdg\//.test(navigator.userAgent)||navigator.userAgentData?.brands?.some(item=>item.brand==='Microsoft Edge');
 const browser=edge?'Edge':'Chrome',english=new URLSearchParams(location.search).get('lang')==='en';
 const tr=(ja,en)=>english?en:ja;
 const $=id=>document.getElementById(id);
 const params=new URLSearchParams(location.search),current=chrome.runtime.getManifest().version;
 $('browserBadge').textContent=browser;
 if(english){
  document.documentElement.lang='en';document.title='GDH Update';document.querySelector('h1').textContent='Update GDH Search';
  const steps=['Download and verify the latest release','Replace the application folder and remove obsolete application files','Automatically reload the extension and the original GDH page'];
  [...$('automaticSteps').children].forEach((element,index)=>element.textContent=steps[index]);
  $('helperSetup').querySelector('h2').textContent='One-time setup';
  $('helperSetup').querySelector('p').textContent='Register the Windows update helper once. Future updates need only Yes. No desktop files are created.';
  const items=$('helperSetup').querySelectorAll('li'),download=items[0].querySelector('a');download.textContent='Download the latest Setup ZIP';items[0].replaceChildren(download,document.createTextNode(' and extract all files.'));items[1].textContent='Run Install.bat.';
  $('manualTitle').textContent='Manual update';$('manualHelp').textContent='Choose a GDH Setup ZIP from a trusted distribution source. No extraction or JSON required. Publisher SHA256 cannot be verified offline.';$('manualFileLabel').textContent='Setup ZIP';$('manualInstall').textContent='Update';
  $('openManager').textContent='Open extension management';$('testHelper').textContent='Test helper connection';$('browserHelp').textContent='Official browser setup instructions';
  document.querySelector('main>p:last-child').textContent='CSV features remain available. No GDH records or credentials are sent to GitHub or the update helper.';
 }

 let diagnosticConfig=null;gdhLoadUpdateConfig().then(value=>{diagnosticConfig=value;}).catch(()=>{});
 function showDiagnostic(code,stage='install',target,environment){const panel=$('updateDiagnosticPanel');panel.hidden=!code;if(!code)panel.open=false;$('updateDiagnosticSummary').textContent=tr('更新エラーの詳細','Update error details');const config=environment==='manual'?{environment:'manual'}:environment&&GDH_UPDATE_CHANNELS[environment]?{environment,...GDH_UPDATE_CHANNELS[environment]}:diagnosticConfig;gdhRenderUpdateDiagnostic($('updateDiagnostic'),code,config,stage,chrome.runtime.getManifest().version,english,target);}
 let selected=null,selectGeneration=0,manualBusy=false,pollTimer=null;
 function manualControls(){ $('manualZip').disabled=manualBusy;$('manualInstall').disabled=manualBusy||!selected;}
 function manualError(error){const code=gdhDiagnosticCode(error);$('manualPreview').textContent=tr('手動更新に失敗しました。','Manual update failed.')+' ('+code+')';showDiagnostic(code,'manual',selected?.version,'manual');}
 $('manualZip').addEventListener('change',async()=>{
  const generation=++selectGeneration;selected=null;manualControls();showDiagnostic(null);
  const file=$('manualZip').files[0];if(!file){$('manualPreview').textContent='';return;}
  $('manualPreview').textContent=tr('ZIPを確認しています…','Checking ZIP…');
  try{
   if(!/\.zip$/i.test(file.name))throw Error('MANUAL_MANIFEST');
   if(file.size>100*1024*1024)throw Error('PACKAGE_TOO_LARGE');
   let bytes;try{bytes=new Uint8Array(await file.arrayBuffer());}catch{throw Error('MANUAL_FILE_READ');}
   const info=await gdhInspectLocalZip(bytes,current);
   if(generation!==selectGeneration)return;
   selected={...info,bytes};$('manualPreview').textContent='v'+current+' → v'+info.version;
  }catch(error){if(generation===selectGeneration)manualError(error);}
  finally{if(generation===selectGeneration)manualControls();}
 });
 $('manualInstall').addEventListener('click',async()=>{
  if(manualBusy||!selected)return;
  if(!window.confirm(tr('v'+current+' → v'+selected.version+' に更新しますか？\n配布元のSHA256は未照合です。信頼できるZIPのみ実行してください。','Update v'+current+' to v'+selected.version+'?\nPublisher SHA256 is not verified. Use only a trusted ZIP.')))return;
  manualBusy=true;manualControls();showDiagnostic(null);let token;
  try{
   const {version,bytes,sha256}=selected;
   const start=await chrome.runtime.sendMessage({type:'GDH_UPDATE_MANUAL_BEGIN',version,length:bytes.length,sha256,confirmed:true});
   if(!start?.ok)throw Error(start?.code||'CHANNEL_FAILED');token=start.token;
   for(let offset=0;offset<bytes.length;offset+=192*1024){
    const chunk=bytes.subarray(offset,offset+192*1024);let binary='';for(let i=0;i<chunk.length;i+=8192)binary+=String.fromCharCode(...chunk.subarray(i,i+8192));
    const result=await chrome.runtime.sendMessage({type:'GDH_UPDATE_MANUAL_CHUNK',token,data:btoa(binary)});if(!result?.ok)throw Error(result?.code||'CHANNEL_FAILED');
    $('manualPreview').textContent=tr('ZIPを転送中：','Transferring ZIP: ')+Math.round(100*Math.min(offset+chunk.length,bytes.length)/bytes.length)+'%';
   }
   const source=Number(params.get('sourceTab'));const result=await chrome.runtime.sendMessage({type:'GDH_UPDATE_MANUAL_START',token,confirmed:true,language:english?'en':'ja',tabId:source>0&&Number.isInteger(source)?source:undefined});
   if(!result?.ok)throw Error(result?.code||'CHANNEL_FAILED');token=null;selected=null;$('manualZip').value='';$('manualPreview').textContent='';clearTimeout(pollTimer);poll();
  }catch(error){if(token)await chrome.runtime.sendMessage({type:'GDH_UPDATE_MANUAL_ABORT',token}).catch(()=>{});manualError(error);manualBusy=false;manualControls();}
 });
 const manual=$('manualSetupDownload');
 manual.addEventListener('click',async event=>{event.preventDefault();try{const config=await gdhLoadUpdateConfig();const release=await gdhFetchUpdateRelease(config);location.href=release.url;}catch(error){$('helperStatus').textContent=tr('更新ファイルを取得できません。','Cannot obtain the update package.')+' ('+gdhDiagnosticCode(error)+')';showDiagnostic(gdhDiagnosticCode(error),'manual-check');}});

 $('browserHelp').href=edge?'https://support.microsoft.com/ja-jp/edge/add-turn-off-or-remove-extensions-in-microsoft-edge':'https://support.google.com/chrome_webstore/answer/2664769?hl=ja';
 $('registrationStep').textContent=english?(browser+': keep Developer mode enabled and reload this extension. For a first installation, choose Load unpacked.'):edge?'Edgeの「開発者モード」をオンにし、本ツールの ↻ を押します。初回は「展開して読み込み」です。':'Chromeの「デベロッパーモード」をオンにし、本ツールの ↻ を押します。初回は「パッケージ化されていない拡張機能を読み込む」です。';
 $('openManager').addEventListener('click',()=>chrome.runtime.sendMessage({type:'GDH_UPDATE_MANAGER',browser}));
 $('testHelper').addEventListener('click',async()=>{
  $('testHelper').disabled=true;
  try{const result=await chrome.runtime.sendMessage({type:'GDH_UPDATE_PING'});if(!result?.ok)showDiagnostic(result?.code||'HELPER_REQUIRED','helper');else showDiagnostic(null);$('helperStatus').textContent=result?.ok?tr('接続できました。次回から自動更新できます。','Connected. Future updates can run automatically.'):tr('まだ接続できません。Install.batと本ツールの再読み込みを確認してください。','Not connected. Run Install.bat and reload this extension.');}
  catch{$('helperStatus').textContent=tr('拡張機能を再読み込みし、この画面を開き直してください。','Reload the extension and reopen this page.');}
  finally{$('testHelper').disabled=false;}
 });
 async function poll(){
  if(params.get('done')==='1'){$('updateStatus').textContent=english?(Number(params.get('reloaded'))>0?'Update complete. The original GDH page has reloaded.':Number(params.get('skipped'))>0?'Update complete. The original page changed or could not be confirmed; reload GDH manually if needed.':'Update complete. No GDH page was selected for reloading.'):Number(params.get('reloaded'))>0?'更新完了。起動元のGDH画面も再読み込みしました。':Number(params.get('skipped'))>0?'更新完了。起動元の状態を確認できなかったため、必要ならGDH画面を再読み込みしてください。':'更新完了。再読み込み対象のGDH画面はありませんでした。';return;}
  try{
   const state=await chrome.runtime.sendMessage({type:'GDH_UPDATE_STATUS'});
   const phases={preparing:'更新の準備中です…',installing:'最新版を取得・確認して入れ替えています…',reloading:'更新完了。拡張機能とGDH画面を再読み込みしています…',done:'更新が完了しました。',idle:'初回設定または更新手順を確認できます。','helper-required':'Windows更新ヘルパーの初回設定が必要です。',failed:'自動更新を完了できませんでした。下の手順で更新できます。'};
   const englishPhases={preparing:'Preparing the update…',installing:'Downloading, verifying and replacing files…',reloading:'Reloading the extension and GDH page…',done:'Update complete.',idle:'Review setup and update instructions.',
    'helper-required':'The Windows update helper needs one-time setup.',failed:'Automatic update did not finish. Use the steps below.'};
   $('updateStatus').textContent=state.phase==='failed'&&state.code==='AUTH_REQUIRED'?tr('GDHにログインしてから、再度更新してください。','Log in to GDH and try again.'):(english?englishPhases:phases)[state.phase]||tr('更新状況を確認しています…','Checking update status…');
   const failure=['failed','helper-required'].includes(state.phase)?state:state.phase==='idle'&&params.get('manual')!=='1'?state.lastFailure:null;
   if(failure?.code){showDiagnostic(failure.code,'install',failure.version,failure.environment);$('updateStatus').textContent=tr('自動更新に失敗しました。','Automatic update failed.')+' ('+gdhDiagnosticCode(failure.code)+')';}else showDiagnostic(null);
   const active=['preparing','installing','reloading'].includes(state.phase);
   $('manualUpdate').hidden=active||state.phase==='done';
   $('helperSetup').hidden=!['idle','helper-required','failed'].includes(state.phase)||params.get('manual')==='1'&&state.phase==='idle';
   manualBusy=active;manualControls();
   if(active)pollTimer=setTimeout(poll,1000);
  }catch{$('updateStatus').textContent=tr('拡張機能を再読み込みしています。少し待って、この画面を開き直してください。','The extension is reloading. Wait a moment and reopen this page.');}
 }
 poll();
}
