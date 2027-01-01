'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {transducerGain,twoPortGain,stabilityBoundary}=require('../../build/packages/rf-core/gain');
const {add,sub,mul,div,magnitude}=require('../../build/packages/rf-core/complex');
const z=(re,im=0)=>({re,im}),one=z(1),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10*Math.max(1,Math.abs(b)),a+' != '+b);
test('matched and arbitrary termination gain for a unilateral amplifier',()=>{
 const s=[[z(.2),z(0)],[z(2),z(.3)]];
 near(transducerGain(s,z(0),z(0)),4);
 near(transducerGain(s,z(.2),z(.3)),4/((1-.04)*(1-.09)));
 assert.throws(()=>transducerGain(s,z(1),z(0)),/單位圓/);
 // No feedback: the best match of each port for itself gives the maximum, and nothing limits the gain of an unstable part.
 near(twoPortGain(s).mag,4/((1-.04)*(1-.09)));assert.equal(twoPortGain(s).msg,null);assert.equal(twoPortGain([[z(1.2),z(0)],[z(2),z(.3)]]).mag,null);
 for(const r of [1e-7,1e-8,1e-9,1e-12])assert.ok(Math.abs(twoPortGain([[z(.2),z(r)],[z(2),z(.3)]]).mag/twoPortGain(s).mag-1)<2*r+1e-12,String(r));
 assert.equal(stabilityBoundary(s,'load').kind,'degenerate');
});
test('MAG agrees with independent stable formula; unstable network never receives MAG',()=>{
 const s=[[z(.2),z(.05)],[z(2),z(.1)]],q=twoPortGain(s);
 near(q.matched,4);near(q.msg,40);near(q.mag,40*(4.782-Math.sqrt(4.782**2-1)));
 assert.equal(twoPortGain([[z(1.1),z(.5)],[z(2),z(.1)]]).mag,null);
});
test('source and load circles satisfy independent loaded-reflection equation',()=>{
 const s=[[z(.4,.1),z(.13,-.04)],[z(2,.3),z(.3,-.12)]],[[a,b],[g,d]]=s;
 for(const plane of ['source','load']){
  const q=stabilityBoundary(s,plane);assert.equal(q.kind,'circle');
  const p=plane==='source'?a:d,other=plane==='source'?d:a;
  const reflection=x=>div(add(other,mul(sub(mul(b,g),mul(a,d)),x)),sub(one,mul(p,x)));
  for(let k=0;k<16;k++){
   const t=k*Math.PI/8,x=add(q.center,z(q.radius*Math.cos(t),q.radius*Math.sin(t)));
   near(magnitude(reflection(x)),1);
  }
  assert.equal(magnitude(reflection(q.center))<1,q.stableInside);
 }
});
test('exact line boundary is not reported as a circle',()=>{
 const s=[[z(.5),z(.5)],[z(1),z(0)]],q=stabilityBoundary(s,'source');
 assert.equal(q.kind,'line');near(q.normal.re,1);near(q.offset,1);
});

test('bilateral conjugate match reproduces published 1.4 GHz amplifier example',()=>{
 const {simultaneousConjugateMatch}=require('../../build/packages/rf-core/gain');
 const polar=(m,a)=>z(m*Math.cos(a*Math.PI/180),m*Math.sin(a*Math.PI/180));
 // Published Table 1 at 1.4 GHz, example 2 (rounded article result, not a measured qualification).
 // https://www.allaboutcircuits.com/technical-articles/bilateral-rf-amplifier-design-simultaneous-conjugate-matching-for-maximum-gain/
 const s=[[polar(.533,176.6),polar(.06,58.4)],[polar(2.8,64.5),polar(.604,-58.3)]],q=simultaneousConjugateMatch(s);
 const angle=v=>Math.atan2(v.im,v.re)*180/Math.PI;
 assert.ok(Math.abs(magnitude(q.source)-.83)<.015);
 assert.ok(Math.abs(magnitude(q.load)-.85)<.015);
 assert.ok(Math.abs(angle(q.source)+177.66)<.6);
 assert.ok(Math.abs(angle(q.load)-57.51)<.6);
 assert.ok(Math.abs(10*Math.log10(q.gain)-14.58)<.12);
 near(q.gain,twoPortGain(s).mag);
 assert.throws(()=>simultaneousConjugateMatch([[z(1.1),z(.5)],[z(2),z(.1)]]));
});
