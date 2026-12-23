const test=require('node:test'),assert=require('node:assert/strict');
const {prepareProjectedTrlPairs,estimateProjectedTrlPropagation}=require('../../build/packages/calibration/trl-propagation');
const {estimateMultilineSweep}=require('../../build/packages/calibration/trl-multiline-sweep');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const c=(re,im=0)=>({re,im}),lengths=[0,.006,.013,.024,.037,.05],v=2e8;
function matrix(l,f){const a=-2*Math.PI*f*l/v,t=c(Math.exp(-.3*l)*Math.cos(a),Math.exp(-.3*l)*Math.sin(a));return [[c(0),t],[t,c(0)]];}
const base={referenceOhms:50,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved'};
test('prepared pairs reproduce one-shot results and failures exactly',()=>{
 for(let k=0;k<201;k++){const frequencyHz=1e9+k*1e7,matrices=lengths.map(l=>matrix(l,frequencyHz)),input={...base,frequencyHz};const q=prepareProjectedTrlPairs({...input,matrices});
 for(let i=0;i<lengths.length;i++)for(let j=i+1;j<lengths.length;j++){const d=lengths[j]-lengths[i];let expected;try{expected=estimateProjectedTrlPropagation({...input,thru:matrices[i],line:matrices[j],deltaLengthM:d});}catch(e){assert.throws(()=>q(i,j,d),x=>x.message===e.message);continue;}assert.deepEqual(q(i,j,d),expected);}}
});
test('multiline sweep keeps grid and refuses mismatched references',()=>{
 const freq=[1e9,1.1e9,1.2e9],lines=lengths.slice(0,4).map((lengthM,i)=>({lengthM,network:{...parseTouchstone('line.s2p','# Hz S RI R 50\n'+freq.map(f=>{const t=matrix(lengthM,f)[1][0];return [f,0,0,t.re,t.im,t.re,t.im,0,0].join(' ');}).join('\n')),sourceId:'line'+i}}));
 const input={lines,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,isolation:'resolved',switchTerms:{kind:'resolved'}};
 const rows=[...estimateMultilineSweep(input)];assert.equal(rows.length,3);for(const q of rows){assert.equal(q.result.status,'estimated');assert.ok(Math.abs(q.result.gammaPerM.re-.3)<1e-8);}
 assert.throws(()=>[...estimateMultilineSweep({...input,lines:[...lines.slice(0,3),{...lines[3],network:{...lines[3].network,sourceId:lines[0].network.sourceId}}]})],/distinct/);
 assert.throws(()=>[...estimateMultilineSweep({...input,lines:[...lines.slice(0,3),{...lines[3],network:{...lines[3].network,z0:[c(75),c(75)]}}]})],/reference/);
});
