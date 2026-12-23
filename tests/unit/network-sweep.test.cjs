'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {networkSweep}=require('../../build/packages/analysis/network-sweep');
const {writeTouchstone}=require('../../build/packages/project/touchstone-writer');
const {validateUnwrappedDelta}=require('../../build/packages/analysis/plot-phase-policy');
test('sweep preserves exact indices, gaps and singular frequency diagnostics',()=>{
 const n=parseTouchstone('a.s1p','# Hz S RI R 75\n1 .2 .3\n2 1 0\n3 -.3 .2\n4 0 0');
 n.mask[2]=0;
 const r=[...networkSweep(n,'z')];
 assert.deepEqual(r.map(q=>[q.index,q.frequencyHz,q.status]),[[0,1,'ok'],[1,2,'invalid'],[2,3,'invalid'],[3,4,'ok']]);
 assert.match(r[1].diagnostic,/singular/);assert.match(r[2].diagnostic,/無效/);
 assert.equal(r[3].matrix[0][0].re,75);
 assert.throws(()=>[...networkSweep(n,'stability')],/二埠/);
});
test('Touchstone RI export is exactly reversible for asymmetric 1/2/3/4 port samples',()=>{
 for(const p of [1,2,3,4]){
  const fields=Array.from({length:p*p},(_,i)=>[i*.01,-i*.02].join(' ')).join(' ');
  const n=parseTouchstone('a.s'+p+'p','# Hz S RI R 75\n1 '+fields+'\n2 '+fields);
  const x=parseTouchstone('b.s'+p+'p',writeTouchstone(n));
  assert.deepEqual(x.freqHz,n.freqHz);assert.deepEqual(x.data,n.data);assert.deepEqual(x.z0,n.z0);
  n.mask[0]=0;assert.throws(()=>writeTouchstone(n),/無效/);
 }
});
test('unwrapped marker delta refuses separate runs and separate traces',()=>{
 const p=[{x:1,y:170},{x:2,y:190},{x:3,y:NaN},{x:4,y:-170}];
 assert.doesNotThrow(()=>validateUnwrappedDelta(p,0,p,1,true));
 assert.throws(()=>validateUnwrappedDelta(p,0,p,3,true),/缺值/);
 assert.throws(()=>validateUnwrappedDelta(p,0,p,1,false),/基準/);
});
