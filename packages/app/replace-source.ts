import type {Plot,TraceInput} from '../model/plot';
import type {ParsedView} from '../model/dataset';
import {resolveCurves,validateSelection,validateMarkers} from './resolve-plot';
import {renderPlot} from '../chart/multi';

/** Strict rebinding: no resampling, unit conversion, raw data mutation or partial commits.
 * Existing source stays available for plot history. Unchanged plots retain identity.
 */
export function stageSourceReplacement(plots:readonly Plot[],from:string,to:string,lookup:(id:string)=>ParsedView|undefined){
 if(from===to)throw Error('請選擇不同的來源');
 const old=lookup(from),next=lookup(to);if(!old||!next)throw Error('來源不存在或尚未解析');
 if(!!old.net!==!!next.net)throw Error('來源類型不相容');
 if(old.net&&next.net){const a=old.net,b=next.net;
  if(a.ports!==b.ports||a.waveDef!==b.waveDef||a.z0.length!==b.z0.length||a.z0.some((z,i)=>z.re!==b.z0[i].re||z.im!==b.z0[i].im))throw Error('埠數、波定義或參考阻抗不相容');
  if(a.freqHz.length!==b.freqHz.length)throw Error('頻率網格不一致；本功能不進行插值');
  for(let k=0;k<a.freqHz.length;k++)if(a.freqHz.at(k)!==b.freqHz.at(k))throw Error('頻率網格不一致；本功能不進行插值');
 }
 const checked=new Set<string>();let traceCount=0,plotCount=0,markerCount=0;
 function rebind<T extends TraceInput>(t:T,kind:Plot['kind']):T{
  if(t.sourceId!==from)return t;
  const key=JSON.stringify([kind,t.param,t.mode,t.projectionVersion]);
  if(!checked.has(key)){
   const a=validateSelection(t,old!,kind),b=validateSelection({...t,sourceId:to},next!,kind);
   if(a.kind==='table'&&b.kind==='table'){
    const x=a.table,y=b.table;
    if(x.name!==y.name||x.columns.length!==y.columns.length||x.columns.some((v,i)=>v!==y.columns[i]))throw Error('工作表名稱或欄位不一致');
    if(x.rows.length!==y.rows.length||x.rows.some((r,i)=>r[a.x]!==y.rows[i][b.x]))throw Error('表格 X 座標不一致；本功能不進行插值');
   }
   checked.add(key);
  }
  return {...t,sourceId:to};
 }
 const result=plots.map(p=>{
  const affected=new Set<string>();
  const traces=p.traces.map(t=>{
   const base=rebind(t,p.kind),d=t.derivation;
   const a=d?rebind(d.a,p.kind):undefined,b=d?rebind(d.b,p.kind):undefined;
   if(base===t&&(!d||(a===d.a&&b===d.b)))return t;
   traceCount++;affected.add(t.id);
   return {...base,...(d&&a&&b?{derivation:{...d,a,b}}:{})};
  });
  if(!affected.size)return p;
  const candidate={...p,traces};
  const curves=resolveCurves(candidate,lookup);validateMarkers(candidate,curves);
  // Derived division can insert/remove intermediate zero crossings even on an identical grid.
  // A marker may not silently move to a different X coordinate as its index shifts.
  const markers=p.markers.filter(m=>affected.has(m.traceId));
  if(markers.length){
   const marked=new Set(markers.map(m=>m.traceId));
   const prior=new Map(resolveCurves({...p,traces:p.traces.filter(t=>marked.has(t.id))},lookup).map(c=>[c.id,c]));const after=new Map(curves.map(c=>[c.id,c]));
   for(const m of markers){
    const a=prior.get(m.traceId)?.points[m.index],b=after.get(m.traceId)?.points[m.index];
    if(!a||!b||!Number.isFinite(a.x)||!Number.isFinite(a.y)||(p.kind==='xy'&&a.x!==b.x))throw Error('替換會使標記失效或改變 X 位置；請先移除該標記');
    markerCount++;
   }
  }
  for(const c of curves)if(affected.has(c.id)&&!c.points.some(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)))throw Error('替換後曲線沒有有效資料點');
  renderPlot(candidate,curves);plotCount++;return candidate;
 });
 if(!traceCount)throw Error('目前曲線圖未使用此來源');
 return {plots:result,traceCount,plotCount,markerCount};
}
