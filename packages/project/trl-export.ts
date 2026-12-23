import {trlBandReview} from "./residual-bands";
import type {Network,NetworkView} from '../model/network';
import {trlBandIndices,type TrlSweepInput,type TrlSweepRow} from '../calibration/trl-sweep';
import type {MultilineDutSweepInput,MultilineDutRow} from '../calibration/trl-multiline-sweep';
import {csvCell} from '../format/csv';
import {renormalizeRealScattering} from '../rf-core/network-matrix';
import {calibrationVerificationCsv,type CalibrationComparisonRow} from './calibration-verification';
import {writeTouchstone} from './touchstone-writer';
const labels=['S11','S12','S21','S22'];
function check(input:TrlSweepInput,rows:readonly TrlSweepRow[]){
 if(input.reflectPlane!=='thru-midpoint'||!['thru-midpoint','thru-ends'].includes(input.outputPlane))throw Error('Explicit TRL reference planes required');
 const {first,end}=trlBandIndices(input.dut,input.band);
 if(input.dut.ports!==2||!rows.length||rows.length!==end-first)throw Error('TRL result size mismatch');
 for(let i=0;i<rows.length;i++)if(rows[i].index!==first+i||rows[i].frequencyHz!==input.dut.freqHz.at(first+i))throw Error('TRL result grid mismatch');
}
export function trlDiagnosticCsv(input:TrlSweepInput,rows:readonly TrlSweepRow[]):string{
 check(input,rows);
 const h=['algorithm','measured_reference_ohms','output_reference_state','thru_source','line_source','reflect1_source','reflect2_source','dut_source','switch_state','forward_source','reverse_source','isolation','reflect_plane','output_plane','thru_length_m','line_length_m','velocity_min_m_s','velocity_max_m_s','reflect_phase_rad','index','frequency_Hz','status','diagnostic','alpha_Np_m','beta_rad_m','reflect_real','reflect_imag','thru_residual','line_residual','reflect1_residual','reflect2_residual',...labels.flatMap(k=>[k+'_real',k+'_imag'])];
 const subset=input.measuredGrid==='exact-subset';if(subset)h.push('measured_grid_policy','measured_thru_points','measured_line_points','original_dut_points');
 const selectedBand=input.band;if(selectedBand)h.push('requested_band_start_Hz','requested_band_stop_Hz');
 const extended=input.isolation!=='resolved'||input.reflectInput==='paired-s2p';if(extended)h.push('isolation_source','reflect_input');
 const approx=input.solver?.kind==='approximate-flush';if(approx)h.push('line_hint_deg','line_real','line_imag','branch_margin','eigen_separation','standard_fit_residual');const measured=input.solver?.kind==='measured-qr';if(measured)h.push('standard_fit_tolerance','standard_fit_residual','determinant_residual','fit_rcond','error_vector_json','reflect_cross_residual');
 const lines=[h.map(csvCell).join(',')],t=input.switchTerms;
 for(const q of rows){
  const common=[approx?'trl-approximate-flush-v1':measured?'trl-single-line-measured-qr-v1':'trl-single-line-v1',input.thru.z0[0].re,'natural-line-reference-uncharacterized',input.thru.sourceId,input.line.sourceId,input.reflect1.sourceId,input.reflect2.sourceId,input.dut.sourceId,t.kind,t.kind==='measured'?t.forward.sourceId:'',t.kind==='measured'?t.reverse.sourceId:'',input.isolation,input.reflectPlane,input.outputPlane,input.thruLengthM,approx?'':input.lineLengthM,approx?'':input.phaseVelocityMin,approx?'':input.phaseVelocityMax,input.expectedReflectPhaseRad,q.index,q.frequencyHz,q.status];
  const rest=q.status==='invalid'?[q.diagnostic,...Array(16).fill('')]:['','gammaPerM' in q.value?q.value.gammaPerM.re:'','gammaPerM' in q.value?q.value.gammaPerM.im:'',q.value.solvedReflect.re,q.value.solvedReflect.im,q.value.thruResidual,q.value.lineResidual,q.value.reflectResidual,q.value.port2ReflectResidual,...q.value.calibrated.flatMap(r=>r.flatMap(s=>[s.re,s.im]))];
  const extra=measured?[input.solver?.kind==='measured-qr'?input.solver.standardTolerance:'',...(q.status==='ok'&&'errorVector' in q.value?[q.value.standardFitResidual,q.value.determinantResidual,q.value.solveRcond,JSON.stringify(q.value.errorVector),q.value.reflectCrossResidual??'']:['','','','',''])]:[];
  lines.push([...common,...rest,...(subset?['exact-subset',input.thru.freqHz.length,input.line.freqHz.length,input.dut.freqHz.length]:[]),...(selectedBand?[selectedBand.startHz,selectedBand.stopHz]:[]),...(extended?[input.isolationNetwork?.sourceId??'',input.reflectInput??'separate-s1p']:[]),...extra,...(approx?[input.solver?.kind==='approximate-flush'?input.solver.linePhaseDeg:'',...(q.status==='ok'&&'lineTransmission' in q.value?[q.value.lineTransmission.re,q.value.lineTransmission.im,q.value.branchMargin,q.value.eigenSeparation,q.value.standardFitResidual]:['','','','',''])]:[])].map(csvCell).join(','));
 }
 return lines.join('\r\n')+'\r\n';
}
/** Natural line reference is not necessarily the measured system Z0.
 * A caller must supply independently established, constant, real line Z0.
 * No renormalization is performed; this only labels the natural reference. */
