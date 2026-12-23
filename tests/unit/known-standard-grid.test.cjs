const test=require('node:test'),assert=require('node:assert/strict');
const {exactKnownGrid}=require('../../build/packages/calibration/known-standard-grid');
const f=a=>Float64Array.from(a);
test('exact grid mapping never interpolates or accepts invalid original grids',()=>{
 assert.deepEqual([...exactKnownGrid(f([1,2,3,4,5]),f([2,4,5]))],[1,3,4]);
 assert.throws(()=>exactKnownGrid(f([1,2,3]),f([1,2+1e-12])),/missing exact/);
 assert.throws(()=>exactKnownGrid(f([1,2,2,3]),f([1,3])),/invalid/);
 assert.throws(()=>exactKnownGrid(f([1,2,3,NaN]),f([1,2])),/invalid/);
 assert.throws(()=>exactKnownGrid(f([1,2,3]),f([2,1])),/invalid/);
 assert.throws(()=>exactKnownGrid(f([1,2,3]),f([4])),/missing exact/);
});
