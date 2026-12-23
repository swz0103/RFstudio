const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {readFile}=require('node:fs/promises');
const fs=require('node:fs/promises');
const os=require('node:os');
const {once}=require('node:events');
const {startPreview}=require('../../preview-live.cjs');
const path=require('node:path');const {openStorage}=require('./panes.cjs');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.RF_PLAYWRIGHT||'playwright');
const current=path.resolve(__dirname,'../../release/RF_Studio_R2_M1_preview.html');
const baseline=process.env.RF_BASELINE_HTML;
if(!baseline)throw Error('Set RF_BASELINE_HTML to the Alpha 0.30 standalone HTML.');
// The shared runner verifies this is the fixed, clean Alpha 0.30 worktree build.
// Keep exact large-grid parity in the existing CI entry point as well as local runs.
execFileSync(process.execPath,[path.resolve(__dirname,'../benchmark/benchmark-curves.cjs')],{
 env:{...process.env,RF_BASELINE_CURVES:path.resolve(path.dirname(baseline),'../build/packages/chart/operations.js')},
 stdio:'inherit',timeout:240000,
});

const status=(page,text)=>page.waitForFunction(s=>document.querySelector('#status').textContent.includes(s),text);
const idle=page=>page.waitForFunction(()=>!document.querySelector('main > .bar').inert);
const upload=(page,selector,name,buffer)=>page.locator(selector).setInputFiles({name,buffer,mimeType:'application/octet-stream'});
async function download(page,trigger,{baselineSave=false}={}){
 await idle(page);
 try{
  const link=page.locator('#downloadFallbackLink'),hasFallback=await link.count()===1,prior=hasFallback?await link.getAttribute('href'):null;
  let file;try{[file]=await Promise.all([page.waitForEvent('download',{timeout:10000}),trigger()]);}catch(error){
   // Fixed Alpha30 predates the fallback link. Exercise its actual download;
   // never wait for a nonexistent newer UI control or skip parity checks.
   if(!hasFallback){
    // A previous CI run completed the immutable Alpha 0.30 JSON save
    // but Chromium delivered no download event. Retry only this
    // idempotent operation, not a failed save or an import. Exact
    // project and export parity assertions below remain mandatory.
    const expectedUrl=pathToFileURL(path.resolve(baseline)).href;
    if(!baselineSave||page.url()!==expectedUrl||error.name!=='TimeoutError'||!(await page.locator('#status').textContent()).includes('已匯出 JSON 專案'))throw error;
    console.warn('Alpha 0.30 JSON save reported completion without download event; retrying once');
    await idle(page);
    [file]=await Promise.all([page.waitForEvent('download',{timeout:15000}),trigger()]);
   }else{
    await idle(page);await page.waitForFunction(old=>{const a=document.querySelector('#downloadFallbackLink');return a.href.startsWith('blob:')&&a.getAttribute('href')!==old&&!document.querySelector('#downloadFallback').hidden},prior,{timeout:10000});
    [file]=await Promise.all([page.waitForEvent('download'),link.click()]);
   }
  }
  const bytes=await readFile(await file.path());
  await idle(page);
  return bytes;
 }catch(error){
  const detail=await page.locator('#status').textContent().catch(()=>'(status unavailable)');
  throw Error('Download failed; status: '+detail+'; URL: '+page.url(),{cause:error});
 }
}
async function open(browser,html,run){
 const page=await browser.newPage({acceptDownloads:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(pathToFileURL(path.resolve(html)).href);if(path.resolve(html)===current)await openStorage(page);
  const result=await run(page);
  assert.deepEqual(errors,[]);
  return result;
 }finally{await page.close()}
}
async function openProject(page,archive){
 await upload(page,'#project','old.rfproject',archive);
 const outcome=await page.waitForFunction(()=>document.querySelector('#unsavedWorkspaceDialog[open]')?'prompt':document.querySelector('#status').textContent.includes('專案完整性驗證通過')?'loaded':false);
 if(await outcome.jsonValue()==='prompt')await page.locator('#unsavedWorkspaceDialog [data-action=discard]').click();
 await status(page,'專案完整性驗證通過');
 await idle(page);
}
function card(page,index){return page.locator('.plot-card').nth(index)}
function dataPanel(plot){return plot.locator('details').filter({hasText:'數據操作與匯出'})}

async function interactionRoundtrip(page){
 const save=async()=>JSON.parse(await download(page,()=>page.click('#saveProject'),{baselineSave:true}));
 const plots=async()=>(await save()).plots;
 const initial=await plots();
 const xy=card(page,0),smith=card(page,1);
 await xy.locator('svg').first().evaluate(svg=>{
  // Fixed 1:1 geometry avoids WheelEvent integer rounding at different page offsets
  // (the branch has additional workspace-save controls above the chart).
  svg.style.cssText=`position:fixed;left:0;top:0;width:${svg.viewBox.baseVal.width}px;height:${svg.viewBox.baseVal.height}px;max-width:none;z-index:99999`;
  const point=new DOMPoint(svg.viewBox.baseVal.width*.5,svg.viewBox.baseVal.height*.5).matrixTransform(svg.getScreenCTM());
  svg.dispatchEvent(new WheelEvent('wheel',{clientX:point.x,clientY:point.y,deltaY:-200,bubbles:true,cancelable:true}));
 });
 const zoomed=await plots();
 assert.notDeepEqual(zoomed[0].settings?.x,initial[0].settings?.x,'wheel must change the X range');
 const legend=xy.locator('[data-legend]');
 await legend.scrollIntoViewIfNeeded();
 const box=await legend.boundingBox();
 await page.mouse.move(box.x+15,box.y+10);
 await page.mouse.down();
 await page.mouse.move(box.x-25,box.y+35,{steps:4});
 await page.mouse.up();
 const dragged=await plots();
 assert.notDeepEqual(dragged[0].settings.legendPosition,zoomed[0].settings.legendPosition,'legend must move');
 await page.click('#undoPlot');assert.deepEqual(await plots(),zoomed,'drag is exactly one undo step');
 await page.click('#undoPlot');assert.deepEqual(await plots(),initial,'zoom is exactly one undo step');
 await page.click('#redoPlot');assert.deepEqual(await plots(),zoomed);
 await page.click('#redoPlot');assert.deepEqual(await plots(),dragged);
 await smith.getByRole('button',{name:'放大圓圖',exact:true}).click();
 const circular=await plots();
 assert.notEqual(circular[1].settings.rfRadius,dragged[1].settings?.rfRadius);
 await page.click('#undoPlot');assert.deepEqual(await plots(),dragged);
 await page.click('#redoPlot');const project=await save();assert.deepEqual(project.plots,circular);
 await openProject(page,Buffer.from(JSON.stringify(project)));
 assert.deepEqual(await save(),project,'zoom and legend persist through project reopen');
 return {zoomed,dragged,circular};
}

// Alpha 0.30 committed cancelled drags; preserve the branch's corrected behavior.
async function cancelledLegend(page,archive){
 await openProject(page,archive);
 const before=JSON.parse(await download(page,()=>page.click('#saveProject'),{baselineSave:true}));
 const legend=card(page,0).locator('[data-legend]');
 await legend.scrollIntoViewIfNeeded();
 const original=await legend.getAttribute('transform');
 await legend.evaluate(el=>el.addEventListener('pointerdown',e=>el.dataset.testPointer=String(e.pointerId),{once:true}));
 const box=await legend.boundingBox();
 await page.mouse.move(box.x+15,box.y+10);await page.mouse.down();
 await page.mouse.move(box.x-25,box.y+35,{steps:4});
 assert.notEqual(await legend.getAttribute('transform'),original);
 await legend.evaluate(el=>el.dispatchEvent(new PointerEvent('pointercancel',{pointerId:Number(el.dataset.testPointer),bubbles:true})));
 await page.mouse.up();
 assert.equal(await legend.getAttribute('transform'),original);
 assert.equal(await page.locator('#undoPlot').isDisabled(),true);
 assert.deepEqual(JSON.parse(await download(page,()=>page.click('#saveProject'),{baselineSave:true})),before);
}

async function livePreview(browser){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'rf-live-browser-'));
 let server,page;
 try{
  await fs.mkdir(path.join(root,'apps'));await fs.mkdir(path.join(root,'packages'));
  const versionFile=path.join(root,'apps','revision.txt');await fs.writeFile(versionFile,'one');
  const html=await readFile(current,'utf8');
  server=startPreview({root,port:0,log:()=>{},build:async()=>{
   const version=await readFile(versionFile,'utf8');
   if(version==='broken')throw Error('deliberate fixture build failure');
   return html+`<p id="preview-test-version">${version}</p>`;
  }});
  await once(server,'listening');
  page=await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);await openStorage(page);
  await page.waitForFunction(()=>document.querySelector('#preview-test-version')?.textContent==='one');
  await page.click('#demo');await status(page,'已解析');await idle(page);
  await page.click('#addPlot');
  await card(page,0).getByRole('button',{name:'加入曲線'}).click();
  await fs.writeFile(versionFile,'two');
  await page.locator('#rf-preview-pending').waitFor();
  assert.equal(await page.locator('#preview-test-version').textContent(),'one','dirty project must block live reload');
  assert.equal(await page.locator('.plot-card').count(),1);
  page.once('dialog',dialog=>dialog.dismiss());await page.click('#rf-preview-reload');
  assert.equal(await page.locator('#preview-test-version').textContent(),'one','cancel must retain dirty project');
  assert.equal(await page.locator('.plot-card').count(),1);
  await page.click('#saveWorkspace');
  // The pending build may reload immediately after a verified save, so the
  // durable restore below is the assertion, not a transient pre-reload toast.
  await page.waitForFunction(()=>document.querySelector('#preview-test-version')?.textContent==='two');
  assert.equal(await page.locator('.plot-card').count(),0,'refresh starts a new session');
  await page.click('#restoreWorkspace');await status(page,'本機工作區還原成功');await idle(page);
  assert.equal(await page.locator('.plot-card').count(),1,'saved workspace survives refresh on the same origin');
  await fs.writeFile(versionFile,'broken');
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('#preview-test-version').textContent(),'two');
  assert.equal(await page.locator('.plot-card').count(),1,'failed build does not refresh away the session');
  // Explicit discard is allowed, but only after confirmation.
  await page.click('#addPlot');
  await fs.writeFile(versionFile,'three');
  await page.locator('#rf-preview-pending').waitFor();
  assert.equal(await page.locator('.plot-card').count(),2);
  page.once('dialog',dialog=>dialog.accept());await page.click('#rf-preview-reload');
  await page.waitForFunction(()=>document.querySelector('#preview-test-version')?.textContent==='three');
  assert.equal(await page.locator('.plot-card').count(),0);
  await page.click('#restoreWorkspace');await status(page,'本機工作區還原成功');await idle(page);
  assert.equal(await page.locator('.plot-card').count(),1,'discard must not overwrite saved checkpoint');
 }finally{
  await page?.close();
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
  await fs.rm(root,{recursive:true,force:true});
 }
}

