const test=require('node:test'),assert=require('node:assert/strict');
const {prepareComplexMatrix,solveComplexMatrix}=require('../../build/packages/rf-core/matrix');
const c=(re,im=0)=>({re,im});
test('prepared LU matches one-shot exactly and snapshots matrix/policy',()=>{
 for(let i=0;i<201;i++){
  const a=[[c(2+i*.01,.12),c(.1,-.2)],[c(.3,.4),c(1.7,-.2)]],p={minReciprocalCondition:1e-12},snapshot=structuredClone(a),q=prepareComplexMatrix(a,p);
  a[0][0].re=0;p.minReciprocalCondition=1;
  for(let j=0;j<5;j++){const b=[[c(.1+j,.2),c(.3,-.4)],[c(.5,-.6),c(.7,.8)]],expected=solveComplexMatrix(snapshot,b);assert.deepEqual(q.apply(b),expected);const r=q.apply(b);r.value[0][0].re=999;assert.deepEqual(q.apply(b),expected);}
 }
});
