const test=require('node:test');
const assert=require('node:assert/strict');
const {lineMetricPoints,lineMetrics,lineMetricLabels}=require('../../build/packages/analysis/line-metrics.js');
const {svg}=require('../../build/packages/chart/xy.js');
test('line metrics retain gaps and SI values, SVG never bridges invalid row',()=>{
 const value={characteristicOhms:{re:52,im:-1},gammaPerM:{re:.5,im:100},resistanceOhmsPerM:1,inductanceHPerM:2e-7,conductanceSPerM:3e-4,capacitanceFPerM:4e-11};
 const rows=[{index:0,frequencyHz:1e9,status:'ok',value,effectivePermittivity:3},{index:1,frequencyHz:2e9,status:'invalid',diagnostic:'gap'},{index:2,frequencyHz:3e9,status:'ok',value,effectivePermittivity:3}];
 const expected=[52,-1,.5,100,1,2e-7,3e-4,4e-11,3];
 for(const [i,m] of lineMetrics.entries()){
  const p=lineMetricPoints(rows,m);assert.equal(p[0].y,expected[i]);assert.ok(Number.isNaN(p[1].y));assert.equal(p[2].x,3e9);
  const s=svg(p,'line','Hz',1,lineMetricLabels[m],true);
  const d=s.match(/<path d="([^"]*)" stroke="#315d89"/)[1];
  assert.equal((d.match(/M/g)||[]).length,2);assert.ok(!d.includes('L'));assert.ok(!/NaN|Infinity/.test(s));
 }
});
