import type {NetworkView} from '../model/network';
import {sampleScattering} from '../rf-core/network-matrix';
import {magnitude,type Complex} from '../rf-core/complex';
import {solveOnePort} from './one-port';
import {solveKnownThru,correctTwelveTerm,type TwelveTerms} from './twelve-term';
import type {ComplexMatrix} from '../rf-core/matrix';

export type Isolation={kind:'explicit-zero'}|{kind:'measured';network:NetworkView};
export interface SoltSelection{
 known:readonly NetworkView[];measured:readonly NetworkView[];
 knownThru:NetworkView;measuredThru:NetworkView;isolation:Isolation;dut:NetworkView;
}
/** Separate physical driven reflection observations. Known standards may
 * share a characterized source across ports; measured source IDs may not. */
export interface SeparateSoltSelection{
 readonly known:readonly (readonly [NetworkView,NetworkView])[];
 readonly measured:readonly (readonly [NetworkView,NetworkView])[];
 readonly knownThru:NetworkView;readonly measuredThru:NetworkView;
 readonly isolation:Isolation;readonly duts:readonly NetworkView[];
}
type PairedSoltBatchSelection=Omit<SoltSelection,'dut'>&{readonly duts:readonly NetworkView[]};
type SoltBatchInput=
 | {readonly kind:'paired';readonly selection:PairedSoltBatchSelection}
 | {readonly kind:'separate';readonly selection:SeparateSoltSelection};
export type SoltRow={index:number;frequencyHz:number;status:'ok';terms:TwelveTerms;corrected:ComplexMatrix;relativeResidual:number}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
const zero:Complex={re:0,im:0};
function copyTerms(t:TwelveTerms):TwelveTerms{
 const copy=(d:TwelveTerms['forward'])=>({directivity:{...d.directivity},sourceMatch:{...d.sourceMatch},reflectionTracking:{...d.reflectionTracking},loadMatch:{...d.loadMatch},transmissionTracking:{...d.transmissionTracking},isolation:{...d.isolation}});
 return {forward:copy(t.forward),reverse:copy(t.reverse)};
}
/** Exact-grid, same real Z0 power-wave contract for paired reflect standards.
 * A two-port reflect standard is a diagonal known network, not a thru.
 * Measured off-diagonal reflect values are not used except for an explicit
 * isolation measurement. No interpolation or inferred isolation. */
