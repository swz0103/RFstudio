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
  const firstPage=await panel.locator('[data-pagepick]').inputValue();
  await panel.locator('[data-pageadd]').click();
  const secondPage=await panel.locator('[data-pagepick]').inputValue();assert.notEqual(firstPage,secondPage);
  await panel.locator('[data-add]').click();await panel.locator('[data-add]').click();
  await panel.locator('[data-undo]').click();
  await panel.locator('[data-pagename]').fill('RF output');await panel.locator('[data-pagerename]').click();
  await panel.locator('[data-pagepick]').selectOption(firstPage);
  await panel.locator('[data-undo]').click();
  await panel.locator('[data-pagepick]').selectOption(secondPage);
  await panel.locator('[data-redo]').click();
  const [bookFile]=await Promise.all([page.waitForEvent('download'),panel.locator('[data-pagesave]').click()]);
  const book=JSON.parse(await readFile(await bookFile.path(),'utf8'));
  assert.equal(book.version,2);assert.equal(book.activePageId,secondPage);
  assert.deepEqual(book.pages.map(p=>p.drawing.shapes.length),[0,2]);assert.equal(book.pages[1].name,'RF output');
  page.once('dialog',d=>d.accept());
  await panel.locator('[data-pageopen]').setInputFiles({name:'drawing.rfbook',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(book))});
  await page.waitForFunction(()=>document.querySelector('#rfVisioPanel [role=status]').textContent==='多頁工程文件已開啟');
  await panel.locator('[data-pageup]').click();
  assert.deepEqual(await panel.locator('[data-pagepick] option').evaluateAll(items=>items.map(o=>o.value)),[secondPage,firstPage]);
  function zipEntries(bytes){
   const entries=[];let i=0;
   while(bytes.readUInt32LE(i)===0x04034b50){const size=bytes.readUInt32LE(i+18),n=bytes.readUInt16LE(i+26),extra=bytes.readUInt16LE(i+28),start=i+30+n+extra;entries.push({name:bytes.toString('utf8',i+30,i+30+n),data:bytes.subarray(start,start+size)});i=start+size;}
   assert.equal(bytes.readUInt32LE(i),0x02014b50);return entries;
  }
  async function exportBook(format){
   const [file]=await Promise.all([page.waitForEvent('download'),panel.locator('[data-page'+format+']').click()]);
   assert.equal(file.suggestedFilename(),'drawing-pages-'+format+'.zip');return zipEntries(await readFile(await file.path()));
  }
  const svg=await exportBook('svg');assert.deepEqual(svg.map(p=>p.name),['01-RF output.svg','02-頁面 1.svg']);
  assert.ok(svg.every(p=>p.data.toString('utf8').includes('viewBox="0 0 1000 700"')));
  await panel.locator('[data-pngwidth]').fill('1200');
  const png=await exportBook('png');assert.deepEqual(png.map(p=>p.name),['01-RF output.png','02-頁面 1.png']);
  for(const p of png)assert.deepEqual(metadata(p.data),{width:1200,height:840,dpi:Math.round(300/.0254)});
  assert.notDeepEqual(png[0].data,png[1].data);
  assert.equal(await panel.locator('[data-pagepick]').inputValue(),secondPage);
  const [preview]=await Promise.all([page.waitForEvent('popup'),panel.locator('[data-pageprint]').click()]);
  await preview.waitForFunction(()=>document.querySelectorAll('.print-sheet').length===2);
  assert.deepEqual(await preview.locator('.print-name').allTextContents(),['RF output','頁面 1']);
  assert.equal(await preview.locator('.print-sheet > svg').count(),2);
  assert.equal(await preview.locator('canvas, img, iframe, script').count(),0);
  assert.equal(await preview.evaluate(()=>window.opener),null);
  const pdf=await preview.pdf({preferCSSPageSize:true,printBackground:true});
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,2);
  await preview.close();
  assert.equal(await panel.locator('[data-pagepick]').inputValue(),secondPage);
  page.once('dialog',d=>d.dismiss());await panel.locator('[data-pagedelete]').click();
  assert.equal(await panel.locator('[data-pagepick] option').count(),2);
  page.once('dialog',d=>d.accept());await panel.locator('[data-pagedelete]').click();
  assert.equal(await panel.locator('[data-pagepick]').inputValue(),firstPage);
  assert.equal(await panel.locator('[data-pagepick] option').count(),1);
  assert.ok(await panel.locator('[data-pagedelete]').isDisabled());
  await panel.locator('[data-add]').click();
  await panel.locator('[data-layername]').fill('RF signals');
  await panel.locator('[data-layerassign]').click();
  assert.equal(await panel.locator('[data-layerpick]').inputValue(),'RF signals');
  await panel.locator('[data-layerlock]').click();
  assert.match(await panel.locator('[data-layerinfo]').innerText(),/鎖定 1\/1/);
  await panel.locator('[data-layerunlock]').click();
  await panel.locator('[data-layername]').fill('Signal path');
  await panel.locator('[data-layerrename]').click();
  assert.equal(await panel.locator('[data-layerpick]').inputValue(),'Signal path');
  await panel.locator('[data-layerhide]').click();
  assert.match(await panel.locator('[data-layerinfo]').innerText(),/顯示 0\/1/);
  await panel.locator('[data-layershow]').click();
  assert.match(await panel.locator('[data-layerinfo]').innerText(),/顯示 1\/1/);
  await panel.locator('[data-layername]').fill('Spare');
  await panel.locator('[data-layernew]').click();
  assert.equal(await panel.locator('[data-layerpick]').inputValue(),'Spare');
  assert.match(await panel.locator('[data-layerinfo]').innerText(),/顯示 0\/0/);
  await panel.locator('[data-layername]').fill('Reserved');
  await panel.locator('[data-layerrename]').click();
  assert.equal(await panel.locator('[data-layerpick]').inputValue(),'Reserved');
  await panel.locator('[data-layerremove]').click();
  assert.equal(await panel.locator('[data-layerpick] option[value="Reserved"]').count(),0);
  await panel.locator('[data-add]').click();
  await panel.locator('[data-assemblyname]').fill('Reusable filter');
  await panel.locator('[data-assemblycapture]').click();
  const [component]=await Promise.all([page.waitForEvent('download'),panel.locator('[data-assemblyexport]').click()]);
  assert.equal(component.suggestedFilename(),'assembly.rfcomponent');
  const bytes=await readFile(await component.path());
  const assembly=JSON.parse(bytes.toString('utf8'));assert.equal(assembly.name,'Reusable filter');assert.equal(assembly.drawing.shapes.length,1);
  await panel.locator('[data-assemblyremove]').click();
  await panel.locator('[data-assemblyimport]').setInputFiles({name:'assembly.rfcomponent',mimeType:'application/json',buffer:bytes});
  await page.waitForFunction(()=>document.querySelector('[data-assemblypick]').value==='Reusable filter');
  await panel.locator('[data-assemblyinsert]').click();
  const [drawing]=await Promise.all([page.waitForEvent('download'),panel.locator('[data-save]').click()]);
  const saved=JSON.parse(await readFile(await drawing.path(),'utf8'));
  assert.equal(saved.shapes.length,3);assert.equal(new Set(saved.shapes.map(s=>s.id)).size,3);
  const [library]=await Promise.all([page.waitForEvent('download'),panel.locator('[data-libraryexport]').click()]);
  assert.equal(library.suggestedFilename(),'assemblies.rflibrary');
  const lib=await readFile(await library.path());
  assert.equal(JSON.parse(lib.toString('utf8')).assemblies[0].name,'Reusable filter');
  await panel.locator('[data-librarysave]').click();
  await panel.locator('[data-assemblyremove]').click();
  await panel.locator('[data-libraryload]').click();
  assert.equal(await panel.locator('[data-assemblypick] option[value="Reusable filter"]').count(),1);
  await panel.locator('[data-assemblypick]').selectOption('Reusable filter');
  await panel.locator('[data-assemblyremove]').click();
  await panel.locator('[data-libraryimport]').setInputFiles({name:'assemblies.rflibrary',mimeType:'application/json',buffer:lib});
  await panel.locator('[data-assemblypick] option[value="Reusable filter"]').waitFor({state:'attached'});
  assert.deepEqual(errors,[]);
  console.log('PASS: Visio PNG resolution/DPI, white/transparent background, clean-document export, invalid size refusal');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
