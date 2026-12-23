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
 const unilateral=twoPortStability([[z(.1),z(0)],[z(2),z(.2)]]);
 assert.equal(unilateral.k,null);assert.equal(unilateral.verdict,'indeterminate');
 const thru=twoPortStability([[z(0),z(1)],[z(1),z(0)]]);
 near(thru.k,1);assert.equal(thru.verdict,'indeterminate');
 assert.throws(()=>twoPortStability([[z(1)]]),/二埠/);
 assert.throws(()=>twoPortStability([[z(Infinity),z(0)],[z(1),z(0)]]),/有限/);
});
