process.env.RF_BENCH_HTML ??= require('node:path').resolve(__dirname, '../../build/RF_Studio_analysis.html'); // The tools are not in the delivered file.
const assert=require('node:assert/strict');
const {PAGE,analysis}=require('./product.cjs');
const { engine } = require('../support/browser.cjs');
const freq=[1e9,2.5e9,3e9,6e9,9e9],velocity=2e8;
function snp(length){return Buffer.from('# Hz S RI R 50\n'+freq.map(f=>{const p=-2*Math.PI*f*length/velocity,r=Math.cos(p),i=Math.sin(p);return [f,0,0,r,i,r,i,0,0].join(' ');}).join('\n'));}
async function main(){
 const browser=await engine.launch({args:['--disable-background-networking']});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(15000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(PAGE);
  for(const [name,length] of [['long.s2p',.04],['short.s2p',.01]]){
   await page.locator('#file').setInputFiles({name,mimeType:'application/octet-stream',buffer:snp(length)});
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已匯入')&&!document.querySelector('#bench').inert);
  }
  const tool=await analysis(page,'傳輸線'),bound=v=>String((299792458/v)**2);
  await tool.pick('long.s2p');await tool.fill('長度','40');await tool.fill('等效介電常數約',bound(199e6));
  const run=async()=>(await tool.export('輸出數值')).toString('utf8');
  const check=text=>{const rows=text.trim().split(/\r?\n/).slice(1).map(s=>s.split(','));assert.equal(rows.length,freq.length);
   rows.forEach((r,i)=>{assert.ok(Math.abs(Number(r[1])-50)<1e-8);assert.ok(Math.abs(Number(r[4])-2*Math.PI*freq[i]/velocity)<1e-8)});return rows};
  // One frequency alone says nothing where the line is exactly half a wave long; the curve of all of them does.
  const first=await run();assert.deepEqual(check(first).map(r=>r[10]===''),[false,true,false,false,false]);
  for(const metric of ['z','eps','loss','r','l','g','c']){await tool.select('畫出',metric);assert.doesNotMatch(await tool.own.locator('.b-canvas svg').innerHTML(),/NaN|Infinity/)}
  assert.equal(await run(),first);
  await tool.pick('short.s2p',1);await tool.fill('較短的長度','10');await tool.fill('等效介電常數約',bound(199e6));check(await run());
  // With connectors in the files two lines give the propagation and no impedance.
  await tool.select('檔案校正到','connectors');assert.match(await tool.title(),/^等效介電常數 2\.25$/);assert.deepEqual(await tool.own.getByLabel('畫出',{exact:true}).locator('option').allInnerTexts(),['等效介電常數','損耗']);
  const bare=(await run()).trim().split(/\r?\n/).map(s=>s.split(','));assert.equal(bare[0].length,6);bare.slice(1).forEach((r,i)=>assert.ok(Math.abs(Number(r[2])-2*Math.PI*freq[i]/velocity)<1e-8));
  await tool.select('檔案校正到','line');assert.match(await tool.title(),/^特性阻抗 50 Ω，等效介電常數 2\.25$/);
  await tool.fill('較短的長度','50');assert.equal(await tool.title(),'長度對不起來');assert.equal(await tool.own.getByRole('button',{name:'輸出數值',exact:true}).count(),0);
  assert.deepEqual(errors,[]);console.log('PASS C09 single/two line browser import, phase, CSV exact repeat, seven quantities and refused lengths');
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
