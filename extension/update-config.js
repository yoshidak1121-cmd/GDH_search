'use strict';
const GDH_UPDATE_CHANNELS=Object.freeze({
 production:Object.freeze({label:'',endpoint:'https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/gdh-release.json',prefix:'https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/',cacheKey:'gdhInternalReleaseInfo'}),
 development:Object.freeze({label:'開発環境',endpoint:'https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/gdh-release.json',prefix:'https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/',cacheKey:'gdhDevelopmentReleaseInfo'}),
 personal:Object.freeze({label:'個人開発',endpoint:'https://github.com/yoshidak1121-cmd/GDH_search/releases/latest/download/gdh-release-personal.json',prefix:'https://github.com/yoshidak1121-cmd/GDH_search/releases/download/',cacheKey:'gdhPersonalReleaseInfo'})
});
function gdhParseConfig(text){
 const value=JSON.parse(text.replace(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*/g, token=>token.startsWith('//')?'':token));
 if(!value||!['environment,role','developmentMode,environment,role'].includes(Object.keys(value).sort().join(','))||!Number.isInteger(value.role)||![1,2,3].includes(value.role)||!gdhAllowedEnvironments(value.role).includes(value.environment))throw Error('INVALID_CONFIG');
 const developmentMode=value.developmentMode??(value.environment==='development');
 if(typeof developmentMode!=='boolean'||(value.environment==='development'&&!developmentMode)||(value.environment==='production'&&developmentMode))throw Error('INVALID_CONFIG');
 return {...value,developmentMode};
}
function gdhAllowedEnvironments(role){return role===3?['production','development','personal']:role===2?['production','development']:role===1?['production']:[];}
async function gdhLoadUpdateConfig(){
 const response=await fetch(chrome.runtime.getURL('gdh-config.jsonc'),{cache:'no-store'});
 if(!response.ok)throw Error('INVALID_CONFIG');
 const config=gdhParseConfig(await response.text()),environment=config.environment;
 if(!Object.prototype.hasOwnProperty.call(GDH_UPDATE_CHANNELS,environment))throw Error('INVALID_CONFIG');
 return {role:config.role,developmentMode:config.developmentMode,environment,...GDH_UPDATE_CHANNELS[environment]};
}
function gdhValidateUpdateRelease(release,config){
 if(release?.draft!==false||release.prerelease!==false||!/^v\d+\.\d+\.\d+$/.test(release.tag_name||''))throw Error('INVALID_RESPONSE');
 const name='GDH_Search_Setup_'+release.tag_name+'.zip';
 const prefix=config.environment==='personal'?config.prefix+release.tag_name+'/':config.prefix;
 const a=release.assets?.[0];
 if(!Array.isArray(release.assets)||release.assets.length!==1||a?.name!==name||a.browser_download_url!==prefix+name||!(/^[a-fA-F0-9]{64}$/.test(a.sha256||'')))throw Error('INVALID_RESPONSE');
 return {version:release.tag_name.slice(1),url:a.browser_download_url,sha256:a.sha256};
}

function gdhUpdateFetchOptions(config,signal){
 return {credentials:config.environment==='personal'?'omit':'include',redirect:config.environment==='personal'?'follow':'manual',cache:'no-store',signal};
}
async function gdhFetchUpdateRelease(config,signal){
 const response=await fetch(config.endpoint,{...gdhUpdateFetchOptions(config,signal),headers:{Accept:'application/json'}});
 if(response.type==='opaqueredirect'||response.status===401)throw Error('AUTH_REQUIRED');
 if(!response.ok)throw Error('HTTP '+response.status);
 const type=response.headers.get('Content-Type')||'';
 if(/text\/html/i.test(type))throw Error('AUTH_REQUIRED');
 const release=await response.json();
 return {release,...gdhValidateUpdateRelease(release,config)};
}

const GDH_UPDATE_DEV_ORIGIN='https://global-service-dev.fa-cnc.idc-t.melco.co.jp';
const GDH_UPDATE_PROD_ORIGIN='https://global-service.fa-cnc.idc-t.melco.co.jp';
function gdhSelectedOrigin(config){return config.developmentMode?GDH_UPDATE_DEV_ORIGIN:GDH_UPDATE_PROD_ORIGIN;}
async function gdhRequireDeveloper(){
 const config=await gdhLoadUpdateConfig();
 if(!config.developmentMode||config.role<2)throw Error('DEVELOPER_MODE_REQUIRED');
 return config;
}
async function gdhRequireDeveloperTab(tabId){
 await gdhRequireDeveloper();
 const tab=await chrome.tabs.get(tabId),url=new URL(tab.url||'about:blank');
 if(url.origin!==GDH_UPDATE_DEV_ORIGIN||!url.pathname.startsWith('/cncservice/'))throw Error('WRONG_PAGE');
}
async function gdhOpenDeveloperPage(){
 try{await gdhRequireDeveloper();chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.gdhDeveloperModeChanged)location.reload();});document.body.hidden=false;return true;}
 catch{document.body.replaceChildren();const p=document.createElement('p');p.textContent='開発者専用：開発環境モード（AdminDev）を有効にしてください。';document.body.append(p);document.body.hidden=false;return false;}
}
