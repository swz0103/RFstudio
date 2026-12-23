const {test}=require('node:test');
const assert=require('node:assert/strict');
const {embedTwelveTerm,correctTwelveTerm,solveIdealThru}=require('../../build/packages/calibration/twelve-term');
const c=(re,im=0)=>({re,im}),z=c(0),o=c(1);
const f={directivity:c(.03,.01),sourceMatch:c(.12,-.07),reflectionTracking:c(.88,.04),loadMatch:c(.11,.03),transmissionTracking:c(.75,-.1),isolation:c(.002,.003)};
const r={directivity:c(-.02,.04),sourceMatch:c(-.08,.06),reflectionTracking:c(.91,-.03),loadMatch:c(.04,-.09),transmissionTracking:c(.65,.12),isolation:c(-.004,.001)};
const error={forward:f,reverse:r};
const close=(a,b)=>{if('re'in a){assert.ok(Math.hypot(a.re-b.re,a.im-b.im)<1e-12);return;}for(const k of Object.keys(a))close(a[k],b[k]);};
test('asymmetric 12-term coefficients recover ideal thru and independent nonreciprocal DUT',()=>{
 const thru=embedTwelveTerm([[z,o],[o,z]],error);
 const fitted=solveIdealThru(f,r,thru,{forward:f.isolation,reverse:r.isolation});
 close(fitted,error);
 for(const dut of [[[c(.25,.1),c(.015,-.03)],[c(1.7,-.4),c(-.13,.08)]],[[c(.1),z],[z,c(.2)]]]){
  const result=correctTwelveTerm(embedTwelveTerm(dut,error),fitted);close(result.value,dut);assert.ok(result.relativeResidual<1e-12);
 }
});
test('12-term refuses zero tracking, singular denominator and wrong dimensions',()=>{
 assert.throws(()=>correctTwelveTerm([[z,o],[o,z]],{...error,forward:{...f,transmissionTracking:z}}),/追蹤/);
 const ideal={directivity:z,sourceMatch:o,reflectionTracking:o,loadMatch:z,transmissionTracking:o,isolation:z};
 assert.throws(()=>correctTwelveTerm([[c(-1),z],[z,z]],{forward:ideal,reverse:ideal}),/奇異/);
 assert.throws(()=>embedTwelveTerm([[z]],error),/二埠/);
});

test('known asymmetric lossy thru recovers both directions; rejects blocked transmission',()=>{
 const {solveKnownThru}=require('../../build/packages/calibration/twelve-term');
 const known=[[c(.07,.04),c(.61,-.3)],[c(.72,-.21),c(-.05,.08)]];
 const iso={forward:f.isolation,reverse:r.isolation};
 const fitted=solveKnownThru(f,r,known,embedTwelveTerm(known,error),iso);
 close(fitted,error);
 const dut=[[c(.3,-.1),c(.02,.04)],[c(1.3,-.1),c(-.2,.03)]];
 close(correctTwelveTerm(embedTwelveTerm(dut,error),fitted).value,dut);
 assert.throws(()=>solveKnownThru(f,r,[[z,z],[o,z]],[[z,o],[o,z]],iso),/傳輸過小/);
});
