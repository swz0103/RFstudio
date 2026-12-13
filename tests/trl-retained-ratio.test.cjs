const test=require('node:test'),assert=require('node:assert/strict');
const {prepareProjectedTrlPairs}=require('../build/packages/calibration/trl-propagation');
const {estimateMultilinePropagation,prepareMultilinePropagation}=require('../build/packages/calibration/trl-multiline-propagation');
const c=(re,im=0)=>({re,im}),f=1e9,v=2e8;
const lines=[0,.003,.009,.015].map(lengthM=>{const a=-2*Math.PI*f*lengthM/v,t=c(Math.exp(-.3*lengthM)*Math.cos(a),Math.exp(-.3*lengthM)*Math.sin(a));return {lengthM,measured:[[c(0),t],[t,c(0)]]};});
const input={lines,frequencyHz:f,referenceOhms:50,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved'};
test('retained measured-ratio implementation preserves numeric output and isolates returned cache values (software regression only)',()=>{
 const p=prepareMultilinePropagation(input);assert.deepEqual(p.result,estimateMultilinePropagation(input));assert.equal(p.result.status,'estimated');
 const independent=prepareProjectedTrlPairs({...input,matrices:lines.map(x=>x.measured)});
 for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++){
  const d=lines[j].lengthM-lines[i].lengthM;
  assert.deepEqual(p.evaluate(i,j,d),independent(i,j,d));
  const before=p.evaluate.rawRatio(i,j),copy=p.evaluate.rawRatio(i,j);assert.deepEqual(copy,before);copy.value[0][0].re+=1;
  assert.deepEqual(p.evaluate.rawRatio(i,j),before);
 }
 const chain=p.evaluate.chainAt(0),copy=p.evaluate.chainAt(0);copy[0][0].re+=1;assert.deepEqual(p.evaluate.chainAt(0),chain);
});
