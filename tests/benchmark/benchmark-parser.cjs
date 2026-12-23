// Compare identical inputs against the independently built Alpha 0.30 parser.
// Per-case isolated processes; high-water RSS includes deterministic fixture creation.
'use strict';
const {spawnSync}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const path=require('node:path');
const cases=[[2,10000],[2,100000],[4,100000],[16,10000]];
if(process.argv[2]==='--child'){
 const parser=require(process.argv[3]).parseTouchstone,ports=Number(process.argv[4]),points=Number(process.argv[5]);
 const row=Array.from({length:ports*ports},(_,k)=>k%(ports+1)===0?'0.3 0.4':'0.02 -0.01').join(' ');
 const text='# Hz S RI R 50\n'+Array.from({length:points},(_,k)=>(1000000+1000*k)+' '+row).join('\n')+'\n';
 global.gc();const preParseRssKiB=process.resourceUsage().maxRSS,times=[];let digest='';
 for(let rep=0;rep<6;rep++){
  global.gc();const t=performance.now(),n=parser('benchmark.s'+ports+'p',text);
  const elapsed=performance.now()-t;if(rep)times.push(elapsed);
  const h=createHash('sha256');h.update(JSON.stringify([n.ports,n.z0,n.waveDef,n.sourceId]));
  for(const a of [n.freqHz,n.data,n.mask])h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
  const next=h.digest('hex');if(rep)assert.equal(next,digest);digest=next;
 }
 const sorted=[...times].sort((a,b)=>a-b);
 console.log(JSON.stringify({ports,points,digest,rawBytes:Buffer.byteLength(text),medianMs:+sorted[2].toFixed(2),samplesMs:times.map(x=>+x.toFixed(2)),preParseRssKiB,peakRssKiB:process.resourceUsage().maxRSS}));
}else{
 const baseline=process.env.RF_BASELINE_PARSER;
 if(!baseline)throw Error('RF_BASELINE_PARSER must identify the independently built baseline parser');
 const current=path.resolve(__dirname,'../../build/packages/parsers/touchstone.js');
 for(const [ports,points] of cases){
  const run=parser=>{
   const r=spawnSync(process.execPath,['--expose-gc',__filename,'--child',path.resolve(parser),String(ports),String(points)],{encoding:'utf8'});
   if(r.status!==0)throw Error(r.stderr||r.stdout||String(r.error??r.signal));return JSON.parse(r.stdout);
  };
  const old=run(baseline),next=run(current);assert.equal(next.digest,old.digest,'parser output must be byte-exact');
  console.log(JSON.stringify({kind:'parser-comparison',ports,points,rawBytes:next.rawBytes,baseline:old,current:next}));
 }
}
