const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {pairReflectStandards,terminatedReflection}=require('../../build/packages/calibration/pcb-standards');
const {writeTouchstone}=require('../../build/packages/project/touchstone-writer');
const one=(v)=>parseTouchstone('a.s1p','# Hz S RI R 75\n1 '+v+' 0\n2 '+v+' 0');
test('pair disconnected known reflect standards with independent port responses',()=>{
 const a=one(-.7),b=one(.4),n=pairReflectStandards(a,b);
 assert.deepEqual([...n.data],[-.7,0,0,0,0,0,.4,0,-.7,0,0,0,0,0,.4,0]);
 assert.deepEqual([...parseTouchstone('paired.s2p',writeTouchstone(n)).data],[...n.data]);
 assert.equal(n.sourceId,'');b.freqHz[1]=3;assert.throws(()=>pairReflectStandards(a,b),/grid/);
});
test('terminated reflection uses correct port and feedback; rejects singular loads',()=>{
 const n=parseTouchstone('a.s2p','# Hz S RI R 50\n1 .1 0 .6 0 .2 0 .3 0');
 assert.equal(terminatedReflection(n,1,{re:0,im:0}).data[0],.1);
 assert.equal(terminatedReflection(n,2,{re:0,im:0}).data[0],.3);
 assert.ok(Math.abs(terminatedReflection(n,1,{re:1,im:0}).data[0]-(.1+.2*.6/.7))<1e-15);
 assert.ok(Math.abs(terminatedReflection(n,2,{re:-1,im:0}).data[0]-(.3-.6*.2/1.1))<1e-15);
 assert.throws(()=>terminatedReflection(n,1,{re:2,im:0}),/passive/);
 n.data[6]=1;assert.throws(()=>terminatedReflection(n,1,{re:1,im:0}),/singular/);
});
