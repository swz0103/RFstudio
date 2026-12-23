// Acceptance on public measurements. A calibration that only works on ideal data is not usable.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B='../../build/packages/',{parseTouchstone}=require(B+'parsers/touchstone');
const {calibrateTrlSweep,trlResidualExcess}=require(B+'calibration/trl-sweep'),{calibrateMultilineDutSweep}=require(B+'calibration/trl-multiline-sweep');
const {characterizeLineSweep,MEASURED_LINE_TOLERANCE}=require(B+'analysis/line-sweep');
const {lineCsvRow}=require(B+'project/line-export');
const root=path.join(__dirname,'../fixtures/measured');let id=0;
const read=f=>parseTouchstone(path.basename(f),fs.readFileSync(path.join(root,f),'utf8'),f+'#'+(++id));
const median=v=>[...v].sort((a,b)=>a-b)[v.length>>1],abs=z=>Math.hypot(z.re,z.im),ok=rows=>rows.filter(q=>q.status==='ok');
const pcb=n=>read('pcb-sma-multiline/'+n),board=n=>read('pcb-15mm-trl/'+n);
const planes={reflectPlane:'thru-midpoint',outputPlane:'thru-midpoint',isolation:'explicit-zero-assumption'};
const report={kind:'measured-qr',standardTolerance:.1,excess:'report'};
const pcbTrl=(dut,solver)=>{const reflect=pcb('short_0_0mm.s2p');return {...planes,thru:pcb('line_0_0mm.s2p'),line:pcb('line_2_5mm.s2p'),reflectInput:'paired-s2p',reflect1:reflect,reflect2:reflect,dut:pcb(dut),
 thruLengthM:0,lineLengthM:2.5e-3,phaseVelocityMin:1.4e8,phaseVelocityMax:1.8e8,expectedReflectPhaseRad:Math.PI,switchTerms:{kind:'measured',forward:pcb('Gamma_21.s1p'),reverse:pcb('Gamma_12.s1p')},solver};};
const boardTrl=solver=>({...planes,thru:board('thru.s2p'),line:board('line_15mm.s2p'),reflectInput:'separate-s1p',reflect1:board('open_A.s1p'),reflect2:board('open_B.s1p'),dut:board('line_15mm.s2p'),
 thruLengthM:0,lineLengthM:15e-3,phaseVelocityMin:1.7e8,phaseVelocityMax:2e8,expectedReflectPhaseRad:0,switchTerms:{kind:'measured',forward:board('sw_forward.s1p'),reverse:board('sw_reverse.s1p')},solver});