export function trlTouchstone(input:TrlSweepInput,rows:readonly TrlSweepRow[],reference:{kind:'independently-established-real-line-reference';ohms:number;provenance:string}):string{
 check(input,rows);
 if(reference.kind!=='independently-established-real-line-reference'||!Number.isFinite(reference.ohms)||reference.ohms<=0||!reference.provenance.trim()||/[\r\n]/.test(reference.provenance))throw Error('Independent real line reference evidence required');
 const n=rows.length,data=new Float64Array(n*8),freqHz=new Float64Array(n),mask=new Uint8Array(n*4).fill(1);
 for(let i=0;i<n;i++){const q=rows[i];if(q.status!=='ok')throw Error('TRL contains invalid points; export diagnostic CSV');
  freqHz[i]=q.frequencyHz;
  for(let j=0;j<4;j++){const v=q.value.calibrated[Math.floor(j/2)][j%2];if(!Number.isFinite(v.re)||!Number.isFinite(v.im))throw Error('Invalid TRL matrix');data[i*8+2*j]=v.re;data[i*8+2*j+1]=v.im;}
 }
 const net:Network={ports:2,waveDef:'power',sourceId:'',z0:[{re:reference.ohms,im:0},{re:reference.ohms,im:0}],freqHz,data,mask};
 return '! TRL natural line reference; no renormalization\n! Reference evidence: '+reference.provenance+'\n! Output plane: '+input.outputPlane+'\n'+(input.measuredGrid==='exact-subset'?'! Measured grid policy: exact-subset; no interpolation or extrapolation\n':'')+(input.band?'! Selected measured band: '+JSON.stringify(input.band)+'\n':'')+writeTouchstone(net);
}

