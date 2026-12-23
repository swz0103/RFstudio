'use strict';
// Pair source snapshot + SHA-256 + Blob construction, NOT whole project.
const {performance}=require('node:perf_hooks'),path=require('node:path'),assert=require('node:assert/strict');
const load=root=>require(path.resolve(root,'packages/model/source'));
const before=load(process.argv[2]),after=load(process.argv[3]);
const stage=async(api,s)=>{if(api.verifiedSourceBlob)return api.verifiedSourceBlob(s);const b=new Blob([s.bytes]);if(await api.sha256(await b.arrayBuffer())!==s.id)throw Error('source hash mismatch');return b;};
const metrics=a=>{const s=[...a].sort((a,b)=>a-b);return {medianMs:s[Math.floor(s.length/2)],p95Ms:s[Math.ceil(s.length*.95)-1],samplesMs:a};};
(async()=>{const out=[];for(const sizeMiB of [5,25,60]){
 const raw=new ArrayBuffer(sizeMiB*1024*1024),v=new Uint8Array(raw);for(let i=0;i<v.length;i+=4096)v[i]=i/4096%251;
 const id=await after.sha256(raw),a=before.ownSource({id,name:'fixture.s2p',bytes:raw}),b=after.ownSource({id,name:'fixture.s2p',bytes:raw});
 const old=await stage(before,a),now=await stage(after,b);assert.deepEqual(Buffer.from(await old.arrayBuffer()),Buffer.from(await now.arrayBuffer()));
 const oldTimes=[],newTimes=[];
 for(let i=0;i<17;i++)for(const [api,source,times] of i%2?[[after,b,newTimes],[before,a,oldTimes]]:[[before,a,oldTimes],[after,b,newTimes]]){
  global.gc?.();const t=performance.now(),blob=await stage(api,source),dt=performance.now()-t;assert.equal(blob.size,raw.byteLength);if(i)times.push(dt);
 }
 const baseline=metrics(oldTimes),current=metrics(newTimes);out.push({sizeMiB,baseline,current,medianPercent:100*(current.medianMs/baseline.medianMs-1),byteExact:true});
 }console.log(JSON.stringify({scope:'raw source verification and Blob only',node:process.version,baseline:process.env.RF_PERF_BASELINE_SHA,current:process.env.GITHUB_SHA,warmup:1,repetitions:16,p95Note:'nearest-rank max with 16 samples',cases:out}));})().catch(e=>{console.error(e);process.exitCode=1;});
