const test=require('node:test');
const assert=require('node:assert/strict');
const {lineCsvHeader,lineCsvRow}=require('../../build/packages/project/line-export.js');
test('line CSV preserves invalid points, provenance and guards grid',()=>{
 const input={longer:{sourceId:'=untrusted',freqHz:new Float64Array([1e9]),z0:[{re:50,im:0}]},lengthM:.02,referencePlane:'calibrated-line-ends',phaseVelocityMin:1e8,phaseVelocityMax:2e8};
 const row={index:0,frequencyHz:1e9,status:'invalid',diagnostic:'ambiguous'};
 const csv=lineCsvRow(input,row);
 assert.equal(csv.split(',').length,lineCsvHeader().split(',').length);
 assert.ok(csv.includes("'=untrusted"));
 assert.ok(csv.endsWith(','.concat(Array(10).fill('""').join(','))));
 assert.throws(()=>lineCsvRow(input,{...row,frequencyHz:2e9}),/grid/);
});
