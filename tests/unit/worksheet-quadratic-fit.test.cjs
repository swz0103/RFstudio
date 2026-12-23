const assert=require('node:assert/strict');const {test}=require('node:test');
const {fitQuadraticWorksheet}=require('../../build/packages/app/worksheet-quadratic-fit.js');
// NIST StRD Pontius, 40 observed load-cell calibration points and certified results.
// https://www.itl.nist.gov/div898/strd/lls/data/LINKS/DATA/Pontius.dat
test('Pontius quadratic calibration regression matches NIST certified parameters and uncertainties',()=>{
 const y=[.11019,.21956,.32949,.43899,.54803,.65694,.76562,.87487,.98292,1.09146,1.20001,1.30822,1.41599,1.52399,1.63194,1.73947,1.84646,1.95392,2.06128,2.16844,.11052,.22018,.32939,.43886,.54798,.65739,.76596,.87474,.98300,1.09150,1.20004,1.30818,1.41613,1.52408,1.63159,1.73965,1.84696,1.95445,2.06177,2.16829];
 const t={columns:['X','Y'],rows:y.map((v,i)=>[150000*(i%20+1),v]),sourceId:'nist-pontius'},before=JSON.stringify(t),q=fitQuadraticWorksheet(t,0,1),near=(a,b,r=1e-7)=>assert.ok(Math.abs(a-b)<=Math.abs(b)*r,a+' != '+b);
 near(q.intercept,.673565789473684e-3);near(q.slope,.732059160401003e-6);near(q.curvature,-.316081871345029e-14);
 near(q.interceptSE,.107938612033077e-3);near(q.slopeSE,.157817399981659e-9);near(q.curvatureSE,.486652849992036e-16);
 near(q.residualSD,.205177424076185e-3);near(q.rSquared,.999999900178537,1e-12);near(q.anova.ssRegression,15.6040343244198);near(q.anova.ssResidual,.155761768796992e-5);near(q.anova.fStatistic,185330865.995752);
 assert.equal(q.anova.dfResidual,37);assert.equal(q.rows.length,40);assert.equal(JSON.stringify(t),before);
 assert.throws(()=>fitQuadraticWorksheet({...t,rows:[[1,2],[1,3],[2,4]]},0,1),/秩不足|病態/);
});
