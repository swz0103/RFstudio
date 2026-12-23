const test=require('node:test'),assert=require('node:assert/strict');
const {prepareComplexMatrix,solveComplexMatrix}=require('../../build/packages/rf-core/matrix');
const {estimateMultilinePropagation}=require('../../build/packages/calibration/trl-multiline-propagation');
const {cascadeScattering}=require('../../build/packages/rf-core/two-port');
const c=(re,im=0)=>({re,im});
test('prepared LU matches one-shot exactly and snapshots matrix/policy',()=>{
 for(let i=0;i<201;i++){
  const a=[[c(2+i*.01,.12),c(.1,-.2)],[c(.3,.4),c(1.7,-.2)]],p={minReciprocalCondition:1e-12},snapshot=structuredClone(a),q=prepareComplexMatrix(a,p);
  a[0][0].re=0;p.minReciprocalCondition=1;
  for(let j=0;j<5;j++){const b=[[c(.1+j,.2),c(.3,-.4)],[c(.5,-.6),c(.7,.8)]],expected=solveComplexMatrix(snapshot,b);assert.deepEqual(q.apply(b),expected);const r=q.apply(b);r.value[0][0].re=999;assert.deepEqual(q.apply(b),expected);}
 }
});
test('multi-pair consensus extracts ideal gamma from common error boxes and retains pair diagnostics',()=>{
 const v=2e8,l=[[c(.1,.04),c(.76,.05)],[c(.81,-.02),c(-.12,.03)]],r=[[c(-.07,.03),c(.68,-.08)],[c(.72,.04),c(.09,-.02)]];
 for(let i=0;i<201;i++){const f=1e9+i*1e6,b=2*Math.PI*f/v,a=.3;
  const lines=[0,.01,.025,.04].map(lengthM=>{const t=c(Math.exp(-a*lengthM)*Math.cos(b*lengthM),-Math.exp(-a*lengthM)*Math.sin(b*lengthM));return {lengthM,measured:cascadeScattering(cascadeScattering(l,[[c(0),t],[t,c(0)]]),r)};});
  const q=estimateMultilinePropagation({lines,referenceOhms:50,frequencyHz:f,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved'});
  assert.equal(q.status,'estimated');assert.equal(q.pairs.length,6);assert.ok(Math.abs(q.gammaPerM.re-a)<1e-8);assert.ok(Math.abs(q.gammaPerM.im-b)<1e-8);
 }
});
