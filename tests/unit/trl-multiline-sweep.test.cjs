const test=require('node:test'),assert=require('node:assert/strict');
const {prepareProjectedTrlPairs,estimateProjectedTrlPropagation}=require('../../build/packages/calibration/trl-propagation');
const c=(re,im=0)=>({re,im}),lengths=[0,.006,.013,.024,.037,.05],v=2e8;
function matrix(l,f){const a=-2*Math.PI*f*l/v,t=c(Math.exp(-.3*l)*Math.cos(a),Math.exp(-.3*l)*Math.sin(a));return [[c(0),t],[t,c(0)]];}
const base={referenceOhms:50,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved'};
test('prepared pairs reproduce one-shot results and failures exactly',()=>{
 for(let k=0;k<201;k++){const frequencyHz=1e9+k*1e7,matrices=lengths.map(l=>matrix(l,frequencyHz)),input={...base,frequencyHz};const q=prepareProjectedTrlPairs({...input,matrices});
 for(let i=0;i<lengths.length;i++)for(let j=i+1;j<lengths.length;j++){const d=lengths[j]-lengths[i];let expected;try{expected=estimateProjectedTrlPropagation({...input,thru:matrices[i],line:matrices[j],deltaLengthM:d});}catch(e){assert.throws(()=>q(i,j,d),x=>x.message===e.message);continue;}assert.deepEqual(q(i,j,d),expected);}}
});