export function* calibrateSolt(s:SoltSelection):Generator<SoltRow>{
 for(const row of calibrateSoltBatch({...s,duts:[s.dut]}))yield row.rows[0];
}
/** Frequency-major batch with independent per-DUT failure isolation. */
export function* calibrateSoltBatch(s:PairedSoltBatchSelection):Generator<{index:number;frequencyHz:number;rows:SoltRow[]}>{
 yield* solveBatch({kind:'paired',selection:s});
}
export function* calibrateSeparateSoltBatch(s:SeparateSoltSelection):Generator<{index:number;frequencyHz:number;rows:SoltRow[]}>{
 yield* solveBatch({kind:'separate',selection:s});
}
function* solveBatch(input:SoltBatchInput):Generator<{index:number;frequencyHz:number;rows:SoltRow[]}>{
 const s=input.selection;
 if(!s.duts.length||s.duts.length>16)throw Error('SOLT batch requires 1–16 DUTs');
 const dut=s.duts[0];
 if(s.known.length!==3||s.measured.length!==3)throw Error('SOLT 需要三組已知及實測雙埠反射標準');
 if(s.isolation.kind!=='explicit-zero'&&s.isolation.kind!=='measured')throw Error('SOLT isolation 必須明示');
 const separate=input.kind==='separate';
 if(input.kind==='separate'&&[...input.selection.known,...input.selection.measured].some(p=>p.length!==2))throw Error('SOLT separate reflect pair requires two S1P sources');
 const reflectKnown=input.kind==='separate'?input.selection.known.flat():input.selection.known;
 const reflectMeasured=input.kind==='separate'?input.selection.measured.flat():input.selection.measured;
 const two=[s.knownThru,s.measuredThru,...s.duts,...(s.isolation.kind==='measured'?[s.isolation.network]:[])];
 const networks=[...reflectKnown,...reflectMeasured,...two];
 const count=dut.freqHz.length,z=dut.z0[0]?.re;
 if(!count||count>50000)throw Error('SOLT 頻點容量須介於 1–50000');
 const ids=[...reflectMeasured,s.measuredThru,...s.duts].map(n=>n.sourceId);
 if(ids.some(id=>!id)||new Set(ids).size!==ids.length)throw Error('SOLT 標準與 DUT 必須為不同來源');
 if(s.isolation.kind==='measured'&&(!s.isolation.network.sourceId||s.duts.some(d=>s.isolation.kind==='measured'&&s.isolation.network.sourceId===d.sourceId)||s.isolation.network.sourceId===s.measuredThru.sourceId))throw Error('SOLT isolation 來源不合法');
 for(const n of networks){
  const ports=separate&&!two.includes(n)?1:2;
  if(n.ports!==ports||n.waveDef!=='power'||n.z0.length!==ports||!Number.isFinite(z)||z<=0||n.z0.some(v=>v.re!==z||v.im!==0)||n.freqHz.length!==count||n.data.length!==2*ports*ports*count||n.mask.length!==ports*ports*count)throw Error('SOLT 需要相同正實參考阻抗與二埠尺寸');
  let previous=-Infinity;for(let i=0;i<count;i++){const hz=n.freqHz.at(i)!;if(!Number.isFinite(hz)||hz<0||hz<=previous||hz!==dut.freqHz.at(i))throw Error('SOLT 頻率網格不一致');previous=hz;}
 }
 for(let index=0;index<count;index++){
  const frequencyHz=dut.freqHz.at(index)!;
  try{
   const get=(n:NetworkView)=>sampleScattering(n,index).value;
   const known=input.kind==='paired'?input.selection.known.map(get):undefined;
   // Reflect measurements require only the two driven reflection values;
   // unused transmission channels are not required to be valid.
   const reflect=(n:NetworkView,j:number)=>{const offset=index*8+j*6,re=n.data.at(offset)!,im=n.data.at(offset+1)!;if(!n.mask.at(offset/2)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('SOLT 反射標準含無效資料');return {re,im};};
   if(known?.some(m=>magnitude(m[0][1])!==0||magnitude(m[1][0])!==0))throw Error('SOLT 已知反射標準必須為獨立雙埠反射');
   const one=(n:NetworkView)=>{const re=n.data.at(index*2)!,im=n.data.at(index*2+1)!;if(!n.mask.at(index)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('SOLT 反射標準含無效資料');return {re,im};};
   const solve=(j:0|1)=>solveOnePort(input.kind==='separate'?input.selection.known.map(p=>one(p[j])):known!.map(m=>m[j][j]),input.kind==='separate'?input.selection.measured.map(p=>one(p[j])):input.selection.measured.map(n=>reflect(n,j)));
   const f=solve(0),r=solve(1);
   const iso=s.isolation.kind==='measured'?get(s.isolation.network):null;
   const terms=solveKnownThru(f.terms,r.terms,get(s.knownThru),get(s.measuredThru),{forward:iso?iso[1][0]:zero,reverse:iso?iso[0][1]:zero});
   const rows:SoltRow[]=s.duts.map(d=>{try{const q=correctTwelveTerm(get(d),terms);return {index,frequencyHz,status:'ok',terms:s.duts.length===1?terms:copyTerms(terms),corrected:q.value,relativeResidual:q.relativeResidual};}catch(e){return {index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}});
   yield {index,frequencyHz,rows};
  }catch(e){yield {index,frequencyHz,rows:s.duts.map(()=>({index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)}))};}
 }
}
