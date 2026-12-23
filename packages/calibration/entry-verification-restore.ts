import type {NetworkView} from '../model/network';
import {evaluateKitModel,pnaEntryFields,type KitKind} from './kit-fit';

/** Treat a native report as untrusted. Reconstruct the model using the
 * documented browser evaluator and exact selected source/entered settings.
 * No optimizer, interpolation, or trust in a reported PASS flag. */
export function restoreEnteredKit(n:NetworkView,raw:unknown,job:unknown){
 const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid entry report object');return v as Record<string,unknown>;};
 const finite=(v:unknown):number=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error('Nonfinite entry report value');return v;};
 const q=object(raw),j=object(job),src=object(j.source),kind=j.kind as KitKind,profile=j.instrument_profile;
 if(!['open','short','load','thru'].includes(kind)||q.kind!==kind||q.engine!=='entered-values-evaluation:no-optimizer'||q.nfev!==0||q.physical_qualification!==false||q.firmware_compatibility!=='NOT_VERIFIED'||q.source_sha256!==n.sourceId||src.sha256!==n.sourceId||q.instrument_profile!==profile)throw Error('Entry report source, engine or profile mismatch');
 for(const k of ['characterization_evidence','reference_plane_evidence','instrument_profile_evidence','entry_evidence'])if(typeof j[k]!=='string'||!String(j[k]).trim()||j[k]!==q[k])throw Error('Entry report evidence mismatch');
 const band=j.band_hz,actualBand=q.band_hz;
 if(!Array.isArray(band)||band.length!==2||!Array.isArray(actualBand)||actualBand.length!==2||actualBand.some((v,i)=>v!==band[i])||q.maxAllowedError!==j.max_abs_s_error)throw Error('Entry report band or tolerance mismatch');
 const min=finite(band[0]),max=finite(band[1]),limit=finite(j.max_abs_s_error);
 const fixed=kind==='load'&&profile==='keysight-pxie-ideal-fixed-load';
 if(kind==='load'?!fixed&&profile!=='keysight-pxie-complex-arbitrary-impedance':profile!=='keysight-pxie-coefficients')throw Error('Invalid entry profile');
 const entries=object(j.entries);
 const names=['Offset Delay','Offset Loss','Offset Z0',...(kind==='open'?['C0','C1','C2','C3']:kind==='short'?['L0','L1','L2','L3']:kind==='load'&&!fixed?['loadRealOhm','loadImagOhm']:[])];
 if(Object.keys(entries).length!==names.length||names.some(k=>!Object.prototype.hasOwnProperty.call(entries,k)))throw Error('Entry field mismatch');
 const o={delayPs:finite(entries['Offset Delay']),lossGohmPerS:finite(entries['Offset Loss']),offsetZ0:finite(entries['Offset Z0'])};
 const scales:Record<string,number>={C0:1e-15,C1:1e-27,C2:1e-36,C3:1e-45,L0:1e-12,L1:1e-24,L2:1e-33,L3:1e-42,loadRealOhm:1,loadImagOhm:1,'Offset Delay':1e-12,'Offset Loss':1e9,'Offset Z0':1};
 const z=n.z0[0]?.re;
 if(fixed&&(o.delayPs!==0||o.lossGohmPerS!==0||o.offsetZ0!==z))throw Error('Ideal Fixed Load offset mismatch');
 const params=fixed?{loadRealOhm:z,loadImagOhm:0}:Object.fromEntries(names.slice(3).map(k=>[k,finite(entries[k])*scales[k]]));
 const result=evaluateKitModel(n,kind,o,params,min,max,limit);
 if(result.points<8||q.points!==result.points||q.referenceZ0!==result.referenceZ0)throw Error('Entry report grid/reference mismatch');
 const fields=q.entries;
 if(!Array.isArray(fields)||fields.length!==names.length)throw Error('Entry report field count mismatch');
 const seen=new Set<string>();
 for(const rawField of fields){const field=object(rawField),key=String(field.parameter);if(!names.includes(key)||seen.has(key)||field.entry_value!==entries[key]||field.display_multiplier_to_si!==scales[key]||field.si_value!==finite(entries[key])*scales[key])throw Error('Entry report field value mismatch');seen.add(key);}
 const expectedIndices:number[]=[];for(let i=0;i<n.freqHz.length;i++){const f=n.freqHz.at(i)!;if(f>0&&f>=min&&f<=max)expectedIndices.push(i);}
 const rows=q.rows,frequencies=q.frequency_Hz,indices=q.original_indices;
 if(!Array.isArray(rows)||!Array.isArray(frequencies)||!Array.isArray(indices)||[rows,frequencies,indices].some(v=>v.length!==result.points))throw Error('Entry report array size mismatch');
 const p=n.ports,elementMax=Array(p*p).fill(0) as number[];
 let passed=0,maxDelta=0;
 const close=(a:number,b:number,tol=1e-8)=>Math.abs(a-b)<=tol+1e-10*Math.abs(b);
 for(let k=0;k<result.points;k++){
  const r=result.rows[k],s=object(rows[k]);
  if(s.original_index!==expectedIndices[k]||indices[k]!==expectedIndices[k]||s.frequency_Hz!==r.frequencyHz||frequencies[k]!==r.frequencyHz)throw Error('Entry report original index mismatch');
  const matrix=(v:unknown,i:number,j:number):number[]=>{if(!Array.isArray(v)||v.length!==p||!Array.isArray(v[i])||v[i].length!==p||!Array.isArray(v[i][j])||v[i][j].length!==2)throw Error('Entry report RI matrix mismatch');return v[i][j].map(finite);};
  const err=s.element_abs_error;
  if(!Array.isArray(err)||err.length!==p||err.some(v=>!Array.isArray(v)||v.length!==p))throw Error('Entry report error matrix mismatch');
  let peak=0,nativePeak=0;
  for(let i=0;i<p;i++)for(let j=0;j<p;j++){
   const pos=i*p+j,a=r.observed[pos],b=r.modeled[pos],x=matrix(s.measured_ri,i,j),y=matrix(s.modeled_ri,i,j);
   if(Math.hypot(a.re-x[0],a.im-x[1])>1e-12+1e-10*Math.hypot(a.re,a.im))throw Error('Entry report observed RI mismatch');
   const delta=Math.hypot(b.re-y[0],b.im-y[1]);if(delta>1e-10+1e-8*Math.hypot(b.re,b.im))throw Error('Entry report model reconstruction mismatch');
   maxDelta=Math.max(maxDelta,delta);
   const e=Math.hypot(a.re-b.re,a.im-b.im),nativeError=Math.hypot(x[0]-y[0],x[1]-y[1]);
   if(!close(finite(err[i][j]),nativeError,1e-12))throw Error('Entry report residual mismatch');
   peak=Math.max(peak,e);nativePeak=Math.max(nativePeak,nativeError);elementMax[pos]=Math.max(elementMax[pos],e);
  }
  if(!close(finite(s.max_abs_error),nativePeak,1e-12)||s.status!==(nativePeak<=limit?'pass':'fail'))throw Error('Entry report row status mismatch');
  if(peak<=limit&&s.status==='pass')passed++;
 }
 const nativePassed=rows.filter(v=>object(v).status==='pass').length;
 if(q.passed_points!==nativePassed||q.accepted!==(nativePassed===result.points)||!close(finite(q.maxError),result.maxError)||!close(finite(q.rmsError),result.rmsError))throw Error('Entry report summary mismatch');
 const nativeMax=q.element_max_abs_error;
 if(!Array.isArray(nativeMax)||nativeMax.length!==p||nativeMax.some((v,i)=>!Array.isArray(v)||v.length!==p||v.some((x,j)=>!close(finite(x),elementMax[i*p+j]))))throw Error('Entry report element summary mismatch');
 return {report:{...result,accepted:passed===result.points&&q.accepted===true},passed,maxModelDelta:maxDelta,fields:pnaEntryFields(result).filter(v=>names.includes(v.field)),scope:'Independent browser reconstruction of entered values; not actual instrument readback or physical qualification'};
}
