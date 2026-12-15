const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const {chromium}=require(process.env.RF_PLAYWRIGHT||'playwright');
function metadata(png){
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
 let dpi=null;
 for(let i=8;i+12<=png.length;){const n=png.readUInt32BE(i),kind=png.toString('ascii',i+4,i+8);assert.ok(i+n+12<=png.length);
  if(kind==='pHYs'){assert.equal(n,9);assert.equal(png[i+16],1);assert.equal(png.readUInt32BE(i+8),png.readUInt32BE(i+12));dpi=png.readUInt32BE(i+8);}
  i+=n+12;
 }
 return {width,height,dpi};
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.RF_CHROMIUM||undefined});
 try{
  const page=await browser.newPage({acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(process.env.RF_HTML||path.resolve(__dirname,'../../release/RF_Studio_R2_M1_preview.html')).href);
  await page.locator('a[href="#rfVisioPanel"]').click();
  const panel=page.locator('#rfVisioPanel');
  await panel.locator('[data-add]').click();
  await panel.locator('[data-pngwidth]').fill('1200');
  await panel.locator('[data-pngdpi]').fill('300');
  async function exportPng(){
   const [file]=await Promise.all([page.waitForEvent('download'),panel.locator('[data-png]').click()]);
   assert.equal(file.suggestedFilename(),'drawing.png');
   const bytes=await readFile(await file.path());
   assert.deepEqual(metadata(bytes),{width:1200,height:840,dpi:Math.round(300/.0254)});
   return bytes;
  }
  const first=await exportPng();
  await panel.locator('[data-zoomin]').click();
  await panel.locator('[data-clear]').click();
  assert.deepEqual(await exportPng(),first,'Editor zoom/selection must not change exported pixels');
  await panel.locator('[data-pngwhite]').uncheck();
  const transparent=await exportPng();
  assert.notDeepEqual(transparent,first);
  await panel.locator('[data-pngwidth]').fill('9000');
  await panel.locator('[data-png]').click();
  await page.waitForFunction(()=>document.querySelector('#rfVisioPanel [role=status]').textContent.includes('8192'));
  assert.deepEqual(errors,[]);
  console.log('PASS: Visio PNG resolution/DPI, white/transparent background, clean-document export, invalid size refusal');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
