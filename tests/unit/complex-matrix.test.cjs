'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const c=require('../../build/packages/rf-core/complex');
const {solveComplexMatrix,identity,MatrixSolveError}=require('../../build/packages/rf-core/matrix');
const {sampleNetworkMatrix,matrixToScattering}=require('../../build/packages/rf-core/network-matrix');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const z=(re,im=0)=>({re,im});
const near=(x,y)=>assert.ok(Math.abs(x-y)<=1e-12+1e-10*Math.abs(y),x+' != '+y);
const nearZ=(x,y)=>{near(x.re,y.re);near(x.im,y.im)};
test('complex arithmetic agrees with independent Cartesian formulas',()=>{
 assert.deepEqual(c.add(z(2,3),z(4,-5)),z(6,-2));
 assert.deepEqual(c.sub(z(2,3),z(4,-5)),z(-2,8));
 assert.deepEqual(c.mul(z(2,3),z(4,-5)),z(23,2));
 nearZ(c.div(z(2,3),z(4,-5)),z(-7/41,22/41));
 assert.deepEqual(c.conjugate(z(2,-3)),z(2,3));
 assert.throws(()=>c.div(z(1),z(0)),/零/);
 assert.throws(()=>c.mul(z(Infinity),z(0)),/有限/);
});
test('complex divide survives large and subnormal equal operands and rejects true overflow',()=>{
 for(const a of [1e308,1e-308,Number.MIN_VALUE])nearZ(c.div(z(a,a),z(a,a)),z(1));
 nearZ(c.div(z(1e308,1e308),z(1e308,-1e308)),z(0,1));
 assert.throws(()=>c.div(z(1e308),z(1e-308)),/範圍/);
 assert.deepEqual(c.div(z(1e308,1e-308),z(1)),z(1e308,1e-308));
 assert.deepEqual(c.div(z(1e308,1e-308),z(0,1)),z(1e-308,-1e308));
 assert.deepEqual(c.mul(z(1e308,1e-308),z(1)),z(1e308,1e-308));
});
test('matrix solve pivots, preserves inputs, and checks known complex solution with multiple RHS',()=>{
 const A=[[z(0),z(2)],[z(1,1),z(3)]],B=[[z(4),z(0,2)],[z(7,1),z(1,4)]];
 const before=structuredClone([A,B]),r=solveComplexMatrix(A,B);
 nearZ(r.value[0][0],z(1));nearZ(r.value[1][0],z(2));
 nearZ(r.value[0][1],z(1));nearZ(r.value[1][1],z(0,1));
 assert.deepEqual([A,B],before);assert.ok(r.reciprocalCondition>0&&r.relativeResidual<1e-12);
});
test('singular and ill-conditioned matrix diagnostics never silently regularize',()=>{
 assert.throws(()=>solveComplexMatrix([[z(1),z(2)],[z(2),z(4)]],identity(2)),e=>e instanceof MatrixSolveError&&e.reason==='singular');
 const close=d=>[[z(1),z(1)],[z(1),z(1+d)]];
 assert.throws(()=>solveComplexMatrix(close(1e-11),identity(2)),e=>e.reason==='ill-conditioned'&&/會少掉 12 位數/.test(e.message));
 assert.ok(solveComplexMatrix(close(1e-8),identity(2)).reciprocalCondition>0);assert.ok(solveComplexMatrix(close(1e-11),identity(2),{maxLoss:1e12}).value);
 assert.throws(()=>solveComplexMatrix([[z(1)]],[[z(2)]],{maxLoss:0}));
});
test('an equation in another unit is the same equation (Skeel 1979)',()=>{
 const A=[[z(.3,.1),z(-.2,.5)],[z(.7),z(.1,-.4)]],B=[[z(1)],[z(0,1)]],want=solveComplexMatrix(A,B).value;
 for(const s of [1e-14,1e-9,1e9,1e14]){const row=r=>r.map(v=>z(v.re*s,v.im*s)),got=solveComplexMatrix([A[0],row(A[1])],[B[0],row(B[1])]).value;got.forEach((r,i)=>assert.ok(Math.hypot(r[0].re-want[i][0].re,r[0].im-want[i][0].im)<1e-15*8));}
 // Nearly dependent rows lose the same digits however they are written.
 for(const s of [1,1e-9,1e9])assert.throws(()=>solveComplexMatrix([[z(1),z(1)],[z(s),z(s*(1+1e-11))]],identity(2)),e=>e.reason==='ill-conditioned');
});
test('one-port S-to-Z/Y matches independent scalar formula with 75 ohm reference',()=>{
 const n=parseTouchstone('a.s1p','# Hz S RI R 75\n1 .2 .3\n2 1 0\n3 -1 0');
 const r=sampleNetworkMatrix(n,0,'z'),d=.8**2+.3**2;
 nearZ(r.value[0][0],z(75*(1-.2**2-.3**2)/d,150*.3/d));
 nearZ(c.mul(r.value[0][0],sampleNetworkMatrix(n,0,'y').value[0][0]),z(1));
 assert.throws(()=>sampleNetworkMatrix(n,1,'z'),e=>e.reason==='singular');
 assert.throws(()=>sampleNetworkMatrix(n,2,'y'),e=>e.reason==='singular');
 n.mask[0]=0;assert.throws(()=>sampleNetworkMatrix(n,0,'z'),/無效/);
});
test('asymmetric two-port conversion agrees with independent hand-derived matrix',()=>{
 const n=parseTouchstone('b.s2p','# Hz S RI R 50\n1 .1 0 .4 0 .2 0 -.1 0');
 // I-S = [[.9,-.2],[-.4,1.1]], det=.91. Z=50*(2*(I-S)^-1-I).
 const Z=sampleNetworkMatrix(n,0,'z').value;
 const expected=[[50*(2*1.1/.91-1),50*2*.2/.91],[50*2*.4/.91,50*(2*.9/.91-1)]];
 for(let i=0;i<2;i++)for(let j=0;j<2;j++)nearZ(Z[i][j],z(expected[i][j]));
 const Y=sampleNetworkMatrix(n,0,'y').value;
 for(let i=0;i<2;i++)for(let j=0;j<2;j++){let s=z(0);for(let k=0;k<2;k++)s=c.add(s,c.mul(Z[i][k],Y[k][j]));nearZ(s,z(i===j?1:0));}
 assert.throws(()=>sampleNetworkMatrix({...n,z0:[z(50),z(75)]},0,'z'),/共同/);
});