/** CSV only: measured system reference is NOT calibrated natural reference. */
export function multilineDutCsv(input:MultilineDutSweepInput,rows:readonly MultilineDutRow[]):string{
 if(!rows.length||rows.length!==input.dut.freqHz.length||rows.some((q,i)=>q.index!==i||q.frequencyHz!==input.dut.freqHz.at(i)))throw Error('Multiline result grid mismatch');
 const t=input.switchTerms,provenance=JSON.stringify({algorithm:'research-shortest-anchor-wave-v1',qualification:'UNQUALIFIED',reference:'natural-line-reference-uncharacterized',measuredReferenceOhms:input.dut.z0[0].re,lines:input.lines.map(l=>({source:l.network.sourceId,lengthM:l.lengthM})),reflect1:input.reflect1.sourceId,reflect2:input.reflect2.sourceId,dut:input.dut.sourceId,reflectOffsetFromEndsM:input.reflectOffsetM,expectedReflectPhaseRad:input.expectedReflectPhaseRad,outputPlane:input.outputPlane,velocityMin:input.phaseVelocityMin,velocityMax:input.phaseVelocityMax,isolation:input.isolation,switchState:t.kind,forward:t.kind==='measured'?t.forward.sourceId:null,reverse:t.kind==='measured'?t.reverse.sourceId:null});
 const h=['provenance','index','frequency_Hz','status','diagnostic','alpha_Np_m','beta_rad_m','used_lines','used_ratios','diagnostics_json',...labels.flatMap(k=>[k+'_real',k+'_imag'])];
 return [h.map(csvCell).join(','),...rows.map(q=>[provenance,q.index,q.frequencyHz,q.status,...(q.status==='invalid'?[q.diagnostic,...Array(13).fill('')]:['',q.diagnostics.gammaPerM.re,q.diagnostics.gammaPerM.im,q.diagnostics.usedLines,q.diagnostics.usedRatios,JSON.stringify(q.diagnostics),...q.calibrated.flatMap(r=>r.flatMap(v=>[v.re,v.im]))])].map(csvCell).join(','))].join('\r\n')+'\r\n';
}

export interface MultilineRealReference{
 readonly kind:'user-attested-independent-constant-real-line-reference';
 readonly naturalOhms:number;readonly targetOhms:number;readonly evidence:string;
}
/** Conditional research export, not a physical calibration certificate.
 * Unknown/complex/frequency-dependent line references cannot be represented
 * by this contract. Never infer naturalOhms from DUT or measured VNA Z0. */
export function multilineRenormalizedTouchstone(input:MultilineDutSweepInput,rows:readonly MultilineDutRow[],ref:MultilineRealReference):string{
 if(ref.kind!=='user-attested-independent-constant-real-line-reference'||![ref.naturalOhms,ref.targetOhms].every(x=>Number.isFinite(x)&&x>0)||typeof ref.evidence!=='string'||!ref.evidence.trim()||ref.evidence.length>240||/[\r\n\x00-\x1f]/.test(ref.evidence))throw Error('Independent constant real line reference evidence required');
 if(input.dut.ports!==2||!rows.length||rows.length!==input.dut.freqHz.length||rows.some((q,i)=>q.index!==i||q.frequencyHz!==input.dut.freqHz.at(i)))throw Error('Multiline result grid mismatch');
 const freqHz=new Float64Array(rows.length),data=new Float64Array(rows.length*8),mask=new Uint8Array(rows.length*4).fill(1);
 for(let i=0;i<rows.length;i++){const q=rows[i];if(q.status!=='ok')throw Error('Invalid calibration points; use diagnostic CSV');
  freqHz[i]=q.frequencyHz;const s=renormalizeRealScattering(q.calibrated,ref.naturalOhms,ref.targetOhms).value;
  for(let j=0;j<4;j++){const v=s[Math.floor(j/2)][j%2];data[i*8+2*j]=v.re;data[i*8+2*j+1]=v.im;}
 }
 const t=input.switchTerms,provenance={algorithm:'research-shortest-anchor-wave-v1',qualification:'UNQUALIFIED',referenceEvidence:'user attestation, not independently verified by software',naturalOhms:ref.naturalOhms,targetOhms:ref.targetOhms,evidence:ref.evidence.trim(),measuredReferenceOhms:input.dut.z0[0].re,lines:input.lines.map(l=>({source:l.network.sourceId,lengthM:l.lengthM})),reflect1:input.reflect1.sourceId,reflect2:input.reflect2.sourceId,dut:input.dut.sourceId,reflectOffsetFromEndsM:input.reflectOffsetM,expectedReflectPhaseRad:input.expectedReflectPhaseRad,outputPlane:input.outputPlane,velocityMin:input.phaseVelocityMin,velocityMax:input.phaseVelocityMax,isolation:input.isolation,switchState:t.kind,forward:t.kind==='measured'?t.forward.sourceId:null,reverse:t.kind==='measured'?t.reverse.sourceId:null};
 return '! RESEARCH ONLY; physical calibration not qualified\n! '+JSON.stringify(provenance)+'\n'+writeTouchstone({ports:2,waveDef:'power',sourceId:'',z0:[{re:ref.targetOhms,im:0},{re:ref.targetOhms,im:0}],freqHz,data,mask});
}

