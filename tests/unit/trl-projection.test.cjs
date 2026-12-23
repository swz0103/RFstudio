const test=require('node:test'),assert=require('node:assert/strict');
const {trlPropagation,estimateProjectedTrlPropagation}=require('../../build/packages/calibration/trl-propagation');
const c=(re,im=0)=>({re,im});
test('reciprocal projection estimates gamma under scalar chain perturbation, never changes strict gate',()=>{
 const v=2e8,d=.02,thru=[[c(0),c(1)],[c(1),c(0)]];
 for(const scale of [.99,1.01,1.05])for(let i=0;i<201;i++){
  const frequencyHz=1e9+i*1e6,a=.2,b=2*Math.PI*frequencyHz/v,p=Math.exp(-a*d),re=p*Math.cos(b*d),im=-p*Math.sin(b*d);
  const line=[[c(0),c(re*scale,im*scale)],[c(re/scale,im/scale),c(0)]];
  const input={thru,line,referenceOhms:50,deltaLengthM:d,frequencyHz,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved'};
  assert.throws(()=>trlPropagation(input),/determinant/);
  const q=estimateProjectedTrlPropagation(input);
  assert.ok(Math.abs(q.gammaPerM.re-a)<1e-8);assert.ok(Math.abs(q.gammaPerM.im-b)<1e-8);assert.ok(q.determinantResidual>1e-8);
 }
});
