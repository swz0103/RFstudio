const test=require('node:test'),assert=require('node:assert/strict');
const {designTrlLines}=require('../../build/packages/calibration/trl-line-design');
test('design matches 20 and 160 degrees and preserves uncovered bands',()=>{
 const q=designTrlLines({effectivePermittivity:3.2,thruLengthM:.005,lineLengthsM:[.02],startHz:1e8,stopHz:6e9});
 assert.equal(q.fullyCovered,false);assert.equal(q.gaps.length,2);
 assert.equal(q.gaps[0].minHz,1e8);assert.equal(q.gaps[1].maxHz,6e9);
 const b=q.bands[0];assert.ok(Math.abs(360*b.firstMinHz*b.deltaDelaySeconds-20)<1e-12);assert.ok(Math.abs(360*b.firstMaxHz*b.deltaDelaySeconds-160)<1e-12);
 const r=designTrlLines({effectivePermittivity:3.2,thruLengthM:.005,lineLengthsM:[.017,.09,.12],startHz:1e8,stopHz:6e9});
 assert.equal(r.fullyCovered,true);assert.equal(r.gaps.length,0);
 assert.throws(()=>designTrlLines({effectivePermittivity:3.2,thruLengthM:.005,lineLengthsM:[.005],startHz:1e8,stopHz:6e9}));
});
