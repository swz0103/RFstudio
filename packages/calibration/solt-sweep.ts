import type {NetworkView} from '../model/network';
import {sampleScattering} from '../rf-core/network-matrix';
import {magnitude,type Complex} from '../rf-core/complex';
import {exactKnownGrid} from './known-standard-grid';
import {solveOnePort} from './one-port';
import {solveKnownThru,correctTwelveTerm,type TwelveTerms} from './twelve-term';
import type {ComplexMatrix} from '../rf-core/matrix';

export type Isolation={kind:'explicit-zero'}|{kind:'measured';network:NetworkView};
export interface SoltSelection{
 readonly knownGrid?:'exact'|'exact-subset';
 /** Measured standards and isolation may cover a superset of the DUT's original knots. */
 readonly measuredGrid?:'exact'|'exact-subset';
 known:readonly NetworkView[];measured:readonly NetworkView[];
 knownThru:NetworkView;measuredThru:NetworkView;isolation:Isolation;dut:NetworkView;
}
/** Separate physical driven reflection observations. Known standards may
 * share a characterized source across ports; measured source IDs may not. */
export interface SeparateSoltSelection{
 /** Explicit opt-in; all batch DUTs still share an exact grid. */
 readonly knownGrid?:'exact'|'exact-subset';
 /** Measured standards and isolation may cover a superset of the DUT's original knots. */
 readonly measuredGrid?:'exact'|'exact-subset';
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
 const subset=s.knownGrid==='exact-subset',measuredSubset=s.measuredGrid==='exact-subset';
 if(s.measuredGrid!==undefined&&!['exact','exact-subset'].includes(s.measuredGrid))throw Error('Invalid measured standard grid policy');
 if(s.knownGrid!==undefined&&!['exact','exact-subset'].includes(s.knownGrid))throw Error('Invalid known standard grid policy');
 const knownNetworks=[...reflectKnown,s.knownThru],measuredNetworks=[...reflectMeasured,s.measuredThru,...s.duts,...(s.isolation.kind==='measured'?[s.isolation.network]:[])];
 const knownIndices=new Map<NetworkView,Int32Array>(),measuredIndices=new Map<NetworkView,Int32Array>();
 const count=dut.freqHz.length,z=dut.z0[0]?.re;
 if(!count||count>50000)throw Error('SOLT 頻點容量須介於 1–50000');
 const ids=[...reflectMeasured,s.measuredThru,...s.duts].map(n=>n.sourceId);
 if(ids.some(id=>!id)||new Set(ids).size!==ids.length)throw Error('SOLT 標準與 DUT 必須為不同來源');
 // An explicitly selected paired Load-Load observation may also supply
 // isolation (Keysight SOLT and scikit-rf SOLT documentation). No automatic
 // reuse; other standards and DUTs are not legitimate isolation sources.
 if(s.isolation.kind==='measured'){const id=s.isolation.network.sourceId,pairedLoad=input.kind==='paired'&&id===input.selection.measured[1].sourceId;if(!id||ids.includes(id)&&!pairedLoad)throw Error('SOLT isolation 必須為獨立的雙端匹配量測來源或明示 paired Load-Load');}
 const validate=(n:NetworkView,ports:number,allowSubset:boolean,indices:Map<NetworkView,Int32Array>)=>{
  const size=n.freqHz.length;
  if(n.ports!==ports||n.waveDef!=='power'||n.z0.length!==ports||!Number.isFinite(z)||z<=0||n.z0.some(v=>v.re!==z||v.im!==0)||(!allowSubset&&size!==count)||n.data.length!==2*ports*ports*size||n.mask.length!==ports*ports*size)throw Error('SOLT 需要相同正實參考阻抗與相容埠數尺寸');
  if(allowSubset){if(!indices.has(n))indices.set(n,exactKnownGrid(n.freqHz,dut.freqHz));return;}
  let previous=-Infinity;for(let i=0;i<count;i++){const hz=n.freqHz.at(i)!;if(!Number.isFinite(hz)||hz<0||hz<=previous||hz!==dut.freqHz.at(i))throw Error('SOLT 頻率網格不一致');previous=hz;}
 };
 for(let i=0;i<knownNetworks.length;i++)validate(knownNetworks[i],separate&&i<reflectKnown.length?1:2,subset,knownIndices);
 for(let i=0;i<measuredNetworks.length;i++){const n=measuredNetworks[i];try{validate(n,separate&&i<reflectMeasured.length?1:2,measuredSubset&&!s.duts.includes(n),measuredIndices);}catch(e){throw Error('實測校正或 DUT 頻率／資料驗證：'+(e as Error).message);}}
 for(let index=0;index<count;index++){
  const frequencyHz=dut.freqHz.at(index)!;
  try{
   const measuredIndex=(n:NetworkView)=>measuredIndices.get(n)?.[index]??index;
   const get=(n:NetworkView)=>sampleScattering(n,measuredIndex(n)).value;
   const known=input.kind==='paired'?input.selection.known.map(n=>sampleScattering(n,knownIndices.get(n)?.[index]??index).value):undefined;
   // Reflect measurements require only the two driven reflection values;
   // unused transmission channels are not required to be valid.
   const reflect=(n:NetworkView,j:number)=>{const offset=measuredIndex(n)*8+j*6,re=n.data.at(offset)!,im=n.data.at(offset+1)!;if(!n.mask.at(offset/2)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('SOLT 反射標準含無效資料');return {re,im};};
   if(known?.some(m=>magnitude(m[0][1])!==0||magnitude(m[1][0])!==0))throw Error('SOLT 已知反射標準必須為獨立雙埠反射');
   const one=(n:NetworkView,k=index)=>{const re=n.data.at(k*2)!,im=n.data.at(k*2+1)!;if(!n.mask.at(k)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('SOLT 反射標準含無效資料');return {re,im};};
   const solve=(j:0|1)=>solveOnePort(input.kind==='separate'?input.selection.known.map(p=>one(p[j],knownIndices.get(p[j])?.[index]??index)):known!.map(m=>m[j][j]),input.kind==='separate'?input.selection.measured.map(p=>one(p[j],measuredIndex(p[j]))):input.selection.measured.map(n=>reflect(n,j)));
   const f=solve(0),r=solve(1);
   // Isolation calibration needs only the two driven transmission observations
   // with both ports matched. Unused reflection channels need not be valid.
   const isolationValue=(n:NetworkView,k:number)=>{const j=measuredIndex(n)*8+2*k,re=n.data.at(j)!,im=n.data.at(j+1)!;if(!n.mask.at(j/2)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('SOLT isolation transmission 無效');return {re,im};};
   const iso=s.isolation.kind==='measured'?{forward:isolationValue(s.isolation.network,2),reverse:isolationValue(s.isolation.network,1)}:{forward:zero,reverse:zero};
   const terms=solveKnownThru(f.terms,r.terms,sampleScattering(s.knownThru,knownIndices.get(s.knownThru)?.[index]??index).value,get(s.measuredThru),iso);
   const rows:SoltRow[]=s.duts.map(d=>{try{const q=correctTwelveTerm(get(d),terms);return {index,frequencyHz,status:'ok',terms:s.duts.length===1?terms:copyTerms(terms),corrected:q.value,relativeResidual:q.relativeResidual};}catch(e){return {index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}});
   yield {index,frequencyHz,rows};
  }catch(e){yield {index,frequencyHz,rows:s.duts.map(()=>({index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)}))};}
 }
}
