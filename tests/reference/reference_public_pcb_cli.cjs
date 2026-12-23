'use strict';
const fs=require('node:fs'),path=require('node:path');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {writeTouchstone}=require('../../build/packages/project/touchstone-writer');
const {pairReflectStandards,terminatedReflection}=require('../../build/packages/calibration/pcb-standards');
const {fitReflectionKit,fitThruKit}=require('../../build/packages/calibration/kit-fit');
const {ownParsed}=require('../../build/packages/model/parsed-ownership');
const {resolveCurves}=require('../../build/packages/app/resolve-plot');
const {ProjectionCache}=require('../../build/packages/app/projection-cache');
const {performance}=require('node:perf_hooks'),assert=require('node:assert/strict');
const {files,out,offsets}=JSON.parse(fs.readFileSync(0,'utf8')),nets={},results={};
for(const [role,file] of Object.entries(files)){
 const t=performance.now(),n=parseTouchstone(file,fs.readFileSync(file,'utf8'));nets[role]=n;const parseMs=performance.now()-t;
 fs.writeFileSync(path.join(out,role+'-roundtrip.s'+n.ports+'p'),writeTouchstone(n));
 const view=ownParsed({net:n,table:undefined}),p={id:'p',title:'Real data',kind:'xy',grid:'z',traces:[{id:'a',sourceId:'x',param:n.ports===2?'1,0':'0,0',mode:'db',name:'S',color:'#315d89',projectionVersion:2}],markers:[]},cache=new ProjectionCache();
 const a=resolveCurves(p,()=>view,cache),b=resolveCurves(p,()=>view,cache);
 assert.equal(a[0].points,b[0].points);assert.deepEqual(a,resolveCurves(p,()=>view));
 fs.writeFileSync(path.join(out,role+'-curve.json'),JSON.stringify(a[0].points));
 results[role]={points:n.freqHz.length,parseMs,projectionRepeatReused:true};
}
fs.writeFileSync(path.join(out,'pair.s2p'),writeTouchstone(pairReflectStandards(nets.open1,nets.open2)));
for(const role of ['short','load'])fs.writeFileSync(path.join(out,'pair-'+role+'.s2p'),writeTouchstone(pairReflectStandards(nets[role],nets[role+'2'])));
for(const p of [1,2])fs.writeFileSync(path.join(out,'terminated-p'+p+'.s1p'),writeTouchstone(terminatedReflection(nets.thru,p,{re:.3,im:-.2})));
for(const [role,kind] of [['open1','open'],['short','short'],['load','load'],['thru','thru']]){
 const n=nets[role],offset=offsets[role],min=1e8,max=6e9,tolerance=.01,t=performance.now();
 const q=kind==='thru'?fitThruKit(n,offset,min,max,tolerance):fitReflectionKit(n,kind,offset,3,min,max,tolerance);
 const {rows,...summary}=q;results[role].fit={...summary,elapsedMs:performance.now()-t};
 fs.writeFileSync(path.join(out,role+'-fit.json'),JSON.stringify(q));
}
process.stdout.write(JSON.stringify(results));
