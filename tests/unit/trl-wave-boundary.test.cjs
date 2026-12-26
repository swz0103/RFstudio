const test=require('node:test'),assert=require('node:assert/strict');
const {prepareMultilineTrl}=require('../../build/packages/calibration/trl-multiline');
const {cascadeScattering}=require('../../build/packages/rf-core/two-port');
// Made-up boxes and lines: the equations only. Measured lines are in tests/reference.
const c=(re,im=0)=>({re,im}),f=1e9,v=2e8,far=(a,b)=>Math.max(...a.flatMap((r,i)=>r.map((x,j)=>Math.hypot(x.re-b[i][j].re,x.im-b[i][j].im))));
const line=l=>{const a=-2*Math.PI*f*l/v,t=c(Math.exp(-.3*l)*Math.cos(a),Math.exp(-.3*l)*Math.sin(a));return [[c(0),t],[t,c(0)]];};
const box=(s,q)=>cascadeScattering(cascadeScattering(q.l,s),q.r),apart={l:[[c(.35,.2),c(.6,.35)],[c(.55,.4),c(-.4,.1)]],r:[[c(-.3,.25),c(.7,-.2)],[c(.72,-.15),c(.2,-.4)]]},none={l:line(0),r:line(0)};
const input=(q,lengths=[0,.003,.009,.015],reflect=-.9)=>{
 // A one-port of known reflection behind either box.
 const mul=(a,b)=>c(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re),inv=a=>{const d=a.re**2+a.im**2;return c(a.re/d,-a.im/d);},see=(a,b,d,e)=>{const g=c(reflect,.02),h=mul(mul(b,d),mul(g,inv(c(1-mul(e,g).re,-mul(e,g).im))));return c(a.re+h.re,a.im+h.im);};
 return {lines:lengths.map(lengthM=>({lengthM,measured:box(line(lengthM),q)})),frequencyHz:f,referenceOhms:50,phaseVelocityMin:v*.95,phaseVelocityMax:v*1.05,measurementState:'common-error-boxes-switch-terms-resolved',isolation:'explicit-zero-assumption',measuredPort1Reflect:see(q.l[0][0],q.l[0][1],q.l[1][0],q.l[1][1]),measuredPort2Reflect:see(q.r[1][1],q.r[1][0],q.r[0][1],q.r[0][0]),reflectOffsetM:lengths[0]/2,expectedReflectPhaseRad:reflect<0?Math.PI:0,outputPlane:'thru-midpoint'};
};
test('multiline TRL gives back a part that is neither symmetric nor reciprocal, behind strongly mismatched boxes',()=>{
 const dut=[[c(.2,.1),c(.3,-.4)],[c(-.5,.6),c(-.1,.35)]];
 for(const reflect of [-.9,.8]){
  const p=prepareMultilineTrl(input(apart,undefined,reflect));
  assert.ok(far(p.apply(box(dut,apart)),dut)<1e-11);assert.ok(Math.abs(p.diagnostics.gammaPerM.re-.3)<1e-9);
  assert.ok(Math.hypot(p.diagnostics.solvedReflect.re-reflect,p.diagnostics.solvedReflect.im-.02)<1e-11);
  assert.ok(p.diagnostics.perLine.every(l=>l.maxComplexSResidual<1e-11));
 }
});
test('the order of the lines sets the plane and nothing else is assumed about the shortest',()=>{
 const q=input(apart,[.004,.007,.013,.019]),dut=line(.01),ends=prepareMultilineTrl({...q,outputPlane:'thru-ends'}).apply(box(dut,apart));
 // Planes at the middle of the 4 mm line: the part measured there; at its ends, 4 mm more of line.
 assert.ok(far(prepareMultilineTrl(q).apply(box(dut,apart)),line(.006))<1e-11);assert.ok(far(ends,line(.01))<1e-11);
});
test('a part that passes nothing is corrected from its waves',()=>{
 const dut=[[c(.2,.1),c(0)],[c(0),c(-.1,.05)]];
 assert.ok(far(prepareMultilineTrl(input(none)).apply(dut),dut)<1e-12);
});
