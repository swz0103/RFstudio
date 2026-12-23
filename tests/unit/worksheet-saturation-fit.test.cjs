const assert=require('node:assert/strict');const {test}=require('node:test');
const {fitSaturationWorksheet}=require('../../build/packages/app/worksheet-saturation-fit.js');
// NIST StRD Misra1a, observed pressure/volume (1978), certified nonlinear regression.
// https://www.itl.nist.gov/div898/strd/nls/data/LINKS/DATA/Misra1a.dat
test('NIST Misra1a observed data reproduce certified saturation coefficients and SSE',()=>{
 const rows=[[77.6,10.07],[114.9,14.73],[141.1,17.94],[190.8,23.93],[239.9,29.61],[289,35.18],[332.8,40.02],[378.4,44.82],[434.8,50.76],[477.3,55.05],[536.8,61.01],[593.1,66.40],[689.1,75.47],[760,81.78]];
 const t={columns:['Pressure','Volume'],rows},before=JSON.stringify(t),q=fitSaturationWorksheet(t,0,1,1e-6,.01);
 const near=(a,b,r=1e-5)=>assert.ok(Math.abs(a-b)<=Math.abs(b)*r,a+' != '+b);
 near(q.amplitude,238.94212918);near(q.rate,.00055015643181);near(q.sse,.12455138894,1e-8);near(q.residualSD,.10187876330,1e-8);near(q.amplitudeSE,2.7070075241,5e-5);near(q.rateSE,7.2668688436e-6,5e-5);assert.ok(q.parameterCorrelation<-.9);
 assert.equal(q.count,14);assert.equal(q.boundary,false);assert.equal(JSON.stringify(t),before);
 assert.throws(()=>fitSaturationWorksheet(t,0,1,0,.01));const edge=fitSaturationWorksheet(t,0,1,.001,.01);assert.equal(edge.boundary,true);assert.equal(edge.amplitudeSE,null);assert.equal(edge.rateSE,null);
});
