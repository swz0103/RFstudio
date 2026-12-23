import type {Network,NetworkView} from '../model/network';
import {fitReflectionKit,prepareReflectionKit,type KitOffset} from './kit-fit';
export interface OffsetBounds {minDelayPs:number;maxDelayPs:number;minLoss:number;maxLoss:number;offsetZ0:number;minZ0?:number;maxZ0?:number}
export const OFFSET_SEARCH_VERSION=2;
type Kind='open'|'short'|'load';
type Fit=ReturnType<typeof fitReflectionKit>;
type CandidateSummary={offset:KitOffset;maxError:number;rmsError:number;accepted:boolean};
export interface OffsetSearchResult {best:Fit;bounds:OffsetBounds & {minZ0:number;maxZ0:number};samplePoints:number;evaluated:number;fixedBaseline:CandidateSummary|null;finalists:CandidateSummary[];acceptedZ0Range:{min:number;max:number}|null;z0Mode:'fixed'|'bounded';scope:string}
/** Explicit bounded trial search, with fixed or bounded Offset Z0.
 * A low residual is not proof of unique delay/parasitic identification.
 * Coarse candidates are ranked on a distributed subset; all finalists are
 * recomputed on the original full grid. No acceptance on subset alone. */
export function searchReflectionOffset(n:NetworkView,kind:Kind,seed:KitOffset,b:OffsetBounds,order:number,min:number,max:number,limit:number):OffsetSearchResult{
 const {minDelayPs:d0,maxDelayPs:d1,minLoss:l0,maxLoss:l1,offsetZ0:z}=b;
 const z0=b.minZ0??z,z1=b.maxZ0??z;
 if(![d0,d1,l0,l1,z,z0,z1,min,max].every(Number.isFinite)||d0<0||d1<d0||l0<0||l1<l0||z<=0||z0<=0||z1<z0||min<0||max<min||n.ports!==1||n.freqHz.length>50000)throw Error('Invalid bounded offset search');
 const selected:number[]=[];let previous=-Infinity;
 if(n.data.length!==2*n.freqHz.length||n.mask.length!==n.freqHz.length)throw Error('Invalid reflection dimensions');
 for(let i=0;i<n.freqHz.length;i++){const f=n.freqHz.at(i)!;if(!Number.isFinite(f)||f<0||f<=previous)throw Error('Invalid grid');previous=f;if(f>0&&f>=min&&f<=max){if(!n.mask.at(i)||!Number.isFinite(n.data.at(2*i))||!Number.isFinite(n.data.at(2*i+1)))throw Error('Invalid sample in selected band');selected.push(i);}}
 if(selected.length<4)throw Error('At least four points required');
 const count=Math.min(129,selected.length),ix=Array.from({length:count},(_,i)=>selected[Math.round(i*(selected.length-1)/(count-1))]);
 const small:Network={ports:1,waveDef:n.waveDef,z0:n.z0.map(v=>({...v})),freqHz:Float64Array.from(ix,i=>n.freqHz.at(i)!),data:Float64Array.from(ix.flatMap(i=>[n.data.at(2*i)!,n.data.at(2*i+1)!])),mask:new Uint8Array(count).fill(1),sourceId:''};
 type Candidate={offset:KitOffset;sampleRms:number;sampleMax:number};
 const sampleFit=prepareReflectionKit(small,kind,order,min,max,limit),fullFit=prepareReflectionKit(n,kind,order,min,max,limit);
 const candidates:Candidate[]=[],seen=new Set<string>();
 const trial=(delayPs:number,lossGohmPerS:number,offsetZ0:number)=>{const offset={delayPs,lossGohmPerS,offsetZ0},key=JSON.stringify(offset);if(seen.has(key))return;seen.add(key);try{const q=sampleFit(offset,false);if(Number.isFinite(q.rmsError))candidates.push({offset,sampleRms:q.rmsError,sampleMax:q.maxError});}catch{/* singular / inadmissible candidates cannot win */}};
 const clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v));
 const seedOffset={delayPs:clamp(seed.delayPs,d0,d1),lossGohmPerS:clamp(seed.lossGohmPerS,l0,l1),offsetZ0:clamp(seed.offsetZ0,z0,z1)};trial(seedOffset.delayPs,seedOffset.lossGohmPerS,seedOffset.offsetZ0);
 const zs=z0===z1?[z0]:Array.from({length:5},(_,i)=>z0+(z1-z0)*i/4);
 for(let i=0;i<=8;i++)for(let j=0;j<=4;j++)for(const zz of zs)trial(d0+(d1-d0)*i/8,l0+(l1-l0)*j/4,zz);
 // Preserve a complete fixed-Z0 search inside the allowed bounds. This
 // protects against losing the previous good branch when expanding dimensions.
 const fixed=z0===z1?undefined:searchReflectionOffset(n,kind,seed,{...b,offsetZ0:seedOffset.offsetZ0,minZ0:seedOffset.offsetZ0,maxZ0:seedOffset.offsetZ0},order,min,max,limit);
 if(fixed)trial(fixed.best.offset.delayPs,fixed.best.offset.lossGohmPerS,fixed.best.offset.offsetZ0);
 const rank=()=>candidates.sort((a,b)=>a.sampleRms-b.sampleRms||a.sampleMax-b.sampleMax);
 for(let pass=0;pass<3;pass++){rank();const best=candidates[0];if(!best)throw Error('No finite offset candidates');const dd=(d1-d0)/8/2**(pass+1),dl=(l1-l0)/4/2**(pass+1);const dz=(z1-z0)/4/2**(pass+1);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const k of (z0===z1?[0]:[-1,0,1]))trial(clamp(best.offset.delayPs+i*dd,d0,d1),clamp(best.offset.lossGohmPerS+j*dl,l0,l1),clamp(best.offset.offsetZ0+k*dz,z0,z1));}
 // Refine a separate minimax branch; the RMS minimum alone may hide peaks.
 for(let pass=0;pass<3&&z0!==z1;pass++){const best=[...candidates].sort((a,b)=>a.sampleMax-b.sampleMax||a.sampleRms-b.sampleRms)[0];if(!best)break;const dd=(d1-d0)/8/2**(pass+1),dl=(l1-l0)/4/2**(pass+1),dz=(z1-z0)/4/2**(pass+1);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)trial(clamp(best.offset.delayPs+i*dd,d0,d1),clamp(best.offset.lossGohmPerS+j*dl,l0,l1),clamp(best.offset.offsetZ0+k*dz,z0,z1));}
 rank();if(!candidates.length)throw Error('No finite offset candidates');
 // Keep distinct delay candidates for an auditable profile. Full-grid winner
 // ranks by maximum error, then RMS; sampled RMS is only a search heuristic.
 const finalists:Candidate[]=[];for(const q of candidates){if(finalists.length>=4)break;if(!finalists.some(v=>v.offset.delayPs===q.offset.delayPs&&v.offset.offsetZ0===q.offset.offsetZ0))finalists.push(q);}
 if(finalists.length===1&&candidates.length>1)finalists.push(candidates[1]);
 const seedCandidate=candidates.find(v=>v.offset.delayPs===seedOffset.delayPs&&v.offset.lossGohmPerS===seedOffset.lossGohmPerS&&v.offset.offsetZ0===seedOffset.offsetZ0);if(seedCandidate&&!finalists.includes(seedCandidate))finalists.push(seedCandidate);
 if(fixed){const peak=[...candidates].sort((a,b)=>a.sampleMax-b.sampleMax||a.sampleRms-b.sampleRms)[0];if(peak&&!finalists.includes(peak))finalists.push(peak);}
 // Include the best candidate at each Z0 boundary, even when its sampled rank is poor.
 for(const boundary of [z0,z1]){const v=candidates.find(q=>q.offset.offsetZ0===boundary);if(v&&!finalists.includes(v))finalists.push(v);}
 let best:Fit|undefined=fixed?.best;const full:{offset:KitOffset;maxError:number;rmsError:number;accepted:boolean}[]=fixed?[{offset:fixed.best.offset,maxError:fixed.best.maxError,rmsError:fixed.best.rmsError,accepted:fixed.best.accepted}]:[];
 for(const a of finalists){if(full.some(q=>q.offset.delayPs===a.offset.delayPs&&q.offset.lossGohmPerS===a.offset.lossGohmPerS&&q.offset.offsetZ0===a.offset.offsetZ0))continue;try{const q=fullFit(a.offset,false);full.push({offset:q.offset,maxError:q.maxError,rmsError:q.rmsError,accepted:q.accepted});if(!best||q.maxError<best.maxError||q.maxError===best.maxError&&q.rmsError<best.rmsError)best=q;}catch{/* full-grid invalid */}}
 if(!best)throw Error('No full-grid offset candidate');
 // All finalists were evaluated on the full grid. Materialize only the winning
 // curve; compact evaluation never changes its full-grid residual or ranking.
 if(!best.rows.length){const winner=fullFit(best.offset);if(winner.maxError!==best.maxError||winner.rmsError!==best.rmsError||winner.accepted!==best.accepted)throw Error('Offset candidate reconstruction inconsistent');best=winner;}
 const accepted=full.filter(q=>q.accepted),acceptedZ0Range=accepted.length?{min:Math.min(...accepted.map(q=>q.offset.offsetZ0)),max:Math.max(...accepted.map(q=>q.offset.offsetZ0))}:null;
 return {best,bounds:{...b,minZ0:z0,maxZ0:z1},samplePoints:count,evaluated:seen.size+(fixed?.evaluated??0),fixedBaseline:fixed?{offset:fixed.best.offset,maxError:fixed.best.maxError,rmsError:fixed.best.rmsError,accepted:fixed.best.accepted}:null,finalists:full,acceptedZ0Range,z0Mode:z0===z1?'fixed':'bounded',scope:'bounded candidate search; accepted range describes tested finalists only, not uncertainty; uniqueness not established'};
}

