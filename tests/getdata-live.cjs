'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs'),vm=require('node:vm');
const scope={};vm.runInNewContext(fs.readFileSync('extension/getdata-catalog.js','utf8'),scope);
const catalog=scope.GdhMigrationCatalog.tables;
const {chromium}=require('playwright');
const origin='https://global-service-dev.fa-cnc.idc-t.melco.co.jp';
const rpc='/cncservice/tablemaintenance(2f)views(2f)table(5f)edit.jssprpc';
const columns=['contract_id','contract_no','contract_type','contract_period','contract_start_date','contract_end_date','contract_from_location_code','contractor_id','contract_notes','nc_serial_no','del_flg','ins_user_id','upd_user_id','ins_date','ins_id','ins_pgmid','upd_date','upd_id','upd_pgmid'];
(async()=>{
 const extension=path.resolve('dist/GDH_Search_Extension');const configFile=path.join(extension,'gdh-config.jsonc'),originalConfig=fs.readFileSync(configFile,'utf8');fs.writeFileSync(configFile,JSON.stringify({role:2,environment:'development',developmentMode:true}));
 const context=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 try{
  let mode='success',posts=[],blocked=[],release;
  const rows=Array.from({length:100},(_,i)=>({...Object.fromEntries(columns.map(c=>[c,c==='contract_notes'?'SYNTHETIC-PRIVATE-RECORD':null])),contract_id:i===0?'':i===1?'01':i===2?'1':i===3?1:'SYNTHETIC-ID-'+i,contract_no:'SYNTHETIC-NO-'+i,nc_serial_no:'SYNTHETIC-NC-'+Math.floor(i/2),contractor_id:'SYNTHETIC-PARTY-'+Math.floor(i/5),contract_type:'SYNTHETIC-TYPE',contract_from_location_code:'SYNTHETIC-LOCATION',contract_period:i===0?null:i%2===0?12:'12',contract_start_date:['2026-01-01','2026/01/01','20260101','2026-01-01T00:00:00Z'][i%4],contract_end_date:i===0?null:'2027-01-01'}));
  const extraRows={ZGDDTB_NC_INFO_RS:[{...Object.fromEntries(catalog.find(t=>t.table==='ZGDDTB_NC_INFO_RS').columns.map(c=>[c,null])),nc_serial_no:'SYNTHETIC-NC-0',nc_model_id:'SYNTHETIC-MODEL'}],ZGDDTM_NC_MODEL:Array.from({length:2},()=>({...Object.fromEntries(catalog.find(t=>t.table==='ZGDDTM_NC_MODEL').columns.map(c=>[c,null])),nc_model_id:'SYNTHETIC-MODEL'}))};
  for(const config of catalog)if(!extraRows[config.table]&&config.table!=='ZGDDTB_CONTRACT_INFO')extraRows[config.table]=[{...Object.fromEntries(config.columns.map(field=>[field,null]))}];
  const html=`<!doctype html><title>synthetic table</title><script>
   window.createRequestData=()=>({db_source:'ZALS',tablename:'ZGDDTB_CONTRACT_INFO',pagenumber:'3',pageline:'50',isphysicalname:undefined,searches:{tm_seach_fieldname__contract_id:''}});
   window.ImJson={toJSONString:args=>JSON.stringify(args,(key,value)=>value===undefined?'__UNDEFINED__':value).replaceAll('"__UNDEFINED__"','undefined')};
   window.ImAjax={setContentTypeAndReqHeaders:(xhr,type)=>{xhr.setRequestHeader('Content-Type',type);xhr.setRequestHeader('X-Fixture','present');return xhr;}};
   window.ImJsspRpc={receive:xhr=>JSON.parse(xhr.responseText)};
   window.server={getData:function(){var argsArray=[];return ImJsspRpc.sendJsspRpcRequest('${origin}${rpc}?im_mark=SYNTHETIC-CURRENT&im_func=getData&im_from=tablemaintenance(2f)views(2f)table(5f)edit', argsArray, null, null, 'post');}};
  </script>`;
  await context.route(/^https?:/,async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.href==='https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/gdh-release.json')return route.fulfill({contentType:'application/json',body:JSON.stringify({tag_name:'v0.0.0',draft:false,prerelease:false,assets:[{name:'GDH_Search_Setup_v0.0.0.zip',browser_download_url:'https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/GDH_Search_Setup_v0.0.0.zip',sha256:'a'.repeat(64)}]})});
   if(url.origin===origin&&url.pathname==='/cncservice/synthetic-table')return route.fulfill({contentType:'text/html',body:html});
   if(url.origin===origin&&['/cncservice/synthetic-nc','/cncservice/synthetic-model'].includes(url.pathname))return route.fulfill({contentType:'text/html',body:html.replaceAll('ZGDDTB_CONTRACT_INFO',url.pathname.endsWith('-nc')?'ZGDDTB_NC_INFO_RS':'ZGDDTM_NC_MODEL')});
   if(url.origin===origin&&url.pathname===rpc){
    posts.push({url:req.url(),method:req.method(),body:req.postData(),headers:req.headers()});
    if(mode==='hold'){await new Promise(resolve=>{release=resolve;});if(req.failure())return;}
    if(mode==='auth')return route.fulfill({status:403,body:'forbidden'});
    if(mode==='html')return route.fulfill({contentType:'text/html',body:'<html>login</html>'});
    if(mode==='http')return route.fulfill({status:500,body:'error'});
    if(mode==='invalid')return route.fulfill({contentType:'application/json',body:'{"data":undefined}'});
    if(mode==='script')return route.fulfill({contentType:'application/json',body:'({error:false,data:[],attack:(window.fixtureAttack=true)})'});
    if(mode==='extended')return route.fulfill({contentType:'application/json',body:JSON.stringify({error:false,data:rows}).replace('"contract_period":null','"contract_period":undefined')});
    if(mode==='empty')return route.fulfill({contentType:'application/json',body:'{"error":false,"data":[]}'});
    const table=JSON.parse(req.postData().replace(/\bundefined\b/g,'null'))[0].tablename;
    return route.fulfill({contentType:'application/json',body:JSON.stringify({error:false,data:extraRows[table]||rows})});
   }
   blocked.push(req.url());return route.abort();
  });
  const host=await context.newPage();await host.goto(origin+'/cncservice/synthetic-table');
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const base=worker.url().replace(/\/[^/]*$/,'');
  const ui=await context.newPage();await ui.goto(base+'/validation.html');
  await ui.locator('#liveRefresh').click();
  const tabs=await ui.locator('#liveTab option').evaluateAll(options=>options.map(x=>x.value).filter(Boolean));assert.equal(tabs.length,1);
  const tabId=Number(tabs[0]);await ui.locator('#liveTab').selectOption(String(tabId));
  const send=()=>ui.evaluate(tabId=>chrome.runtime.sendMessage({type:'GDH_GETDATA_READ',tabId,confirmed:true}),tabId);
  const runBatch=options=>ui.evaluate(async options=>{
   const start=await chrome.runtime.sendMessage({type:'GDH_GETDATA_BATCH',confirmed:true,...options});
   if(!start.ok)return start;
   for(let i=0;i<600;i++){
    const state=await chrome.runtime.sendMessage({type:'GDH_GETDATA_BATCH_STATUS',jobId:start.jobId});
    if(!state.ok)throw Error(state.code);
    if(state.status!=='running'&&state.status!=='stopping')return state.result;
    await new Promise(resolve=>setTimeout(resolve,25));
   }
   throw Error('Synthetic batch timed out');
  },options||{});
  assert.equal((await send()).code,'MODE_OFF');assert.equal((await ui.evaluate(()=>chrome.runtime.sendMessage({type:'GDH_GETDATA_BATCH',confirmed:true}))).code,'MODE_OFF');assert.equal(posts.length,0);
  await ui.locator('#validationEnabled').check();
  let accept=false;ui.on('dialog',dialog=>accept?dialog.accept():dialog.dismiss());
  await ui.locator('#liveRun').click();assert.equal(posts.length,0);
  accept=true;await ui.locator('#liveRun').click();
  await ui.locator('#validationResult').filter({hasText:'開発環境読み取り成功：100件・19項目'}).waitFor();
  await ui.locator('#schemaReview summary').first().click();
  assert.equal(await ui.locator('#schemaRows tr').count(),19);assert.equal(await ui.locator('#unavailableCsv li').count(),24);assert.equal(await ui.locator('#keyRows tr').count(),4);
  assert(!(await ui.locator('body').textContent()).includes('SYNTHETIC-ID-'));
  assert.equal(posts.length,1);assert.equal(posts[0].method,'POST');assert.equal(posts[0].headers['x-fixture'],'present');
  const payload=JSON.parse(posts[0].body.replace(/\bundefined\b/g,'null'));
  assert.equal(payload.length,1);assert.equal(payload[0].pagenumber,'1');assert.equal(payload[0].pageline,'100');assert(posts[0].body.includes('undefined'));
  assert.equal(await host.evaluate(()=>createRequestData().pagenumber),'3');
  assert(!(await ui.locator('body').textContent()).includes('SYNTHETIC-PRIVATE-RECORD'));
  await ui.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.fixtureCopied=text;}}});});
  const beforeCopy=posts.length;await ui.locator('#copyReview').click();await ui.locator('#copyStatus').filter({hasText:'コピーしました'}).waitFor();
  const copied=await ui.evaluate(()=>window.fixtureCopied);assert(copied.includes('contract_id | 1 | 99'));assert(copied.includes('ymdDash:25'));assert(!copied.includes('SYNTHETIC-'));
  await ui.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('synthetic clipboard failure');}}});});
  await ui.locator('#copyReview').click();await ui.locator('#reviewText').waitFor({state:'visible'});assert.equal(await ui.locator('#reviewText').inputValue(),copied);
  assert.equal(posts.length,beforeCopy);assert.equal(await ui.locator('#migrationRows tr').count(),33);
  const result=await send();assert.equal(result.ok,true);assert(!('data' in result));assert(!JSON.stringify(result).includes('SYNTHETIC-CURRENT'));assert(!JSON.stringify(result).includes('SYNTHETIC-ID-'));
  const contractKey=result.keyChecks.find(row=>row.field==='contract_id'),ncKey=result.keyChecks.find(row=>row.field==='nc_serial_no');
  assert.equal(contractKey.blankCount,1);assert.equal(contractKey.nonStringCount,1);assert.equal(contractKey.distinctCount,99);assert.equal(contractKey.duplicateValues,0);
  assert.equal(ncKey.distinctCount,50);assert.equal(ncKey.duplicateValues,50);assert.equal(ncKey.duplicateRows,100);
  const period=result.fieldChecks.find(row=>row.field==='contract_period');assert.equal(period.blankCount,1);assert.equal(period.numberCount,49);assert.equal(period.stringCount,50);
  const dates=result.fieldChecks.find(row=>row.field==='contract_start_date');for(const key of ['ymdDash','ymdSlash','ymdCompact','dateTime'])assert.equal(dates.dateFormats[key],25);
  const nc=await context.newPage();await nc.goto(origin+'/cncservice/synthetic-nc');
  const model=await context.newPage();await model.goto(origin+'/cncservice/synthetic-model');
  const batch=await runBatch({tabId:-1});
  assert.equal(batch.ok,true);assert.equal(batch.tables.filter(row=>row.ok).length,3);assert.equal(batch.tables.filter(row=>row.code==='NOT_OPEN').length,7);
  const ncRelation=batch.relationships.find(row=>row.from==='ZGDDTB_CONTRACT_INFO'&&row.fromKey==='nc_serial_no');assert.equal(ncRelation.matched,2);assert.equal(ncRelation.notInSample,98);
  const modelRelation=batch.relationships.find(row=>row.from==='ZGDDTB_NC_INFO_RS'&&row.fromKey==='nc_model_id');assert.equal(modelRelation.ambiguous,1);
  assert(!JSON.stringify(batch).includes('SYNTHETIC-'));assert(!JSON.stringify(batch).includes('"sample"'));
  await ui.locator('#batchRun').click();await ui.locator('#batchStatus').filter({hasText:'10/10テーブル'}).waitFor();
  const switched=posts.filter(post=>JSON.parse(post.body.replace(/\bundefined\b/g,'null'))[0].tablename==='ZGDDTM_CUSTOMER');assert(switched.length>0);assert.equal(JSON.parse(switched[0].body.replace(/\bundefined\b/g,'null'))[0].searches.tm_seach_fieldname__customer_id,'');
  const batchText=await ui.locator('#reviewText').inputValue();assert(batchText.includes('サンプルに対象なし＝不存在ではありません'));assert(!batchText.includes('SYNTHETIC-'));
  const duplicate=await context.newPage();await duplicate.goto(origin+'/cncservice/synthetic-nc');
  const duplicateResult=await runBatch();assert.equal(duplicateResult.tables.find(row=>row.table==='ZGDDTB_NC_INFO_RS').code,'DUPLICATE_TABS');
  await duplicate.close();await nc.close();await model.close();
  for(const [testMode,code] of [['auth','AUTH_REQUIRED'],['html','AUTH_REQUIRED'],['http','HTTP_ERROR'],['invalid','INVALID_RESPONSE'],['script','INVALID_RESPONSE']]){mode=testMode;assert.equal((await send()).code,code);}
  assert.equal(await host.evaluate(()=>window.fixtureAttack),undefined);
  await host.evaluate(()=>{ImJsspRpc.receive=xhr=>JSON.parse(xhr.responseText.replace(/"(?:[^"\\]|\\.)*"|\bundefined\b/g,token=>token==='undefined'?'null':token));});
  mode='auth';const beforeAuthBatch=posts.length;const authBatch=await runBatch();assert.equal(posts.length-beforeAuthBatch,1);assert(authBatch.tables.every(row=>row.code==='AUTH_REQUIRED'));
  mode='extended';assert.equal((await send()).summary.count,100);
  mode='empty';const empty=await send();assert.equal(empty.summary.count,0);assert(empty.keyChecks.every(row=>row.blankCount===0&&row.distinctCount===0&&row.duplicateRows===0));
  await host.evaluate(()=>{window.savedSetTimeout=window.setTimeout;window.setTimeout=(callback,ms,...args)=>ms>10000&&ms<=15000?(queueMicrotask(callback),0):savedSetTimeout(callback,ms,...args);});
  assert.equal((await send()).code,'TIMEOUT');
  await host.evaluate(()=>{window.setTimeout=window.savedSetTimeout;delete window.savedSetTimeout;});
  mode='hold';const first=send();
  await host.waitForFunction(()=>true);while(!release)await new Promise(r=>setTimeout(r,10));
  assert.equal((await send()).code,'BUSY');release();assert.equal((await first).ok,true);
  const before=posts.length;
  await host.evaluate(()=>{window.createRequestData=()=>({db_source:'ZALS',tablename:'OTHER'});});
  assert.equal((await send()).code,'WRONG_TABLE');assert.equal(posts.length,before);
  await host.reload();await host.evaluate(()=>{server.getData=function(){var argsArray=[];return ImJsspRpc.sendJsspRpcRequest('https://example.com/?im_mark=SYNTHETIC',argsArray,null,null,'post');};});
  assert.equal((await send()).code,'RPC_UNCONFIRMED');assert.equal(posts.length,before);
  const popup=await context.newPage();await popup.goto(base+'/popup.html');
  assert.equal(await popup.evaluate(tabId=>chrome.runtime.sendMessage({type:'GDH_GETDATA_READ',tabId,confirmed:true}),tabId),undefined);
  await popup.close();await ui.locator('#validationClose').click();assert.equal((await send()).code,'MODE_OFF');
  // Stop must abort the actual page XHR and prevent every subsequent table request.
  await host.reload();
  const beforeGuard=posts.length;
  const guarded=await worker.evaluate(async tabId=>{
   await chrome.scripting.executeScript({target:{tabId},world:'MAIN',func:cancelGdhRead,args:['synthetic-cancelled-read']});
   const cancelled=await chrome.scripting.executeScript({target:{tabId},world:'MAIN',func:readGdhContractPage,args:[{readId:'synthetic-cancelled-read',deadline:Date.now()+15000}]});
   const expired=await chrome.scripting.executeScript({target:{tabId},world:'MAIN',func:readGdhContractPage,args:[{readId:'synthetic-expired-read',deadline:Date.now()-1}]});
   return [cancelled[0].result.code,expired[0].result.code];
  },tabId);
  assert.deepEqual(guarded,['ABORTED','TIMEOUT']);assert.equal(posts.length,beforeGuard);
  await ui.locator('#validationEnabled').check();mode='hold';release=undefined;
  const beforeStop=posts.length;const aborted=context.waitForEvent('requestfailed',{predicate:req=>new URL(req.url()).pathname===rpc});
  aborted.catch(()=>{});
  await ui.locator('#batchRun').click();await ui.locator('#batchStop').waitFor({state:'visible'});
  for(let i=0;i<500&&!release;i++)await new Promise(resolve=>setTimeout(resolve,10));assert(release);
  await ui.locator('#batchStatus').filter({hasText:'ZGDDTB_CONTRACT_INFO'}).waitFor();
  await ui.locator('#batchStop').click();await aborted;
  await ui.locator('#batchStatus').filter({hasText:'一括点検を停止'}).waitFor();release();
  assert.equal(posts.length,beforeStop+1);assert(!(await ui.locator('#batchStatus').textContent()).includes('一括点検中'));
  assert((await ui.locator('#reviewText').inputValue()).includes('停止'));
  // A lost status channel must clear the running state and request cancellation.
  mode='hold';release=undefined;const beforeDisconnect=posts.length;
  await ui.evaluate(()=>{window.fixtureRuntimeSend=chrome.runtime.sendMessage.bind(chrome.runtime);chrome.runtime.sendMessage=(message,...rest)=>message.type==='GDH_GETDATA_BATCH_STATUS'?Promise.reject(Error('synthetic channel loss')):window.fixtureRuntimeSend(message,...rest);});
  const disconnectedAbort=context.waitForEvent('requestfailed',{predicate:req=>new URL(req.url()).pathname===rpc});
  disconnectedAbort.catch(()=>{});
  await ui.locator('#batchRun').click();await ui.locator('#batchStatus').filter({hasText:'接続切断'}).waitFor();await disconnectedAbort;
  if(release)release();assert.equal(posts.length,beforeDisconnect+1);
  await ui.evaluate(()=>{chrome.runtime.sendMessage=window.fixtureRuntimeSend;delete window.fixtureRuntimeSend;});
  await ui.locator('#validationClose').click();
  const saved=await ui.evaluate(()=>chrome.storage.local.get(null));assert.equal(saved.gdhGetDataValidationEnabled,false);assert(Object.keys(saved).every(key=>['gdhGetDataValidationEnabled','gdhDevelopmentReleaseInfo'].includes(key)));
  assert.deepEqual(blocked,[]);
  console.log('PASS: real MV3 worker/MAIN transport, explicit confirmation/OFF gate, current RPC URL, native serializer/security headers/receiver, 1 page/100 max, metadata only, HTTP/auth/invalid/empty, duplicate guard, wrong table/URL/sender, progress/stop/late injection/channel loss, no records/tokens saved, synthetic routes only');
 }finally{await context.close();fs.writeFileSync(configFile,originalConfig);}
})().catch(e=>{console.error(e);process.exitCode=1;});
