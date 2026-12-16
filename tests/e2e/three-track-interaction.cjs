const assert=require('node:assert/strict');
const {chromium}=require(process.env.RF_PLAYWRIGHT||'playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.RF_CHROMIUM||chromium.executablePath(),args:['--no-sandbox']});
 try{
  const page=await browser.newPage({acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(process.env.RF_HTML||path.resolve(__dirname,'../../release/RF_Studio_R2_M1_preview.html')).href);
  // Fixtures below only exercise interaction; not RF calibration accuracy.
  await page.locator('#file').setInputFiles({name:'interaction.s2p',mimeType:'text/plain',buffer:Buffer.from('# GHz S RI R 50\n1 .1 0 .5 0 .02 0 .2 0\n2 .2 0 .4 0 .03 0 .1 0\n3 .1 0 .3 0 .01 0 .2 0\n')});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('已解析')&&!document.querySelector('main > .bar').inert);
  await page.getByRole('link',{name:'RF 分析',exact:true}).click();
  await page.locator('#analysisRenormZ').fill('75');
  await page.getByRole('button',{name:'計算並比較阻抗正規化結果',exact:true}).click();
  await page.waitForFunction(()=>!!document.querySelector('#analysisRenormStatus').previousElementSibling.querySelector('svg'));
  const r=page.locator('#analysisRenormStatus').locator('xpath=preceding-sibling::*[1]');
  assert.match(await r.innerHTML(),/目標 75/);await page.getByLabel('阻抗正規化圖表').selectOption('phase');
  assert.match(await r.innerHTML(),/Phase/);await page.locator('#analysisRenormZ').fill('60');assert.equal(await r.locator('svg').count(),0);
  assert.deepEqual(errors,[]);
  await page.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
