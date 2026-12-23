const test=require('node:test'),assert=require('node:assert/strict');
const {calibrateFiniteThruTrl}=require('../../build/packages/calibration/trl-known-reflect');
const {cascadeScattering}=require('../../build/packages/rf-core/two-port');
const c=(re,im=0)=>({re,im});
test('finite thru with midpoint reflect recovers outer DUT and explicit midpoint output',()=>{
 const left=[[c(.1,.04),c(.76,.05)],[c(.81,-.02),c(-.12,.03)]],right=[[c(-.07,.03),c(.68,-.08)],[c(.72,.04),c(.09,-.02)]],embed=s=>cascadeScattering(cascadeScattering(left,s),right);
 const dut=[[c(.2,.1),c(.18,-.07)],[c(.65,.12),c(-.13,.09)]],g=c(-.93,.04),length=.006,d=.027,v=1.8e8;
 for(let i=0;i<201;i++){
  const f=1e8+i*5.9e9/200,phase=2*Math.PI*f/v,a=.3;
  const p=l=>c(Math.exp(-a*l)*Math.cos(phase*l),-Math.exp(-a*l)*Math.sin(phase*l));
  const line=l=>[[c(0),p(l)],[p(l),c(0)]],reflect=cascadeScattering(cascadeScattering(line(length/2),[[g,c(0)],[c(0),g]]),line(length/2)),m=embed(reflect);
  const input={thru:embed(line(length)),line:embed(line(length+d)),referenceOhms:50,deltaLengthM:d,frequencyHz:f,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved',thruLengthM:length,measuredPort1Reflect:m[0][0],measuredPort2Reflect:m[1][1],expectedReflectPhaseRad:Math.PI,dut:embed(dut),reflectPlane:'thru-midpoint',outputPlane:'thru-ends'};
  const q=calibrateFiniteThruTrl(input);
  for(let j=0;j<2;j++)for(let k=0;k<2;k++)assert.ok(Math.hypot(q.calibrated[j][k].re-dut[j][k].re,q.calibrated[j][k].im-dut[j][k].im)<1e-8);
 }
});