/** Single-line TRL: explicit independently characterized constant real natural
 * impedance, followed by common-real power-wave renormalization. No inferred Z0. */
export function trlRenormalizedTouchstone(input:TrlSweepInput,rows:readonly TrlSweepRow[],ref:MultilineRealReference):string{
 check(input,rows);
 if(ref.kind!=='user-attested-independent-constant-real-line-reference'||![ref.naturalOhms,ref.targetOhms].every(x=>Number.isFinite(x)&&x>0)||typeof ref.evidence!=='string'||!ref.evidence.trim()||ref.evidence.length>240||/[\r\n\x00-\x1f]/.test(ref.evidence))throw Error('Independent constant real line reference evidence required');
 const freqHz=new Float64Array(rows.length),data=new Float64Array(rows.length*8),mask=new Uint8Array(rows.length*4).fill(1);
 for(let i=0;i<rows.length;i++){const q=rows[i];if(q.status!=='ok')throw Error('Invalid TRL points; use diagnostic CSV');freqHz[i]=q.frequencyHz;
  const s=renormalizeRealScattering(q.value.calibrated,ref.naturalOhms,ref.targetOhms).value;
  for(let j=0;j<4;j++){const v=s[Math.floor(j/2)][j%2];data[i*8+2*j]=v.re;data[i*8+2*j+1]=v.im;}}
 const t=input.switchTerms,provenance={algorithm:input.solver?.kind==='approximate-flush'?'trl-approximate-flush-v1':input.solver?.kind==='measured-qr'?'trl-single-line-measured-qr-v1':'trl-single-line-v1',solver:input.solver??{kind:'strict'},isolationSource:input.isolationNetwork?.sourceId??null,reflectInput:input.reflectInput??'separate-s1p',band:input.band??null,measuredGrid:input.measuredGrid??'exact',qualification:'UNQUALIFIED',referenceEvidence:'user attestation, not independently verified by software',naturalOhms:ref.naturalOhms,targetOhms:ref.targetOhms,evidence:ref.evidence.trim(),measuredReferenceOhms:input.dut.z0[0].re,thru:input.thru.sourceId,line:input.line.sourceId,reflect1:input.reflect1.sourceId,reflect2:input.reflect2.sourceId,dut:input.dut.sourceId,thruLengthM:input.thruLengthM,lineLengthM:input.lineLengthM,reflectPlane:input.reflectPlane,outputPlane:input.outputPlane,expectedReflectPhaseRad:input.expectedReflectPhaseRad,velocityMin:input.phaseVelocityMin,velocityMax:input.phaseVelocityMax,isolation:input.isolation,switchState:t.kind,forward:t.kind==='measured'?t.forward.sourceId:null,reverse:t.kind==='measured'?t.reverse.sourceId:null};
 return '! RESEARCH ONLY; physical calibration not qualified\n! '+JSON.stringify(provenance)+'\n'+writeTouchstone({ports:2,waveDef:'power',sourceId:'',z0:[{re:ref.targetOhms,im:0},{re:ref.targetOhms,im:0}],freqHz,data,mask});
}

/** Compare the corrected DUT at an explicitly attested common reference
 * plane and impedance. Invalid renormalization is recorded, never omitted.
 * Numerical pass is not physical accuracy or uncertainty certification. */
