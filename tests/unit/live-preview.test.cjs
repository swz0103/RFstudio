const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const {startPreview}=require('../../scripts/preview.cjs');

test('live preview watches source, retains good builds on failure, and serves only preview routes',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'rf-preview-'));
 let server;
 try{
  await fs.mkdir(path.join(root,'apps'));await fs.mkdir(path.join(root,'packages'));
  const file=path.join(root,'apps','fixture.txt');await fs.writeFile(file,'first');
  let attempts=0;
  server=startPreview({root,port:0,log:()=>{},build:async()=>{
   attempts++;const content=await fs.readFile(file,'utf8');
   if(content==='broken')throw Error('fixture build failure');
   return '<!doctype html><p>'+content+'</p>';
  }});
  await once(server,'listening');
  const url=`http://127.0.0.1:${server.address().port}`;
  async function waitFor(check){for(let i=0;i<100;i++){if(await check())return;await delay(50)}throw Error('preview timed out')}
  const revision=async()=>Number(await (await fetch(url+'/preview-revision')).text());
  await waitFor(async()=>await revision()===1);
  assert.match(await (await fetch(url)).text(),/first.*setInterval/s);
  assert.equal((await fetch(url+'/package.json')).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
  assert.equal((await fetch(url)).headers.get('cache-control'),'no-store');
  await fs.writeFile(file,'second');await waitFor(async()=>await revision()===2);
  assert.match(await (await fetch(url)).text(),/second/);
  const before=attempts;await fs.writeFile(file,'broken');await waitFor(()=>attempts>before);
  await delay(100);assert.equal(await revision(),2);
  assert.match(await (await fetch(url)).text(),/second/);
  await fs.writeFile(file,'recovered');await waitFor(async()=>await revision()===3);
  assert.match(await (await fetch(url)).text(),/recovered/);
 }finally{
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
  await fs.rm(root,{recursive:true,force:true});
 }
});
