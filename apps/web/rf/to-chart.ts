import {drawn,figureTable,type Figure} from '../../../packages/chart/figure-table';
import {FILL_ZERO} from '../../../packages/model/trace-extra';
import {defaults,type Plot} from '../../../packages/model/plot';
import {nextTraceColor} from '../../../packages/model/origin-style';
import {columnTrace,newPlot,type NewTrace} from '../files';
import {applyRanges,limitsOver,type Ranges} from '../cal/figure-range';
import type {BenchHost} from '../host';
/** A new curve and the quantities it shows. */
export interface MadeCurve{readonly trace:NewTrace;readonly x?:string|undefined;readonly y?:string|undefined}
const unit=(label:string)=>/\(([^()]+)\)\s*$/.exec(label)?.[1]??label;
/** Charts that results can be added to. */
export const chartsFor=(host:BenchHost)=>host.plots().filter(p=>p.kind==='xy').map(p=>[p.id,p.title] as const);
/** Put curves in a chart that is there already. Each goes to the axis that has its unit, or to an empty one. */
export function joinChart(host:BenchHost,id:string,make:(p:Plot)=>readonly MadeCurve[],lines:readonly number[]=[]):boolean{
 const old=host.plots().find(p=>p.id===id);if(!old)throw Error('那張圖已經不在了');
 const now=host.curves(old).filter(c=>!c.hidden),p=structuredClone(old),x=now.find(c=>c.xLabel)?.xLabel,labels={left:now.find(c=>c.axis!=='right'&&c.yLabel)?.yLabel,right:now.find(c=>c.axis==='right'&&c.yLabel)?.yLabel},titles:{x?:string;left?:string;right?:string}={...p.settings?.axisTitles},made=make(p);let first:'left'|'right'='left';
 made.forEach(({trace,x:mx,y},i)=>{
  if(x&&mx&&unit(x)!==unit(mx))throw Error(`這張圖的橫軸是「${x}」，結果是「${mx}」；請畫成新曲線圖`);
  const side=(['left','right'] as const).find(k=>labels[k]&&y&&unit(labels[k]!)===unit(y))??(['left','right'] as const).find(k=>!labels[k]);
  if(!side)throw Error('左右兩個 Y 軸都有別的單位了；請畫成新曲線圖');
  if(side==='right')trace.axis='right';else delete trace.axis;labels[side]??=y;if(!i)first=side;
  if(p.traces.some(t=>t.color.toLowerCase()===trace.color.toLowerCase()))trace.color=nextTraceColor(p);p.traces.push(trace);
 });
 // The names stay as they were, however the new columns are called.
 if(x)titles.x??=x;if(labels.left)titles.left??=labels.left;if(labels.right)titles.right??=labels.right;
 p.settings={...(p.settings??defaults()),axisTitles:titles};if(lines.length)p.settings.references=[...p.settings.references,...lines.map(value=>({axis:first,value}))];
 return host.dispatch({type:'replace',plots:host.plots().map(q=>q.id===id?p:q)},id);
}
/** The numbers become a file of the project, so the chart can be styled, combined, exported and saved like any other.
 * With `into`, the curves join that chart. */
export async function figureToChart(host:BenchHost,name:string,f:Figure,into='',/** Ranges it was looked at with. */ranges:Ranges={}):Promise<boolean>{
 const curves=f.curves.filter(drawn),{text,at}=figureTable(curves),id=await host.addFile(name.replace(/[\\/:*?"<>|]/g,' ')+'.csv',text),file=host.sources().find(q=>q.id===id);if(!file)return false;
 const ids=new Map<string,string>(),add=(p:Plot):MadeCurve[]=>{
  const made=curves.map((c,k)=>({trace:{...columnTrace(host,p,file,0,at[k].x,at[k].y,c.name),color:c.color,...(c.axis==='right'?{axis:'right' as const}:{}),...(c.width===undefined?{}:{width:c.width}),...(c.dash?{dash:c.dash}:{}),...(c.display?{display:c.display}:{}),...(c.pointSize===undefined?{}:{pointSize:c.pointSize})} as NewTrace,x:c.xLabel,y:c.yLabel}));
  // Shading between two curves needs the names the new curves were given.
  curves.forEach((c,k)=>ids.set(c.id,made[k].trace.id));curves.forEach((c,k)=>{const to=c.fill&&(c.fill.to===FILL_ZERO?FILL_ZERO:ids.get(c.fill.to));if(to)made[k].trace.fill={to}});return made;
 };
 if(into)return joinChart(host,into,add,f.lines);
 const p=newPlot(host,'xy',name),s=p.settings!;p.traces.push(...add(p).map(m=>m.trace));
 const title=(right:boolean)=>curves.find(c=>(c.axis==='right')===right&&c.yLabel)?.yLabel;s.axisTitles={...(curves[0].xLabel?{x:curves[0].xLabel}:{}),...(title(false)?{left:title(false)!}:{}),...(title(true)?{right:title(true)!}:{})};
 p.settings=applyRanges(s,{...ranges,left:limitsOver(f.range,ranges.left)});p.settings.references=f.lines.map(value=>({axis:'left' as const,value}));
 return host.dispatch({type:'add',plot:p},p.id);
}
