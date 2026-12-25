const assert=require('node:assert/strict');
const {PAGE,analysis}=require('./product.cjs');
const {chromium}=require(process.env.RF_PLAYWRIGHT||'playwright');
const freq=[1e9,2.5e9,3e9,6e9,9e9],velocity=2e8;
function snp(length){return Buffer.from('# Hz S RI R 50\n'+freq.map(f=>{const p=-2*Math.PI*f*length/velocity,r=Math.cos(p),i=Math.sin(p);return [f,0,0,r,i,r,i,0,0].join(' ');}).join('\n'));}
async function main(){
 const browser=await chromium.launch({executablePath:process.env.RF_CHROMIUM||undefined,args:['--disable-background-networking']});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(15000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(PAGE);
  for(const [name,length] of [['long.s2p',.04],['short.s2p',.01]]){
   await page.locator('#file').setInputFiles({name,mimeType:'application/octet-stream',buffer:snp(length)});
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已解析')&&!document.querySelector('#bench').inert);
  }
  const tool=await analysis(page,'傳輸線特性'),bound=v=>String((299792458/v)**2);
  await tool.pick('long.s2p');await tool.fill('長度','40');await tool.fill('介電常數最小',bound(201e6));await tool.fill('介電常數最大',bound(199e6));
  const run=async()=>(await tool.export('輸出數值')).toString('utf8');
  const check=(text,exact)=>{const rows=text.trim().split(/\r?\n/).slice(1).map(s=>s.split(','));assert.equal(rows.length,freq.length);
   rows.forEach((r,i)=>{if(i===exact){assert.equal(r[11],'沒有結果');return}assert.ok(Math.abs(Number(r[1])-50)<1e-8);assert.ok(Math.abs(Number(r[4])-2*Math.PI*freq[i]/velocity)<1e-8)})};
  // One line is blind where it is exactly half a wave long; the second line fills the gap.
  const first=await run();check(first,1);
  for(const metric of ['z','eps','loss','r','l','g','c']){await tool.select('畫出',metric);assert.doesNotMatch(await tool.own.locator('.b-canvas svg').innerHTML(),/NaN|Infinity/)}
  assert.equal(await run(),first);
  await tool.pick('short.s2p',1);await tool.fill('較短的長度','10');await tool.fill('介電常數最小',bound(201e6));await tool.fill('介電常數最大',bound(199e6));check(await run(),-1);
  await tool.fill('較短的長度','50');assert.equal(await tool.title(),'長度對不起來');assert.equal(await tool.own.getByRole('button',{name:'輸出數值',exact:true}).count(),0);
  assert.deepEqual(errors,[]);console.log('PASS C09 single/two line browser import, phase, CSV exact repeat, seven quantities and refused lengths');
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
