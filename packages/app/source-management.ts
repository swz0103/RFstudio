import type {Source} from '../model/source';
import {withSourceAlias} from '../model/source';
import {validateSourceInfo} from '../model/source-policy';
import type {Plot} from '../model/plot';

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
export function removalReason(id:string,plots:readonly Plot[],historyUses:(id:string)=>boolean):string|undefined{
 if(sourceUsage(plots).has(id))return '目前圖表仍使用此來源（含隱藏與衍生曲線）';
 if(historyUses(id))return '復原／重做紀錄仍使用此來源；請先清除圖表歷史';
 return undefined;
}
