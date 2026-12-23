const {test}=require('node:test');
const assert=require('node:assert/strict');
const {kitSourceBand,validateKitBand}=require('../../build/packages/calibration/kit-band');
const n={freqHz:Float64Array.from([1e8,2e8,7e8,6e9])};
test('SnP coverage and selected component band use original irregular samples',()=>{
 assert.deepEqual(kitSourceBand(n),{minHz:1e8,maxHz:6e9,points:4});
 assert.deepEqual(validateKitBand(n,1.5e8,8e8),{minHz:1.5e8,maxHz:8e8,points:2});
 assert.equal(validateKitBand(n,2e8,2e8).points,1);
});
test('selected bands cannot extrapolate, be empty or have nonfinite bounds',()=>{
 for(const [a,b] of [[0,6e9],[1e8,7e9],[3e8,4e8],[7e8,2e8],[NaN,6e9],[1e8,Infinity]])assert.throws(()=>validateKitBand(n,a,b));
 assert.throws(()=>kitSourceBand({freqHz:Float64Array.from([])}));
});
