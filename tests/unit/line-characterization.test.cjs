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
function close(a,b,t=1e-7){assert.ok(Math.hypot(a.re-b.re,a.im-b.im)<=t*Math.max(1,Math.hypot(b.re,b.im)),JSON.stringify({a,b}));}
test('independent forward wave oracle: single and two-line extraction',()=>{
 let count=0;
 for(const ref of [50,75])for(const z of [c(25),c(45,-1),c(50),c(75,-2),c(100)])for(const n of [201,401,801,1001,1002]){
  for(let i=0;i<n;i++){
   const f=1e8+(6e9-1e8)*i/(n-1),g=c(0.7,2*Math.PI*f/1.7e8);
   for(const short of [0,.013]){
    const input={scattering:line(z,g,.031,ref),referenceOhms:ref,lengthM:.031,frequencyHz:f,expectedBeta:g.im,referencePlane:'calibrated-line-ends',...(short?{shorter:{scattering:line(z,g,short,ref),lengthM:short}}:{})};
    const out=characterizeLinePoint(input);close(out.characteristicOhms,z);close(out.gammaPerM,g);
    const series=mul(g,z),shunt=div(g,z),w=2*Math.PI*f;
    close(c(out.resistanceOhmsPerM,w*out.inductanceHPerM),series);
    close(c(out.conductanceSPerM,w*out.capacitanceFPerM),shunt);count++;
   }
  }
 }
 assert.equal(count,68120);
});
test('refuse unanchored fixture and half-wave singularity',()=>{
 const input={scattering:line(c(60),c(0,Math.PI/.02),.02,50),referenceOhms:50,lengthM:.02,frequencyHz:1e9,expectedBeta:Math.PI/.02,referencePlane:'calibrated-line-ends'};
 assert.throws(()=>characterizeLinePoint(input),/singularity/);
 assert.throws(()=>characterizeLinePoint({...input,referencePlane:'unknown'}),/reference planes/);
});
