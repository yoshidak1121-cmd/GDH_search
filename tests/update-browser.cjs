'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const environment=process.env.TEST_GDH_UPDATE_CHANNEL||'production',personal=environment==='personal',development=environment==='development';
const extension=path.resolve('dist/GDH_Search_Extension'),manifestFile=path.join(extension,'manifest.json');
(async()=>{
 const original=fs.readFileSync(manifestFile,'utf8'),current=JSON.parse(original).version;
 const configFile=path.join(extension,'gdh-config.jsonc'),originalConfig=fs.readFileSync(configFile,'utf8');fs.writeFileSync(configFile,JSON.stringify({role:personal?3:development?2:1,environment})+' // test comment');
 const parts=current.split('.').map(Number);parts[2]++;const next=parts.join('.');
 const prefix=personal?'https://github.com/yoshidak1121-cmd/GDH_search/releases/download/v'+next+'/':development?'https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/':'https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/';
 const endpoint=personal?'https://github.com/yoshidak1121-cmd/GDH_search/releases/latest/download/gdh-release-personal.json':prefix+'gdh-release.json';
 const release={tag_name:'v'+next,draft:false,prerelease:false,assets:['GDH_Search_Setup_v'+next+'.zip'].map(name=>({name,browser_download_url:prefix+name,sha256:'a'.repeat(64)}))};
 const context=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,ignoreDefaultArgs:['--disable-extensions'],args:['--enable-unsafe-extension-debugging']});
 try{
  let loads=0,checks=0,checkFailure=true;const otherRequests=[];
  const origin=development?'https://global-service-dev.fa-cnc.idc-t.melco.co.jp':'https://global-service.fa-cnc.idc-t.melco.co.jp';
  await context.addCookies([{name:'fixture_session',value:'synthetic',url:new URL(endpoint).origin,secure:true,sameSite:'None'}]);
  await context.route(/^https?:/,async route=>{
   const url=new URL(route.request().url());
   if(url.href===endpoint){checks++;if(checkFailure)return route.fulfill({status:403,body:'rate limited'});const headers=await route.request().allHeaders();if(personal)assert(!headers.cookie?.includes('fixture_session'));else assert(headers.cookie?.includes('fixture_session=synthetic'));return route.fulfill({contentType:'application/json',body:JSON.stringify(release)});}
   if(url.href===origin+'/cncservice/synthetic-update'){
    loads++;return route.fulfill({contentType:'text/html',body:'<!doctype html><h1>Fixture '+loads+'</h1><form id="frmmain" method="post"><input name="dataview_cd" value="synthetic-view"></form>'});
   }
   otherRequests.push(url.href);return route.abort();
  });
  const extensionsPage=await context.newPage();await extensionsPage.goto('chrome://extensions/');
  const developerMode=extensionsPage.locator('extensions-toolbar #devMode');await developerMode.waitFor();
  if(!await developerMode.evaluate(element=>element.checked))await developerMode.click();
  assert.equal(await developerMode.evaluate(element=>element.checked),true);
  const cdp=await context.browser().newBrowserCDPSession();const registered=await cdp.send('Extensions.loadUnpacked',{path:extension});
  const host=await context.newPage();await host.goto(origin+'/cncservice/synthetic-update');
  const viewerPromise=context.waitForEvent('page');await host.locator('#gdh-search-extension-button').click();
  const frame=await viewerPromise;await frame.waitForLoadState();
  await frame.locator('.gdh-update-status-line>p').filter({hasText:'更新確認に失敗しました'}).waitFor();
  const diagnostic=frame.locator('details.gdh-update-diagnostic');await diagnostic.waitFor();
  assert.equal(await diagnostic.evaluate(el=>el.open),false);
  await diagnostic.locator('summary').click();
  await diagnostic.locator('pre').filter({hasText:'METADATA_HTTP_403'}).waitFor();
  assert.equal(await diagnostic.locator('a').getAttribute('href'),endpoint);
  await diagnostic.locator('summary').click();assert.equal(await diagnostic.evaluate(el=>el.open),false);
  const manualPagePromise=context.waitForEvent('page');await frame.getByRole('button',{name:'手動更新',exact:true}).click();const manualPage=await manualPagePromise;
  await manualPage.locator('#manualZip').waitFor();
  const makeZip=(version,name='GDH 機械情報 拡張検索')=>require('node:child_process').execFileSync('python3',['-c','import io,zipfile,json,sys\nb=io.BytesIO()\nwith zipfile.ZipFile(b,"w",zipfile.ZIP_DEFLATED) as z:\n z.writestr("GDH_Search_Setup/Setup.ps1","# synthetic")\n z.writestr("GDH_Search_Setup/GDH_Search_Extension/manifest.json",json.dumps({"name":sys.argv[2],"version":sys.argv[1],"manifest_version":3}))\nsys.stdout.buffer.write(b.getvalue())',version,name]);
  await manualPage.locator('#manualZip').setInputFiles({name:'wrong.zip',mimeType:'application/zip',buffer:makeZip(next,'Other extension')});await manualPage.locator('#manualPreview').filter({hasText:'MANUAL_MANIFEST'}).waitFor();assert(await manualPage.locator('#manualInstall').isDisabled());
  await manualPage.locator('#manualZip').setInputFiles({name:'old.zip',mimeType:'application/zip',buffer:makeZip(current)});await manualPage.locator('#manualPreview').filter({hasText:'UP_TO_DATE'}).waitFor();assert(await manualPage.locator('#manualInstall').isDisabled());
  await manualPage.locator('#manualZip').setInputFiles({name:'renamed.zip',mimeType:'application/zip',buffer:makeZip(next)});await manualPage.locator('#manualPreview').filter({hasText:'v'+current+' → v'+next}).waitFor();assert(await manualPage.locator('#manualInstall').isEnabled());
  manualPage.once('dialog',dialog=>dialog.dismiss());await manualPage.locator('#manualInstall').click();await manualPage.close();
  assert.equal(await frame.locator('.gdh-update-banner').count(),0);
  assert.equal(await frame.locator('.gdh-developer-button').isVisible(),true);
  await frame.locator('.gdh-developer-button').click();
  assert.equal(await frame.locator('.gdh-access-dialog input[type=password]').isVisible(),true);
  await frame.getByRole('button',{name:'閉じる',exact:true}).click();
  await frame.locator('body').evaluate(environment=>chrome.storage.local.set({[{personal:'gdhPersonalReleaseInfo',development:'gdhDevelopmentReleaseInfo',production:'gdhInternalReleaseInfo'}[environment]]:{checkedAt:Date.now(),version:chrome.runtime.getManifest().version}}),environment);
  checkFailure=false;await frame.getByRole('button',{name:'リトライ',exact:true}).click();
  await frame.locator('.gdh-update-banner').filter({hasText:'最新版があります'}).waitFor();assert.equal(checks,2);
  await frame.locator('body').evaluate(()=>chrome.runtime.sendMessage({type:'GDH_UPDATE_STATUS'}));
  let worker,ready=false;
  for(let attempt=0;attempt<30&&!ready;attempt++){
   worker=context.serviceWorkers().filter(item=>item.url().startsWith('chrome-extension://'+registered.id+'/')).at(-1);
   if(worker)try{await worker.evaluate(({endpoint,release,personal})=>{
   if(!personal){
    const realFetch=globalThis.fetch;
    globalThis.fetch=async (url,options)=>{
     if(url===endpoint||url===release.assets[0].browser_download_url){
      if(options.credentials!=='include'||options.redirect!=='manual')throw Error('Expected authenticated internal fetch');
      if(url===endpoint)return new Response(JSON.stringify(release),{headers:{'Content-Type':'application/json'}});
      return new Response(new Uint8Array([80,75,3,4,1,2,3]),{headers:{'Content-Type':'application/zip'}});
     }
     return realFetch(url,options);
    };
   }
   chrome.runtime.connectNative=()=>{
    let receive;
    globalThis.fixtureNativeMessages=[];
    const port={onMessage:{addListener:listener=>receive=listener},onDisconnect:{addListener(){}},disconnect(){},postMessage:message=>{globalThis.fixtureNativeMessages.push(message);if(message.action==='updateBrowser')queueMicrotask(()=>receive({type:'ready'}));if(message.action==='chunk')queueMicrotask(()=>receive({type:'ack'}));}};
    globalThis.fixtureNativeReply=message=>receive(message);return port;
   };
   },{endpoint,release,personal});ready=true;}catch{}
   if(!ready)await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert(ready,'Registered unpacked extension worker ready');
  const guidePromise=context.waitForEvent('page');await frame.getByRole('button',{name:'更新',exact:true}).click();
  const guide=await guidePromise;await guide.waitForLoadState();
  await guide.locator('#updateStatus').filter({hasText:'取得・確認'}).waitFor();
  let messages=[];
  for(let i=0;i<100;i++){messages=await worker.evaluate(()=>globalThis.fixtureNativeMessages||[]);if(personal?messages.length:messages.some(m=>m.action==='finish'))break;await new Promise(resolve=>setTimeout(resolve,100));}
  if(personal)assert.deepEqual(messages,[{action:'update',version:next,environment}]);
  else{assert.deepEqual(messages[0],{action:'updateBrowser',version:next,environment,release,length:7});assert.deepEqual(Buffer.from(messages[1].data,'base64'),Buffer.from([80,75,3,4,1,2,3]));assert.deepEqual(messages[2],{action:'finish'});}

  assert.equal(loads,1);
  // The synthetic helper replaces only this ignored build manifest, then reports success.
  fs.writeFileSync(manifestFile,JSON.stringify({...JSON.parse(original),version:next}));
  await worker.evaluate(version=>{setTimeout(()=>globalThis.fixtureNativeReply({ok:true,version}),10);},next);
  await host.getByRole('heading',{name:'Fixture 2',exact:true}).waitFor({timeout:30000});
  assert.equal(loads,2);assert.deepEqual(otherRequests,[]);
  const newWorker=context.serviceWorkers().filter(item=>item.url().startsWith('chrome-extension://'+registered.id+'/')).at(-1);assert(newWorker);
  const state=await newWorker.evaluate(()=>gdhUpdateState);assert.equal(state.phase,'done');assert.equal(state.reloaded,1);
  const pending=await newWorker.evaluate(()=>chrome.storage.local.get('gdhUpdatePending'));assert.equal(pending.gdhUpdatePending,undefined);
  if(!guide.isClosed())await guide.locator('#updateStatus').filter({hasText:'更新完了'}).waitFor();
  console.log('PASS: visible HTTP failure, manual retry bypasses cache, authenticated internal metadata and cookie-free GitHub metadata, exact update prompt, Yes starts native version and environment request, replaced files are reloaded, original GDH document receives exactly one automatic F5, pending state cleared');
 }finally{await context.close();fs.writeFileSync(manifestFile,original);fs.writeFileSync(configFile,originalConfig);}
})().catch(error=>{console.error(error);process.exitCode=1;});
