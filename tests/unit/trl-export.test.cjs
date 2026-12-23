const test=require('node:test'),assert=require('node:assert/strict');
const {trlDiagnosticCsv,trlTouchstone}=require('../../build/packages/project/trl-export');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const c=(re,im=0)=>({re,im}),net={ports:2,z0:[c(50),c(50)],sourceId:'=untrusted',freqHz:new Float64Array([1e9,2e9])};
const input={dut:net,thru:net,line:net,reflect1:net,reflect2:net,switchTerms:{kind:'resolved'},isolation:'resolved',reflectPlane:'thru-midpoint',outputPlane:'thru-ends',thruLengthM:0,lineLengthM:.02,phaseVelocityMin:1e8,phaseVelocityMax:2e8,expectedReflectPhaseRad:Math.PI};
const value={calibrated:[[c(.1,.2),c(.3,.4)],[c(.5,.6),c(.7,.8)]],gammaPerM:c(.2,100),solvedReflect:c(-.9),thruResidual:0,lineResidual:0,reflectResidual:0,port2ReflectResidual:0};
const rows=[{index:0,frequencyHz:1e9,status:'ok',value},{index:1,frequencyHz:2e9,status:'ok',value}];
const ref={kind:'independently-established-real-line-reference',ohms:53,provenance:'independent fixture characterization'};
test('TRL exports full grid, correct Sij ordering and explicit natural impedance',()=>{
 const s=trlTouchstone(input,rows,ref),n=parseTouchstone('cal.s2p',s);
 assert.equal(n.z0[0].re,53);assert.deepEqual(Array.from(n.data),[.1,.2,.3,.4,.5,.6,.7,.8,.1,.2,.3,.4,.5,.6,.7,.8]);
 const csv=trlDiagnosticCsv(input,rows);assert.match(csv,/measured_reference_ohms/);assert.match(csv,/natural-line-reference-uncharacterized/);assert.throws(()=>trlTouchstone({...input,outputPlane:'x\n! injected'},rows,ref),/planes/);assert.ok(csv.includes("'=untrusted"));
 const lines=csv.trim().split('\r\n');assert.equal(lines.length,3);assert.equal(lines[0].split(',').length,lines[1].split(',').length);
 assert.throws(()=>trlTouchstone(input,rows,{...ref,provenance:''}),/evidence/);
 assert.throws(()=>trlTouchstone(input,rows,{...ref,provenance:'a\nb'}),/evidence/);
 const invalid=[rows[0],{index:1,frequencyHz:2e9,status:'invalid',diagnostic:'singular'}];
 assert.throws(()=>trlTouchstone(input,invalid,ref),/invalid/);
 const diag=trlDiagnosticCsv(input,invalid).trim().split('\r\n');assert.equal(diag[0].split(',').length,diag[2].split(',').length);assert.match(diag[2],/"singular"/);
 assert.throws(()=>trlDiagnosticCsv(input,[rows[1],rows[0]]),/grid/);
});

// Software contract only; real reference comparison is performed on pinned measured data.
test('TRL verification requires distinct source, matching plane evidence and explicit natural impedance',()=>{
 const {trlVerificationCsv}=require('../../build/packages/project/trl-export');
 const d={...input,dut:{...net,sourceId:'dut'}};
 const reference={...parseTouchstone('ref.s2p','# Hz S RI R 53\n1000000000 .1 .2 .5 .6 .3 .4 .7 .8\n2000000000 .1 .2 .5 .6 .3 .4 .7 .8'),sourceId:'reference'};
 const modal={kind:'user-attested-independent-constant-real-line-reference',naturalOhms:53,targetOhms:53,evidence:'test only'};
 assert.throws(()=>trlVerificationCsv(d,rows,reference,modal,.01,''),/plane evidence/);
 assert.throws(()=>trlVerificationCsv(d,rows,{...reference,sourceId:'dut'},modal,.01,'same plane'),/reuse/);
 const q=trlVerificationCsv(d,rows,reference,modal,.01,'same plane');assert.equal(q.accepted,true);assert.equal(q.compared,2);
 const bad=trlVerificationCsv(d,[rows[0],{index:1,frequencyHz:2e9,status:'invalid',diagnostic:'singular'}],reference,modal,.01,'same plane');assert.equal(bad.accepted,false);assert.equal(bad.valid,1);
});
