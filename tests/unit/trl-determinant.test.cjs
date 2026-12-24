const test=require('node:test'),assert=require('node:assert/strict');
const {prepareTrlPropagation,TrlDeterminantError}=require('../../build/packages/calibration/trl-propagation');
const c=(re,im=0)=>({re,im});
test('nonreciprocal line retains quantitative determinant failure',()=>{
 const thru=[[c(0),c(1)],[c(1),c(0)]],line=[[c(0),c(.8)],[c(.9),c(0)]];
 assert.throws(()=>prepareTrlPropagation({thru,line,referenceOhms:50,deltaLengthM:.02,frequencyHz:1e9,phaseVelocityMin:1e8,phaseVelocityMax:3e8,measurementState:'common-error-boxes-switch-terms-resolved'}),e=>e instanceof TrlDeterminantError&&e.determinantResidual>1e-8&&Number.isFinite(e.solveRcond));
});
