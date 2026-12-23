import type {NetworkView} from '../model/network';
import {exactKnownGrid} from './known-standard-grid';
import {sampleScattering} from '../rf-core/network-matrix';
import {solveOnePort,correctOnePort,type OnePortSolution,type OnePortRow} from './one-port';
type CoefficientRow={readonly index:number;readonly frequencyHz:number;readonly status:'ok';readonly solution:OnePortSolution}|{readonly index:number;readonly frequencyHz:number;readonly status:'invalid';readonly diagnostic:string};
export type SolKnownGrid='exact'|'exact-subset';
export interface SolCoefficients {readonly z0:number;readonly knownIds:readonly string[];readonly measuredIds:readonly string[];readonly rows:readonly CoefficientRow[]}
function checkGrid(reference:NetworkView,n:NetworkView){
 const count=reference.freqHz.length,z=reference.z0[0]?.re;
 if(!count||count>50000||n.ports!==1||n.waveDef!=='power'||n.z0.length!==1||!Number.isFinite(z)||z<=0||n.z0[0].re!==z||n.z0[0].im!==0||n.freqHz.length!==count||n.data.length!==2*count||n.mask.length!==count)throw Error('SOL 參考阻抗或資料尺寸錯誤');
 let prev=-Infinity;for(let i=0;i<count;i++){const hz=n.freqHz.at(i)!;if(!Number.isFinite(hz)||hz<0||hz<=prev||hz!==reference.freqHz.at(i))throw Error('SOL 頻率網格不一致');prev=hz;}
}
function freezeSolution(s:OnePortSolution):OnePortSolution{
 for(const v of Object.values(s.terms))Object.freeze(v);
 Object.freeze(s.terms);return Object.freeze(s);
}
/** Solve standards once; retain exact grid, provenance and invalid solve rows.
 * In-memory opaque result; no project schema or external coefficient import. */
export function solveSolCoefficients(known:readonly NetworkView[],measured:readonly NetworkView[],knownGrid:SolKnownGrid='exact'):SolCoefficients{
 if(known.length!==3||measured.length!==3)throw Error('SOL 需要三組標準');
 const ids=measured.map(n=>n.sourceId);if(ids.some(id=>!id)||new Set(ids).size!==3)throw Error('SOL 實測標準需不同來源');
 const reference=measured[0];for(const n of measured)checkGrid(reference,n);
 if(knownGrid!=='exact'&&knownGrid!=='exact-subset')throw Error('Invalid SOL known grid policy');
 const mapped=new Map<NetworkView,Int32Array>();
 for(const n of known){
  if(knownGrid==='exact'){checkGrid(reference,n);continue;}
  const count=n.freqHz.length;
  if(n.ports!==1||n.waveDef!=='power'||n.z0.length!==1||n.z0[0].re!==reference.z0[0].re||n.z0[0].im!==0||n.data.length!==2*count||n.mask.length!==count)throw Error('SOL 參考阻抗或資料尺寸錯誤');
  mapped.set(n,exactKnownGrid(n.freqHz,reference.freqHz));
 }
 const rows:CoefficientRow[]=[];
 for(let index=0;index<reference.freqHz.length;index++){
  const frequencyHz=reference.freqHz.at(index)!;
  try{const get=(n:NetworkView)=>sampleScattering(n,mapped.get(n)?.[index]??index).value[0][0];rows.push(Object.freeze({index,frequencyHz,status:'ok',solution:freezeSolution(solveOnePort(known.map(get),measured.map(get)))}));}
  catch(e){rows.push(Object.freeze({index,frequencyHz,status:'invalid',diagnostic:(e as Error).message}));}
 }
 return Object.freeze({z0:reference.z0[0].re,knownIds:Object.freeze(known.map(n=>n.sourceId)),measuredIds:Object.freeze(ids),rows:Object.freeze(rows)});
}
/** Apply the same solved error terms to an independent DUT; never extrapolate. */
export function* applySolCoefficients(coeff:SolCoefficients,dut:NetworkView):Generator<OnePortRow>{
 if(!dut.sourceId||(coeff.measuredIds.includes(dut.sourceId)||coeff.knownIds.includes(dut.sourceId)))throw Error('SOL DUT 必須為不同來源');
 const count=coeff.rows.length;
 if(!count||count>50000||dut.ports!==1||dut.waveDef!=='power'||dut.z0.length!==1||dut.z0[0].re!==coeff.z0||dut.z0[0].im!==0||dut.freqHz.length!==count||dut.data.length!==2*count||dut.mask.length!==count)throw Error('SOL 參考阻抗或資料尺寸錯誤');
 for(let i=0;i<count;i++)if(coeff.rows[i].index!==i||coeff.rows[i].frequencyHz!==dut.freqHz.at(i))throw Error('SOL 頻率網格不一致');
 for(const q of coeff.rows){
  if(q.status==='invalid'){yield q;continue;}
  try{yield {index:q.index,frequencyHz:q.frequencyHz,status:'ok',solution:q.solution,corrected:correctOnePort(sampleScattering(dut,q.index).value[0][0],q.solution.terms)};}
  catch(e){yield {index:q.index,frequencyHz:q.frequencyHz,status:'invalid',diagnostic:(e as Error).message};}
 }
}
