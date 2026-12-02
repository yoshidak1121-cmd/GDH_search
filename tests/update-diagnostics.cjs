'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
let response;
const context=vm.createContext({fetch:async()=>{if(response instanceof Error)throw response;return response;},Date,console});
vm.runInContext(fs.readFileSync('extension/update-config.js','utf8')+';this.api={gdhValidateUpdateRelease,gdhFetchUpdateRelease,gdhFetchResource,gdhDiagnosticCode,gdhDiagnosticText,gdhDiagnosticReport,GDH_UPDATE_CHANNELS}',context);
const api=context.api,config={environment:'production',...api.GDH_UPDATE_CHANNELS.production},name='GDH_Search_Setup_v1.21.7.zip';
const release={tag_name:'v1.21.7',draft:false,prerelease:false,assets:[{name,browser_download_url:config.prefix+name,sha256:'a'.repeat(64)}]};
(async()=>{
 for(const [field,value,code] of [['name','wrong.zip','METADATA_FILENAME'],['browser_download_url','https://wrong.invalid/x','METADATA_URL'],['sha256','bad','METADATA_SHA256']]){assert.throws(()=>api.gdhValidateUpdateRelease({...release,assets:[{...release.assets[0],[field]:value}]},config),new RegExp(code));}
 for(const status of [401,403,404,407,429,500,503]){response={ok:false,status};await assert.rejects(api.gdhFetchUpdateRelease(config),new RegExp('METADATA_HTTP_'+status));await assert.rejects(api.gdhFetchResource(config.prefix+name,config,undefined,'PACKAGE'),new RegExp('PACKAGE_HTTP_'+status));}
 response={ok:false,status:0,type:'opaqueredirect'};await assert.rejects(api.gdhFetchUpdateRelease(config),/METADATA_REDIRECT/);
 response=new TypeError('secret detail');await assert.rejects(api.gdhFetchUpdateRelease(config),/METADATA_NETWORK/);
 response={ok:true,headers:{get:()=> 'text/html'}};await assert.rejects(api.gdhFetchUpdateRelease(config),/METADATA_HTML/);
 response={ok:true,headers:{get:()=> 'application/json'},json:async()=>{throw new SyntaxError('secret detail')}};await assert.rejects(api.gdhFetchUpdateRelease(config),/METADATA_JSON/);
 assert.equal(api.gdhDiagnosticCode('secret detail'),'UPDATE_FAILED');assert(!api.gdhDiagnosticReport('secret detail',config,'check','1.21.6').includes('secret detail'));
 assert.match(api.gdhDiagnosticText('NATIVE_SHA256_MISMATCH'),/SHA256/);
 assert.match(api.gdhDiagnosticText('NATIVE_DOWNLOAD_TLS'),/TLS/);
 console.log('PASS update diagnostics: metadata format, HTTP, redirect, network, safe report and native hash failure');
})().catch(error=>{console.error(error);process.exitCode=1});
