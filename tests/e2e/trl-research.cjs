const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises'),{pathToFileURL}=require('node:url'),path=require('node:path');
const {chromium}=require(process.env.RF_PLAYWRIGHT||'playwright');
const freq=[1e9,5e9,6e9],v=2e8,d=.02;
const snp=rows=>Buffer.from('# Hz S RI R 50\n'+freq.map((f,i)=>[f,...rows(f,i)].join(' ')).join('\n'));
async function main(){
 const browser=await chromium.launch({executablePath:process.env.RF_CHROMIUM||undefined,args:['--disable-background-networking']});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(45000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(process.env.RF_HTML||path.resolve(__dirname,'../../release/RF_Studio_R2_M1_preview.html')).href);
  for(const [name,buffer] of [['thru.s2p',snp(()=>[0,0,1,0,1,0,0,0])],['line.s2p',snp(f=>{const a=-2*Math.PI*f*d/v;return [0,0,Math.cos(a),Math.sin(a),Math.cos(a),Math.sin(a),0,0];})],['reflect1.s1p',snp(()=>[-.9,.02])],['reflect2.s1p',snp(()=>[-.89,.021])],['dut.s2p',snp(()=>[.2,.1,.7,.1,.3,-.1,-.1,.05])],['dut2.s2p',snp(()=>[.18,.09,.65,.1,.32,-.1,-.12,.05])],['switch-fwd.s1p',snp(()=>[0,0])],['switch-rev.s1p',snp((_f,i)=>[i===1?0:1e-5,0])]]){
   await page.locator('#file').setInputFiles({name,mimeType:'application/octet-stream',buffer});
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已解析')&&!document.querySelector('main > .bar').inert);
  }
  await page.locator('.work-nav a[href="#rfAnalysisPanel"]').click();
  await page.locator('.analysis-launch [data-tool="2"]').click();
  await page.locator('.guided .cal-switch').click();
  async function select(id,name){const options=await page.locator(id+' option').evaluateAll(a=>a.map(x=>({value:x.value,text:x.textContent})));const o=options.find(x=>x.text.includes(name));assert.ok(o,name);await page.locator(id).selectOption(o.value);}
  for(const [id,name] of [['#trlThru','thru.s2p'],['#trlLine','line.s2p'],['#trlR1','reflect1.s1p'],['#trlR2','reflect1.s1p'],['#trlDut','dut.s2p']])await select(id,name);
  await page.locator('#trlLineM').fill('20');await page.locator('#trlMin').fill('199800000');await page.locator('#trlMax').fill('200200000');
  assert.equal(await page.locator('#trlRun').isDisabled(),true);
  await page.locator('#trlSwitchMode').selectOption('measured');await select('#trlForward','switch-fwd.s1p');await select('#trlReverse','switch-rev.s1p');await page.locator('#trlAttest').check();
  // UI-only fixtures: duplicated original sources must not be accepted.
  assert.equal(await page.locator('#trlRun').isDisabled(),true);assert.match(await page.locator('#trlStatus').textContent(),/不可重複/);
  await select('#trlR2','reflect2.s1p');await select('#trlReverse','switch-fwd.s1p');await page.locator('#trlAttest').check();
  assert.equal(await page.locator('#trlRun').isDisabled(),true);assert.match(await page.locator('#trlStatus').textContent(),/不可重複/);
  await select('#trlReverse','switch-rev.s1p');await page.locator('#trlAttest').check();
  await page.locator('#trlRun').click();await page.waitForFunction(()=>document.querySelector('#trlStatus').textContent.includes('3 selected / 3 original points | 1 invalid')&&!document.querySelector('main > .bar').inert);
  assert.equal(await page.locator('#trlPlot svg').count(),1);
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#trlCsv').click()]);const csv=(await readFile(await download.path())).toString('utf8');const rows=csv.trim().split(/\r?\n/);assert.equal(rows.length,4);assert.match(rows[1],/"ok"/);assert.match(rows[2],/"invalid"/);assert.match(rows[3],/"ok"/);assert.match(csv,/natural-line-reference-uncharacterized/);
  await select('#trlBatchSources','dut2.s2p');await page.locator('#trlAttest').check();await page.locator('#trlBatchRun').click();
  await page.waitForFunction(()=>document.querySelector('#trlStatus').textContent.includes('批次 TRL 完成')&&!document.querySelector('main > .bar').inert);
  assert.equal(await page.locator('#trlBatchResults > section > div:nth-child(2) > section').count(),2);
  for(let i=0;i<2;i++){await page.getByRole('group',{name:'選擇待測件'}).getByRole('button',{name:'DUT '+(i+1),exact:true}).click();assert.equal(await page.locator('#trlBatchResults > section > div:nth-child(2) > section:visible').count(),1);assert.match(await page.locator('#trlBatchResults > section > div:nth-child(2) > section').nth(i).textContent(),/2 \/ 3/);const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#trlBatchCsv'+i).click()]);const content=(await readFile(await d.path())).toString('utf8');assert.equal(content.trim().split(/\r?\n/).length,4);assert.match(content,/natural-line-reference-uncharacterized/);}
  await page.locator('#trlBatchVerify').click();assert.equal(await page.locator('#trlBatchDetails svg').count(),0);
  // UI state regression only: an explicit failed review must survive inspection.
  const reviewBefore=await page.locator('#trlBatchResults').innerText();
  await page.locator('#trlBatchPlot1').click();
  assert.equal(await page.locator('#trlBatchResults').innerText(),reviewBefore);
  await page.locator('#trlVerifyTolerance').fill('0.01');
  assert.notEqual(await page.locator('#trlBatchResults').innerText(),reviewBefore);
  assert.equal(await page.locator('#trlPlot svg').count(),1);assert.equal(await page.locator('#trlS2p').isDisabled(),true);
  await page.locator('#trlLineM').fill('21');assert.equal(await page.locator('#trlCsv').isDisabled(),true);assert.equal(await page.locator('#trlPlot svg').count(),0);assert.equal(await page.locator('#trlBatchResults > section > div:nth-child(2) > section').count(),0);
  // UI-only checks; not measurement accuracy acceptance.
  for(const id of ['mtrlLength0','mtrlOffset','mtrlReflect','mtrlPlane','mtrlSwitch']) assert.equal(await page.locator('#'+id).inputValue(),'');
  const steps=page.locator('[aria-label="多線 TRL 操作步驟"] button');
  assert.equal(await steps.count(),3);
  assert.equal(await steps.nth(0).getAttribute('aria-pressed'),'true');
  await steps.nth(1).evaluate(q=>q.click());
  assert.equal(await steps.nth(1).getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#mtrlCount').evaluate(q=>q.closest('.analysis-fields').parentElement.hidden),false);
  await steps.nth(2).evaluate(q=>q.click());
  assert.equal(await page.locator('#mtrlCount').evaluate(q=>q.closest('.analysis-fields').parentElement.hidden),true);
  await steps.nth(1).evaluate(q=>q.click());
  assert.equal(await page.locator('#mtrlLocalReflectOffset').inputValue(),'');
  assert.equal(await page.locator('#mtrlLocalVerifyTolerance').getAttribute('max'),'0.01');
  assert.equal(await page.locator('#mtrlLocalVerifyTolerance').evaluate(q=>q.closest('label').hidden),true);
  await page.locator('#mtrlLocalVerify').evaluate(q=>{q.checked=true;q.dispatchEvent(new Event('change'));});
  assert.equal(await page.locator('#mtrlLocalVerifyTolerance').evaluate(q=>q.closest('label').hidden),false);
  assert.equal(await page.locator('#mtrlLocalMinimumEffectivePhase').evaluate(q=>q.closest('label').hidden),true);
  await page.locator('#mtrlLocalMethod').evaluate(q=>{q.value='tug-mtrl';q.dispatchEvent(new Event('change'));});
  assert.equal(await page.locator('#mtrlLocalMinimumEffectivePhase').evaluate(q=>q.closest('label').hidden),false);
  assert.equal(await page.locator('#mtrlLocalMaximumNstd').evaluate(q=>q.closest('label').hidden),true);
  assert.deepEqual(errors,[]);console.log('PASS TRL research browser import, switch terms, singular row, CSV, stale invalidation');
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
