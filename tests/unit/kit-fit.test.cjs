const {test}=require('node:test'),assert=require('node:assert/strict');
const {kitLine,evaluateKitModel}=require('../../build/packages/calibration/kit-fit'),{extractKit}=require('../../build/packages/calibration/kit-extract');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const o={delayPs:0,lossGohmPerS:0,offsetZ0:50},fs=Array.from({length:31},(_,i)=>1e8+i*1e8);
const fit=(name,kind,rows)=>extractKit(parseTouchstone(name,'# Hz S RI R 50\n'+rows.map(q=>q.join(' ')).join('\n')),kind,0,1e10,1e-6).fit;
const polar=(size,angle)=>[size*Math.cos(angle),size*Math.sin(angle)];
test('independent analytic open, short and load come back in SI units',()=>{
 const w=2*Math.PI;for(const kind of ['open','short']){
  // Behind a lossless line of 20 ps the phase is that of the line, twice, and of the end: -2 atan(wCZ), or pi - 2 atan(wL/Z).
  const q=fit('x.s1p',kind,fs.map(f=>[f,...polar(1,-2*w*f*20e-12+(kind==='open'?-2*Math.atan(w*f*50*(30e-15+2e-24*f)):Math.PI-2*Math.atan(w*f*(40e-12+1e-21*f)/50)))])),{parametersSI:p,offset:o}=q;
  assert.ok(q.maxError<1e-5,JSON.stringify(q.parametersSI));
  // A line and a small capacitance look alike; what the phase holds at low frequencies is their sum.
  const sum=o.delayPs+(kind==='open'?p.C0*50e12:p.L0/50*1e12);assert.ok(Math.abs(sum-20-(kind==='open'?1.5:.8))<.01,String(sum));
 }
 const load=fit('x.s1p','load',fs.map(f=>[f,.1,0]));assert.ok(load.maxError<1e-9&&Math.abs(load.parametersSI.loadRealOhm-50*1.1/.9)<1e-7&&load.offset.delayPs===0,JSON.stringify(load.parametersSI));
});
test('matched lossless thru: analytic phase',()=>{
 const q=fit('x.s2p','thru',fs.map(f=>{const t=polar(1,-2*Math.PI*f*42e-12);return [f,0,0,...t,...t,0,0]}));assert.ok(q.maxError<1e-6,JSON.stringify({offset:q.offset,maxError:q.maxError}));assert.ok(Math.abs(q.offset.delayPs-42)<.001&&Math.abs(q.offset.offsetZ0-50)<.001);assert.equal(kitLine(1e9,o,50)[2].re,1);
});
test('a resistance behind a line of another impedance, by the impedance transform of a lossless line',()=>{
 const z=60,t=100e-12,Z=40,q=fit('x.s1p','load',Array.from({length:81},(_,i)=>1e8+i*7e7).map(f=>{const x=Math.tan(2*Math.PI*f*t),den=z*z+Z*Z*x*x,re=z*z*Z*(1+x*x)/den,im=z*x*(z*z-Z*Z)/den,g=(re+50)**2+im*im;return [f,(re*re+im*im-2500)/g,100*im/g]}));
 assert.ok(q.maxError<1e-6&&Math.abs(q.offset.offsetZ0-60)<.001&&Math.abs(q.offset.delayPs-100)<.001&&Math.abs(q.parametersSI.loadRealOhm-40)<.001,JSON.stringify({...q,rows:0}));assert.equal(q.referenceZ0,50);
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
 const q=evaluateKitModel(n,'short',o,{L0:0,L1:0,L2:0,L3:0},2e8,1e9,1e-10),model=kitModelNetwork(q),back=parseTouchstone('model.s1p',writeTouchstone(model));
 assert.equal(model.sourceId,'');assert.equal(model.freqHz.length,9);assert.deepEqual([...back.data],[...model.data]);assert.deepEqual([...back.freqHz],[...model.freqHz]);
});
