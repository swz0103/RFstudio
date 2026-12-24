const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const {parseTouchstone}=require('../../build/packages/parsers/touchstone');const {sampleScattering}=require('../../build/packages/rf-core/network-matrix');const {unterminateSwitchTerms}=require('../../build/packages/calibration/switch-terms');const {fitTrlEightTerm,prepareApproximateTrl}=require('../../build/packages/calibration/trl-known-reflect');const root=path.join(__dirname,'../fixtures','public-skrf-trl');const read=n=>parseTouchstone(n,fs.readFileSync(path.join(root,n),'utf8'));const nets=['thru.s2p','reflect.s2p','line.s2p','mismatched line.s2p'].map(read),f=read('forward switch term.s1p'),b=read('reverse switch term.s1p'),ref=JSON.parse(fs.readFileSync('release/public-skrf-trl-reference.json','utf8'));const c=a=>({re:a[0],im:a[1]});const diff=(a,b)=>Math.max(...a.flatMap((r,i)=>r.map((v,j)=>Math.hypot(v.re-b[i][j][0],v.im-b[i][j][1]))));let maxSwitch=0,maxCorrection=0,valid=0,independentValid=0,maxIndependent=0,maxLine=0,maxReflect=0;const csv=['frequency_Hz,max_switch_delta,max_dut_delta,status,independent_dut_delta,independent_line_delta,independent_reflect_delta,independent_status'];for(let i=0;i<ref.frequency_Hz.length;i++){assert.equal(nets[0].freqHz[i],ref.frequency_Hz[i]);const terms={forward:sampleScattering(f,i).value[0][0],reverse:sampleScattering(b,i).value[0][0]},m=nets.map(n=>unterminateSwitchTerms(sampleScattering(n,i).value,terms));const e=Math.max(...m.map((v,j)=>diff(v,ref.unterminated[j][i])));maxSwitch=Math.max(maxSwitch,e);try{const fit=fitTrlEightTerm({thru:m[0],line:m[2],measuredPort1Reflect:m[1][0][0],measuredPort2Reflect:m[1][1][1],measuredReflectMatrix:m[1],lineTransmission:c(ref.solved_ideals[2][i][1][0]),reflect:c(ref.solved_ideals[1][i][0][0]),standardTolerance:.1});const delta=diff(fit.apply(m[3]),ref.corrected[i]);maxCorrection=Math.max(maxCorrection,delta);valid++;let extra;try{const p=prepareApproximateTrl({thru:m[0],line:m[2],measuredReflectMatrix:m[1],referenceOhms:50,approximateLine:{re:0,im:-1},approximateReflect:{re:-1,im:0},standardTolerance:.1});const d=diff(p.apply(m[3]),ref.corrected[i]),l=Math.hypot(p.lineTransmission.re-ref.solved_ideals[2][i][1][0][0],p.lineTransmission.im-ref.solved_ideals[2][i][1][0][1]),g=Math.hypot(p.solvedReflect.re-ref.solved_ideals[1][i][0][0][0],p.solvedReflect.im-ref.solved_ideals[1][i][0][0][1]);maxIndependent=Math.max(maxIndependent,d);maxLine=Math.max(maxLine,l);maxReflect=Math.max(maxReflect,g);independentValid++;extra=[d,l,g,'ok'];}catch(err){extra=['','','',String(err).replace(/[,\r\n]/g,' ')];}csv.push([ref.frequency_Hz[i],e,delta,'ok',...extra].join(','));}catch(e2){csv.push([ref.frequency_Hz[i],e,'','refused'].join(','));}}fs.writeFileSync('release/public-skrf-trl-comparison.csv',csv.join('\n')+'\n');console.log(JSON.stringify({points:ref.frequency_Hz.length,valid,max_switch_error:maxSwitch,max_dut_difference:maxCorrection,independentValid,maxIndependent,maxLine,maxReflect,scope:'flush thru, nominal -j line and -1 reflect; natural reference; no traceable physical qualification'}));assert.ok(maxSwitch<=1e-10,'switch term mismatch');assert.equal(valid,ref.frequency_Hz.length);assert.ok(maxCorrection<=1e-8);assert.equal(independentValid,ref.frequency_Hz.length);assert.ok(maxIndependent<=1e-8,'Independent DUT discrepancy '+maxIndependent);assert.ok(maxLine<=1e-8&&maxReflect<=1e-8,'Independent standard discrepancy');

