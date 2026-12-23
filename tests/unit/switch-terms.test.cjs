const test=require('node:test'),assert=require('node:assert/strict');
const {terminateSwitchTerms,unterminateSwitchTerms}=require('../../build/packages/calibration/switch-terms');
const c=(re,im=0)=>({re,im});
test('switch terms preserve known asymmetric network including reverse column orientation',()=>{
 const s=[[c(.2),c(.3)],[c(.7),c(-.1)]],t={forward:c(.15),reverse:c(-.2)};
 // independent real wave solution with active incident wave equal to 1
 const b2=.7/(1+.1*.15),b1=.3/(1+.2*.2);
 const expected=[[.2+.3*.15*b2,b1],[b2,-.1+.7*(-.2)*b1]];
 const measured=terminateSwitchTerms(s,t);
 for(let i=0;i<2;i++)for(let j=0;j<2;j++)assert.ok(Math.abs(measured[i][j].re-expected[i][j])<1e-14);
 const actual=unterminateSwitchTerms(measured,t);
 for(let i=0;i<2;i++)for(let j=0;j<2;j++)assert.ok(Math.abs(actual[i][j].re-s[i][j].re)<1e-14);
});
test('complex switch term roundtrip and exact zero identity',()=>{
 for(let k=0;k<1000;k++){
  const p=k*.03,s=[[c(.2*Math.cos(p),.1),c(.4,.1*Math.sin(p))],[c(.7,-.12),c(-.1,.2*Math.sin(p))]],t={forward:c(.13,.08),reverse:c(-.09,.12)};
  const q=unterminateSwitchTerms(terminateSwitchTerms(s,t),t);
  for(let i=0;i<2;i++)for(let j=0;j<2;j++)assert.ok(Math.hypot(q[i][j].re-s[i][j].re,q[i][j].im-s[i][j].im)<1e-12);
  assert.deepEqual(unterminateSwitchTerms(s,{forward:c(0),reverse:c(0)}),s);
 }
});
test('singular feedback is refused',()=>{
 const m=[[c(0),c(1)],[c(1),c(0)]];
 assert.throws(()=>unterminateSwitchTerms(m,{forward:c(1),reverse:c(1)}),/singular/);
});
