const test=require('node:test'),assert=require('node:assert/strict');
const {prepareMultilineResearchTrl}=require('../../build/packages/calibration/trl-multiline-research');
// Software boundary regression only. Physical validity is assessed exclusively on external measured holdouts.
const c=(re,im=0)=>({re,im}),f=1e9,v=2e8;
const lines=[0,.003,.009,.015].map(lengthM=>{const a=-2*Math.PI*f*lengthM/v,t=c(Math.exp(-.3*lengthM)*Math.cos(a),Math.exp(-.3*lengthM)*Math.sin(a));return {lengthM,measured:[[c(0),t],[t,c(0)]]};});
const input={lines,frequencyHz:f,referenceOhms:50,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved',isolation:'explicit-zero-assumption',measuredPort1Reflect:c(-.9,.02),measuredPort2Reflect:c(-.9,.02),reflectOffsetM:0,expectedReflectPhaseRad:Math.PI,outputPlane:'thru-ends'};
test('wave path handles zero-transmission software boundary without DUT chain conversion',()=>{
 const p=prepareMultilineResearchTrl({...input,dutCorrection:'wave'});
 const dut=[[c(.2,.1),c(0)],[c(0),c(-.1,.05)]];
 const result=p.apply(dut);assert.ok(result.flat().every(z=>Number.isFinite(z.re)&&Number.isFinite(z.im)));
 assert.throws(()=>prepareMultilineResearchTrl(input).apply(dut));
});
