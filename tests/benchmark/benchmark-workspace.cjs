// Diagnostic only. Per-stage wall-clock and process high-water RSS; not browser paint/heap.
'use strict';
const {performance}=require('node:perf_hooks');
const os=require('node:os');
const assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {ParsedCache,estimatedParsedBytes}=require('../../build/packages/app/parsed-cache');
const {ownSource,sha256}=require('../../build/packages/model/source');
const {trace}=require('../../build/packages/chart/xy');
const {renderPlot}=require('../../build/packages/chart/multi');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {WorkspaceController}=require('../../build/packages/app/workspace-controller');
const {resolveCurves}=require('../../build/packages/app/resolve-plot');
const {spawnSync}=require('node:child_process');
const cases=[[2,10000],[2,100000],[4,100000],[16,10000]];
if(process.argv.length===2){
 console.log(JSON.stringify({kind:'environment',node:process.version,platform:process.platform,arch:process.arch,cpu:os.cpus()[0]?.model,totalMemory:os.totalmem(),cases,repetitions:5}));
 for(const [ports,points] of cases){
  const r=spawnSync(process.execPath,['--expose-gc',__filename,String(ports),String(points)],{stdio:'inherit'});
  if(r.error)throw r.error;if(r.status!==0)process.exit(r.status??1);
 }
}else main().catch(e=>{console.error(e);process.exitCode=1});
function measure(values){const s=[...values].sort((a,b)=>a-b);return {samplesMs:values.map(v=>+v.toFixed(2)),medianMs:+s[Math.floor(s.length/2)].toFixed(2),p95Ms:+s[Math.ceil(s.length*.95)-1].toFixed(2)}}
async function main(){
 const ports=Number(process.argv[2]),points=Number(process.argv[3]),name='benchmark.s'+ports+'p';
 const row=Array.from({length:ports*ports},(_,k)=>k%(ports+1)===0?'0.3 0.4':'0.02 -0.01').join(' ');
 // Generated deterministic Touchstone text; no confidential or external data.
 let text='# Hz S RI R 50\n'+Array.from({length:points},(_,k)=>(1000000+1000*k)+' '+row).join('\n')+'\n';
 let bytes=new TextEncoder().encode(text).buffer;const rawBytes=bytes.byteLength;
 const source=ownSource({id:await sha256(bytes),name,bytes});bytes=null;
 const phase={parse:[],admit:[],nativeTrace:[],ownedTrace:[],resolveRender:[],pack:[],unpack:[]};
 const plot={id:'p',title:'Benchmark',kind:'xy',grid:'z',traces:[{id:'t',sourceId:source.id,param:'0,0',mode:'db',name:'S11',color:'#315d89'}],markers:[{traceId:'t',index:0}]};
 let estimated=0,svgBytes=0,archiveBytes=0;
 for(let rep=0;rep<6;rep++){
  global.gc?.();const timings={};let t=performance.now();
  let n=parseTouchstone(name,text);timings.parse=performance.now()-t;
  const cache=new ParsedCache(async()=>({net:n,table:undefined}));t=performance.now();
  const view=await cache.load(source);timings.admit=performance.now()-t;estimated=estimatedParsedBytes(view);
  t=performance.now();let native=trace(n,0,0,'db',1e9);timings.nativeTrace=performance.now()-t;
  t=performance.now();let owned=trace(view.net,0,0,'db',1e9);timings.ownedTrace=performance.now()-t;
  assert.equal(owned.length,points);for(let i=0;i<points;i++)assert(native[i].x===owned[i].x&&native[i].y===owned[i].y,'projection mismatch');
  native=null;owned=null;n=null;
  t=performance.now();const svg=renderPlot(plot,resolveCurves(plot,()=>view));timings.resolveRender=performance.now()-t;svgBytes=Buffer.byteLength(svg);
  const w=new WorkspaceController();w.importSelected([source],{sourceId:source.id,param:'0,0',mode:'db'});w.executePlotCommand({type:'add',plot},()=>{});
  const snap=w.snapshot();t=performance.now();const archive=await packBinary([...snap.sources],snap.plots,snap.view,snap.plotView,snap.overviewColumns);timings.pack=performance.now()-t;archiveBytes=archive.size;
  t=performance.now();const restored=await unpackProject(archive);timings.unpack=performance.now()-t;
  assert.equal(restored.sources[0].id,source.id);assert.deepEqual(restored.plots,snap.plots);assert.deepEqual(restored.view,snap.view);
  cache.retain([]);assert.equal(cache.estimatedBytes,0);
  if(rep>0)for(const key of Object.keys(phase))phase[key].push(timings[key]);
 }
 text=null;global.gc?.();
 console.log(JSON.stringify({kind:'rf-workspace-benchmark',ports,points,rawBytes,estimatedParsedBytes:estimated,svgBytes,archiveBytes,phases:Object.fromEntries(Object.entries(phase).map(([k,v])=>[k,measure(v)])),peakProcessRssKiB:process.resourceUsage().maxRSS,finalMemory:process.memoryUsage()}));
}
