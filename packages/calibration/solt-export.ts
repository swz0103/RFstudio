import type {Network,NetworkView} from '../model/network';
import type {SoltRow} from './solt-sweep';
import {csvCell} from '../format/csv';
import {exactKnownGrid} from './known-standard-grid';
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

/** Compare an independently characterized physical DUT reference, never
 * used in calibration. Exact grid only. The explicit user tolerance is a
 * comparison criterion, not a traceable measurement uncertainty budget. */
export function soltVerificationCsv(dut:NetworkView,rows:readonly SoltRow[],reference:NetworkView,tolerance:number,provenance:string,gridPolicy:'exact'|'exact-overlap'='exact'){
 check(dut,rows);
 const n=rows.length,z=dut.z0[0]?.re;
 if(!Number.isFinite(tolerance)||tolerance<=0||!dut.sourceId||!reference.sourceId||reference.sourceId===dut.sourceId)throw Error('Distinct reference and explicit positive tolerance required');
 if(reference.ports!==2||reference.waveDef!=='power'||reference.z0.length!==2||!Number.isFinite(z)||z<=0||reference.z0.some(v=>v.re!==z||v.im!==0)||!reference.freqHz.length||reference.freqHz.length>200000||reference.data.length!==8*reference.freqHz.length||reference.mask.length!==4*reference.freqHz.length)throw Error('Verification reference must have the same frequency grid and common real Z0');
 if(!['exact','exact-overlap'].includes(gridPolicy))throw Error('Explicit verification grid policy required');
 const count=reference.freqHz.length;if(gridPolicy==='exact'&&count!==n)throw Error('Verification frequency grid mismatch');
 // Validate both entire grids before computing the exact intersection.
 exactKnownGrid(reference.freqHz,reference.freqHz.length<=50000?reference.freqHz:Float64Array.of(reference.freqHz.at(0)!));exactKnownGrid(dut.freqHz,dut.freqHz);
 const header=['provenance','reference_source','grid_policy','index','frequency_Hz','tolerance','status','diagnostic','max_abs_delta',...labels.flatMap(k=>[k+'_reference_real',k+'_reference_imag',k+'_corrected_real',k+'_corrected_imag',k+'_abs_delta'])],lines=[header.map(csvCell).join(',')];
 let valid=0,passed=0,compared=0,refIndex=0,maxError:number|null=null;
 for(let i=0;i<n;i++){
  const q=rows[i],hz=q.frequencyHz;
  while(refIndex<count&&reference.freqHz.at(refIndex)!<hz)refIndex++;
  const prefix=[provenance,reference.sourceId,gridPolicy,i,hz,tolerance];
  if(refIndex===count||reference.freqHz.at(refIndex)!==hz){if(gridPolicy==='exact')throw Error('Verification frequency grid mismatch');lines.push([...prefix,'uncompared','No exact independent reference frequency','',...Array(20).fill('')].map(csvCell).join(','));continue;}
  compared++;
  if(q.status==='invalid'){lines.push([...prefix,'invalid',q.diagnostic,'',...Array(20).fill('')].map(csvCell).join(','));continue;}
  const values:number[]=[];let peak=0,ok=true;
  for(let j=0;j<4;j++){const re=reference.data.at(refIndex*8+2*j)!,im=reference.data.at(refIndex*8+2*j+1)!,v=q.corrected[Math.floor(j/2)][j%2],delta=Math.hypot(v.re-re,v.im-im);
   if(!reference.mask.at(refIndex*4+j)||![re,im,v.re,v.im,delta].every(Number.isFinite)){ok=false;break;}values.push(re,im,v.re,v.im,delta);peak=Math.max(peak,delta);}
  if(!ok){lines.push([...prefix,'invalid','Invalid reference or corrected sample','',...Array(20).fill('')].map(csvCell).join(','));continue;}
  valid++;if(peak<=tolerance)passed++;maxError=maxError===null?peak:Math.max(maxError,peak);
  lines.push([...prefix,peak<=tolerance?'pass':'fail','',peak,...values].map(csvCell).join(','));
 }
 if(!compared)throw Error('No exact independent reference overlap');
 return {csv:lines.join('\r\n')+'\r\n',valid,passed,compared,maxError,accepted:passed===n,overlapAccepted:passed===compared};
}
