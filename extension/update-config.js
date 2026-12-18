'use strict';
const GDH_UPDATE_CHANNELS=Object.freeze({
 production:Object.freeze({label:'',endpoint:'https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/gdh-release.json',prefix:'https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/',cacheKey:'gdhInternalReleaseInfo'}),
 development:Object.freeze({label:'開発環境',endpoint:'https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/gdh-release.json',prefix:'https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/',cacheKey:'gdhDevelopmentReleaseInfo'}),
 personal:Object.freeze({label:'GitHub',endpoint:'https://github.com/yoshidak1121-cmd/GDH_search/releases/latest/download/gdh-release-personal.json',prefix:'https://github.com/yoshidak1121-cmd/GDH_search/releases/download/',cacheKey:'gdhPersonalReleaseInfo'})
});
function gdhParseConfig(text){
 const value=JSON.parse(text.replace(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*/g, token=>token.startsWith('//')?'':token));
 if(!value||!['environment,role','developmentMode,environment,role'].includes(Object.keys(value).sort().join(','))||!Number.isInteger(value.role)||![1,2,3].includes(value.role)||!gdhAllowedEnvironments(value.role).includes(value.environment))throw Error('INVALID_CONFIG');
 const developmentMode=value.developmentMode??(value.environment==='development');
 if(typeof developmentMode!=='boolean'||(developmentMode&&value.role===1)||(value.environment==='development'&&!developmentMode)||(value.environment==='production'&&developmentMode))throw Error('INVALID_CONFIG');
 return {...value,developmentMode};
}
function gdhAllowedEnvironments(role){return [2,3].includes(role)?['production','development','personal']:role===1?['production','personal']:[];}
async function gdhLoadUpdateConfig(){
 let response;try{response=await fetch(chrome.runtime.getURL('gdh-config.jsonc'),{cache:'no-store'});}catch{throw Error('CONFIG_READ_FAILED');}
 if(!response.ok)throw Error(response.status===404?'CONFIG_MISSING':'CONFIG_READ_FAILED');
 let config;try{config=gdhParseConfig(await response.text());}catch{throw Error('INVALID_CONFIG');}const environment=config.environment;
 if(!Object.prototype.hasOwnProperty.call(GDH_UPDATE_CHANNELS,environment))throw Error('INVALID_CONFIG');
 return {role:config.role,developmentMode:config.developmentMode,environment,...GDH_UPDATE_CHANNELS[environment]};
}
function gdhValidateUpdateRelease(release,config){
 if(!release||typeof release!=='object')throw Error('METADATA_SCHEMA');
 if(release.draft===true||release.prerelease===true)throw Error('RELEASE_NOT_STABLE');
 if(release.draft!==false||release.prerelease!==false)throw Error('METADATA_SCHEMA');
 if(!/^v\d+\.\d+\.\d+$/.test(release.tag_name||''))throw Error('METADATA_VERSION');
 const name='GDH_Search_Setup_'+release.tag_name+'.zip';
 const prefix=config.environment==='personal'?config.prefix+release.tag_name+'/':config.prefix;
 const a=release.assets?.[0];
 if(!Array.isArray(release.assets)||release.assets.length!==1||!a)throw Error('METADATA_ASSETS');
 if(a.name!==name)throw Error('METADATA_FILENAME');
 if(a.browser_download_url!==prefix+name)throw Error('METADATA_URL');
 if(!(/^[a-fA-F0-9]{64}$/.test(a.sha256||'')))throw Error('METADATA_SHA256');
 return {version:release.tag_name.slice(1),url:a.browser_download_url,sha256:a.sha256};
}

