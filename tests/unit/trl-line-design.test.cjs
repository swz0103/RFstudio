const test=require('node:test'),assert=require('node:assert/strict');
const {chooseTrlLines,designTrlLines,errorGrowth}=require('../../build/packages/calibration/trl-line-design');
test('design matches 20 and 160 degrees and preserves uncovered bands',()=>{
 const q=designTrlLines({effectivePermittivity:3.2,thruLengthM:.005,lineLengthsM:[.02],startHz:1e8,stopHz:6e9});
 assert.equal(q.fullyCovered,false);assert.equal(q.gaps.length,2);
 assert.equal(q.gaps[0].minHz,1e8);assert.equal(q.gaps[1].maxHz,6e9);
 const b=q.bands[0];assert.ok(Math.abs(360*b.firstMinHz*b.deltaDelaySeconds-20)<1e-12);assert.ok(Math.abs(360*b.firstMaxHz*b.deltaDelaySeconds-160)<1e-12);
 const r=designTrlLines({effectivePermittivity:3.2,thruLengthM:.005,lineLengthsM:[.017,.09,.12],startHz:1e8,stopHz:6e9});
 assert.equal(r.fullyCovered,true);assert.equal(r.gaps.length,0);
 assert.throws(()=>designTrlLines({effectivePermittivity:3.2,thruLengthM:.005,lineLengthsM:[.005],startHz:1e8,stopHz:6e9}));
});
const C=299792458,cm=l=>l/100/C;
test('the growth of the errors is the normalized standard deviation that Marks gives for his lines',()=>{
 // IEEE Trans. MTT 39(7), 1991, section IV: thru, 0.625 cm and 1.875 cm over 2-18 GHz give 1.35, and 0.75 cm and 2.25 cm give 1.18.
 assert.equal(errorGrowth([cm(.625),cm(1.875)],2e9,18e9).toFixed(2),'1.35');assert.equal(errorGrowth([cm(.75),cm(2.25)],2e9,18e9).toFixed(2),'1.18');
 // One line alone: 1 where it is a quarter wave, and one over the sine elsewhere.
 const quarter=1/(4*5e9);assert.ok(Math.abs(errorGrowth([quarter],4.99e9,5.01e9)-1)<1e-4);assert.ok(Math.abs(errorGrowth([quarter],1e9,9e9)-1/Math.sin(Math.PI/10))<1e-9);
 // The same lines all measured twice: smaller by the root of two.
 assert.ok(Math.abs(errorGrowth([quarter,quarter,0],1e9,9e9)*Math.SQRT2-errorGrowth([quarter],1e9,9e9))<1e-9);
 assert.equal(errorGrowth([1/(2*5e9)],1e9,5e9),Infinity);
});
test('a line more than the fewest shares the range out finer, and the errors grow less at its ends',()=>{
 for(const [lo,hi,fewest] of [[1e9,4e9,1],[1e9,8e9,1],[1e9,20e9,2],[1e9,64e9,2],[1e8,2e10,3]]){
  const sets=[0,1,2].map(more=>chooseTrlLines(2.9,.002,lo,hi,more)),q=sets.map(l=>designTrlLines({effectivePermittivity:2.9,thruLengthM:.002,lineLengthsM:l,startHz:lo,stopHz:hi}));
  assert.deepEqual(sets.map(l=>l.length),[fewest,fewest+1,fewest+2]);assert.deepEqual(sets[0],chooseTrlLines(2.9,.002,lo,hi));assert.ok(q.every(d=>d.fullyCovered));
  const growth=q.map(d=>errorGrowth(d.bands.map(b=>b.deltaDelaySeconds),lo,hi));assert.ok(growth[1]<.72*growth[0]&&growth[2]<growth[1],`${hi/lo}: ${growth}`);
  // Every line is a quarter wave longer than the thru in the middle of its share.
  const share=(hi/lo)**(1/(fewest+1));sets[1].forEach((l,i)=>{const k=sets[1].length-1-i,f=lo*share**k*(1+share)/2;assert.ok(Math.abs((l-.002)*Math.sqrt(2.9)*f/C-.25)<1e-12)});
 }
 for(const more of [-1,.5,NaN])assert.throws(()=>chooseTrlLines(2.9,0,1e9,8e9,more));assert.throws(()=>chooseTrlLines(2.9,0,1e9,8e9,15),/太寬/);
});
