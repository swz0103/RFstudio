const {test}=require('node:test');const assert=require('node:assert/strict');const {evaluateKitModel,verifyKitMeasurement}=require('../../build/packages/calibration/kit-fit.js');
test('frozen model repeat comparison refuses reused source and partial-band qualification (software contract)',()=>{const net=(id,grid)=>({sourceId:id,ports:1,waveDef:'power',z0:[{re:50,im:0}],freqHz:Float64Array.from(grid),data:new Float64Array(grid.length*2),mask:new Uint8Array(grid.length).fill(1)}),fit=net('fit',[1,2,3,4,5,6]),model=evaluateKitModel(fit,'load',{delayPs:0,lossGohmPerS:0,offsetZ0:50},{loadRealOhm:50,loadImagOhm:0},1,6,.01);assert.throws(()=>verifyKitMeasurement(model,'fit',fit,.01,'test'),/Distinct/);const q=verifyKitMeasurement(model,'fit',net('ref',[2,3,4,5]),.01,'test');assert.equal(q.evaluated.accepted,true);assert.equal(q.accepted,false);const sparse=verifyKitMeasurement(model,'fit',net('ref2',[1,2,4,6]),.01,'test');assert.equal(sparse.coverage,true);assert.equal(sparse.exactCoverage,false);assert.equal(sparse.accepted,false);assert.equal(sparse.matched,4);assert.equal(verifyKitMeasurement(model,'fit',net('ref3',[1,2,3,4,5,6]),.01,'test').accepted,true);});


test('batch repeat verification preserves failed and refused references without refitting (software contract)',()=>{
 const {verifyKitMeasurements}=require('../../build/packages/calibration/kit-fit.js');
 const net=(id,grid,z=50)=>({sourceId:id,ports:1,waveDef:'power',z0:[{re:z,im:0}],freqHz:Float64Array.from(grid),data:new Float64Array(grid.length*2),mask:new Uint8Array(grid.length).fill(1)});
 const fr=[1,2,3,4,5,6],fit=net('fit',fr),model=evaluateKitModel(fit,'load',{delayPs:0,lossGohmPerS:0,offsetZ0:50},{loadRealOhm:50,loadImagOhm:0},1,6,.01),a=net('a',fr),b=net('b',[1,2,4,6]),c=net('c',fr,75);
 const q=verifyKitMeasurements(model,'fit',[a,b,c],.01,'repeat measurement evidence');
 assert.equal(q.passed,1);assert.equal(q.accepted,false);assert.equal(q.qualification,'NOT_ESTABLISHED');
 assert.equal(q.results[1].comparison.exactCoverage,false);assert.match(q.results[2].diagnostic,/impedance/);
 assert.equal(verifyKitMeasurements(model,'fit',[a],.01,'evidence').accepted,true);
 assert.throws(()=>verifyKitMeasurements(model,'fit',[a,a],.01,'evidence'),/Distinct/);
 assert.throws(()=>verifyKitMeasurements(model,'fit',[fit],.01,'evidence'),/Distinct/);
 assert.throws(()=>verifyKitMeasurements(model,'fit',[a],NaN,'evidence'),/tolerance/);
});

test('candidate repeat ranking uses shared grid and withholds rank on incomplete evidence (software contract)',()=>{
 const {compareKitRepeatModels}=require('../../build/packages/calibration/kit-fit.js');
 const net=(sourceId,grid)=>({sourceId,ports:1,waveDef:'power',z0:[{re:50,im:0}],freqHz:Float64Array.from(grid),data:new Float64Array(grid.length*2),mask:new Uint8Array(grid.length).fill(1)});
 const grid=[1,2,3,4,5,6],raw=net('fit',grid),make=r=>evaluateKitModel(raw,'load',{delayPs:0,lossGohmPerS:0,offsetZ0:50},{loadRealOhm:r,loadImagOhm:0},1,6,.01),a=make(50),b=make(60),models=[{id:'b',fit:b},{id:'a',fit:a}];
 const reference=net('ref',grid),sparse=net('sparse',[1,2,4,6]),q=compareKitRepeatModels(models,'fit',[reference],.01,'contract');
 assert.deepEqual(q.ranking,['a','b']);assert.equal(q.results[0].batch.accepted,false);assert.equal(q.results[1].batch.accepted,true);
 assert.equal(q.qualification,'NOT_ESTABLISHED');assert.deepEqual(compareKitRepeatModels(models,'fit',[reference,sparse],.01,'contract').ranking,[]);
 assert.throws(()=>compareKitRepeatModels([models[0],{id:'wrong',fit:{...a,referenceZ0:75}}],'fit',[reference],.01,'contract'),/share original/);
});

test('repeat comparison separates original-grid failures from additional repeat frequencies (software contract)',()=>{
 const net=(sourceId,grid)=>({sourceId,ports:1,waveDef:'power',z0:[{re:50,im:0}],freqHz:Float64Array.from(grid),data:new Float64Array(grid.length*2),mask:new Uint8Array(grid.length).fill(1)});
 const fit=evaluateKitModel(net('fit',[1,2,3,4]),'load',{delayPs:0,lossGohmPerS:0,offsetZ0:50},{loadRealOhm:50,loadImagOhm:0},1,4,.01);
 const repeat=net('repeat',[1,1.5,2,3,4]);repeat.data[2]=.1;
 const q=verifyKitMeasurement(fit,'fit',repeat,.01,'contract');
 assert.equal(q.exactCoverage,true);assert.equal(q.accepted,false);assert.equal(q.diagnostics.failed,1);assert.equal(q.originalDiagnostics.failed,0);assert.equal(q.originalDiagnostics.total,4);
 repeat.data[4]=.2;const r=verifyKitMeasurement(fit,'fit',repeat,.01,'contract');assert.equal(r.originalDiagnostics.failed,1);assert.equal(r.originalDiagnostics.bands[0].peakHz,2);
});