async function oldProjects(page){
 await page.click('#demo');
 await status(page,'已解析');
 await idle(page);
 await page.click('#addPlot');
 await card(page,0).getByRole('button',{name:'加入曲線'}).click();
 await card(page,0).getByRole('button',{name:'複製',exact:true}).click();
 await card(page,1).getByLabel('圖表類型').selectOption('smith');
 await card(page,1).getByLabel('指定頻率 (GHz)').fill('2');
 await card(page,1).getByRole('button',{name:'新增最近頻率標記'}).click();
 return {
  json:await download(page,()=>page.click('#saveProject'),{baselineSave:true}),
  binary:await download(page,()=>page.click('#saveBinary')),
 };
}
async function inspectProject(page,archive){
 await openProject(page,archive);
 assert.equal(await page.locator('.plot-card').count(),2);
 const interactions=await interactionRoundtrip(page);
 const xy=card(page,0),smith=card(page,1);
 // The current build keeps line style and Y axis behind one disclosure per curve.
 const styles=xy.getByRole('button',{name:'曲線樣式'});if(await styles.count())await styles.first().click();
 await xy.getByLabel('曲線線型').selectOption('5 3');
 await xy.getByLabel('Y 軸位置').selectOption('right');
 await xy.getByLabel('顯示曲線').uncheck();
 await xy.getByLabel('顯示曲線').check();
 await xy.getByLabel('曲線顯示方式').selectOption('both');
 await xy.getByRole('button',{name:'套用曲線樣式'}).click();
 await xy.getByPlaceholder('X 值',{exact:true}).fill('1');
 await xy.getByRole('button',{name:'新增標記',exact:true}).click();
 await xy.getByRole('button',{name:'最大值',exact:true}).click();
 await dataPanel(xy).locator('summary').click();
 await dataPanel(xy).getByRole('button',{name:'標記差值 B − A'}).click();
 const delta=await page.locator('#status').textContent();
 assert.match(delta,/ΔX = /);
 await dataPanel(xy).getByPlaceholder('新 X 座標').fill('2');
 await dataPanel(xy).getByRole('button',{name:'更新標記 A'}).click();
 await dataPanel(xy).locator('summary').click();
 const xyCsv=await download(page,()=>dataPanel(xy).getByRole('button',{name:'匯出標記 CSV'}).click());
 const curveCsv=await download(page,()=>dataPanel(xy).getByRole('button',{name:'匯出曲線 CSV'}).click());
 await dataPanel(smith).locator('summary').click();
 const rfCsv=await download(page,()=>dataPanel(smith).getByRole('button',{name:'匯出標記 CSV'}).click());
 assert.match(rfCsv.toString('utf8'),/2000000000/);
 await smith.getByLabel('指定頻率 (GHz)').fill('3');
 await smith.getByRole('button',{name:'新增最近頻率標記'}).click();
 const rfRows=smith.locator('.marker-list p');
 assert.equal(await rfRows.count(),2);
 assert.match(await rfRows.last().textContent(),/3 GHz/);
 await rfRows.last().getByRole('button',{name:'移除',exact:true}).click();
 const svg=await download(page,()=>xy.locator('.plot-inspector').getByRole('button',{name:'匯出 SVG',exact:true}).click());
 const png=await download(page,()=>smith.locator('.plot-inspector').getByRole('button',{name:'匯出 PNG',exact:true}).click());
 const save=await download(page,()=>page.click('#saveProject'),{baselineSave:true});
 const project=JSON.parse(save);
 const broken=structuredClone(project);
 broken.plots[0].markers[0].index=9999;
 await upload(page,'#project','invalid-marker.rfproject',Buffer.from(JSON.stringify(broken)));
 await status(page,'專案載入失敗');
 await idle(page);
 assert.deepEqual(JSON.parse(await download(page,()=>page.click('#saveProject'),{baselineSave:true})),project);
 return {interactions,delta,xyCsv,curveCsv,rfCsv,svg,png,project};
}
async function legacy(page){
 const fixture=await readFile(path.join(__dirname,'../fixtures/alpha23-v49-rf.json'));
 const migrated=await download(page,()=>upload(page,'#legacy','v49.rfplot.json',fixture));
 await openProject(page,migrated);
 assert.ok(await page.locator('.plot-card').count()>0);
 const opened=await download(page,()=>page.click('#saveProject'),{baselineSave:true});
 return {migrated,project:JSON.parse(opened)};
}

