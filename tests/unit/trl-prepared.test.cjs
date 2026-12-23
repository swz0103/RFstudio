const test=require('node:test'),assert=require('node:assert/strict');
const {prepareUnknownReflectTrl,calibrateUnknownReflectTrl}=require('../../build/packages/calibration/trl-known-reflect');
const {cascadeScattering}=require('../../build/packages/rf-core/two-port');
const c=(re,im=0)=>({re,im});
test('prepared TRL reuses standard solution for independent DUTs, output mutation isolated',()=>{
 const l=[[c(.1,.04),c(.76,.05)],[c(.81,-.02),c(-.12,.03)]],r=[[c(-.07,.03),c(.68,-.08)],[c(.72,.04),c(.09,-.02)]],embed=s=>cascadeScattering(cascadeScattering(l,s),r);
 const g=c(-.93,.04),m=embed([[g,c(0)],[c(0),g]]),v=2e8,d=.02;
 for(let i=0;i<201;i++){
  const frequencyHz=1e9+i*1e6,a=-2*Math.PI*frequencyHz*d/v,p=c(Math.exp(-.3*d)*Math.cos(a),Math.exp(-.3*d)*Math.sin(a));
  const standards={thru:embed([[c(0),c(1)],[c(1),c(0)]]),line:embed([[c(0),p],[p,c(0)]]),referenceOhms:50,deltaLengthM:d,frequencyHz,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved',thruLengthM:0,measuredPort1Reflect:m[0][0],measuredPort2Reflect:m[1][1],expectedReflectPhaseRad:Math.PI};
  const prepared=prepareUnknownReflectTrl(standards);
  for(let j=0;j<5;j++){
   const dut=[[c(.1+j*.02,.03),c(.15,-.04)],[c(.6+j*.03,.08),c(-.12,.05)]],raw=embed(dut),a=prepared.apply(raw),b=calibrateUnknownReflectTrl({...standards,dut:raw});
   assert.deepEqual(a,b);for(let x=0;x<2;x++)for(let y=0;y<2;y++)assert.ok(Math.hypot(a.calibrated[x][y].re-dut[x][y].re,a.calibrated[x][y].im-dut[x][y].im)<1e-8);
   a.gammaPerM.re=999;a.solvedReflect.re=999;a.calibrated[0][0].re=999;assert.deepEqual(prepared.apply(raw),b);
  }
 }
});
