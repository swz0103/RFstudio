import {viewport} from '../../../packages/chart/viewport';
import {axisMap} from '../../../packages/chart/axis-map';
import {roomyCorner} from '../figure';
import type {Curve} from '../../../packages/chart/multi';
import {axisDecoration,gridOf,markOf,minorsOf,type Appearance,type AxisStyle,type GridLine} from '../../../packages/model/appearance';
import {MOST,MOST_MINOR} from '../../../packages/chart/axes';
import {defaults,type Plot,type PlotInset,type Settings} from '../../../packages/model/plot';
import {polarAppearanceDefaults} from '../../../packages/model/polar-appearance';
import {smithAppearanceDefaults} from '../../../packages/model/smith-appearance';
import {act,choice,el,entry,iconAct} from '../dom';
import type {BenchHost} from '../host';
type Change=(change:(s:Settings)=>void)=>void;type Num=(text:string)=>number|undefined;
export const row=(name:string,...v:(Node|null)[])=>el('div','b-row',el('span','',name),el('div','b-cell',...v));
export const flag=(text:string,on:boolean,run:()=>void,title='')=>{const b=act(text,run,'b-flag');b.setAttribute('aria-pressed',String(on));if(title)b.title=title;return b};
/** Switching to a log axis drops a limit that such an axis cannot have. */
export const setScale=(s:Settings,k:'x'|'left'|'right',log:boolean)=>{const a=s[k];a.scale=log?'log':'linear';if(log){for(const side of ['min','max'] as const)if(a[side]!==undefined&&a[side]!<=0)delete a[side];delete a.step;delete a.minorStep;delete a.from;if(a.break&&a.break.from<=0)delete a.break}};
const FORMATS=[['','自動'],['fixed0','1'],['fixed1','1.0'],['fixed2','1.00'],['fixed3','1.000'],['fixed4','1.0000'],['sci0','1×10³'],['sci1','1.0×10³'],['sci2','1.00×10³']] as const;
type Key='x'|'left'|'right';
export const AXES=[['x','X 軸'],['left','Y 軸'],['right','右 Y 軸']] as const;
const MARKS=[['none','無'],['in','朝內'],['out','朝外'],['both','交叉']] as const;
export const DASH=[['','實線'],['5 3','虛線'],['1 3','點線'],['8 3 1 3','點虛線']] as const;
const paint=(label:string,value:string,set:(v:string)=>void)=>{const i=el('input','b-color');i.type='color';i.value=value;i.setAttribute('aria-label',label);i.onchange=()=>set(i.value);return i};
const narrow=(i:HTMLInputElement,title:string)=>{i.dataset.narrow='';i.title=title;return i};
/** Ticks, numbers and grid lines of one axis, each set on its own. */
export function axisRows(p:Plot,curves:Curve[],k:Key,name:string,a:Appearance,style:(c:Partial<Appearance>)=>void,settings:Change,number:Num,refuse:(why:string)=>void):HTMLElement[]{
 const now=(p.settings??defaults())[k],log=now.scale==='log',own=(c:AxisStyle)=>style({frame:a.open?undefined:a.frame??true,axes:{...a.axes,[k]:{...a.axes?.[k],...c}}}),width=()=>{const [lo,hi]=viewport(p,curves)[k];return hi-lo};
 const far=(key:'step'|'minorStep'|'from',label:string,title:string,most:number)=>{const i=entry(name+label,now[key]===undefined?'':String(now[key]),t=>{if(!t.trim()){settings(s=>{delete s[k][key]});return}const v=number(t);if(v===undefined)return;if(key!=='from'&&(v<=0||width()/v>most)){refuse(v<=0?'間距要大於 0':`間距太小，這段範圍最多分 ${most} 格`);return}settings(s=>{s[k][key]=v})},true);i.placeholder=key==='from'?'0':log?'十倍':'自動';i.title=title;i.disabled=log;return i};
 const mark=(level:'major'|'minor')=>choice(name+(level==='major'?'主':'次')+'刻度線',MARKS,level==='minor'&&!minorsOf(a,k)&&now.minorStep===undefined?'none':markOf(a,k,level),v=>own({[level]:v}));
 const line=(level:'major'|'minor')=>{
  const text=level==='major'?'主格線':'次格線',g=gridOf(a,k,level),set=(c:Partial<GridLine>)=>own({[level==='major'?'grid':'minorGrid']:{...g,...c}}),on=flag(g.on?'顯示':'不顯示',g.on,()=>set({on:!g.on}));on.setAttribute('aria-label',name+text);
  return row(text,on,...(g.on?[paint(name+text+'顏色',g.color,color=>set({color})),narrow(entry(name+text+'粗細',String(g.width),t=>{const v=number(t);if(v===undefined)return;if(v<.1||v>10){refuse('粗細要在 0.1 到 10 之間');return}set({width:v})},true),'粗細'),choice(name+text+'線型',DASH,g.dash,dash=>set({dash}))]:[]))};
 const f=now.format?now.format.style+now.format.digits:'';
 return [row('主刻度',far('step','主刻度間距','每隔多少標一個數字；留空自動決定',MOST),mark('major')),row('次刻度',far('minorStep','次刻度間距','數字之間每隔多少一條短線；留空自動決定',MOST_MINOR),mark('minor')),row('起點',far('from','刻度起點','從這個值開始數刻度，例如要標 1、3、5 就填 1',MOST)),
  row('數字',choice(name+'數字格式',[...FORMATS,...(FORMATS.some(([v])=>v===f)?[]:[[f,'自訂']])] as [string,string][],f,v=>settings(s=>{if(v)s[k].format={style:v.startsWith('sci')?'sci':'fixed',digits:Number(v.slice(-1))};else delete s[k].format}))),
  line('major'),line('minor')];
}
/** The lines of the axes themselves. */
export function frameRow(a:Appearance,style:(c:Partial<Appearance>)=>void,number:Num,refuse:(why:string)=>void):HTMLElement{
 const now=a.open?'open':axisDecoration(a).frame?'box':'half';
 return row('外框',choice('外框',[['box','四邊'],['half','左和下'],...(a.open?[['open','簡潔'] as const]:[])] as ['box'|'half'|'open',string][],now,v=>{if(v!=='open')style({open:undefined,frame:v==='box'})}),paint('外框顏色',a.axisColor,axisColor=>style({axisColor})),
  narrow(entry('外框粗細',String(a.axisWidth??(a.open?1:1.3)),t=>{const v=number(t);if(v===undefined)return;if(v<.1||v>10){refuse('粗細要在 0.1 到 10 之間');return}style({axisWidth:v})},true),'粗細'));
}
/** Axes that leave out a part in the middle. */
export function breakRows(host:BenchHost,p:Plot,curves:Curve[],axes:readonly (readonly [Key,string])[],settings:Change,number:Num):HTMLElement[]{
 const cfg=p.settings??defaults(),view=viewport(p,curves),un=(k:Key,v:number)=>cfg[k].scale==='log'?10**v:v,out:HTMLElement[]=[];
 const set=(k:Key,from:number,to:number)=>{const [a,b]=view[k].map(v=>un(k,v));if(!(from>a&&to<b&&from<to)){host.report(`省略的範圍要在 ${Number(a.toPrecision(4))} 到 ${Number(b.toPrecision(4))} 之間，起點小於終點`);host.redraw();return}settings(s=>{s[k].break={from,to}})};
 for(const [k,name] of axes){const b=cfg[k].break;if(!b)continue;const limit=(side:'from'|'to')=>entry(`${name}省略${side==='from'?'起點':'終點'}`,String(Number(b[side].toPrecision(7))),t=>{const v=number(t);if(v!==undefined)set(k,side==='from'?v:b.from,side==='to'?v:b.to)},true);
  out.push(row('省略 '+name.replace(' 軸',''),limit('from'),el('span','b-dash','–'),limit('to'),iconAct('close',`${name}不省略`,()=>settings(s=>{delete s[k].break}))))}
 const free=axes.filter(([k])=>!cfg[k].break);
 if(free.length)out.push(row(out.length?'':'斷軸',...free.map(([k,name])=>{const b=act(axes.length>1?name:'省略中間一段',()=>{const [lo,hi]=view[k],round=(v:number)=>Number(un(k,v).toPrecision(3)),a=round(lo+(hi-lo)*.4),z=round(lo+(hi-lo)*.6);if(a<z)set(k,a,z);else set(k,un(k,lo+(hi-lo)*.4),un(k,lo+(hi-lo)*.6))},'b-link b-blue');b.title=`省略${name}中間一段`;return b})));
 return out;
}
/** Charts that show the same quantity across can share one X range. */
export function linkRow(host:BenchHost,p:Plot,curves:Curve[]):HTMLElement|null{
 const across=(cs:Curve[])=>{const n=new Set(cs.filter(c=>!c.hidden).map(c=>c.xLabel));return n.size===1?[...n][0]:undefined},name=across(curves);if(!name)return null;
 const mates=host.plots().filter(q=>q.id!==p.id&&q.kind==='xy'&&q.traces.length&&across(host.curves(q))===name);if(!mates.length)return null;const on=!!p.xLink&&mates.some(q=>q.xLink===p.xLink);
 return row('聯動',flag(`和其他 ${mates.length} 張圖用同一段 X`,on,()=>{
  if(on){host.dispatch({type:'plot-unlink-x',plotId:p.id});return}const axis=(p.settings??defaults()).x,[a,b]=viewport(p,curves).x,un=(v:number)=>axis.scale==='log'?10**v:v;
  host.dispatch({type:'plot-sync-x',plotIds:[p.id,...mates.map(q=>q.id)],axis:{...axis,min:un(a),max:un(b)},linkGroup:'x-'+p.id});
 },'之後縮放或平移，其他圖會一起動'));
}
const PLACES=[['top-right','右上'],['top-left','左上'],['bottom-right','右下'],['bottom-left','左下']] as const;
/** Magnified parts of the chart, one per corner. */
export function insetRows(host:BenchHost,p:Plot,curves:Curve[],number:Num):HTMLElement[]{
 const all=p.insets??(p.inset?[p.inset]:[]),set=(next:PlotInset[])=>host.dispatch({type:'plot-edit',plotId:p.id,patch:{inset:undefined,insets:next.length?next:undefined}}),free=PLACES.map(q=>q[0]).filter(k=>!all.some(i=>i.position===k)),out:HTMLElement[]=[];
 for(const [n,i] of all.entries()){
  const edit=(change:Partial<PlotInset>)=>set(all.map((q,k)=>k===n?{...q,...change}:q)),limit=(k:'min'|'max')=>entry(`放大 ${n+1} ${k==='min'?'起點':'終點'}`,String(Number(i[k].toPrecision(6))),t=>{const v=number(t);if(v===undefined)return;if(k==='min'?v>=i.max:v<=i.min){host.report('起點要小於終點');host.redraw();return}edit({[k]:v})},true);
  out.push(row(all.length>1?`局部放大 ${n+1}`:'局部放大',limit('min'),el('span','b-dash','–'),limit('max')),row('位置',choice(`放大 ${n+1} 位置`,PLACES.filter(([k])=>k===i.position||free.includes(k)),i.position,position=>edit({position})),iconAct('close',`移除放大 ${n+1}`,()=>set(all.filter((_,k)=>k!==n)))));
 }
 if(free.length&&curves.some(c=>!c.hidden&&!c.map))out.push(row(all.length?'':'局部放大',act(all.length?'再加一個':'加一個放大框',()=>addInset(host,p,curves),'b-link b-blue')));
 return out;
}
/** One more magnified part, in the corner with the most room. */
export function addInset(host:BenchHost,p:Plot,curves:Curve[]):boolean{
 const all=p.insets??(p.inset?[p.inset]:[]),free=PLACES.map(q=>q[0]).filter(k=>!all.some(i=>i.position===k));if(!free.length)return false;
 const scale=(p.settings??defaults()).x.scale,[a,b]=viewport(p,curves).x,un=(v:number)=>Number((scale==='log'?10**v:v).toPrecision(4)),position=roomyCorner(p,curves,free);
 return host.dispatch({type:'plot-edit',plotId:p.id,patch:{inset:undefined,insets:[...all,{min:un(a+(b-a)*.4),max:un(a+(b-a)*.6),position}]}});
}
/** One more reference line, in the middle of the axis with curves. */
export const addLine=(p:Plot,curves:Curve[])=>(s:Settings)=>{const axis=curves.some(c=>!c.hidden&&c.axis!=='right')?'left':'right';s.references.push({axis,value:middle(p,curves,axis)})};
/** Lines at a fixed value of an axis. */
export function lineRows(p:Plot,curves:Curve[],settings:Change,number:Num):HTMLElement[]{
 const cfg=p.settings??defaults(),axes=[['left','Y'],['x','X'],...(curves.some(c=>c.axis==='right'&&!c.hidden)||cfg.references.some(r=>r.axis==='right')?[['right','右 Y'] as const]:[])] as const,many=cfg.references.length>1;
 const out=cfg.references.map((r,n)=>row(many?`參考線 ${n+1}`:'參考線',choice(`參考線 ${n+1} 的軸`,axes,r.axis,axis=>settings(s=>{s.references[n]={axis,value:middle(p,curves,axis)}})),entry(`參考線 ${n+1} 的位置`,String(Number(r.value.toPrecision(7))),t=>{const v=number(t);if(v!==undefined)settings(s=>{s.references[n].value=v})},true),iconAct('close',`移除參考線 ${n+1}`,()=>settings(s=>{s.references.splice(n,1)}))));
 if(curves.some(c=>!c.hidden))out.push(row(out.length?'':'參考線',act(out.length?'再加一條':'加一條參考線',()=>settings(addLine(p,curves)),'b-link b-blue')));
 return out;
}
/** A round value in the middle of an axis: a new line is always in sight. */
function middle(p:Plot,curves:Curve[],axis:'x'|'left'|'right'):number{
 const [a,b]=viewport(p,curves)[axis],look=(p.settings??defaults())[axis],log=look.scale==='log',v=look.break?axisMap([a,b],look).from(look.reversed?.75:.25):(a+b)/2;if(log)return Number((10**v).toPrecision(2));
 const step=10**Math.floor(Math.log10((b-a)/4));return Number((Math.round(v/step)*step).toPrecision(12));
}
/** Grid of a round chart. */
export function roundRows(p:Plot,settings:Change,number:Num):HTMLElement[]{
 const cfg=p.settings??defaults(),radius=entry('半徑',cfg.rfRadius===undefined?'':String(cfg.rfRadius),t=>{if(!t.trim()){settings(s=>{delete s.rfRadius});return}const v=number(t);if(v!==undefined)settings(s=>{s.rfRadius=v})},true);radius.placeholder='自動';radius.title='圖的外圈代表多大的 |S|';
 const color=(value:string,set:(v:string)=>void)=>paint('格線顏色',value,set);
 if(p.kind==='smith'){
  const g=cfg.smithAppearance??smithAppearanceDefaults(cfg.rfAppearance),set=(c:Partial<typeof g>)=>settings(s=>{s.smithAppearance={...g,...c}});
  return [row('格線疏密',choice('格線疏密',[['dense','密'],['basic','疏']] as const,g.density,density=>set({density})),flag('數字',g.labels,()=>set({labels:!g.labels}))),row('格線顏色',color(p.grid==='y'?g.yColor:g.zColor,v=>set({gridColor:v,...(p.grid==='y'?{yColor:v}:p.grid==='z'?{zColor:v}:{})}))),row('半徑',radius)];
 }
 const g=cfg.polarAppearance??polarAppearanceDefaults(cfg.rfAppearance),set=(c:Partial<typeof g>)=>settings(s=>{s.polarAppearance={...g,...c}});
 return [row('圈數',choice('圈數',[2,3,4,5,6,8,10].concat([2,3,4,5,6,8,10].includes(g.rings)?[]:[g.rings]).map(n=>[String(n),n+' 圈'] as const),String(g.rings),v=>set({rings:Number(v)})),flag('數字',g.labels,()=>set({labels:!g.labels}))),row('角度間隔',choice('角度間隔',([15,30,45,60,90] as const).map(n=>[String(n),n+'°'] as const),String(g.angleStep),v=>set({angleStep:Number(v) as typeof g.angleStep}))),row('格線顏色',color(g.gridColor,gridColor=>set({gridColor}))),row('半徑',radius)];
}
