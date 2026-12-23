const test=require('node:test'),assert=require('node:assert/strict');
const {trlPropagation}=require('../../build/packages/calibration/trl-propagation.js');
const {cascadeScattering}=require('../../build/packages/rf-core/two-port.js');
const c=(re,im=0)=>({re,im});
function line(g,l){const p=c(Math.exp(-g.re*l)*Math.cos(g.im*l),-Math.exp(-g.re*l)*Math.sin(g.im*l));return [[c(0),p],[p,c(0)]];}
const left=[[c(.1,.04),c(.76,.05)],[c(.81,-.02),c(-.12,.03)]],right=[[c(-.07,.03),c(.68,-.08)],[c(.72,.04),c(.09,-.02)]];
const embed=s=>cascadeScattering(cascadeScattering(left,s),right);
test('TRL propagation invariant with asymmetric nonreciprocal error boxes',()=>{
 for(const z of [50,75])for(const loss of [.2,2])for(const n of [201,801,1002])for(let i=0;i<n;i++){
  const f=1e8+i*5.9e9/(n-1),v=1.8e8,g=c(loss,2*Math.PI*f/v);
  const q=trlPropagation({thru:embed(line(g,.01)),line:embed(line(g,.037)),referenceOhms:z,deltaLengthM:.027,frequencyHz:f,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved'});
  assert.ok(Math.hypot(q.gammaPerM.re-g.re,q.gammaPerM.im-g.im)<1e-7);
  assert.ok(!('characteristicOhms' in q));
 }
});
test('TRL rejects half wave, unresolved switch terms and broad branch bounds',()=>{
 const d=.02,v=2e8,f=v/(2*d),g=c(0,2*Math.PI*f/v);
 const input={thru:embed(line(g,.01)),line:embed(line(g,.03)),referenceOhms:50,deltaLengthM:d,frequencyHz:f,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved'};
 assert.throws(()=>trlPropagation(input),/degenerate/);
 assert.throws(()=>trlPropagation({...input,measurementState:'raw'}),/switch terms/);
 const q=c(.3,2*Math.PI*6e9/v);
 assert.throws(()=>trlPropagation({...input,thru:embed(line(q,.01)),line:embed(line(q,.03)),frequencyHz:6e9,phaseVelocityMin:1e6,phaseVelocityMax:3e8}),/ambiguous/);
});
