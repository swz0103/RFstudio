const test=require('node:test'),assert=require('node:assert/strict');
const {prepareProjectedTrlPairs}=require('../../build/packages/calibration/trl-propagation');
const c=(re,im=0)=>({re,im}),lengths=[0,.006,.013,.024,.037,.05],v=2e8;
function matrix(l,f){const a=-2*Math.PI*f*l/v,t=c(Math.exp(-.3*l)*Math.cos(a),Math.exp(-.3*l)*Math.sin(a));return [[c(0),t],[t,c(0)]];}
const base={referenceOhms:50,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved'};
test('every line pair gives the loss and phase constant the lines were made with',()=>{
 for(let k=0;k<201;k++){const frequencyHz=1e9+k*1e7,matrices=lengths.map(l=>matrix(l,frequencyHz)),input={...base,frequencyHz};const q=prepareProjectedTrlPairs({...input,matrices});
 for(let i=0;i<lengths.length;i++)for(let j=i+1;j<lengths.length;j++){const d=lengths[j]-lengths[i];const g=q(i,j,d).gammaPerM;assert.ok(Math.abs(g.re-.3)<1e-6);assert.ok(Math.abs(g.im/(2*Math.PI*frequencyHz/v)-1)<1e-8);}}
});
