const {test}=require('node:test');const assert=require('node:assert/strict');const {alignedCurveTable}=require('../build/packages/analysis/curve-operations.js');
test('cross-source aligned table preserves union knots and invalid gaps',()=>{const p=(x,y)=>({x,y}),a=[p(0,0),p(2,2),p(4,4)],b=[p(1,10),p(2,NaN),p(3,30)];assert.deepEqual(alignedCurveTable(a,b,'X','Y').rows,[[1,1,10],[2,2,null],[3,3,30]]);assert.throws(()=>alignedCurveTable(a,[p(5,1)],'X','Y'),/No common/);});

test('exact alignment uses measured common knots only',()=>{const p=(x,y)=>({x,y}),a=[p(0,0),p(2,2),p(4,4)],b=[p(1,10),p(2,20),p(3,30)];assert.deepEqual(alignedCurveTable(a,b,'X','Y','exact').rows,[[2,2,20]]);});

test('bounded trapezoidal integration clips edges and skips missing intervals',()=>{const {integrateCurve}=require('../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y});const q=integrateCurve([p(0,0),p(2,2),p(3,NaN),p(4,4),p(6,6)],1,5);assert.equal(q.integral,6);assert.equal(q.covered,2);assert.equal(q.coverage,.5);assert.equal(q.mean,3);});

test('cumulative integral table preserves explicit gaps and final coverage',()=>{const {cumulativeIntegralTable}=require('../build/packages/analysis/curve-operations.js');const p=(x,y)=>({x,y});const q=cumulativeIntegralTable([p(0,0),p(2,2),p(3,NaN),p(4,4),p(6,6)],1,5,'X','Y');assert.equal(q.integral,6);assert.equal(q.covered,2);assert.equal(q.missing,2);assert.deepEqual(q.rows.map(r=>r[2]),[1.5,null,null,4.5]);assert.deepEqual(q.rows.map(r=>r[3]),[1.5,null,null,6]);assert.equal(q.coverage,.5);});
