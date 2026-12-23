import type {NetworkView} from '../model/network';
export const dataKitSlots=['p1-short','p2-short','p1-load','p2-load','p1-open','p2-open','p1-p2-thru'] as const;
export type DataKitSlot=typeof dataKitSlots[number];
export type KnownGridPolicy='exact'|'exact-subset';
type Assignment={slot:DataKitSlot;sourceSha256:string;points:number;minHz:number;maxHz:number};
export interface DataBasedKitManifest{
 readonly format:'RF Studio Data-based Cal Kit';readonly version:1;
 readonly knownGrid:KnownGridPolicy;readonly referencePlane:string;readonly referenceZ0:number;
 readonly commonExactPoints:number;readonly minHz:number;readonly maxHz:number;
 readonly assignments:readonly Assignment[];
 readonly scope:'characterized source assignment only; not physical calibration qualification';
}
const sha=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function object(v:unknown):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid data-based kit object');return v as Record<string,unknown>;}
/** Portable, source-backed assignment. No generated S values, interpolation,
 * fitted coefficients, raw file copies or cached error terms in the manifest. */
export function createDataBasedKit(networks:readonly NetworkView[],knownGrid:KnownGridPolicy,referencePlane:string):DataBasedKitManifest{
 if(networks.length!==7||!['exact','exact-subset'].includes(knownGrid)||typeof referencePlane!=='string'||!referencePlane.trim()||referencePlane.length>240)throw Error('Require seven characterized assignments, explicit grid policy and reference plane note');
 const z=networks[0].z0[0]?.re;
 if(!Number.isFinite(z)||z<=0)throw Error('Invalid Cal Kit reference Z0');
 const validated=new Map<NetworkView,{points:number;minHz:number;maxHz:number}>();
 const assignments=dataKitSlots.map((slot,i)=>{
  const n=networks[i],ports=i===6?2:1,points=n.freqHz.length,cells=ports*ports;
  if(!sha(n.sourceId)||n.ports!==ports||n.waveDef!=='power'||n.z0.length!==ports||n.z0.some(v=>v.re!==z||v.im!==0)||!Number.isSafeInteger(points)||points<1||points>200000||n.data.length!==2*cells*points||n.mask.length!==cells*points)throw Error('Invalid characterized source: '+slot);
  let m=validated.get(n);
  if(!m){
   let last=-Infinity;
   for(let j=0;j<points;j++){const f=n.freqHz.at(j)!;if(!Number.isFinite(f)||f<0||f<=last)throw Error('Invalid characterized frequency grid: '+slot);last=f;}
   for(let j=0;j<points*cells;j++)if(n.mask.at(j)!==1||!Number.isFinite(n.data.at(2*j))||!Number.isFinite(n.data.at(2*j+1)))throw Error('Invalid characterized observation: '+slot);
   m={points,minHz:n.freqHz.at(0)!,maxHz:last};validated.set(n,m);
  }
  return {slot,sourceSha256:n.sourceId,...m};
 });
 for(const indices of [[0,2,4],[1,3,5]])if(new Set(indices.map(i=>networks[i].sourceId)).size!==3)throw Error('Short, Load and Open must use distinct characterized sources on each port');
 const grids=[...validated.keys()].map(n=>n.freqHz),cursor=new Int32Array(grids.length);
 let commonExactPoints=0,minHz=Infinity,maxHz=-Infinity;
 // Walk actual sorted frequencies; never infer a dense common band.
 for(const f of grids[0]){
  let same=true;
  for(let i=1;i<grids.length;i++){const g=grids[i];while(cursor[i]<g.length&&g.at(cursor[i])!<f)cursor[i]++;if(cursor[i]===g.length||g.at(cursor[i])!==f)same=false;}
  if(same){commonExactPoints++;minHz=Math.min(minHz,f);maxHz=f;}
 }
 if(!commonExactPoints)throw Error('Cal Kit sources have no common exact frequency');
 if(knownGrid==='exact'&&grids.some(g=>g.length!==commonExactPoints))throw Error('Exact mode requires identical characterized grids; select exact-subset explicitly');
 return {format:'RF Studio Data-based Cal Kit',version:1,knownGrid,referencePlane:referencePlane.trim(),referenceZ0:z,commonExactPoints,minHz,maxHz,assignments,scope:'characterized source assignment only; not physical calibration qualification'};
}
/** Resolve ALL seven original sources and recompute metadata before returning.
 * A caller may commit the result only after this succeeds. */
export function restoreDataBasedKit(value:unknown,lookup:(sha256:string)=>NetworkView|undefined):{manifest:DataBasedKitManifest;networks:readonly NetworkView[]}{
 const q=object(value);
 if(q.format!=='RF Studio Data-based Cal Kit'||q.version!==1||q.knownGrid!=='exact'&&q.knownGrid!=='exact-subset'||typeof q.referencePlane!=='string'||!Array.isArray(q.assignments)||q.assignments.length!==7)throw Error('Unsupported data-based Cal Kit manifest');
 const networks:NetworkView[]=[];
 const supplied=q.assignments.map((entry,i)=>{
  const a=object(entry);
  if(a.slot!==dataKitSlots[i]||!sha(a.sourceSha256))throw Error('Invalid Cal Kit slot order or source hash');
  const n=lookup(a.sourceSha256);
  if(!n||n.sourceId!==a.sourceSha256)throw Error('Original characterized source required: '+a.sourceSha256);
  networks.push(n);return a;
 });
 const manifest=createDataBasedKit(networks,q.knownGrid,q.referencePlane);
 if(q.referenceZ0!==manifest.referenceZ0||q.commonExactPoints!==manifest.commonExactPoints||q.minHz!==manifest.minHz||q.maxHz!==manifest.maxHz||supplied.some((a,i)=>a.points!==manifest.assignments[i].points||a.minHz!==manifest.assignments[i].minHz||a.maxHz!==manifest.assignments[i].maxHz))throw Error('Saved Cal Kit metadata differs from original sources');
 return {manifest,networks};
}