function gdhUpdateFetchOptions(config,signal){
 return {credentials:config.environment==='personal'?'omit':'include',redirect:config.environment==='personal'?'follow':'manual',cache:'no-store',signal};
}
async function gdhFetchUpdateRelease(config,signal){
 const response=await gdhFetchResource(config.endpoint,config,signal,'METADATA');
 const type=response.headers.get('Content-Type')||'';
 if(/text\/html/i.test(type))throw Error('METADATA_HTML');
 let release;try{release=await response.json();}catch(error){throw Error(signal?.aborted?'METADATA_TIMEOUT':error.name==='SyntaxError'?'METADATA_JSON':'METADATA_READ_FAILED');}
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

async function gdhFetchResource(url,config,signal,stage){
 let response;
 try{response=await fetch(url,{...gdhUpdateFetchOptions(config,signal),headers:{Accept:stage==='METADATA'?'application/json':'application/zip'}});}
 catch(error){throw Error(stage+(signal?.aborted||error.name==='AbortError'?'_TIMEOUT':'_NETWORK'));}
 if(response.type==='opaqueredirect'||(response.status>=300&&response.status<400))throw Error(stage+'_REDIRECT');
 if(!response.ok)throw Error(stage+'_HTTP_'+response.status);
 return response;
}
const GDH_UPDATE_DIAGNOSTICS=Object.freeze({
 CONFIG_MISSING:['設定ファイルが見つかりません。','Configuration file is missing.','Setup ZIPから再インストールしてください。','Reinstall using the Setup ZIP.'],
 CONFIG_READ_FAILED:['設定ファイルを読み込めません。','Cannot read configuration.','拡張機能を再読み込みし、改善しなければ再インストールしてください。','Reload the extension or reinstall it.'],
 INVALID_CONFIG:['設定ファイルの書式・項目・モード設定が不正です。','Invalid configuration format or mode.','管理者へ設定の復旧を依頼してください。','Ask your administrator to restore configuration.'],
 UI_SCRIPT_MISSING:['更新設定プログラムの読み込み漏れです。','Update configuration script is missing.','Setup ZIPから最新版を手動導入してください。','Install the latest Setup ZIP manually.'],
 METADATA_HTML:['更新情報がJSONではなくHTMLです。','Update metadata returned HTML, not JSON.','ログイン画面・エラー画面・配布先設定を確認してください。','Check login, error page or distribution configuration.'],
 METADATA_JSON:['更新情報のJSONを解析できません。','Update metadata is not valid JSON.','配布元のJSONファイルを確認してください。','Check the distributed JSON file.'],
 METADATA_SCHEMA:['更新情報の必須項目が不正です。','Invalid metadata fields.','正式リリースのJSONを配置してください。','Deploy the official release JSON.'],
 RELEASE_NOT_STABLE:['正式リリースではありません。','Release is not stable.','正式リリースのJSONを配置してください。','Deploy stable release metadata.'],
 METADATA_VERSION:['バージョン番号の形式が不正です。','Invalid version format.','tag_nameを確認してください。','Check tag_name.'],
 METADATA_ASSETS:['ZIPの定義数・形式が不正です。','Invalid package asset list.','assetsの定義を確認してください。','Check assets.'],
 METADATA_FILENAME:['ZIPファイル名とバージョンが一致しません。','ZIP filename does not match version.','JSONとZIPの版を揃えてください。','Use matching JSON and ZIP versions.'],
 METADATA_URL:['ZIPのURLが選択中の配布元と一致しません。','Package URL does not match selected source.','環境別JSONの配置を確認してください。','Check environment-specific JSON.'],
 METADATA_SHA256:['SHA256が未記載または不正です。','Missing or invalid SHA256.','正式リリースのJSONに差し替えてください。','Use official release metadata.'],
 METADATA_READ_FAILED:['JSONの受信途中で読み込みに失敗しました。','Could not finish reading metadata.','通信状態を確認し再試行してください。','Check connectivity and retry.'],
 PACKAGE_HTML:['ZIPの代わりにHTMLが返されました。','Package request returned HTML.','ログイン状態・ZIPの配置を確認してください。','Check login and package deployment.'],
 PACKAGE_TOO_LARGE:['ZIPが100MBの上限を超えました。','ZIP exceeds 100 MB.','管理者へ配布ファイルの確認を依頼してください。','Ask your administrator to check the package.'],
 PACKAGE_NO_BODY:['ZIPの応答に本文がありません。','Package response has no body.','配布ファイルを確認してください。','Check package deployment.'],
 PACKAGE_READ_FAILED:['ZIPの受信途中で通信が切断されました。','Package transfer was interrupted.','通信状態を確認し再試行してください。','Check connectivity and retry.'],
 INVALID_PACKAGE:['ZIPの形式が不正です。','Invalid ZIP format.','正しいZIPファイルを配置してください。','Deploy the correct ZIP.'],
 RELEASE_CHANGED:['確認後に配布バージョンが変更されました。','Release changed after the check.','再確認してください。','Check again.'],
 ENVIRONMENT_CHANGED:['確認後に更新先が変更されました。','Update source changed.','再確認してください。','Check again.'],
 HELPER_REQUIRED:['Windows更新ヘルパーに接続できません。','Cannot connect to Windows update helper.','Install.batを実行し、拡張機能を再読み込みしてください。','Run Install.bat and reload the extension.'],
 HELPER_MISSING:['Windows更新スクリプトが見つかりません。','Windows update script is missing.','Setup ZIPから再インストールしてください。','Reinstall using Setup ZIP.'],
 HELPER_DISCONNECTED:['Windows更新ヘルパーとの通信が切断されました。','Windows helper disconnected.','ヘルパー接続確認を行ってください。','Test the helper connection.'],
 HELPER_TRANSFER:['ブラウザからヘルパーへのZIP転送に失敗しました。','Browser-to-helper package transfer failed.','再試行し、改善しなければ再インストールしてください。','Retry or reinstall.'],
 UPDATE_TIMEOUT:['Windows更新処理が時間切れです。','Windows update timed out.','更新が終了していることを確認してから再試行してください。','Check update completion before retrying.'],
 APPLY_FAILED:['更新後の拡張機能のバージョンまたは再読み込み状態を確認できません。','Could not confirm installed version or reload.','拡張機能を手動で再読み込みし、版を確認してください。','Reload the extension manually and check its version.'],
 BUSY:['取得・検証・別の更新処理が実行中です。','Another retrieval, validation or update is running.','実行中の処理を終了してから再試行してください。','Finish the active operation and retry.'],
 UP_TO_DATE:['更新対象が現在の版以下です。','Target is not newer.','再確認してください。','Check again.'],
 INVALID_REQUEST:['更新要求が不正です。','Invalid update request.','更新案内を開き直してください。','Reopen update guide.'],
 ORIGIN_DENIED:['更新ヘルパーが拡張機能の接続元を拒否しました。','Helper rejected the extension origin.','Install.batでヘルパーを再登録してください。','Register the helper again using Install.bat.'],
 PASSWORD_DENIED:['切替コードが違います。','Incorrect mode code.','',''],
 CHANNEL_FAILED:['拡張機能内の更新処理に接続できません。','Cannot contact extension update process.','拡張機能を再読み込みしてください。','Reload the extension.'],
 MANUAL_TRANSFER_LOST:['選択したZIPの転送セッションが切れました。','Local ZIP transfer session expired.','ZIPを選択し直してください。','Select the ZIP again.'],
 MANUAL_FILE_READ:['選択したZIPを読み込めません。','Cannot read the selected ZIP.','ファイルを選択し直してください。','Select the file again.'],
 MANUAL_MANIFEST:['GDHの正しいセットアップZIPではありません。','Not a valid GDH Setup ZIP.','配布元から入手したZIPを選択してください。','Select a trusted GDH Setup ZIP.'],
 UPDATE_FAILED:['更新を完了できませんでした。','Update did not complete.','更新案内の接続確認、手動インストールを確認してください。','Check helper connection or manual installation.']
});
function gdhDiagnosticCode(error){
 const code=typeof error==='string'?error:error?.message||'';
 if(Object.prototype.hasOwnProperty.call(GDH_UPDATE_DIAGNOSTICS,code)||/^(METADATA|PACKAGE)_(NETWORK|TIMEOUT|REDIRECT|HTTP_[1-5]\d\d)$/.test(code)||/^NATIVE_[A-Z0-9_]{1,60}$/.test(code))return code;
 if(error?.name==='ReferenceError')return 'UI_SCRIPT_MISSING';
 return 'UPDATE_FAILED';
}
function gdhDiagnosticText(input,english=false){
 const code=gdhDiagnosticCode(input),i=english?1:0;
 let row=GDH_UPDATE_DIAGNOSTICS[code];
 if(!row){
  const m=code.match(/^(METADATA|PACKAGE)_(.+)$/);
  if(m){const target=m[1]==='METADATA'?(english?'Release JSON':'更新情報JSON'):(english?'Setup ZIP':'更新用ZIP'),kind=m[2];
   if(kind.startsWith('HTTP_')){const status=Number(kind.slice(5)),hints={401:['ログインが必要です。','Authentication required.'],403:['アクセス権限・認証・社内プロキシによる拒否を確認してください。','Check access rights, authentication or proxy denial.'],404:['配布ファイル名・配置先を確認してください。','Check filename and deployment location.'],407:['プロキシ認証を確認してください。','Check proxy authentication.'],429:['アクセス制限です。時間をおいて再試行してください。','Rate limited. Retry later.']};return target+' — HTTP '+status+'：'+(hints[status]?.[i]||(status>=500?(english?'Server-side error.':'配布サーバー側のエラーです。'):(english?'Check the HTTP response.':'HTTP応答を確認してください。')));}
   if(kind==='REDIRECT')return target+' — '+(english?'Redirect blocked. Check login and distribution URL.':'リダイレクトを検出しました。ログイン状態・配布URLを確認してください。');
   if(kind==='TIMEOUT')return target+' — '+(english?'Request timed out. Check connectivity and server response.':'応答が時間切れです。通信状態・サーバーの応答を確認してください。');
   if(kind==='NETWORK')return target+' — '+(english?'Browser fetch failed; DNS, VPN, proxy, TLS, policy or CORS are possible. Open the URL directly to isolate the cause.':'ブラウザの通信に失敗しました。DNS・VPN・プロキシ・証明書・ブラウザ制限等の可能性があります。URLを直接開いて切り分けてください。');
  }
  if(code.startsWith('NATIVE_')){
   row=GDH_NATIVE_DIAGNOSTICS[code];
   const n=code.match(/^NATIVE_(METADATA|DOWNLOAD)_(HTTP_\d{3}|DNS|PROXY|TLS|TIMEOUT|CONNECT|NETWORK)$/);
   if(n){const stage=n[1]==='METADATA'?'METADATA':'PACKAGE',kind=n[2];if(kind.startsWith('HTTP_')||kind==='TIMEOUT'||kind==='NETWORK')return (english?'Windows: ':'Windows側：')+gdhDiagnosticText(stage+'_'+kind,english);const descriptions={DNS:['DNS名前解決に失敗しました。','DNS resolution failed.'],PROXY:['プロキシの名前解決に失敗しました。','Proxy resolution failed.'],TLS:['TLS／証明書の確認に失敗しました。','TLS/certificate validation failed.'],CONNECT:['サーバーへの接続に失敗しました。','Server connection failed.']};return (english?'Windows: ':'Windows側：')+descriptions[kind][i];}
  }
 }
 row=row||GDH_UPDATE_DIAGNOSTICS.UPDATE_FAILED;
 return row[i]+(row[i+2]?' '+row[i+2]:'');
}
function gdhDiagnosticReport(code,config,stage,version,english=false,targetVersion){
 return [english?'GDH update diagnostics':'GDH 更新診断','Code: '+gdhDiagnosticCode(code),'Stage: '+stage,'Current: v'+version,'Target: '+(targetVersion?'v'+targetVersion:'—'),'Source: '+(config?.environment||'—'),'URL: '+(config?.endpoint||'—'),'Time: '+new Date().toISOString(),gdhDiagnosticText(code,english)].join('\n');
}
function gdhRenderUpdateDiagnostic(container,code,config,stage,version,english=false,targetVersion){
 container.replaceChildren();container.hidden=!code;if(!code)return;
 const report=gdhDiagnosticReport(code,config,stage,version,english,targetVersion);
 const pre=document.createElement('pre');pre.textContent=report;container.append(pre);
 if(config?.endpoint){const link=document.createElement('a');link.href=config.endpoint;link.target='_blank';link.rel='noopener';link.textContent=english?'Open release JSON directly':'更新情報JSONを直接開く';container.append(link);}
 if(config?.prefix&&/^\d+\.\d+\.\d+$/.test(targetVersion||'')){const link=document.createElement('a');link.href=config.prefix+(config.environment==='personal'?'v'+targetVersion+'/':'')+'GDH_Search_Setup_v'+targetVersion+'.zip';link.target='_blank';link.rel='noopener';link.textContent=english?'Open ZIP URL directly':'更新ZIPのURLを直接開く';container.append(link);}
 const copy=document.createElement('button');copy.type='button';copy.textContent=english?'Copy diagnostics':'診断情報をコピー';copy.onclick=async()=>{try{await navigator.clipboard.writeText(report);copy.textContent=english?'Copied':'コピー済み';}catch{const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(pre);selection.removeAllRanges();selection.addRange(range);copy.textContent=english?'Press Ctrl+C':'Ctrl+Cでコピー';}};container.append(copy);
}
const GDH_NATIVE_DIAGNOSTICS=Object.freeze({"NATIVE_FOLDER":["インストール先フォルダーの準備に失敗しました。","Cannot prepare installation folder.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_LOCK":["他の更新が実行中、またはロックファイルを開けません。","Update lock unavailable.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_CONFIG":["Windows側の設定ファイルを読み込めません。","Cannot read Windows configuration.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_ENVIRONMENT":["Windows側の更新先が一致しません。","Windows update source mismatch.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_TRANSFER":["ブラウザから受け取った一時ファイルが不正です。","Invalid browser transfer files.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_METADATA":["Windows側の更新情報の解析・検証に失敗しました。","Windows metadata validation failed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_VERSION":["更新確認後に配布版が変わりました。","Release version changed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_INSTALLED_VERSION":["インストール済みバージョンを確認できません。","Cannot confirm installed version.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_TEMP":["一時フォルダーの作成に失敗しました。","Cannot create temporary folder.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_DOWNLOAD":["Windows側でZIPを取得できません。","Windows ZIP download failed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_SHA256_MISMATCH":["ZIPのSHA256が一致しません。JSONとZIPの組み合わせ、破損を確認してください。","SHA256 mismatch. Verify matching JSON and ZIP.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_ZIP_UNSAFE":["ZIPに安全でないパスが含まれています。","Unsafe ZIP paths.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_ZIP_TOO_LARGE":["ZIPの展開サイズが上限を超えました。","Expanded ZIP exceeds size limit.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_CHECKSUM_MISSING":["チェックサムが不足または重複しています。","Missing or duplicate checksum.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_ZIP_INVALID":["ZIPを読み取れません。破損の可能性があります。","Cannot open ZIP; it may be corrupt.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_EXTRACT":["ZIPの展開に失敗しました。","Cannot extract ZIP.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_PACKAGE_VERSION":["ZIP内の製品名またはバージョンが一致しません。","Package manifest name or version mismatch.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_SETUP":["インストール処理が失敗しました。","Installation failed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_ACCESS_DENIED":["Windowsのファイル操作権限がありません。","Windows file access denied.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_DISK_FULL":["Windowsのディスク空き容量が不足しています。","Insufficient disk space.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_PROCESS_START":["PowerShellを起動できません。","Cannot start PowerShell.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_HELPER_IO":["Windowsヘルパーのファイル入出力に失敗しました。","Windows helper I/O failed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_SETUP_PACKAGE":["インストール用ファイルの確認に失敗しました。","Setup package validation failed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_SETUP_STAGE":["新しいファイルの一時配置に失敗しました。","Staging new files failed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_SETUP_BACKUP":["既存ファイルのバックアップに失敗しました。","Backup failed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_SETUP_REPLACE":["拡張機能のファイル置換に失敗しました。","Extension file replacement failed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_SETUP_HELPER_FILES":["更新ヘルパーのファイル配置に失敗しました。","Helper file installation failed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."],"NATIVE_SETUP_HELPER_REGISTER":["更新ヘルパーの登録に失敗しました。","Helper registration failed.","管理者へ診断情報を共有してください。","Share diagnostics with your administrator."]});
