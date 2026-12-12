import type {Network,NetworkView} from '../model/network';
import {fitReflectionKit,type KitOffset} from './kit-fit';
export interface OffsetBounds {minDelayPs:number;maxDelayPs:number;minLoss:number;maxLoss:number;offsetZ0:number}
type Kind='open'|'short'|'load';
type Fit=ReturnType<typeof fitReflectionKit>;
/** Explicit bounded trial search, with fixed Offset Z0.
 * A low residual is not proof of unique delay/parasitic identification.
 * Coarse candidates are ranked on a distributed subset; all finalists are
 * recomputed on the original full grid. No acceptance on subset alone. */
export function searchReflectionOffset(n:NetworkView,kind:Kind,seed:KitOffset,b:OffsetBounds,order:number,min:number,max:number,limit:number){
 const {minDelayPs:d0,maxDelayPs:d1,minLoss:l0,maxLoss:l1,offsetZ0:z}=b;
 if(![d0,d1,l0,l1,z,min,max].every(Number.isFinite)||d0<0||d1<d0||l0<0||l1<l0||z<=0||min<0||max<min||n.ports!==1||n.freqHz.length>50000)throw Error('Invalid bounded offset search');
 const selected:number[]=[];let previous=-Infinity;
 if(n.data.length!==2*n.freqHz.length||n.mask.length!==n.freqHz.length)throw Error('Invalid reflection dimensions');
 for(let i=0;i<n.freqHz.length;i++){const f=n.freqHz.at(i)!;if(!Number.isFinite(f)||f<0||f<=previous)throw Error('Invalid grid');previous=f;if(f>0&&f>=min&&f<=max){if(!n.mask.at(i)||!Number.isFinite(n.data.at(2*i))||!Number.isFinite(n.data.at(2*i+1)))throw Error('Invalid sample in selected band');selected.push(i);}}
 if(selected.length<4)throw Error('At least four points required');
 const count=Math.min(129,selected.length),ix=Array.from({length:count},(_,i)=>selected[Math.round(i*(selected.length-1)/(count-1))]);
 const small:Network={ports:1,waveDef:n.waveDef,z0:n.z0.map(v=>({...v})),freqHz:Float64Array.from(ix,i=>n.freqHz.at(i)!),data:Float64Array.from(ix.flatMap(i=>[n.data.at(2*i)!,n.data.at(2*i+1)!])),mask:new Uint8Array(count).fill(1),sourceId:''};
 type Candidate={offset:KitOffset;sampleRms:number;sampleMax:number};
 const candidates:Candidate[]=[],seen=new Set<string>();
 const trial=(delayPs:number,lossGohmPerS:number)=>{const offset={delayPs,lossGohmPerS,offsetZ0:z},key=JSON.stringify(offset);if(seen.has(key))return;seen.add(key);try{const q=fitReflectionKit(small,kind,offset,order,min,max,limit);if(Number.isFinite(q.rmsError))candidates.push({offset,sampleRms:q.rmsError,sampleMax:q.maxError});}catch{/* singular / inadmissible candidates cannot win */}};
 const clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v));
 const seedOffset={delayPs:clamp(seed.delayPs,d0,d1),lossGohmPerS:clamp(seed.lossGohmPerS,l0,l1),offsetZ0:z};trial(seedOffset.delayPs,seedOffset.lossGohmPerS);
 for(let i=0;i<=8;i++)for(let j=0;j<=4;j++)trial(d0+(d1-d0)*i/8,l0+(l1-l0)*j/4);
 const rank=()=>candidates.sort((a,b)=>a.sampleRms-b.sampleRms||a.sampleMax-b.sampleMax);
 for(let pass=0;pass<3;pass++){rank();const best=candidates[0];if(!best)throw Error('No finite offset candidates');const dd=(d1-d0)/8/2**(pass+1),dl=(l1-l0)/4/2**(pass+1);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)trial(clamp(best.offset.delayPs+i*dd,d0,d1),clamp(best.offset.lossGohmPerS+j*dl,l0,l1));}
 rank();if(!candidates.length)throw Error('No finite offset candidates');
 // Keep distinct delay candidates for an auditable profile. Full-grid winner
 // ranks by maximum error, then RMS; sampled RMS is only a search heuristic.
 const finalists:Candidate[]=[];for(const q of candidates){if(finalists.length>=4)break;if(!finalists.some(v=>v.offset.delayPs===q.offset.delayPs))finalists.push(q);}
 if(finalists.length===1&&candidates.length>1)finalists.push(candidates[1]);
 const seedCandidate=candidates.find(v=>v.offset.delayPs===seedOffset.delayPs&&v.offset.lossGohmPerS===seedOffset.lossGohmPerS);if(seedCandidate&&!finalists.includes(seedCandidate))finalists.push(seedCandidate);
 let best:Fit|undefined;const full:{offset:KitOffset;maxError:number;rmsError:number;accepted:boolean}[]=[];
 for(const a of finalists){try{const q=fitReflectionKit(n,kind,a.offset,order,min,max,limit);full.push({offset:q.offset,maxError:q.maxError,rmsError:q.rmsError,accepted:q.accepted});if(!best||q.maxError<best.maxError||q.maxError===best.maxError&&q.rmsError<best.rmsError)best=q;}catch{/* full-grid invalid */}}
 if(!best)throw Error('No full-grid offset candidate');
 return {best,bounds:{...b},samplePoints:count,evaluated:seen.size,finalists:full,scope:'bounded candidate search; fixed Z0; uniqueness not established'};
}
