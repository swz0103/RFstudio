const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const {chromium}=require(process.env.RF_PLAYWRIGHT||'playwright');
const freq=[1e9,2.5e9,3e9,6e9,9e9],velocity=2e8;
function snp(length){return Buffer.from('# Hz S RI R 50\n'+freq.map(f=>{const p=-2*Math.PI*f*length/velocity,r=Math.cos(p),i=Math.sin(p);return [f,0,0,r,i,r,i,0,0].join(' ');}).join('\n'));}
async function main(){
 const browser=await chromium.launch({executablePath:process.env.RF_CHROMIUM||undefined,args:['--disable-background-networking']});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(45000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(process.env.RF_HTML||path.resolve(__dirname,'../../release/RF_Studio_R2_M1_preview.html')).href);
  for(const [name,length] of [['long.s2p',.04],['short.s2p',.01]]){
   await page.locator('#file').setInputFiles({name,mimeType:'application/octet-stream',buffer:snp(length)});
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已解析')&&!document.querySelector('main > .bar').inert);
  }
  await page.locator('.work-nav a[href="#rfAnalysisPanel"]').click();
  await page.locator('.more-analysis').click();
  await page.locator('.analysis-launch [data-tool="8"]').click();
  const options=await page.locator('#lineLong option').evaluateAll(a=>a.map(x=>({value:x.value,text:x.textContent})));
  const long=options.find(x=>x.text.includes('long.s2p')),short=options.find(x=>x.text.includes('short.s2p'));assert.ok(long&&short);
  await page.locator('#lineLong').selectOption(long.value);
  await page.locator('#lineLongM').fill('40');await page.locator('#lineVmin').fill('199000000');await page.locator('#lineVmax').fill('201000000');
  assert.equal(await page.locator('#lineRun').isDisabled(),true);
  await page.locator('#linePlane').check();
  async function run(){
   const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#lineRun').click()]);
   const bytes=await readFile(await d.path());await page.waitForFunction(()=>!document.querySelector('main > .bar').inert);return bytes;
  }
  const first=await run(),rows=first.toString('utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(','));
  assert.equal(rows.length,freq.length);assert.equal(rows[1][11],'"invalid"');
  for(const i of [0,2,3,4]){assert.equal(rows[i][11],'"ok"');assert.ok(Math.abs(Number(rows[i][13])-50)<1e-8);assert.ok(Math.abs(Number(rows[i][16])-2*Math.PI*freq[i]/velocity)<1e-8);}
  for(const metric of ['zc-real','zc-imag','alpha','beta','r','l','g','c','epsilon']){
   await page.locator('#lineMetric').selectOption(metric);
   const plot=await page.locator('#linePlot svg').innerHTML();assert.doesNotMatch(plot,/NaN|Infinity/);
  }
  assert.deepEqual(await run(),first);
  await page.locator('#lineMode').selectOption('two');await page.locator('#lineShort').selectOption(short.value);await page.locator('#lineShortM').fill('10');
  const dual=(await run()).toString('utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(','));
  assert.equal(dual.length,freq.length);
  for(let i=0;i<dual.length;i++){assert.equal(dual[i][11],'"ok"');assert.ok(Math.abs(Number(dual[i][13])-50)<1e-8);assert.ok(Math.abs(Number(dual[i][16])-2*Math.PI*freq[i]/velocity)<1e-8);}
  await page.locator('#lineLongM').fill('41');await page.locator('#lineLongM').blur();assert.equal(await page.locator('#lineMetric').isDisabled(),true);assert.equal(await page.locator('#linePlot svg').count(),0);
  assert.deepEqual(errors,[]);console.log('PASS C09 single/two line browser import, phase, CSV exact repeat, nine metrics and stale result');
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