/** Optional bounded full-grid local minimax refinement. The original search
 * winner is preserved unless the training max error improves (RMS tie-break).
 * No independent holdout is used to select candidates. No claim of uniqueness,
 * global optimality or physical parameter identification. */
export function refineReflectionOffset(n:NetworkView,kind:Kind,seed:KitOffset,b:OffsetBounds,order:number,min:number,max:number,limit:number):OffsetSearchResult&{refinement:{baseline:CandidateSummary;attempted:number;acceptedSteps:number;maxEvaluations:number}}{
 return refineReflectionCandidate(n,kind,searchReflectionOffset(n,kind,seed,b,order,min,max,limit),order,min,max,limit);
}
/** Refine a previously searched candidate without repeating the bounded search. */
export function refineReflectionCandidate(n:NetworkView,kind:Kind,initial:OffsetSearchResult,order:number,min:number,max:number,limit:number,maxTrials=36):OffsetSearchResult&{refinement:{baseline:CandidateSummary;attempted:number;acceptedSteps:number;maxEvaluations:number}}{
 const b=initial.bounds;
 const fit=prepareReflectionKit(n,kind,order,min,max,limit);
 let best=initial.best;const baseline={offset:{...best.offset},maxError:best.maxError,rmsError:best.rmsError,accepted:best.accepted};
 const axes=['delayPs','lossGohmPerS','offsetZ0'] as const;
 const bounds=[[b.minDelayPs,b.maxDelayPs],[b.minLoss,b.maxLoss],[initial.bounds.minZ0,initial.bounds.maxZ0]];
 const steps=bounds.map(([lo,hi],i)=>(hi-lo)/(i===0?32:16));
 const seen=new Set(initial.finalists.map(v=>JSON.stringify(v.offset)));
 const finalists=[...initial.finalists];let attempted=0,acceptedSteps=0;
 // Bounded extra work; adaptive automatic fallback may request more trials.
 if(!Number.isSafeInteger(maxTrials)||maxTrials<1||maxTrials>192)throw Error('Invalid minimax evaluation budget');
 const maxEvaluations=Math.min(maxTrials,Math.floor(1000000/best.points));
 for(let pass=0;pass<Math.ceil(maxTrials/6)&&attempted<maxEvaluations;pass++){
  let improved=false;
  for(let i=0;i<3&&attempted<maxEvaluations;i++){
   if(steps[i]===0)continue;
   const key=axes[i],origin=best.offset[key];
   for(const direction of [-1,1]){
    if(attempted>=maxEvaluations)break;
    const offset={...best.offset,[key]:Math.max(bounds[i][0],Math.min(bounds[i][1],origin+direction*steps[i]))};
    const id=JSON.stringify(offset);if(seen.has(id))continue;seen.add(id);attempted++;
    try{const q=fit(offset,false);
     finalists.push({offset:q.offset,maxError:q.maxError,rmsError:q.rmsError,accepted:q.accepted});
     if(q.maxError<best.maxError||q.maxError===best.maxError&&q.rmsError<best.rmsError){best=q;improved=true;acceptedSteps++;}
    }catch{/* invalid candidate cannot win */}
   }
  }
  if(!improved)for(let i=0;i<3;i++)steps[i]/=2;
 }
 if(!best.rows.length){const q=fit(best.offset);if(q.maxError!==best.maxError||q.rmsError!==best.rmsError||q.accepted!==best.accepted)throw Error('Refinement reconstruction inconsistent');best=q;}
 const accepted=finalists.filter(q=>q.accepted),acceptedZ0Range=accepted.length?{min:Math.min(...accepted.map(q=>q.offset.offsetZ0)),max:Math.max(...accepted.map(q=>q.offset.offsetZ0))}:null;
 return {...initial,best,finalists,acceptedZ0Range,evaluated:initial.evaluated+attempted,scope:initial.scope+'; optional full-grid local minimax refinement, training error only',refinement:{baseline,attempted,acceptedSteps,maxEvaluations}};
}

