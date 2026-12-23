const {test}=require('node:test'),assert=require('node:assert/strict');
const {kitLine,fitReflectionKit,fitThruKit,calibrationPlan}=require('../../build/packages/calibration/kit-fit');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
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
 const {pnaEntryFields}=require('../../build/packages/calibration/kit-fit');
 const q={parametersSI:{C0:49.43e-15,C1:-310.13e-27,C2:23.17e-36,C3:-.16e-45},offset:{delayPs:29.243,lossGohmPerS:2.2,offsetZ0:50},minHz:1e7,maxHz:6e9};
 const fields=pnaEntryFields(q);for(let i=0;i<4;i++)assert.ok(Math.abs(fields[i].value-[49.43,-310.13,23.17,-.16][i])<1e-12);
 assert.equal(fields.find(x=>x.field==='Max Frequency').value,6);assert.equal(fields.find(x=>x.field==='Offset Loss').si,2.2e9);
 assert.deepEqual(kitLine(1e9,{delayPs:0,lossGohmPerS:2.2,offsetZ0:50},50),kitLine(1e9,o,50));
});

test('model reconstruction exports only fitted grid with exact complex samples',()=>{
 const {kitModelNetwork}=require('../../build/packages/calibration/kit-fit');
 const {writeTouchstone}=require('../../build/packages/project/touchstone-writer');
 const n=parseTouchstone('x.s1p','# Hz S RI R 50\n'+fs.map(f=>f+' -1 0').join('\n'));
 const q=fitReflectionKit(n,'short',o,0,2e8,1e9,1e-10),model=kitModelNetwork(q),back=parseTouchstone('model.s1p',writeTouchstone(model));
 assert.equal(model.sourceId,'');assert.equal(model.freqHz.length,9);assert.deepEqual([...back.data],[...model.data]);assert.deepEqual([...back.freqHz],[...model.freqHz]);
});

test('bounded reflection offset search validates full grid and never assumes uniqueness',()=>{
 const {searchReflectionOffset}=require('../../build/packages/calibration/offset-search');
 const n=parseTouchstone('x.s1p','# Hz S RI R 50\n'+fs.map(f=>{const phase=-4*Math.PI*f*40e-12;return f+' '+(-Math.cos(phase))+' '+(-Math.sin(phase));}).join('\n'));
 const q=searchReflectionOffset(n,'short',o,{minDelayPs:0,maxDelayPs:80,minLoss:0,maxLoss:0,offsetZ0:50},0,0,1e10,1e-8);
 assert.ok(q.best.accepted);assert.equal(q.best.points,fs.length);assert.equal(q.best.offset.delayPs,40);assert.ok(q.finalists.length>1);
 assert.throws(()=>searchReflectionOffset(n,'short',o,{minDelayPs:80,maxDelayPs:0,minLoss:0,maxLoss:0,offsetZ0:50},0,0,1e10,1e-8),/bounds|bounded/);
});

test('fit non-50-ohm offset with independent lossless line equation; reference remains 50',()=>{
 const {searchReflectionOffset}=require('../../build/packages/calibration/offset-search');
 // A lossless offset feeding a 50-ohm termination: impedance transform.
 const z=60,t=100e-12,Z=50,grid=Array.from({length:81},(_,i)=>1e8+i*7e7);
 const rows=grid.map(f=>{const x=Math.tan(2*Math.PI*f*t),den=z*z+Z*Z*x*x,re=z*z*Z*(1+x*x)/den,im=z*x*(z*z-Z*Z)/den,gden=(re+50)**2+im*im;return f+' '+((re*re+im*im-2500)/gden)+' '+(100*im/gden);});
 const n=parseTouchstone('offset.s1p','# Hz S RI R 50\n'+rows.join('\n')),b={minDelayPs:100,maxDelayPs:100,minLoss:0,maxLoss:0,offsetZ0:50,minZ0:40,maxZ0:80};
 const q=searchReflectionOffset(n,'load',{delayPs:100,lossGohmPerS:0,offsetZ0:50},b,0,0,1e10,1e-8);
 assert.ok(q.best.accepted,JSON.stringify(q.finalists));assert.equal(q.best.offset.offsetZ0,60);assert.equal(q.best.referenceZ0,50);assert.equal(q.best.points,81);assert.equal(q.z0Mode,'bounded');
 assert.throws(()=>searchReflectionOffset(n,'load',o,{...b,minZ0:90},0,0,1e10,1e-8),/bounded/);
 const flat=parseTouchstone('open.s1p','# Hz S RI R 50\n'+grid.map(f=>f+' 1 0').join('\n')),amb=searchReflectionOffset(flat,'open',o,{...b,minDelayPs:0,maxDelayPs:0},0,0,1e10,1e-8);
 assert.equal(amb.acceptedZ0Range.min,40);assert.equal(amb.acceptedZ0Range.max,80);assert.match(amb.scope,/uniqueness not established/);
});

test('bounded Z0 search cannot degrade fixed-Z0 candidate and score-only fit is numerically exact',()=>{
 const {searchReflectionOffset}=require('../../build/packages/calibration/offset-search');
 const grid=Array.from({length:41},(_,i)=>1e8+i*1.3e8),n=parseTouchstone('short.s1p','# Hz S RI R 50\n'+grid.map((f,i)=>{const a=-4*Math.PI*f*40e-12;return f+' '+(-.999*Math.cos(a)+.002*Math.sin(i))+' '+(-.999*Math.sin(a)+.001*Math.cos(i));}).join('\n'));
 const b={minDelayPs:0,maxDelayPs:80,minLoss:0,maxLoss:5,offsetZ0:50},fixed=searchReflectionOffset(n,'short',o,b,0,0,1e10,.01),auto=searchReflectionOffset(n,'short',o,{...b,minZ0:35,maxZ0:75},0,0,1e10,.01);
 assert.deepEqual(auto.fixedBaseline.offset,fixed.best.offset);assert.equal(auto.fixedBaseline.maxError,fixed.best.maxError);assert.ok(auto.best.maxError<=fixed.best.maxError);assert.equal(auto.best.points,grid.length);
 const a=fitReflectionKit(n,'short',o,0,0,1e10,.01),s=fitReflectionKit(n,'short',o,0,0,1e10,.01,false);assert.deepEqual({...a,rows:[]},s);
});
