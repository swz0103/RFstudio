const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.RF_PLAYWRIGHT||'playwright');
const current=path.resolve(__dirname,'../../release/RF_Studio_R2_M1_preview.html');
const baseline=process.env.RF_BASELINE_HTML;
if(!baseline)throw Error('Set RF_BASELINE_HTML to the Alpha 0.30 standalone HTML.');

const status=(page,text)=>page.waitForFunction(s=>document.querySelector('#status').textContent.includes(s),text);
const idle=page=>page.waitForFunction(()=>!document.querySelector('main > .bar').inert);
const upload=(page,selector,name,buffer)=>page.locator(selector).setInputFiles({name,buffer,mimeType:'application/octet-stream'});
async function download(page,trigger){
 const [file]=await Promise.all([page.waitForEvent('download'),trigger()]);
 const bytes=await readFile(await file.path());
 await idle(page);
 return bytes;
}
async function open(browser,html,run){
 const page=await browser.newPage({acceptDownloads:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(pathToFileURL(path.resolve(html)).href);
  const result=await run(page);
  assert.deepEqual(errors,[]);
  return result;
 }finally{await page.close()}
}
async function openProject(page,archive){
 await upload(page,'#project','old.rfproject',archive);
 await status(page,'專案完整性驗證通過');
 await idle(page);
}
function card(page,index){return page.locator('.plot-card').nth(index)}
function dataPanel(plot){return plot.locator('details').filter({hasText:'數據操作與匯出'})}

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
  json:await download(page,()=>page.click('#saveProject')),
  binary:await download(page,()=>page.click('#saveBinary')),
 };
}
async function inspectProject(page,archive){
 await openProject(page,archive);
 assert.equal(await page.locator('.plot-card').count(),2);
 const xy=card(page,0),smith=card(page,1);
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
 const save=await download(page,()=>page.click('#saveProject'));
 const project=JSON.parse(save);
 const broken=structuredClone(project);
 broken.plots[0].markers[0].index=9999;
 await upload(page,'#project','invalid-marker.rfproject',Buffer.from(JSON.stringify(broken)));
 await status(page,'專案載入失敗');
 await idle(page);
 assert.deepEqual(JSON.parse(await download(page,()=>page.click('#saveProject'))),project);
 return {delta,xyCsv,curveCsv,rfCsv,svg,png,project};
}
async function legacy(page){
 const fixture=await readFile(path.join(__dirname,'../fixtures/alpha23-v49-rf.json'));
 const migrated=await download(page,()=>upload(page,'#legacy','v49.rfplot.json',fixture));
 await openProject(page,migrated);
 assert.ok(await page.locator('.plot-card').count()>0);
 const opened=await download(page,()=>page.click('#saveProject'));
 return {migrated,project:JSON.parse(opened)};
}

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.RF_CHROMIUM||undefined});
 try{
  const old=await open(browser,baseline,oldProjects);
  const expected=await open(browser,baseline,page=>inspectProject(page,old.json));
  for(const [format,bytes] of Object.entries(old)){
   assert.deepEqual(await open(browser,current,page=>inspectProject(page,bytes)),expected);
   console.log(`PASS: Alpha 0.30 ${format} project; edits, CSV, SVG, PNG and re-export match`);
  }
  assert.deepEqual(await open(browser,current,legacy),await open(browser,baseline,legacy));
  console.log('PASS: V0.49 RF fixture migrates and reopens identically');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
