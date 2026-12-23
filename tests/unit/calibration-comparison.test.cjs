const {test}=require('node:test');
const assert=require('node:assert/strict');
const {comparisonCsv}=require('../../build/packages/calibration/comparison');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
test('SOL comparison keeps frequency, invalid gaps, source values and deterministic export',()=>{
 const n=parseTouchstone('dut.s1p','# Hz S RI R 50\n1 .3 .4\n2 .1 0');
 const rows=[{index:0,frequencyHz:1,status:'ok',corrected:{re:0,im:.25}},{index:1,frequencyHz:2,status:'invalid',diagnostic:'=bad'}];
 const csv=comparisonCsv(n,rows);
 const {parseTable}=require('../../build/packages/parsers/table');
 assert.deepEqual(parseTable(csv).rows,[[1,.3,.4,0,.25,.5,.25,1],[2,.1,0,null,null,.1,null,0]]);
 assert.match(csv,/1,0\.3,0\.4,0,0\.25,0\.5,0\.25,1/);
 assert.match(csv,/2,0\.1,0,"","",0\.1,"",0/);
 assert.equal(comparisonCsv(n,rows),csv);
 assert.throws(()=>comparisonCsv(n,[rows[1],rows[0]]),/網格/);
});
