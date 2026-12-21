import type {NetworkView} from '../model/network';
import type {ComplexMatrix} from '../rf-core/matrix';
import {csvCell} from '../format/csv';
import {exactKnownGrid} from '../calibration/known-standard-grid';
const labels=['S11','S12','S21','S22'];
export type CalibrationComparisonRow={index:number;frequencyHz:number;status:'ok';corrected:ComplexMatrix}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
/** Compare an independently characterized physical DUT reference, never
 * used in calibration. Exact grid only. The explicit user tolerance is a
 * comparison criterion, not a traceable measurement uncertainty budget. */
export function calibrationVerificationCsv(dutSource:string,rows:readonly CalibrationComparisonRow[],reference:NetworkView,z:number,tolerance:number,provenance:string,gridPolicy:'exact'|'exact-overlap'='exact'){
 const n=rows.length;if(!n||n>50000)throw Error('Invalid comparison row count');
 let previous=-Infinity,previousIndex=-1;for(const q of rows){if(!Number.isInteger(q.index)||q.index<=previousIndex||!Number.isFinite(q.frequencyHz)||q.frequencyHz<0||q.frequencyHz<=previous)throw Error('Verification frequency grid mismatch');previous=q.frequencyHz;previousIndex=q.index;}
 if(!Number.isFinite(tolerance)||tolerance<=0||!dutSource||!reference.sourceId||reference.sourceId===dutSource)throw Error('Distinct reference and explicit positive tolerance required');
 if(reference.ports!==2||reference.waveDef!=='power'||reference.z0.length!==2||!Number.isFinite(z)||z<=0||reference.z0.some(v=>v.re!==z||v.im!==0)||!reference.freqHz.length||reference.freqHz.length>200000||reference.data.length!==8*reference.freqHz.length||reference.mask.length!==4*reference.freqHz.length)throw Error('Verification reference must have the same frequency grid and common real Z0');
 if(!['exact','exact-overlap'].includes(gridPolicy))throw Error('Explicit verification grid policy required');
 const count=reference.freqHz.length;if(gridPolicy==='exact'&&count!==n)throw Error('Verification frequency grid mismatch');
 // Validate both entire grids before computing the exact intersection.
 exactKnownGrid(reference.freqHz,Float64Array.of(reference.freqHz.at(0)!));
 const header=['provenance','reference_source','grid_policy','index','frequency_Hz','tolerance','status','diagnostic','max_abs_delta',...labels.flatMap(k=>[k+'_reference_real',k+'_reference_imag',k+'_corrected_real',k+'_corrected_imag',k+'_abs_delta'])],lines=[header.map(csvCell).join(',')];
 let valid=0,passed=0,compared=0,refIndex=0,maxError:number|null=null;
 const errorRows:{hz:number;errors:number[]|null;reason?:string;values?:number[]}[]=[],stats=labels.map(label=>({label,count:0,max:0,rms:0}));

 for(let i=0;i<n;i++){
  const q=rows[i],hz=q.frequencyHz;const errorRow:{hz:number;errors:number[]|null;reason?:string;values?:number[]}={hz,errors:null};errorRows.push(errorRow);
  while(refIndex<count&&reference.freqHz.at(refIndex)!<hz)refIndex++;
  const prefix=[provenance,reference.sourceId,gridPolicy,q.index,hz,tolerance];
  if(refIndex===count||reference.freqHz.at(refIndex)!==hz){if(gridPolicy==='exact')throw Error('Verification frequency grid mismatch');errorRow.reason='No exact independent reference frequency';lines.push([...prefix,'uncompared','No exact independent reference frequency','',...Array(20).fill('')].map(csvCell).join(','));continue;}
  compared++;
  if(q.status==='invalid'){errorRow.reason=q.diagnostic;lines.push([...prefix,'invalid',q.diagnostic,'',...Array(20).fill('')].map(csvCell).join(','));continue;}
  const values:number[]=[];let peak=0,ok=true;
  for(let j=0;j<4;j++){const re=reference.data.at(refIndex*8+2*j)!,im=reference.data.at(refIndex*8+2*j+1)!,v=q.corrected[Math.floor(j/2)][j%2],delta=Math.hypot(v.re-re,v.im-im);
   if(!reference.mask.at(refIndex*4+j)||![re,im,v.re,v.im,delta].every(Number.isFinite)){ok=false;break;}values.push(re,im,v.re,v.im,delta);peak=Math.max(peak,delta);}
  if(!ok){errorRow.reason='Invalid reference or corrected sample';lines.push([...prefix,'invalid','Invalid reference or corrected sample','',...Array(20).fill('')].map(csvCell).join(','));continue;}
  errorRow.values=values;errorRow.errors=labels.map((_,j)=>values[j*5+4]);errorRow.errors.forEach((v,j)=>{const a=stats[j];a.count++;a.max=Math.max(a.max,v);a.rms=Math.hypot(a.rms*Math.sqrt((a.count-1)/a.count),v/Math.sqrt(a.count));});
  valid++;if(peak<=tolerance)passed++;maxError=maxError===null?peak:Math.max(maxError,peak);
  lines.push([...prefix,peak<=tolerance?'pass':'fail','',peak,...values].map(csvCell).join(','));
 }
 if(!compared)throw Error('No exact independent reference overlap');
 return {csv:lines.join('\r\n')+'\r\n',valid,passed,compared,maxError,errorRows,elementStats:stats.map(a=>({...a,max:a.count?a.max:null,rms:a.count?a.rms:null})),accepted:passed===n,overlapAccepted:passed===compared};
}