// Exercise the exact sweep path used by the browser against the same measured dataset.
const {calibrateTrlSweep}=require('../../build/packages/calibration/trl-sweep');const tagged=(n,id)=>({...n,sourceId:id}),rr=tagged(nets[1],'reflect');const input={thru:tagged(nets[0],'thru'),line:tagged(nets[2],'line'),reflect1:rr,reflect2:rr,dut:tagged(nets[3],'dut'),reflectInput:'paired-s2p',thruLengthM:0,lineLengthM:0,phaseVelocityMin:0,phaseVelocityMax:0,expectedReflectPhaseRad:Math.PI,reflectPlane:'thru-midpoint',outputPlane:'thru-midpoint',isolation:'explicit-zero-assumption',solver:{kind:'approximate-flush',linePhaseDeg:-90,standardTolerance:.1},switchTerms:{kind:'measured',forward:tagged(f,'forward'),reverse:tagged(b,'reverse')}};const browser=[...calibrateTrlSweep(input)];assert.equal(browser.length,ref.frequency_Hz.length);let browserMax=0;for(const q of browser){assert.equal(q.status,'ok',q.diagnostic);browserMax=Math.max(browserMax,diff(q.value.calibrated,ref.corrected[q.index]));}assert.ok(browserMax<=1e-8,'Browser sweep discrepancy '+browserMax);console.log(JSON.stringify({browser_points:browser.length,browser_max_error:browserMax}));

// scikit-rf determine_line supports a measured S21 ratio when the error boxes are well matched.
const auto=[...calibrateTrlSweep({...input,solver:{kind:'approximate-flush',lineEstimate:'measured-ratio',standardTolerance:.1}})];let autoMax=0;for(const q of auto){assert.equal(q.status,'ok',q.diagnostic);autoMax=Math.max(autoMax,diff(q.value.calibrated,ref.corrected[q.index]));}assert.equal(auto.length,ref.frequency_Hz.length);assert.ok(autoMax<=1e-8,'Measured-ratio DUT discrepancy '+autoMax);console.log(JSON.stringify({measured_ratio_points:auto.length,measured_ratio_max_error:autoMax}));assert.throws(()=>Array.from(calibrateTrlSweep({...input,solver:{kind:'approximate-flush',lineDelayPs:-1,standardTolerance:.1}})),/exactly one valid line estimate/);

// A 2.7 ps branch hint is near 90 degrees around the W-band midpoint;
// it is not a measured physical line delay and only resolves eigenvalue choice.
const delay=[...calibrateTrlSweep({...input,solver:{kind:'approximate-flush',lineDelayPs:2.7,standardTolerance:.1}})];let delayMax=0;for(const q of delay){assert.equal(q.status,'ok',q.diagnostic);delayMax=Math.max(delayMax,diff(q.value.calibrated,ref.corrected[q.index]));}assert.equal(delay.length,ref.frequency_Hz.length);assert.ok(delayMax<=1e-8,'Delay-hint DUT discrepancy '+delayMax);console.log(JSON.stringify({delay_hint_points:delay.length,delay_hint_max_error:delayMax}));

// Actual measured DUT knots selected from the pinned W-band file. Independent
// scikit-rf full-grid correction is the oracle, not a synthetic response.
const sparseIndices=Array.from({length:Math.ceil(input.dut.freqHz.length/3)},(_,i)=>i*3);
const sampleSubset=(n,id,indices)=>({...n,sourceId:id,freqHz:Float64Array.from(indices,i=>n.freqHz.at(i)),data:Float64Array.from(indices.flatMap(i=>Array.from({length:n.ports*n.ports*2},(_,j)=>n.data.at(i*n.ports*n.ports*2+j)))),mask:Uint8Array.from(indices.flatMap(i=>Array.from({length:n.ports*n.ports},(_,j)=>n.mask.at(i*n.ports*n.ports+j))))});
const sparse=sampleSubset(input.dut,'sparse-original-dut',sparseIndices);
assert.throws(()=>Array.from(calibrateTrlSweep({...input,dut:sparse})),/grid/);
const partial=[...calibrateTrlSweep({...input,dut:sparse,measuredGrid:'exact-subset'})];let subsetMax=0;
assert.equal(partial.length,sparseIndices.length);
for(const q of partial){assert.equal(q.status,'ok',q.diagnostic);assert.equal(q.frequencyHz,ref.frequency_Hz[sparseIndices[q.index]]);subsetMax=Math.max(subsetMax,diff(q.value.calibrated,ref.corrected[sparseIndices[q.index]]));}
assert.ok(subsetMax<=1e-8,'Raw exact-subset TRL discrepancy '+subsetMax);
// Missing original switch term at a DUT knot is refused; no interpolation.
const missingSwitch=sampleSubset(input.switchTerms.forward,'missing-switch',[...sparseIndices.slice(1)]);
assert.throws(()=>Array.from(calibrateTrlSweep({...input,dut:sparse,measuredGrid:'exact-subset',switchTerms:{...input.switchTerms,forward:missingSwitch}})),/missing exact selected DUT grid/);
// The same incomplete switch trace is valid only with a band that excludes
// the missing first knot; original DUT indices must remain unchanged.
const selected=[...calibrateTrlSweep({...input,dut:sparse,measuredGrid:'exact-subset',switchTerms:{...input.switchTerms,forward:missingSwitch},band:{startHz:sparse.freqHz.at(1),stopHz:sparse.freqHz.at(-1)}})];
assert.equal(selected.length,partial.length-1);assert.deepEqual(selected,partial.slice(1));
console.log(JSON.stringify({exact_subset_original_DUT_points:partial.length,max_scikit_rf_difference:subsetMax,missing_switch_rejected:true,selected_band_original_indices:true}));

