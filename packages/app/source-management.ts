import type {Source} from '../model/source';
import {sourceLabel,withSourceAlias} from '../model/source';
import {validateSourceInfo} from '../model/source-policy';
import type {Plot} from '../model/plot';
import type {ParsedView} from '../model/dataset';
import {index} from '../model/network';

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
/** Bounded current dependency list; no raw buffers or resolved curves are copied. */
export function sourceReferences(plots:readonly Plot[],id:string){
 const rows:{plotId:string;plotTitle:string;traceId:string;traceName:string;hidden:boolean;derived:boolean}[]=[];
 let total=0;
 for(const p of plots)for(const t of p.traces){
  if(!traceSources(t).has(id))continue;
  total++;
  if(rows.length<30)rows.push({plotId:p.id,plotTitle:p.title,traceId:t.id,traceName:t.name,hidden:!!t.hidden,derived:!!t.derivation});
 }
 return {total,rows};
}
export function renameSource(s:Source,value:string):Source{
 const alias=value.trim(),next=withSourceAlias(s,alias&&alias!==s.name?alias:undefined);
 validateSourceInfo(next);return next;
}
export function searchSources(sources:readonly Source[],query:string):Source[]{
 const q=query.trim().toLowerCase();return sources.filter(s=>!q||[sourceLabel(s),s.name,s.id].some(v=>v.toLowerCase().includes(q)));
}
export function removalReason(id:string,plots:readonly Plot[],historyUses:(id:string)=>boolean):string|undefined{
 if(sourceUsage(plots).has(id))return '目前圖表仍使用此來源（含隱藏與衍生曲線）';
 if(historyUses(id))return '復原／重做紀錄仍使用此來源；請先清除圖表歷史';
 return undefined;
}
/** Bounded raw numeric preview; never creates a full trace or coerces missing cells to zero. */
export function sourcePreview(data:ParsedView,sheet=0,i=0,j=0){
 if(data.net){const n=data.net;if(![i,j].every(v=>Number.isSafeInteger(v)&&v>=0&&v<n.ports))throw Error('S 參數索引錯誤');const label=n.ports<10?`S${i+1}${j+1}`:`S${i+1},${j+1}`;return {columns:['頻率 (Hz)',`${label} 實部`,`${label} 虛部`],rows:Array.from({length:Math.min(12,n.freqHz.length)},(_,k)=>{const a=index(n,k,i,j);return [n.freqHz.at(k)!,n.mask.at(a/2)!?n.data.at(a)!:null,n.mask.at(a/2)!?n.data.at(a+1)!:null]}),rowCount:n.freqHz.length,columnCount:3,description:`${n.ports} 埠 · ${label} 原始複數預覽`};}
 const t=data.sheets?.[sheet]??data.table;
 return {columns:t.columns.slice(0,12),rows:t.rows.slice(0,12).map(r=>r.slice(0,12)),rowCount:t.rows.length,columnCount:t.columns.length,description:t.name??'數值資料表'};
}
