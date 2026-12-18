import type {Network,NetworkView} from '../model/network';
import type {SoltRow} from './solt-sweep';
import {csvCell} from '../format/csv';
import {calibrationVerificationCsv} from '../project/calibration-verification';
import {writeTouchstone} from '../project/touchstone-writer';
const labels=['S11','S12','S21','S22'];
function check(dut:NetworkView,rows:readonly SoltRow[]){
 if(dut.ports!==2||!rows.length||rows.length!==dut.freqHz.length||dut.data.length!==8*rows.length||dut.mask.length!==4*rows.length)throw Error('SOLT 結果尺寸不一致');
 for(let i=0;i<rows.length;i++)if(rows[i].index!==i||rows[i].frequencyHz!==dut.freqHz.at(i))throw Error('SOLT 結果頻率網格不一致');
}
export function correctedSoltNetwork(dut:NetworkView,rows:readonly SoltRow[]):Network{
 check(dut,rows);const n=rows.length,data=new Float64Array(n*8),freqHz=new Float64Array(n),mask=new Uint8Array(n*4).fill(1);
 for(let i=0;i<n;i++){const q=rows[i];if(q.status!=='ok')throw Error('SOLT 含無效頻點；請匯出診斷 CSV');freqHz[i]=q.frequencyHz;
  for(let j=0;j<4;j++){const v=q.corrected[Math.floor(j/2)][j%2];if(!Number.isFinite(v.re)||!Number.isFinite(v.im))throw Error('SOLT 含無效頻點');data[i*8+2*j]=v.re;data[i*8+2*j+1]=v.im;}
 }
 return {ports:2,waveDef:'power',sourceId:'',z0:dut.z0.map(v=>({...v})),freqHz,data,mask};
}
export function soltComparisonCsv(dut:NetworkView,rows:readonly SoltRow[]):string{
 check(dut,rows);const header=['frequency_Hz','correction_valid',...labels.flatMap(k=>[k+'_raw_real',k+'_raw_imag',k+'_cal_real',k+'_cal_imag',k+'_raw_magnitude',k+'_cal_magnitude'])],lines=[header.map(csvCell).join(',')];
 for(let i=0;i<rows.length;i++){const q=rows[i],fields:(string|number)[]=[q.frequencyHz,q.status==='ok'?1:0];
  for(let j=0;j<4;j++){const re=dut.data.at(i*8+2*j)!,im=dut.data.at(i*8+2*j+1)!,valid=!!dut.mask.at(i*4+j)&&Number.isFinite(re)&&Number.isFinite(im),v=q.status==='ok'?q.corrected[Math.floor(j/2)][j%2]:undefined;
   fields.push(valid?re:'',valid?im:'',v?.re??'',v?.im??'',valid?Math.hypot(re,im):'',v?Math.hypot(v.re,v.im):'');
  }lines.push(fields.map(csvCell).join(','));
 }return lines.join('\r\n')+'\r\n';
}
const terms=['directivity','sourceMatch','reflectionTracking','loadMatch','transmissionTracking','isolation'] as const;
export function soltDiagnosticCsv(dut:NetworkView,rows:readonly SoltRow[],provenance:string):string{
 check(dut,rows);const names=['forward','reverse'] as const;
 const header=['provenance','index','frequency_Hz','z0_ohm','status','diagnostic','relative_residual',...names.flatMap(d=>terms.flatMap(t=>[d+'_'+t+'_real',d+'_'+t+'_imag']))],lines=[header.map(csvCell).join(',')];
 for(const q of rows){const common=[provenance,q.index,q.frequencyHz,dut.z0[0].re,q.status];const rest=q.status==='invalid'?[q.diagnostic,'',...Array(24).fill('')]:['',q.relativeResidual,...names.flatMap(d=>terms.flatMap(t=>[q.terms[d][t].re,q.terms[d][t].im]))];lines.push([...common,...rest].map(csvCell).join(','));}
 return lines.join('\r\n')+'\r\n';
}
export function soltTouchstone(dut:NetworkView,rows:readonly SoltRow[],provenance:string):string{
 if(/[\r\n]/.test(provenance))throw Error('SOLT 來源說明不可含換行');
 return '! SOLT provenance: '+provenance+'\n'+writeTouchstone(correctedSoltNetwork(dut,rows));
}