// The format change is intentional: preserve all non-rendered baseline
// results, SVG structure and old geometry; require exact new-build repeat.
function assertPrecisionTransition(oldSvg,newSvg){
 const tokens=s=>s.toString('utf8').match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)||[];
 const skeleton=s=>s.toString('utf8').replace(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi,'#');
 assert.equal(skeleton(newSvg),skeleton(oldSvg));
 const old=tokens(oldSvg),now=tokens(newSvg);
 assert.equal(now.length,old.length);
 for(let i=0;i<old.length;i++){
  if(old[i]===now[i])continue;
  assert.match(old[i],/^-?\d+\.\d{2}$/);
  assert.match(now[i],/^-?\d+\.\d{4}$/);
  assert.ok(Math.abs(Number(old[i])-Number(now[i]))<=.0051,[old[i],now[i]].join(' -> '));
 }
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.RF_CHROMIUM||undefined});
 try{
  const old=await open(browser,baseline,oldProjects);
  const expected=await open(browser,baseline,page=>inspectProject(page,old.json));
  let currentExpected;
  for(const [format,bytes] of Object.entries(old)){
   const actual=await open(browser,current,page=>inspectProject(page,bytes));
   const {svg,png,...state}=actual;
   const {svg:oldSvg,png:oldPng,...oldState}=expected;
   assert.deepEqual(state,oldState);
   assertPrecisionTransition(oldSvg,svg);
   assert.deepEqual(png.subarray(0,24),oldPng.subarray(0,24),'PNG signature and dimensions');
   if(currentExpected)assert.deepEqual(actual,currentExpected,'current build JSON/binary outputs must be byte-exact');
   currentExpected=actual;
   console.log(`PASS: Alpha 0.30 ${format}; state/CSV exact, SVG precision transition and current export parity`);
  }
  assert.deepEqual(await open(browser,current,legacy),await open(browser,baseline,legacy));
  console.log('PASS: V0.49 RF fixture migrates and reopens identically');
  await open(browser,current,page=>cancelledLegend(page,old.json));
  console.log('PASS: cancelled legend drag restores the SVG without changing state or history');
  await livePreview(browser);
  console.log('PASS: localhost live reload, dirty guard, confirmed discard, failed-build retention, and saved workspace recovery');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
