import type {Plot} from './plot';
/** Group delay used to be drawn in seconds. Limits, lines and notes a user placed then are far below anything
 * that makes sense in nanoseconds, so such an axis is recognised by its size and converted when a project opens. */
const SMALL=1e-4,NANO=1e9;
export function delayInNanoseconds(plots:Plot[]):Plot[]{
 return plots.map(p=>{
  if(p.kind!=='xy'||!p.settings)return p;let next:Plot|undefined;
  for(const axis of ['left','right'] as const){
   const on=p.traces.filter(t=>(t.axis??'left')===axis);if(!on.length||!on.every(t=>t.mode==='group-delay'))continue;
   const s=p.settings,insets=[...(p.insets??[]),...(p.inset?[p.inset]:[])],placed=[s[axis].min,s[axis].max,...s.references.filter(r=>r.axis===axis).map(r=>r.value),...insets.flatMap(i=>i[axis]?[i[axis]!.min,i[axis]!.max]:[]),...(axis==='left'?s.notes.flatMap(n=>[n.y,...(n.to?[n.to.y]:[])]):[]),...(axis==='left'?(s.drawn??[]).flatMap(d=>[d.y1,d.y2]):[])].filter((v):v is number=>v!==undefined&&v!==0);
   if(!placed.length||placed.some(v=>Math.abs(v)>=SMALL))continue;
   next??=structuredClone(p);const q=next.settings!;
   for(const k of ['min','max'] as const)if(q[axis][k]!==undefined)q[axis][k]!*=NANO;
   for(const r of q.references)if(r.axis===axis)r.value*=NANO;
   for(const i of [...(next.insets??[]),...(next.inset?[next.inset]:[])])if(i[axis])i[axis]={min:i[axis]!.min*NANO,max:i[axis]!.max*NANO};
   if(axis==='left'){for(const n of q.notes){n.y*=NANO;if(n.to)n.to.y*=NANO}for(const d of q.drawn??[]){d.y1*=NANO;d.y2*=NANO}}
  }
  return next??p;
 });
}
