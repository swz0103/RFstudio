const test=require('node:test');
const assert=require('node:assert/strict');
const {cascadeFourPort,removeFixtures}=require('../../build/packages/rf-core/network-matrix');
const {identity}=require('../../build/packages/rf-core/matrix');
const zero=()=>Array.from({length:4},()=>Array.from({length:4},()=>({re:0,im:0})));
let seed=11;const u=()=>(seed=seed*16807%2147483647)/2147483647*2-1,fixture=()=>Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>({re:u()*.1+(Math.abs(i-j)===2?.8:0),im:u()*.1})));
const apart=(a,b)=>Math.max(...a.flatMap((r,i)=>r.map((v,j)=>Math.hypot(v.re-b[i][j].re,v.im-b[i][j].im))));
test('four-port fixtures come off whatever the part lets through: nothing, one path, or both',()=>{
 const l=fixture(),r=fixture(),part=fixture();for(const blocked of [[],[[0,2],[2,0]],[[0,2],[2,0],[1,3],[3,1],[0,3],[3,0],[1,2],[2,1]]]){
  const p=part.map((row,i)=>row.map((v,j)=>blocked.some(([a,b])=>a===i&&b===j)?{re:0,im:0}:v)),m=cascadeFourPort(cascadeFourPort(l,p).value,r).value,q=removeFixtures(m,l,r);assert.ok(apart(q.value,p)<1e-13,String(apart(q.value,p)));assert.ok(q.reembedResidual<1e-13);
 }
 assert.throws(()=>removeFixtures(zero(),zero(),zero()),/治具沒有穿透/);
});
test('four-port cascade rejects singular internal feedback and leaves inputs unchanged',()=>{
 const a=identity(4),b=identity(4),before=JSON.stringify([a,b]);
 assert.throws(()=>cascadeFourPort(a,b));
 assert.equal(JSON.stringify([a,b]),before);
});
test('four-port operations reject nonfinite entries before solving',()=>{
 const a=zero();a[0][0]={re:Infinity,im:0};
 assert.throws(()=>cascadeFourPort(a,zero()));
 assert.throws(()=>removeFixtures(a,fixture(),fixture()));
});
