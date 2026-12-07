'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const destination=path.join(root,'dist','GDH_Search_Extension');
const tutorialJs=fs.readFileSync(path.join(root,'extension','search-tutorial.js'),'utf8');
const tutorialCss=fs.readFileSync(path.join(root,'extension','search-tutorial.css'),'utf8');
fs.mkdirSync(destination,{recursive:true});
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const worker=html.match(/<script id="worker-source" type="text\/plain">([\s\S]*?)<\/script>/);
const app=html.match(/<script>\s*('use strict';[\s\S]*?)<\/script>/);
const css=html.match(/<style>([\s\S]*?)<\/style>/);
if(!worker||!app||!css)throw Error('Viewer source layout changed; build must be reviewed');
const inlineWorker="const workerBlob=new Blob([$('worker-source').textContent],{type:'text/javascript'});\nconst workerURL=URL.createObjectURL(workerBlob);const worker=new Worker(workerURL);";
const appCode=app[1].replace(/\r\n/g,'\n');
if(!appCode.includes(inlineWorker))throw Error('Worker bootstrap changed; extension build must be reviewed');
fs.writeFileSync(path.join(destination,'worker.js'),worker[1]);
fs.writeFileSync(path.join(destination,'viewer.js'),appCode.replace(inlineWorker,"const worker=new Worker('worker.js');"));
fs.writeFileSync(path.join(destination,'viewer.css'),css[1]+'\n'+tutorialCss+'\n.validation-link{font-size:12px;color:#1058b8;padding:8px 10px;border:1px solid #cbd6e5;border-radius:6px;text-decoration:none;white-space:nowrap}');
const viewer=html.replace('<!-- extension-tools -->','<!-- search-tutorial --><a data-developer-only hidden class="validation-link" href="validation.html" target="_blank" rel="noopener" data-ja="データ取得の検証" data-en="Data retrieval validation">データ取得の検証</a>').replace(css[0],'<link rel="stylesheet" href="viewer.css"><link rel="stylesheet" href="update.css">').replace(worker[0],'').replace(app[0],'<script src="bridge.js"></script>\n<script src="viewer.js"></script><script src="search-tutorial.js"></script><script src="update-config.js"></script><script src="update-ui.js"></script>');
if(/<script(?![^>]*src=)[^>]*>/i.test(viewer))throw Error('Inline script remains in extension viewer');
const tutorialEntry='<a id="searchTutorial" class="btn sm tutorial-entry" href="search-tutorial.html" target="_blank" rel="noopener" data-ja="チュートリアル" data-en="Tutorial">チュートリアル</a>';
fs.writeFileSync(path.join(destination,'viewer.html'),viewer.replace('<!-- search-tutorial -->',tutorialEntry));
const tutorial=html.replace(css[0],'<link rel="stylesheet" href="viewer.css">')
 .replace(worker[0],'').replace(app[0],'<script src="viewer.js"></script>\n<script src="search-tutorial.js"></script>');
fs.writeFileSync(path.join(destination,'search-tutorial.html'),tutorial);
fs.writeFileSync(path.join(destination,'search-tutorial.js'),tutorialJs);
const standalone=html.replace('</style>',tutorialCss+'\n</style>')
 .replace('</body>','<script>\n'+tutorialJs+'</script>\n</body>');
fs.writeFileSync(path.join(root,'dist','GDH_Search_Tutorial.html'),standalone);
for(const name of ['search-origins.js','source-inspector.js','table-tour.js','table-tour-ui.js','table-tour.html','table-catalog.js','tour.html','tour-ui.js','form-tour.js','investigation.html','investigation.css','investigation-ui.js','form-investigation.js','manifest.json','home-csv.js','csv-navigation.js','tab-controller.js','content.js','bridge.js','popup.html','popup.js','popup.css','getdata-adapter.js','getdata-validation.js','getdata-validation-ui.js','validation.html','background.js','getdata-live.js','getdata-schema.js','getdata-catalog.js','update-controller.js','gdh-config.jsonc','update-config.js','manual-zip.js','update-ui.js','update.css','update.html','update-guide.js'])fs.copyFileSync(path.join(root,'extension',name),path.join(destination,name));
fs.copyFileSync(path.join(root,'gdh-export.js'),path.join(destination,'gdh-export.js'));
if(fs.existsSync(path.join(root,'EXTENSION_INSTALL.md')))fs.copyFileSync(path.join(root,'EXTENSION_INSTALL.md'),path.join(destination,'INSTALL.md'));
console.log('Built: '+destination);


fs.cpSync(path.join(root,'registration'),path.join(destination,'registration'),{recursive:true});
