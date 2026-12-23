// Diagnostic only: independently built Alpha 0.30, exact binary result hashes,
// isolated processes, one warmup and five samples. No timing-based test gates.
const {spawnSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const path=require('node:path');
if(process.argv[2]==='--child'){
 const api=require(process.argv[3]),count=Number(process.argv[4]),kind=process.argv[5];
 const a=Array.from({length:count},(_,i)=>({x:i*2,y:i%997===0?NaN:((i*7)%360)-180}));
 const b=Array.from({length:count},(_,i)=>({x:i*2+1,y:i%991===0?NaN:((i*11)%360)-180}));
 const times=[];let digest='';
 for(let rep=0;rep<6;rep++){
  global.gc();const start=performance.now();
  const result=kind==='phase'?api.phaseCurveMath(a,b,'sub'):kind==='intersections'?api.intersections(a,b):api.curveMath(a,b,kind);
  const elapsed=performance.now()-start;if(rep)times.push(elapsed);
  const points=Array.isArray(result)?result:result.points,spans=result.coincident??[];
  const bytes=Buffer.allocUnsafe(16*(points.length+spans.length));let offset=0;
  for(const p of points){bytes.writeDoubleLE(p.x,offset);bytes.writeDoubleLE(p.y,offset+8);offset+=16}
  for(const [x,y] of spans){bytes.writeDoubleLE(x,offset);bytes.writeDoubleLE(y,offset+8);offset+=16}
  const next=createHash('sha256').update(String(points.length)+':'+spans.length+':').update(bytes).digest('hex');
  if(rep)assert.equal(next,digest);digest=next;
 }
 console.log(JSON.stringify({count,kind,digest,medianMs:+[...times].sort((a,b)=>a-b)[2].toFixed(2),samplesMs:times.map(v=>+v.toFixed(2)),peakRssKiB:process.resourceUsage().maxRSS}));
}else{
 const baseline=process.env.RF_BASELINE_CURVES;
 if(!baseline)throw Error('RF_BASELINE_CURVES must point to independently built Alpha 0.30 chart/operations.js');
 const current=path.resolve(__dirname,'../../build/packages/analysis/curve-operations.js');
 for(const count of [10000,100000])for(const kind of ['add','sub','mul','div','phase','intersections']){
  const run=file=>{
   const r=spawnSync(process.execPath,['--expose-gc',__filename,'--child',path.resolve(file),String(count),kind],{encoding:'utf8',timeout:120000});
   if(r.status!==0)throw Error(r.stderr||r.stdout||String(r.error??r.signal));return JSON.parse(r.stdout);
  };
  const old=run(baseline),next=run(current);
  assert.equal(next.digest,old.digest,`${kind}: numeric values, gap locations and intersection spans must be exact`);
  console.log(JSON.stringify({kind:'curve-comparison',count,operation:kind,baseline:old,current:next}));
 }
}