test('single-line TRL solves measured PCB standards where the ideal solver refuses every point',()=>{
 assert.equal(ok([...calibrateTrlSweep(pcbTrl('line_10_0mm.s2p',undefined))]).length,0);
 const rows=[...calibrateTrlSweep(pcbTrl('line_10_0mm.s2p',report))],good=ok(rows);
 assert.equal(rows.length,399);assert.ok(good.length>=344,String(good.length));
 // The 10 mm line took no part in the calibration: matched, and the right electrical length.
 const band=good.filter(q=>q.frequencyHz>=1e9&&q.frequencyHz<=15e9);
 assert.ok(median(band.map(q=>abs(q.value.calibrated[0][0])))<.1);
 const phaseError=band.map(q=>{const s=q.value.calibrated[1][0],want=-2*Math.PI*q.frequencyHz*Math.sqrt(3.76)/299792458*.01,d=Math.atan2(s.im,s.re)-want;return Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))*180/Math.PI;});
 assert.ok(median(phaseError)<4,String(median(phaseError)));
 // Every refused point sits where the line is close to 0 or 180 degrees, not at random.
 for(const q of rows)if(q.status!=='ok')assert.ok(q.frequencyHz<1e9||q.frequencyHz>17e9,String(q.frequencyHz));
});
test('single-line TRL on a second PCB with separate open standards',()=>{
 const rows=[...calibrateTrlSweep(boardTrl(report))];assert.equal(rows.length,696);assert.ok(ok(rows).length>=447,String(ok(rows).length));
});
test('a large standard residual is reported, not refused',()=>{
 const tight={...report,standardTolerance:1e-4},rows=[...calibrateTrlSweep(pcbTrl('step_line.s2p',tight))],loose=[...calibrateTrlSweep(pcbTrl('step_line.s2p',report))];
 assert.equal(ok(rows).length,ok(loose).length);assert.deepEqual(rows.map(q=>q.value?.calibrated),loose.map(q=>q.value?.calibrated));
 const over=trlResidualExcess(rows,1e-4);assert.ok(over.length>0);for(const q of over)assert.ok(q.value.standardFitResidual>1e-4);
 const refused=[...calibrateTrlSweep(pcbTrl('step_line.s2p',{kind:'measured-qr',standardTolerance:1e-4}))];
 assert.equal(ok(refused).length,ok(rows).length-over.length);
});
test('multiline TRL: held-out 50 mm PCB line is matched and nearly lossless in trend',()=>{
 const short=pcb('short_0_0mm.s2p'),one=(n,k)=>({...n,ports:1,sourceId:n.sourceId+'p'+k,z0:[n.z0[0]],mask:new Uint8Array(n.freqHz.length).fill(1),data:Float64Array.from({length:2*n.freqHz.length},(_,i)=>n.data[8*(i>>1)+6*k+i%2])});
 const lines=[['0_0',0],['2_5',2.5e-3],['10_0',10e-3],['15_0',15e-3]].map(([n,lengthM])=>({lengthM,network:pcb('line_'+n+'mm.s2p')}));
 const rows=[...calibrateMultilineDutSweep({lines,phaseVelocityMin:1.4e8,phaseVelocityMax:1.8e8,switchTerms:{kind:'measured',forward:pcb('Gamma_21.s1p'),reverse:pcb('Gamma_12.s1p')},isolation:'explicit-zero-assumption',reflect1:one(short,0),reflect2:one(short,1),dut:pcb('line_50_0mm.s2p'),reflectOffsetM:0,expectedReflectPhaseRad:Math.PI,outputPlane:'thru-midpoint'})],good=ok(rows);
 assert.ok(good.length>=.95*rows.length,String(good.length));
 const band=good.filter(q=>q.frequencyHz>=1e9&&q.frequencyHz<=15e9);assert.ok(median(band.map(q=>abs(q.calibrated[0][0])))<.08);
});
test('line characterization accepts measured lines and marks half-wave regions',()=>{
 const longer=read('wafer-lines/Cascade_line_1800u.s2p'),shorter={network:read('wafer-lines/Cascade_line_0450u.s2p'),lengthM:.45e-3};
 for(const pair of [undefined,shorter]){
  const input={longer,lengthM:1.8e-3,...(pair?{shorter:pair}:{}),referencePlane:'calibrated-line-ends',phaseVelocityMin:1.15e8,phaseVelocityMax:1.5e8};
  assert.equal(ok([...characterizeLineSweep(input)]).length,0);
  const rows=[...characterizeLineSweep({...input,modelTolerance:MEASURED_LINE_TOLERANCE})],good=ok(rows);assert.ok(good.length>=.9*rows.length);
  const clear=good.filter(q=>!q.value.nearHalfWave),near=good.filter(q=>q.value.nearHalfWave);
  assert.ok(near.length>0);assert.ok(Math.abs(median(clear.map(q=>q.value.characteristicOhms.re))-50)<2);
  assert.match(lineCsvRow(input,near[0]),/near half-wave/);assert.doesNotMatch(lineCsvRow(input,clear[0]),/half-wave/);
 }
 for(const modelTolerance of [0,-1,1,NaN])assert.ok(ok([...characterizeLineSweep({longer,lengthM:1.8e-3,referencePlane:'calibrated-line-ends',phaseVelocityMin:1.15e8,phaseVelocityMax:1.5e8,modelTolerance})]).length===0);
});
