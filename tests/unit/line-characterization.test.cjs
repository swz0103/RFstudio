const test=require('node:test');
const assert=require('node:assert/strict');
const {characterizeLinePoint}=require('../../build/packages/analysis/line-characterization.js');
// Independent forward S equations for a uniform line using traveling-wave
// reflection and multiple reflections, not the production ABCD conversion.
const c=(re,im=0)=>({re,im});
const add=(a,b)=>c(a.re+b.re,a.im+b.im);
const neg=a=>c(-a.re,-a.im);
const mul=(a,b)=>c(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re);
const div=(a,b)=>{const d=b.re*b.re+b.im*b.im;return c((a.re*b.re+a.im*b.im)/d,(a.im*b.re-a.re*b.im)/d)};
const exp=a=>c(Math.exp(a.re)*Math.cos(a.im),Math.exp(a.re)*Math.sin(a.im));
const one=c(1);
function line(z,g,l,ref){
 const r=div(add(z,c(-ref)),add(z,c(ref))),p=exp(mul(g,c(-l))),p2=mul(p,p),r2=mul(r,r);
 const den=add(one,neg(mul(r2,p2)));
 const s11=div(mul(r,add(one,neg(p2))),den),s21=div(mul(p,add(one,neg(r2))),den);
 return [[s11,s21],[s21,s11]];
}
/** a, then b, as waves: the way two parts behave one behind the other. */
function cascade(a,b){const d=add(one,neg(mul(a[1][1],b[0][0]))),f=div(one,d);
 return [[add(a[0][0],mul(mul(mul(a[0][1],b[0][0]),a[1][0]),f)),mul(mul(a[0][1],b[0][1]),f)],[mul(mul(a[1][0],b[1][0]),f),add(b[1][1],mul(mul(mul(b[1][0],a[1][1]),b[0][1]),f))]];}
function close(a,b,t=1e-7){assert.ok(Math.hypot(a.re-b.re,a.im-b.im)<=t*Math.max(1,Math.hypot(b.re,b.im)),JSON.stringify({a,b}));}
test('independent forward wave oracle: single and two-line extraction',()=>{
 let count=0;
 for(const ref of [50,75])for(const z of [c(25),c(45,-1),c(50),c(75,-2),c(100)])for(const n of [201,401,801,1001,1002]){
  for(let i=0;i<n;i++){
   const f=1e8+(6e9-1e8)*i/(n-1),g=c(0.7,2*Math.PI*f/1.7e8);
   for(const short of [0,.013]){
    // The estimate may be far off: it only has to tell the whole turns and the two waves apart.
    const out=characterizeLinePoint({scattering:line(z,g,.031,ref),referenceOhms:ref,lengthM:.031,expected:c(0,g.im*1.2),...(short?{shorter:{scattering:line(z,g,short,ref),lengthM:short}}:{})});
    close(out.characteristicOhms,z);close(out.gammaPerM,g);assert.equal(out.effectiveLengthM,.031-short);assert.ok(out.modelResidual<1e-9);count++;
   }
  }
 }
 assert.equal(count,68120);
});
test('two lines with the same connectors still give the propagation, one does not',()=>{
 const far=c(.3,.4),box=(s)=>cascade(cascade([[c(.2,.1),c(.9,-.3)],[c(.9,-.3),c(-.15,.05)]],s),[[c(-.1,.2),c(.8,.4)],[c(.8,.4),c(.1,far.im/10)]]);
 for(let f=2e8;f<=6e9;f+=5.8e7){
  const g=c(1.1,2*Math.PI*f/1.7e8),z=c(61,-1),s=l=>box(line(z,g,l,50)),turn=Math.abs(Math.sin(g.im*.018));if(turn<.05)continue;
  const two=characterizeLinePoint({scattering:s(.031),referenceOhms:50,lengthM:.031,expected:c(0,g.im*1.1),shorter:{scattering:s(.013),lengthM:.013}});
  close(two.gammaPerM,g,1e-7);assert.ok(Math.hypot(two.characteristicOhms.re-z.re,two.characteristicOhms.im-z.im)>1e-3);
 }
 const g=c(1.1,2*Math.PI*2e9/1.7e8),one=characterizeLinePoint({scattering:box(line(c(61),g,.031,50)),referenceOhms:50,lengthM:.031,expected:c(0,g.im)});
 assert.ok(Math.abs(one.gammaPerM.im/g.im-1)>.01);
});
test('a line of half a wave has a propagation and no impedance',()=>{
 const input={scattering:line(c(60),c(0,Math.PI/.02),.02,50),referenceOhms:50,lengthM:.02,expected:c(0,Math.PI/.02)},out=characterizeLinePoint(input);
 close(out.gammaPerM,c(0,Math.PI/.02));assert.equal(out.characteristicOhms,undefined);
 for(const bad of [{referenceOhms:0},{lengthM:0},{lengthM:NaN},{shorter:{scattering:input.scattering,lengthM:.03}},{shorter:{scattering:input.scattering,lengthM:0}}])assert.throws(()=>characterizeLinePoint({...input,...bad}),/line length/);
});
