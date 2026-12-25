const test=require('node:test'),assert=require('node:assert/strict');
const {prepareUnknownReflectTrl}=require('../../build/packages/calibration/trl-known-reflect');
const {cascadeScattering}=require('../../build/packages/rf-core/two-port');
const c=(re,im=0)=>({re,im});
test('unknown identical reflect TRL resolves open and short without exact reflection input',()=>{
 const left=[[c(.1,.04),c(.76,.05)],[c(.81,-.02),c(-.12,.03)]],right=[[c(-.07,.03),c(.68,-.08)],[c(.72,.04),c(.09,-.02)]],embed=s=>cascadeScattering(cascadeScattering(left,s),right);
 const thru=[[c(0),c(1)],[c(1),c(0)]],dut=[[c(.2,.1),c(.18,-.07)],[c(.65,.12),c(-.13,.09)]];
 for(const sign of [-1,1])for(const z of [50,75])for(let i=0;i<201;i++){
  const g=c(sign*.93,.04),m=embed([[g,c(0)],[c(0),g]]),f=1e8+i*5.9e9/200,v=1.8e8,d=.027,a=.3,phase=2*Math.PI*f*d/v,p=c(Math.exp(-a*d)*Math.cos(phase),-Math.exp(-a*d)*Math.sin(phase));
  const q=prepareUnknownReflectTrl({thru:embed(thru),line:embed([[c(0),p],[p,c(0)]]),referenceOhms:z,deltaLengthM:d,frequencyHz:f,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved',thruLengthM:0,measuredPort1Reflect:m[0][0],measuredPort2Reflect:m[1][1],expectedReflectPhaseRad:sign<0?Math.PI:0}).apply(embed(dut));
  assert.ok(Math.hypot(q.solvedReflect.re-g.re,q.solvedReflect.im-g.im)<1e-8);
  for(let j=0;j<2;j++)for(let k=0;k<2;k++)assert.ok(Math.hypot(q.calibrated[j][k].re-dut[j][k].re,q.calibrated[j][k].im-dut[j][k].im)<1e-8);
 }
});
