const assert=require('node:assert/strict');const {test}=require('node:test');
const {fitLinearWorksheet}=require('../../build/packages/app/worksheet-linear-fit.js');
// NIST StRD Norris: observed ozone-monitor calibration, published certified values.
// https://itl.nist.gov/div898/strd/lls/data/LINKS/DATA/Norris.dat
test('NIST Norris measured linear regression agrees with certified coefficients and statistics',()=>{
 const yx=[[0.1,0.2],[338.8,337.4],[118.1,118.2],[888,884.6],[9.2,10.1],[228.1,226.5],[668.5,666.3],[998.5,996.3],[449.1,448.6],[778.9,777],[559.2,558.2],[0.3,0.4],[0.1,0.6],[778.1,775.5],[668.8,666.9],[339.3,338],[448.9,447.5],[10.8,11.6],[557.7,556],[228.3,228.1],[998,995.8],[888.8,887.6],[119.6,120.2],[0.3,0.3],[0.6,0.3],[557.6,556.8],[339.3,339.1],[888,887.2],[998.5,999],[778.9,779],[10.2,11.1],[117.6,118.3],[228.9,229.2],[668.4,669.1],[449.2,448.9],[0.2,0.5]];
 const t={columns:['Y','X'],rows:yx,sourceId:'nist-norris'},before=JSON.stringify(t),q=fitLinearWorksheet(t,1,0);
 assert.equal(q.count,36);assert.ok(Math.abs(q.intercept-(-0.262323073774029))<1e-10);
 assert.ok(Math.abs(q.slope-1.00211681802045)<1e-12);assert.ok(Math.abs(q.rSquared-0.999993745883712)<1e-12);
 assert.ok(Math.abs(q.residualSD-0.884796396144373)<1e-10);assert.equal(JSON.stringify(t),before);
 assert.ok(Math.abs(q.interceptSE-0.232818234301152)<1e-10);
 assert.ok(Math.abs(q.slopeSE-0.000429796848199937)<1e-13);
 assert.ok(Math.abs(q.anova.ssRegression-4255954.13232369)<1e-6);
 assert.ok(Math.abs(q.anova.ssResidual-26.6173985294224)<1e-8);
 assert.equal(q.anova.dfResidual,34);
 assert.ok(Math.abs(q.anova.fStatistic-5436385.54079785)<1e-4);
 assert.equal(q.rows.length,36);assert.equal(q.rows[0].length,4);
});
