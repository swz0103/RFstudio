const test=require('node:test'),assert=require('node:assert/strict');
const {calibrateKnownReflectTrl}=require('../../build/packages/calibration/trl-known-reflect');
const {cascadeScattering}=require('../../build/packages/rf-core/two-port');
const c=(re,im=0)=>({re,im});
test('known-reflect TRL corrects independent asymmetric DUT with common error boxes',()=>{
 const left=[[c(.1,.04),c(.76,.05)],[c(.81,-.02),c(-.12,.03)]],right=[[c(-.07,.03),c(.68,-.08)],[c(.72,.04),c(.09,-.02)]],embed=s=>cascadeScattering(cascadeScattering(left,s),right);
 const thru=[[c(0),c(1)],[c(1),c(0)]],g=c(-.95,.02),reflect=[[g,c(0)],[c(0),g]],m=embed(reflect)[0][0];
 for(const z of [50,75])for(let i=0;i<201;i++){
  const f=1e8+i*5.9e9/200,v=1.8e8,d=.027,a=.3,phase=2*Math.PI*f*d/v,p=c(Math.exp(-a*d)*Math.cos(phase),-Math.exp(-a*d)*Math.sin(phase));
  const dut=[[c(.2,.1),c(.18,-.07)],[c(.65,.12),c(-.13,.09)]];
  const q=calibrateKnownReflectTrl({thru:embed(thru),line:embed([[c(0),p],[p,c(0)]]),referenceOhms:z,deltaLengthM:d,frequencyHz:f,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved',thruLengthM:0,measuredPort1Reflect:m,knownPort1Reflect:g,dut:embed(dut)});
  for(let j=0;j<2;j++)for(let k=0;k<2;k++)assert.ok(Math.hypot(q.calibrated[j][k].re-dut[j][k].re,q.calibrated[j][k].im-dut[j][k].im)<1e-8);
 }
});
