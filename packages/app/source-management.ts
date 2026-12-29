import type {Source} from '../model/source';
import {withSourceAlias} from '../model/source';
import {validateSourceInfo} from '../model/source-policy';
import type {Plot} from '../model/plot';
import {applyPlotCommand} from './plot-commands';

/** A trace may reference a source directly and through either derived operand. */
function traceSources(t:Plot['traces'][number]):Set<string>{
 const ids=new Set([t.sourceId]);
 if(t.derivation){ids.add(t.derivation.a.sourceId);ids.add(t.derivation.b.sourceId);}
 return ids;
}
/** Each trace counts once, including a hidden or derived trace that uses either operand. */
export function sourceUsage(plots:readonly Plot[]):Map<string,number>{
 const counts=new Map<string,number>();
 for(const p of plots)for(const t of p.traces)for(const id of traceSources(t))counts.set(id,(counts.get(id)??0)+1);
 return counts;
}
export function renameSource(s:Source,value:string):Source{
 const alias=value.trim(),next=withSourceAlias(s,alias&&alias!==s.name?alias:undefined);
 validateSourceInfo(next);return next;
}
/** The charts without the curves of some files; a chart that showed nothing else goes with them. */
export function withoutSources(plots:readonly Plot[],ids:ReadonlySet<string>):{plots:Plot[];/** Curves taken off. */curves:number;/** Charts taken away. */charts:number}{
 let out=[...plots],curves=0;
 for(const p of plots){const gone=p.traces.filter(t=>[...traceSources(t)].some(id=>ids.has(id))).map(t=>t.id);if(!gone.length)continue;curves+=gone.length;out=applyPlotCommand(out,gone.length===p.traces.length?{type:'remove',id:p.id}:{type:'trace-remove',plotId:p.id,traceId:gone[0],also:gone.slice(1)})}
 return {plots:out,curves,charts:plots.length-out.length};
}
