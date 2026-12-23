const {test}=require('node:test'),assert=require('node:assert/strict');
const {kitFitPlot}=require('../../build/packages/chart/kit-fit-plot');
test('fit plot renders two series and independent residual on shared chart engine',()=>{
 const rows=Array.from({length:10},(_,i)=>({frequencyHz:1e9+i*1e8,observed:[{re:.5,im:-i*.03}],modeled:[{re:.49,im:-i*.03}]}));
 for(const mode of ['db','smith','residual']){const svg=kitFitPlot(rows,0,'S11',mode);assert.match(svg,/<svg/);assert.match(svg,mode==='residual'?/Complex absolute error/:/Fitted Model/);assert.doesNotMatch(svg,/(?:NaN|Infinity)/);}
 assert.throws(()=>kitFitPlot(rows,1,'S12','db'),/Invalid fit plot/);
});
