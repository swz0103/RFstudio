import {columnTitle,type ParsedView} from '../model/dataset';
import type {Plot, Curve, TraceInput} from '../chart/multi';
import {complexTrace} from '../chart/multi';
import {validatePointCount} from '../chart/curve-render';
import {doubts,type CurveDoubt,type NetworkView} from '../model/network';
import type {Point} from '../model/point';
import type {ProjectionCache} from './projection-cache';
import {networkTrace} from '../analysis/network-projection';
import {histogram,mapGrid} from '../chart/extras';
import {curveMath,phaseCurveMath} from '../analysis/curve-operations';
import {validateProjectionVersion,projectionPolicy,rfModes,rfModeLabels,rfModeScale,isRestrictedRfMode,isTwoPortMetricMode,type RfMode} from '../model/projection-version';
function numericIndex(s:string):number{if(!/^(0|[1-9]\d*)$/.test(s)||!Number.isSafeInteger(Number(s)))throw Error('資料索引格式錯誤');return Number(s)}
export function tableChoice(mode:string):{sheet:number;x:number}{const a=mode.split(':');if(a[0]!=='table'||!(a.length===2||a.length===3))throw Error('表格設定錯誤');return a.length===2?{sheet:0,x:numericIndex(a[1])}:{sheet:numericIndex(a[1]),x:numericIndex(a[2])}}
export function validateSelection(input:TraceInput,data:ParsedView,kind:Plot['kind']){
 const version=validateProjectionVersion(input.projectionVersion,input.mode);
 if(data.net){const parts=input.param.split(',');if(parts.length!==2)throw Error('S 參數設定錯誤');const [i,j]=parts.map(numericIndex);if(i>=data.net.ports||j>=data.net.ports||!rfModes.includes(input.mode as RfMode))throw Error('S 參數設定錯誤');if(input.mode==='vswr'&&i!==j)throw Error('駐波比只適用於反射，例如 S11');if(isTwoPortMetricMode(input.mode)&&(data.net.ports!==2||input.param!=='0,0'))throw Error('RF 分析需要完整二埠資料與固定索引');if(isRestrictedRfMode(input.mode)&&kind!=='xy')throw Error('進階 RF 分析僅支援直角座標圖');return {kind:'network' as const,net:data.net,i,j,mode:input.mode as RfMode,policy:projectionPolicy(version)};}
 if(version!==undefined)throw Error('表格不支援 RF 數值投影');if(kind!=='xy')throw Error('史密斯圖及極座標圖需使用複數 SnP 資料');const y=numericIndex(input.param),{sheet,x}=tableChoice(input.mode),table=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!table||x>=table.columns.length||y>=table.columns.length)throw Error('資料欄位錯誤');return {kind:'table' as const,table,x,y};
}
/** Numbers behind error bars, histograms and colour maps, read from the same sheet as the curve. */
function traceExtra(t:Plot['traces'][number],lookup:(sourceId:string)=>ParsedView|undefined):{points?:{points:Point[];xLabel:string;yLabel:string};curve:Pick<Curve,'err'|'errorShow'|'errLook'|'binWidth'|'map'>}{
 if(!t.error&&t.bins===undefined&&!t.map)return {curve:{}};
 const table=()=>{const data=lookup(t.sourceId);if(!data)throw Error('曲線來源不存在');const s=validateSelection(t,data,'xy');if(s.kind!=='table')throw Error('這個功能需要資料表');return s};
 const col=(v:number|undefined,n:number)=>{if(v===undefined||v>=n)throw Error('資料欄位錯誤');return v};
 if(t.bins!==undefined){const {table:d,y}=table(),h=histogram(d.rows.map(r=>r[y]),t.bins);return {points:{points:h.points,xLabel:columnTitle(d,y),yLabel:'次數'},curve:{binWidth:h.width}}}
 if(t.map){const {table:d,x,y}=table(),{z:third,...look}=t.map,z=col(third,d.columns.length);return {curve:{map:{grid:mapGrid(d.rows.map(r=>[r[x],r[y],r[z]]),columnTitle(d,z)),...look}}}}
 const e=t.error!,errLook={...(e.color?{color:e.color}:{}),...(e.width===undefined?{}:{width:e.width}),...(e.cap===undefined?{}:{cap:e.cap}),...(e.opacity===undefined?{}:{opacity:e.opacity})};if(e.from!=='column')return {curve:{errorShow:e.show,errLook}};
 const {table:d}=table(),c=col(e.column,d.columns.length);return {curve:{errorShow:e.show,errLook,err:d.rows.map(r=>r[c]===null?NaN:Math.abs(r[c]!))}};
}
/** A curve made from two files is as doubtful as the worse one. */
function doubtOf(nets:readonly (NetworkView|undefined)[],count:number):CurveDoubt|undefined{
 const all=nets.flatMap(n=>n&&n.freqHz.length===count?doubts(n)??[]:[]);if(all.length<2)return all[0];
 return {pale:Uint8Array.from(all[0].pale,(v,k)=>v||all[1].pale[k]),breaks:[...new Set(all.flatMap(d=>d.breaks))]};
}
/** Convert persisted trace descriptors to data without DOM or mutable global state. */
export function resolveCurves(plot:Plot,lookup:(sourceId:string)=>ParsedView|undefined,cache?:ProjectionCache):Curve[]{
 return plot.traces.map(t=>{
  const base=(input:TraceInput):{points:Point[];xLabel:string;yLabel:string;phase?:true}=>{
   const data=lookup(input.sourceId);if(!data)throw Error('曲線來源不存在');const sel=validateSelection(input,data,plot.kind);
   const project=()=>{
   if(sel.kind==='network'){
    const {net,i,j,mode}=sel;
    if(plot.kind!=='xy')return {points:complexTrace(net,i,j),xLabel:'實部',yLabel:'虛部'};
    const k=rfModeScale(mode),points=networkTrace(net,i,j,mode,1e9,sel.policy);
    return {points:k===1?points:points.map(q=>({x:q.x,y:q.y*k})),xLabel:'頻率 (GHz)',yLabel:rfModeLabels[mode],...(mode==='phase'?{phase:true as const}:{})};
   }
   return {points:sel.table.rows.map(r=>({x:r[sel.x]??NaN,y:r[sel.y]??NaN})),xLabel:columnTitle(sel.table,sel.x),yLabel:columnTitle(sel.table,sel.y)};
   };
   return cache?cache.resolve(data,JSON.stringify([plot.kind,input.param,input.mode,input.projectionVersion??null]),project):project();
  };
  let value:ReturnType<typeof base>;
  if(t.derivation){
   if(plot.kind!=='xy')throw Error('衍生曲線僅支援直角座標圖');
   const d=t.derivation;if([t.mode,d.a.mode,d.b.mode].some(isRestrictedRfMode))throw Error('進階 RF 分析尚不支援衍生運算');if(t.projectionVersion!==d.a.projectionVersion||d.a.projectionVersion!==d.b.projectionVersion)throw Error('衍生曲線數值投影版本不一致');const a=base(d.a),b=base(d.b);if(Boolean(lookup(d.a.sourceId)?.net)!==Boolean(lookup(d.b.sourceId)?.net))throw Error('RF 與表格資料不能僅依欄名判定工程量相同');
   if(a.phase!==b.phase||a.xLabel!==b.xLabel||a.yLabel!==b.yLabel)throw Error('運算欄位不一致');
   if(['mul','div'].includes(d.op)&&/dB|相位|°/i.test(a.yLabel))throw Error('對數或相位數值不支援乘除');
   const points=a.phase?phaseCurveMath(a.points,b.points,d.op):curveMath(a.points,b.points,d.op);
   if(!points.some(q=>Number.isFinite(q.y)))throw Error('無有效運算結果');
   value={...a,points,yLabel:d.op==='mul'?`${a.yLabel} × ${b.yLabel}`:d.op==='div'?`${a.yLabel} / ${b.yLabel}`:a.yLabel};
  }else value=base(t);
  const doubt=doubtOf((t.derivation?[t.derivation.a,t.derivation.b]:[t]).map(q=>lookup(q.sourceId)?.net),value.points.length);
  const extra=traceExtra(t,lookup);if(extra.points)value={...value,...extra.points};
  validatePointCount(value.points,t);const e=t.error,err=e&&e.from!=='column'?value.points.map(p=>e.from==='value'?e.value!:Math.abs(p.y)*e.value!/100):undefined;
  return {...value,id:t.id,name:t.name,color:t.color,axis:t.axis,hidden:t.hidden,width:t.width,dash:t.dash,display:t.display,symbol:t.symbol,...(t.hollow?{hollow:true}:{}),pointSize:t.pointSize,pointCount:t.pointCount,...(t.pointFill?{pointFill:t.pointFill}:{}),...(t.pointEdge?{pointEdge:t.pointEdge}:{}),...(t.fill?{fill:t.fill}:{}),...(t.bar?{bar:t.bar}:{}),...extra.curve,...(err?{err}:{}),...(doubt?{doubt}:{})};
 });
}
export function validateMarkers(p:Plot,curves:Curve[]){const byId=new Map(curves.map(c=>[c.id,c]));for(const m of p.markers){const q=byId.get(m.traceId)?.points[m.index];if(!q||!Number.isFinite(q.x)||!Number.isFinite(q.y))throw Error('標記資料點無效；請先移除該標記')}}