test('matrix normalization must not silently erase a finite nonzero component',()=>{
 assert.throws(()=>solveComplexMatrix([[z(1e308,1e-308)]],[[z(1e308)]]),e=>e.reason==='range');
 assert.throws(()=>solveComplexMatrix([[z(1e308)]],[[z(1e-308)]]),e=>e.reason==='range');
});
test('Z/Y to S roundtrip, matched/open/short limits and singular active denominator',()=>{
 const n=parseTouchstone('a.s2p','# Hz S RI R 75\\n1 .2 .3 .4 -.2 .05 .1 -.1 .2'.replace('\\n','\n'));
 for(const kind of ['z','y']){
  const m=sampleNetworkMatrix(n,0,kind).value;
  const r=matrixToScattering(m,kind,75);
  for(let i=0;i<2;i++)for(let j=0;j<2;j++){const k=2*(i*2+j);nearZ(r.value[i][j],z(n.data[k],n.data[k+1]));}
 }
 nearZ(matrixToScattering([[z(75)]],'z',75).value[0][0],z(0));
 nearZ(matrixToScattering([[z(0)]],'z',75).value[0][0],z(-1));
 nearZ(matrixToScattering([[z(0)]],'y',75).value[0][0],z(1));
 assert.throws(()=>matrixToScattering([[z(-75)]],'z',75),e=>e.reason==='singular');
 assert.throws(()=>matrixToScattering([[z(1)]],'z',0));
});
