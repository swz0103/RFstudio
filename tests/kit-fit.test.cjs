const {test}=require('node:test'),assert=require('node:assert/strict');
const {kitLine,fitReflectionKit,fitThruKit,calibrationPlan}=require('../build/packages/calibration/kit-fit');
const {parseTouchstone}=require('../build/packages/parsers/touchstone');
const o={delayPs:0,lossGohmPerS:0,offsetZ0:50},fs=Array.from({length:31},(_,i)=>1e8+i*1e8);
test('fit independent analytic open/short/load standards in SI units',()=>{
 for(const kind of ['open','short','load']){
 const text='# Hz S RI R 50\n'+fs.map(f=>{let v=kind==='open'?2*Math.PI*f*50*(30e-15+2e-24*f):2*Math.PI*f*(40e-12+1e-21*f)/50;const s=kind==='open'?[(1-v*v)/(1+v*v),-2*v/(1+v*v)]:kind==='short'?[(v*v-1)/(1+v*v),2*v/(1+v*v)]:[.1,0];return f+' '+s.join(' ')}).join('\n');
 const q=fitReflectionKit(parseTouchstone('x.s1p',text),kind,o,3,0,1e10,1e-10);assert.ok(q.accepted,JSON.stringify(q.parametersSI));if(kind==='open')assert.ok(Math.abs(q.parametersSI.C0-30e-15)<1e-25);if(kind==='short')assert.ok(Math.abs(q.parametersSI.L0-40e-12)<1e-22);if(kind==='load')assert.ok(Math.abs(q.parametersSI.loadRealOhm-50*1.1/.9)<1e-10);
 }
});
test('matched lossless thru analytic phase, local fit and four-port planning',()=>{
 const tau=42e-12,text='# Hz S RI R 50\n'+fs.map(f=>{const a=-2*Math.PI*f*tau,t=Math.cos(a)+' '+Math.sin(a);return f+' 0 0 '+t+' '+t+' 0 0'}).join('\n');
 const q=fitThruKit(parseTouchstone('x.s2p',text),{delayPs:40,lossGohmPerS:0,offsetZ0:50},0,1e10,1e-5);assert.ok(q.accepted,JSON.stringify({offset:q.offset,maxError:q.maxError}));assert.ok(Math.abs(q.offset.delayPs-42)<.001);assert.equal(calibrationPlan(4).pairs.length,6);assert.equal(calibrationPlan(2).pairs.length,1);assert.equal(kitLine(1e9,o,50)[2].re,1);
});

test('PNA display multipliers are distinct from SI polynomial coefficients',()=>{
 const {pnaEntryFields}=require('../build/packages/calibration/kit-fit');
 const q={parametersSI:{C0:49.43e-15,C1:-310.13e-27,C2:23.17e-36,C3:-.16e-45},offset:{delayPs:29.243,lossGohmPerS:2.2,offsetZ0:50},minHz:1e7,maxHz:6e9};
 const fields=pnaEntryFields(q);for(let i=0;i<4;i++)assert.ok(Math.abs(fields[i].value-[49.43,-310.13,23.17,-.16][i])<1e-12);
 assert.equal(fields.find(x=>x.field==='Max Frequency').value,6);assert.equal(fields.find(x=>x.field==='Offset Loss').si,2.2e9);
 assert.deepEqual(kitLine(1e9,{delayPs:0,lossGohmPerS:2.2,offsetZ0:50},50),kitLine(1e9,o,50));
});

test('model reconstruction exports only fitted grid with exact complex samples',()=>{
 const {kitModelNetwork}=require('../build/packages/calibration/kit-fit');
 const {writeTouchstone}=require('../build/packages/project/touchstone-writer');
 const n=parseTouchstone('x.s1p','# Hz S RI R 50\n'+fs.map(f=>f+' -1 0').join('\n'));
 const q=fitReflectionKit(n,'short',o,0,2e8,1e9,1e-10),model=kitModelNetwork(q),back=parseTouchstone('model.s1p',writeTouchstone(model));
 assert.equal(model.sourceId,'');assert.equal(model.freqHz.length,9);assert.deepEqual([...back.data],[...model.data]);assert.deepEqual([...back.freqHz],[...model.freqHz]);
});

test('bounded reflection offset search validates full grid and never assumes uniqueness',()=>{
 const {searchReflectionOffset}=require('../build/packages/calibration/offset-search');
 const n=parseTouchstone('x.s1p','# Hz S RI R 50\n'+fs.map(f=>{const phase=-4*Math.PI*f*40e-12;return f+' '+(-Math.cos(phase))+' '+(-Math.sin(phase));}).join('\n'));
 const q=searchReflectionOffset(n,'short',o,{minDelayPs:0,maxDelayPs:80,minLoss:0,maxLoss:0,offsetZ0:50},0,0,1e10,1e-8);
 assert.ok(q.best.accepted);assert.equal(q.best.points,fs.length);assert.equal(q.best.offset.delayPs,40);assert.ok(q.finalists.length>1);
 assert.throws(()=>searchReflectionOffset(n,'short',o,{minDelayPs:80,maxDelayPs:0,minLoss:0,maxLoss:0,offsetZ0:50},0,0,1e10,1e-8),/bounds|bounded/);
});