export function trlVerificationCsv(input:TrlSweepInput,rows:readonly TrlSweepRow[],reference:NetworkView,ref:MultilineRealReference,tolerance:number,planeEvidence:string,gridPolicy:'exact'|'exact-overlap'='exact'){
 check(input,rows);
 if(ref.kind!=='user-attested-independent-constant-real-line-reference'||![ref.naturalOhms,ref.targetOhms].every(x=>Number.isFinite(x)&&x>0)||typeof ref.evidence!=='string'||!ref.evidence.trim()||ref.evidence.length>240||/[\r\n\x00-\x1f]/.test(ref.evidence)||typeof planeEvidence!=='string'||!planeEvidence.trim()||planeEvidence.length>240||/[\r\n\x00-\x1f]/.test(planeEvidence))throw Error('Independent line reference and matching physical plane evidence required');
 const t=input.switchTerms,standards=[input.thru,input.line,input.reflect1,input.reflect2,input.dut,...(input.isolationNetwork?[input.isolationNetwork]:[]),...(t.kind==='measured'?[t.forward,t.reverse]:[])];
 if(standards.some(n=>n.sourceId===reference.sourceId))throw Error('Independent verification reference must not reuse calibration sources or DUT');
 const compared:CalibrationComparisonRow[]=rows.map(q=>{if(q.status==='invalid')return q;try{return {index:q.index,frequencyHz:q.frequencyHz,status:'ok',corrected:renormalizeRealScattering(q.value.calibrated,ref.naturalOhms,ref.targetOhms).value};}catch(e){return {index:q.index,frequencyHz:q.frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}});
 const provenance=JSON.stringify({algorithm:'trl-single-line',solver:input.solver??{kind:'strict'},qualification:'UNQUALIFIED',calibrationSources:standards.map(n=>n.sourceId),dut:input.dut.sourceId,reference:reference.sourceId,band:input.band??null,measuredGrid:input.measuredGrid??'exact',outputPlane:input.outputPlane,reflectPlane:input.reflectPlane,thruLengthM:input.thruLengthM,lineLengthM:input.lineLengthM,reflectInput:input.reflectInput??'separate-s1p',expectedReflectPhaseRad:input.expectedReflectPhaseRad,phaseVelocityMin:input.phaseVelocityMin,phaseVelocityMax:input.phaseVelocityMax,isolation:input.isolation,isolationSource:input.isolationNetwork?.sourceId??null,switchState:t.kind,switchSources:t.kind==='measured'?[t.forward.sourceId,t.reverse.sourceId]:null,naturalOhms:ref.naturalOhms,targetOhms:ref.targetOhms,referenceEvidence:ref.evidence,planeEvidence:planeEvidence.trim()});
 return calibrationVerificationCsv(input.dut.sourceId,compared,reference,ref.targetOhms,tolerance,provenance,gridPolicy);
}

/** Research multiline DUT verification: compare only independent sources at a
 * common explicit impedance and physical reference plane. No qualification. */
export function multilineVerificationCsv(input:MultilineDutSweepInput,rows:readonly MultilineDutRow[],reference:NetworkView,ref:MultilineRealReference,tolerance:number,planeEvidence:string,gridPolicy:'exact'|'exact-overlap'='exact'){
 if(input.dut.ports!==2||!rows.length||rows.length!==input.dut.freqHz.length||rows.some((q,i)=>q.index!==i||q.frequencyHz!==input.dut.freqHz.at(i)))throw Error('Multiline result grid mismatch');
 if(ref.kind!=='user-attested-independent-constant-real-line-reference'||![ref.naturalOhms,ref.targetOhms].every(x=>Number.isFinite(x)&&x>0)||typeof ref.evidence!=='string'||!ref.evidence.trim()||ref.evidence.length>240||/[\r\n\x00-\x1f]/.test(ref.evidence)||typeof planeEvidence!=='string'||!planeEvidence.trim()||planeEvidence.length>240||/[\r\n\x00-\x1f]/.test(planeEvidence))throw Error('Independent line reference and matching physical plane evidence required');
 const t=input.switchTerms,standards=[...input.lines.map(l=>l.network),input.reflect1,input.reflect2,input.dut,...(t.kind==='measured'?[t.forward,t.reverse]:[])];if(standards.some(n=>n.sourceId===reference.sourceId))throw Error('Independent verification reference must not reuse calibration sources or DUT');
 const compared:CalibrationComparisonRow[]=rows.map(q=>{if(q.status==='invalid')return q;try{return {index:q.index,frequencyHz:q.frequencyHz,status:'ok',corrected:renormalizeRealScattering(q.calibrated,ref.naturalOhms,ref.targetOhms).value};}catch(e){return {index:q.index,frequencyHz:q.frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}});
 const provenance=JSON.stringify({algorithm:'research-shortest-anchor-wave-v1',qualification:'UNQUALIFIED',calibrationSources:standards.map(n=>n.sourceId),lengthsM:input.lines.map(l=>l.lengthM),dut:input.dut.sourceId,reference:reference.sourceId,outputPlane:input.outputPlane,reflectOffsetM:input.reflectOffsetM,expectedReflectPhaseRad:input.expectedReflectPhaseRad,phaseVelocityMin:input.phaseVelocityMin,phaseVelocityMax:input.phaseVelocityMax,isolation:input.isolation,switchState:t.kind,naturalOhms:ref.naturalOhms,targetOhms:ref.targetOhms,referenceEvidence:ref.evidence,planeEvidence:planeEvidence.trim()});
 return calibrationVerificationCsv(input.dut.sourceId,compared,reference,ref.targetOhms,tolerance,provenance,gridPolicy);
}

/** References are consumed only after all DUT corrections have finished.
 * Preserve rejected rows alongside successful numerical comparisons. */
export function verifyTrlBatch(entries:readonly {input:TrlSweepInput;rows:readonly TrlSweepRow[];reference?:NetworkView|undefined;plane:string}[],line:MultilineRealReference,tolerance:number,grid:'exact'|'exact-overlap',ranges:string){
 if(!entries.length||entries.length>16||entries.reduce((n,e)=>n+e.rows.length,0)>200000)throw Error('批次超出容量');
 if(!Number.isFinite(tolerance)||tolerance<=0||tolerance>0.01)throw Error('請輸入大於 0 且不超過 0.01 的容差');
 const ids=new Set(entries.map(e=>e.input.dut.sourceId));
 if(ids.size!==entries.length)throw Error('批次 DUT 不可重複');
 const devices=entries.map(({input,rows,reference,plane})=>{
  const info={dut:input.dut.sourceId,reference:reference?.sourceId??null,plane:plane.trim(),points:rows.length,
   outputPlane:input.outputPlane,thru:input.thru.sourceId,line:input.line.sourceId,reflects:[input.reflect1.sourceId,input.reflect2.sourceId]};
  try{
   if(!reference)throw Error('缺少參考 S2P');
   if(ids.has(reference.sourceId))throw Error('不可把批次 DUT 當成參考');
   if(entries.some(e=>e.input!==input&&e.reference?.sourceId===reference.sourceId))throw Error('不同 DUT 不可重複使用參考檔');
   const q=trlVerificationCsv(input,rows,reference,line,tolerance,plane,grid);
   return {...info,verdict:q.accepted?'PASS':q.overlapAccepted?'PARTIAL':'FAIL',compared:q.compared,valid:q.valid,failed:q.valid-q.passed,maxError:q.maxError,
    bands:trlBandReview(q.errorRows,ranges,tolerance),samples:q.errorRows,elementStats:q.elementStats,reason:null};
  }catch(e){return {...info,verdict:'REJECTED',compared:null,valid:null,failed:null,maxError:null,bands:[],samples:[],elementStats:[],reason:e instanceof Error?e.message:String(e)};}
 });
 return {version:2,physicalQualification:false,line,tolerance,grid,ranges,devices,accepted:devices.every(d=>d.verdict==='PASS')};
}
