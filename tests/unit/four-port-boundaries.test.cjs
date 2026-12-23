const test=require('node:test');
const assert=require('node:assert/strict');
const {scatteringToTransfer4,transferToScattering4,cascadeFourPort,deembedFourPort}=require('../../build/packages/rf-core/network-matrix');
const {identity}=require('../../build/packages/rf-core/matrix');
// Software boundary checks only, NOT physical or algorithm accuracy evidence.
const zero=()=>Array.from({length:4},()=>Array.from({length:4},()=>({re:0,im:0})));
test('four-port transfer rejects singular transmission blocks and wrong shapes',()=>{
 assert.throws(()=>scatteringToTransfer4(zero()));
 assert.throws(()=>transferToScattering4(zero()));
 assert.throws(()=>scatteringToTransfer4(identity(2)));
 assert.throws(()=>deembedFourPort(zero(),zero(),zero()));
});
test('four-port cascade rejects singular internal feedback and leaves inputs unchanged',()=>{
 const a=identity(4),b=identity(4),before=JSON.stringify([a,b]);
 assert.throws(()=>cascadeFourPort(a,b));
 assert.equal(JSON.stringify([a,b]),before);
});
test('four-port operations reject nonfinite entries before solving',()=>{
 const a=zero();a[0][0]={re:Infinity,im:0};
 assert.throws(()=>cascadeFourPort(a,zero()));
 assert.throws(()=>scatteringToTransfer4(a));
});
