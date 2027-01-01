'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {sampleScattering}=require('../../build/packages/rf-core/network-matrix');
const {twoPortStability}=require('../../build/packages/rf-core/stability');
const z=(re,im=0)=>({re,im});
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-11,x+' != '+y);
test('sample inspector preserves asymmetric Touchstone matrix, reference, exact frequency and mask',()=>{
 const n=parseTouchstone('rf.s2p','# GHz S RI R 75\n1 .2 .3 2 0 .05 -.1 .1 .2\n2 .1 0 3 0 .03 0 .2 0');
 const r=sampleScattering(n,0);
 assert.deepEqual(r,{value:[[z(.2,.3),z(.05,-.1)],[z(2),z(.1,.2)]],frequencyHz:1e9,z0:75});
 r.value[0][0]=z(99);assert.equal(n.data[0],.2);
 assert.throws(()=>sampleScattering(n,-1));assert.throws(()=>sampleScattering(n,2));
 n.mask[1]=0;assert.throws(()=>sampleScattering(n,0),/無效/);
});
test('K Delta mu and mu prime agree with hand-derived asymmetric amplifier',()=>{
 const s=[[z(.2),z(.05)],[z(2),z(.1)]],r=twoPortStability(s);
 near(r.delta.re,-.08);near(r.absDelta,.08);near(r.k,4.782);
 near(r.mu,.96/.216);near(r.muPrime,.99/.308);
 assert.equal(r.verdict,'criteria-met');
});
test('unstable, unilateral, boundary and invalid matrices do not yield false pass',()=>{
 assert.equal(twoPortStability([[z(1.1),z(.5)],[z(2),z(.1)]]).verdict,'criteria-not-met');
 // Without reverse transmission nothing comes back from the far end, so both reflections decide by themselves.
 const unilateral=twoPortStability([[z(.5),z(0)],[z(2),z(.4)]]);
 assert.equal(unilateral.k,Infinity);assert.equal(unilateral.verdict,'criteria-met');near(unilateral.mu,2.5);near(unilateral.muPrime,2);assert.equal(unilateral.radius,1);
 const hot=twoPortStability([[z(.5),z(0)],[z(2),z(1.1)]]);assert.equal(hot.verdict,'criteria-not-met');near(hot.radius,1/1.1);
 assert.equal(twoPortStability([[z(1.1),z(0)],[z(2),z(.5)]]).verdict,'criteria-not-met');
 assert.equal(twoPortStability([[z(0),z(0)],[z(3),z(0)]]).mu,Infinity);
 const thru=twoPortStability([[z(0),z(1)],[z(1),z(0)]]);
 near(thru.k,1);assert.equal(thru.verdict,'indeterminate');near(thru.power,1);
 // Ideal coils and capacitors sit on the border at every frequency, up to rounding.
 for(let i=1;i<200;i++){const x=i*i/70*(i%2?1:-1),d=4+x*x,r=z(x*x/d,2*x/d),t=z(4/d,-2*x/d),q=twoPortStability([[r,t],[t,r]]);assert.equal(q.verdict,'indeterminate',String(x));assert.equal(q.radius,1)}
 assert.throws(()=>twoPortStability([[z(1)]]),/二埠/);
 assert.throws(()=>twoPortStability([[z(Infinity),z(0)],[z(1),z(0)]]),/有限/);
});

test('verdict, safe mismatch and power ratio against a search over the terminations',()=>{
 let seed=7;const u=()=>(seed=(seed*16807)%2147483647)/2147483647,any=(m)=>{const r=m*Math.sqrt(u()),a=2*Math.PI*u();return z(r*Math.cos(a),r*Math.sin(a))};
 const mul=(a,b)=>z(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re),size=a=>Math.hypot(a.re,a.im),kinds=new Set();
 // The reflection at port 1 with |Γ| = r at port 2, in all phases: a ring whose farthest point from 0 is found exactly.
 const far=(s,r)=>{let top=0;for(let k=0;k<720;k++){const g=z(r*Math.cos(k*Math.PI/360),r*Math.sin(k*Math.PI/360)),d=z(1-mul(s[1][1],g).re,-mul(s[1][1],g).im),t=mul(mul(s[0][1],s[1][0]),g),e=size(d)**2;top=Math.max(top,size(z(s[0][0].re+(t.re*d.re+t.im*d.im)/e,s[0][0].im+(t.im*d.re-t.re*d.im)/e)))}return top};
 for(let i=0;i<300;i++){
  const s=[[any(.95),any(.3)],[any(6),any(.95)]],q=twoPortStability(s),worst=far(s,1);kinds.add(q.verdict);
  if(Math.abs(worst-1)>1e-3)assert.equal(q.verdict==='criteria-met',worst<1,i+': '+worst);
  // At the limit both ports are just at 1 together: |Γin| times the radius is 1.
  if(q.radius<1){assert.ok(Math.abs(far(s,q.radius)*q.radius-1)<2e-3,String(far(s,q.radius)*q.radius));assert.ok(far(s,q.radius*.98)*q.radius*.98<1)}else assert.equal(q.verdict,'criteria-met');
  let most=0;for(let k=0;k<400;k++){const a=any(1),b=any(1),out=s.reduce((t,row)=>t+size(z(mul(row[0],a).re+mul(row[1],b).re,mul(row[0],a).im+mul(row[1],b).im))**2,0);most=Math.max(most,out/(size(a)**2+size(b)**2))}
  assert.ok(most<=q.power*(1+1e-12)&&most>q.power*.9,most+' '+q.power);
 }
 assert.deepEqual([...kinds].sort(),['criteria-met','criteria-not-met']);
});