export function soltVerificationCsv(dut:NetworkView,rows:readonly SoltRow[],reference:NetworkView,tolerance:number,provenance:string,gridPolicy:'exact'|'exact-overlap'='exact'){
 check(dut,rows);
 const z=dut.z0[0]?.re;if(dut.waveDef!=='power'||dut.z0.length!==2||dut.z0.some(v=>v.re!==z||v.im!==0))throw Error('Verification requires common real Z0');
 return calibrationVerificationCsv(dut.sourceId,rows,reference,z,tolerance,provenance,gridPolicy);
}

export type BatchVerificationEntry={dut:NetworkView;rows:readonly SoltRow[];reference:NetworkView;provenance:string};
/** Compare all DUTs against explicit references distinct from every measured
 * DUT and calibration source. Reuse of an independent reference across repeats
 * is permitted, but evidence is caller-attested and not a qualification claim. */
export function verifySoltBatch(entries:readonly BatchVerificationEntry[],calibrationSources:readonly string[],tolerance:number,gridPolicy:'exact'|'exact-overlap',evidence:string){
 if(entries.length<2||entries.length>16||new Set(entries.map(x=>x.dut.sourceId)).size!==entries.length||entries.reduce((n,e)=>n+e.rows.length,0)>200000)throw Error('Invalid SOLT verification batch');
 if(!Number.isFinite(tolerance)||tolerance<=0||!['exact','exact-overlap'].includes(gridPolicy)||typeof evidence!=='string'||!evidence.trim()||evidence.length>500||/[\x00-\x1f]/.test(evidence))throw Error('Explicit tolerance, comparison policy and reference evidence required');
 const excluded=new Set([...calibrationSources,...entries.map(x=>x.dut.sourceId)]);
 if(entries.some(x=>!x.reference.sourceId||excluded.has(x.reference.sourceId)))throw Error('Reference must be distinct from all measured DUTs and calibration sources');
 const results=entries.map(e=>{
  try{const provenance=JSON.stringify({calibration:e.provenance,referenceEvidence:evidence.trim(),scope:'numerical comparison; physical qualification not established'}),q=soltVerificationCsv(e.dut,e.rows,e.reference,tolerance,provenance,gridPolicy);
   return {dut:e.dut.sourceId,reference:e.reference.sourceId,total:e.rows.length,verdict:q.accepted?'PASS':q.overlapAccepted?'PARTIAL':'FAIL',comparison:q,diagnostic:null};
  }catch(err){return {dut:e.dut.sourceId,reference:e.reference.sourceId,total:e.rows.length,verdict:'ERROR',comparison:null,diagnostic:String(err)};}
 });
 const columns=['dut_source','reference_source','reference_evidence','grid_policy','tolerance','total','compared','valid','passed','max_abs_delta','verdict','diagnostic',...labels.flatMap(x=>[x+'_max',x+'_rms'])];
 const csv=[columns,...results.map(r=>[r.dut,r.reference,evidence.trim(),gridPolicy,tolerance,r.total,r.comparison?.compared??'',r.comparison?.valid??'',r.comparison?.passed??'',r.comparison?.maxError??'',r.verdict,r.diagnostic??'',...labels.flatMap((_,j)=>[r.comparison?.elementStats[j].max??'',r.comparison?.elementStats[j].rms??''])])].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
 return {results,accepted:results.every(r=>r.verdict==='PASS'),passed:results.filter(r=>r.verdict==='PASS').length,csv};
}