// Post-solve comparison only. Neither bands nor reference select the branch.
{
 const {trlBandReview}=require('../../build/packages/project/residual-bands');
 const {trlVerificationCsv}=require('../../build/packages/project/trl-export');
 const captured={...input,solver:{kind:'approximate-flush',lineEstimate:'measured-ratio',standardTolerance:.1}};
 const external={...input.dut,sourceId:'scikit-rf-comparison',data:Float64Array.from(ref.corrected.flat(3))};
 const line={kind:'user-attested-independent-constant-real-line-reference',naturalOhms:50,targetOhms:50,evidence:'50 ohm numerical comparison convention; not a physical qualification'};
 const compare=(network,policy)=>trlVerificationCsv(captured,auto,network,line,1e-8,'Same thru midpoint for numerical comparison',policy);
 const full=compare(external,'exact'),mid=Math.floor(auto.length/2),x=ref.frequency_Hz;
 const reviewed=trlBandReview(full.errorRows,x[0]+','+x[mid-1]+'\n'+x[mid]+','+x.at(-1),1e-8);
 assert.ok(full.accepted);assert.deepEqual(reviewed.map(b=>b.valid),[mid,x.length-mid]);
 for(const b of reviewed){
  const points=auto.filter(r=>r.frequencyHz>=b.startHz&&r.frequencyHz<=b.endHz);
  const peak=Math.max(...points.map(r=>diff(r.value.calibrated,ref.corrected[r.index])));
  assert.ok(Math.abs(b.peak.error-peak)<1e-12&&b.verdict==='PASS');
 }
 const clipped=compare({...external,freqHz:external.freqHz.slice(2),mask:external.mask.slice(8),data:external.data.slice(16)},'exact-overlap');
 const partialReview=trlBandReview(clipped.errorRows,'',1e-8)[0];
 assert.equal(partialReview.verdict,'PARTIAL');assert.equal(partialReview.invalid[0].count,2);assert.equal(partialReview.invalid.length,1);
 assert.throws(()=>trlBandReview(full.errorRows,'1,0',1e-8));
 const {verifyTrlBatch}=require('../../build/packages/project/trl-export');
 const entry={input:captured,rows:auto,reference:external,plane:'Same thru midpoint for numerical comparison'};
 const batch=verifyTrlBatch([entry],line,1e-8,'exact','');
 assert.ok(batch.accepted&&!batch.physicalQualification);
 assert.equal(batch.devices[0].valid,x.length);
 assert.equal(batch.devices[0].samples.length,x.length);
 for(const [i,s] of batch.devices[0].samples.entries())for(let j=0;j<4;j++){assert.equal(s.values[j*5],ref.corrected[i][Math.floor(j/2)][j%2][0]);assert.equal(s.values[j*5+1],ref.corrected[i][Math.floor(j/2)][j%2][1]);assert.equal(s.values[j*5+4],s.errors[j]);}
 assert.equal(batch.devices[0].elementStats.length,4);
 assert.equal(batch.devices[0].bands[0].peak.error,full.maxError);
 const sliced={...external,freqHz:external.freqHz.slice(2),mask:external.mask.slice(8),data:external.data.slice(16)};
 const overlap=verifyTrlBatch([{...entry,reference:sliced}],line,1e-8,'exact-overlap','');
 assert.equal(overlap.devices[0].samples[0].values,undefined);assert.equal(overlap.devices[0].samples[1].errors,null);
 assert.equal(overlap.devices[0].verdict,'PARTIAL');assert.equal(overlap.devices[0].valid,x.length-2);
 assert.equal(verifyTrlBatch([{...entry,reference:sliced}],line,1e-8,'exact','').devices[0].verdict,'REJECTED');
 // Negative controls only: a measured standard cannot be a DUT reference.
 const invalid={...entry,input:{...captured,dut:input.line},reference:input.dut};
 const mixed=verifyTrlBatch([entry,invalid],line,1e-8,'exact','');
 assert.deepEqual(mixed.devices.map(d=>d.verdict),['PASS','REJECTED']);
 assert.throws(()=>verifyTrlBatch([entry,entry],line,1e-8,'exact',''));
 assert.throws(()=>verifyTrlBatch([entry],line,.011,'exact',''));
 console.log('TRL_BATCH_GRID '+JSON.stringify({total:x.length,exact:batch.devices[0].valid,overlap:overlap.devices[0].valid,peak:full.maxError}));
 console.log('TRL_BAND_REVIEW '+JSON.stringify(reviewed));
}
