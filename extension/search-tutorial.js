'use strict';
(() => {
 const entry=$('searchTutorial');
 if(entry){
  const updateLink=()=>{entry.href='search-tutorial.html?lang='+uiLanguage;};
  updateLink();
  window.addEventListener('gdh-language-changed',updateLink);
  return;
 }
 const serial='DEMO-NC-0001';
 const csv=[
  'NCシリアル番号,工作機械シリアル番号,工作機械モデル番号,機械メーカー,エンドユーザー,輸入国,輸出国,契約タイプ,サービス拠点',
  serial+',DEMO-MC-01,DEMO-MODEL-A,DEMO Maker A,DEMO Customer A,Thailand,Japan,DEMO FULL,DEMO Thailand',
  'DEMO-NC-0002,DEMO-MC-02,DEMO-MODEL-B,DEMO Maker B,DEMO Customer B,Vietnam,Japan,DEMO PARTS,DEMO Vietnam',
  'DEMO-NC-0003,DEMO-MC-03,DEMO-MODEL-C,DEMO Maker C,DEMO Customer C,Indonesia,Japan,DEMO FULL,DEMO Indonesia'
 ].join('\r\n');
 const ncField='.facet-card[data-field="NCシリアル番号"] input[type="search"]';
 const resultRow='#resultsBody tr[data-index="0"]';
 const steps=[
  ['練習データを読み込む','「架空データを読み込む」を押します。画面右上の取込レコード数に3件と表示されます。','Load practice data','Select “Load sample data.” The imported record count shows 3.','#tutorialLoad'],
  ['NCシリアルで検索する','「NCシリアル」に '+serial+' を入力し、「この条件で検索」を押します。検索結果は1件です。','Search by NC serial','Enter '+serial+' in “NC serial” and select “Search.” You should see one result.',ncField],
  ['機械情報の詳細を開く','検索結果の行を選択します。「選択レコード詳細」で機械モデルとNCシリアルを確認できます。','Open machine details','Select the result row. Record details shows the machine model and NC serial.',resultRow],
  ['検索結果をCSV出力する','「検索結果をCSV出力」を押します。条件に一致した1件を、元データの全列付きで出力します。','Export results as CSV','Select “Export results as CSV.” The matching record is exported with all source columns.','#exportResults'],
  ['チュートリアル完了','練習用CSVを出力しました。ブラウザーのダウンロード一覧で確認できます。','Tutorial complete','The practice CSV was exported. You can find it in your browser’s downloads.']
 ];
 let step=0;
 document.body.classList.add('search-tutorial');
 const guide=document.createElement('section');
 guide.className='panel tutorial-guide';
 guide.setAttribute('aria-labelledby','tutorialTitle');
 guide.innerHTML=`
  <h2 id="tutorialTitle"></h2>
  <p id="tutorialIntro"></p>
  <div id="tutorialInstructions" aria-live="polite" aria-atomic="true">
   <p id="tutorialProgress"></p>
   <h3 id="tutorialStep"></h3>
   <p id="tutorialInstruction"></p>
  </div>
  <div class="tutorial-actions">
   <button id="tutorialGo" type="button" class="btn primary"></button>
   <button id="tutorialRestart" type="button" class="btn" hidden></button>
  </div>`;
 document.querySelector('main').prepend(guide);
 const loadButton=document.createElement('button');
 loadButton.className='btn primary';
 loadButton.type='button';
 loadButton.id='tutorialLoad';
 $('loadEditor').append(loadButton);
 loadButton.onclick=()=>{
  loadButton.disabled=true;
  loadFile(new File([csv],'DEMO_GDH_machines.csv',{type:'text/csv'}));
 };
 for(const id of ['fetchBtn','fileBtn','csvFile'])$(id).hidden=true;

 function target(){return steps[step][4]&&document.querySelector(steps[step][4]);}
 function renderTutorial(){
  const [jaTitle,jaBody,enTitle,enBody]=steps[step];
  document.title=d('GDH拡張ツール｜機械情報検索チュートリアル','GDH Extension | Machine Search Tutorial');
  $('tutorialTitle').textContent=d('機械情報検索チュートリアル','Machine search tutorial');
  $('tutorialIntro').textContent=d('架空データを使って、NCシリアルから機械を探します。GDHへの接続は不要です。','Use sample data to find a machine by NC serial. No GDH connection is required.');
  $('tutorialProgress').textContent=step<4?d(`手順 ${step+1} / 4`,`Step ${step+1} of 4`):'';
  $('tutorialStep').textContent=d(jaTitle,enTitle);
  $('tutorialInstruction').textContent=d(jaBody,enBody);
  $('tutorialGo').textContent=d('操作する場所へ','Go to control');
  $('tutorialGo').hidden=step===4;
  $('tutorialRestart').textContent=d('最初からやり直す','Start over');
  $('tutorialRestart').hidden=step===0;
  loadButton.textContent=d('架空データを読み込む','Load sample data');
  document.querySelector('.tutorial-target')?.classList.remove('tutorial-target');
  target()?.classList.add('tutorial-target');
 }
 $('tutorialGo').onclick=()=>{
  if(step===1&&$('searchEditor').hidden)$('toggleFilters').click();
  const element=target();
  if(!element)return;
  element.focus({preventScroll:true});
  if(step===2)$('tableWrap').scrollLeft=0;
  element.scrollIntoView({block:'nearest',inline:'nearest'});
 };
 $('tutorialRestart').onclick=()=>location.reload();
 window.addEventListener('gdh-language-changed',renderTutorial);
 worker.addEventListener('message',({data:message})=>{
  const before=step;
  if(message.type==='loaded'&&step===0)step=1;
  if(message.type==='page'&&step===1&&message.total===1&&message.entries[0]?.index===0)step=2;
  if(message.type==='row'&&step===2&&message.index===0)step=3;
  if(message.type==='export-results'&&step===3&&current.total===1&&current.lastEntries[0]?.index===0)step=4;
  if(message.type==='error'&&step===0)loadButton.disabled=false;
  if(before!==step){
   renderTutorial();
   $('tutorialStep').tabIndex=-1;
   $('tutorialStep').focus();
  }else if(message.type==='page'&&step===2){
   renderTutorial();
  }
 });
 renderTutorial();
})();
