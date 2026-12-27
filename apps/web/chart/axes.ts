import {viewport} from '../../../packages/chart/viewport';
import {axisMap} from '../../../packages/chart/axis-map';
import {roomyCorner} from '../figure';
import type {Curve} from '../../../packages/chart/multi';
import {axisDecoration,gridOf,markOf,minorsOf,type Appearance,type AxisStyle,type GridLine} from '../../../packages/model/appearance';
import {MOST,MOST_MINOR} from '../../../packages/chart/axes';
import {defaults,REFERENCE_LINE,type Plot,type PlotInset,type Settings} from '../../../packages/model/plot';
import {polarAppearanceDefaults} from '../../../packages/model/polar-appearance';
import {smithAppearanceDefaults} from '../../../packages/model/smith-appearance';
import {act,choice,el,entry,glyph,iconAct} from '../dom';
import {amount,flag,lineButton,paint,row,styleButton} from '../style-buttons';
import {deed,deeds,pictures} from '../picture-rows';
import {rangeFields,sorted} from '../range';
import {richField,richNodes} from '../rich-field';
import type {Section} from '../sections';
import type {BenchHost} from '../host';
type Change=(change:(s:Settings)=>void)=>void;type Num=(text:string)=>number|undefined;
/** Switching to a log axis drops a limit that such an axis cannot have. */
export const setScale=(s:Settings,k:'x'|'left'|'right',log:boolean)=>{const a=s[k];a.scale=log?'log':'linear';if(log){for(const side of ['min','max'] as const)for(const o of [a,...(a.typed?[a.typed]:[])])if(o[side]!==undefined&&o[side]!<=0)delete o[side];delete a.step;delete a.minorStep;delete a.from;if(a.break&&a.break.from<=0)delete a.break}};
const FORMATS=[['','自動'],['fixed0','1'],['fixed1','1.0'],['fixed2','1.00'],['fixed3','1.000'],['fixed4','1.0000'],['sci0','1×10³'],['sci1','1.0×10³'],['sci2','1.00×10³']] as const;
type Key='x'|'left'|'right';
export const AXES=[['x','X 軸'],['left','Y 軸'],['right','右 Y 軸']] as const;
const MARKS=[['none','無'],['in','朝內'],['out','朝外'],['both','交叉']] as const;
export const DASH=[['','實線'],['5 3','虛線'],['1 3','點線'],['8 3 1 3','點虛線']] as const;
type Refuse=(why:string)=>void;/** Changes the look as it is now, however long ago the panel was drawn. */export type Restyle=(change:(a:Appearance)=>Partial<Appearance>)=>void;
const axisStyle=(k:Key,c:(s:AxisStyle)=>AxisStyle)=>(a:Appearance):Partial<Appearance>=>({frame:a.open?undefined:a.frame??true,axes:{...a.axes,[k]:{...a.axes?.[k],...c(a.axes?.[k]??{})}}});
/** Ticks and numbers of one axis. */
export function axisRows(p:Plot,curves:Curve[],k:Key,name:string,a:Appearance,style:Restyle,settings:Change,number:Num,refuse:Refuse):HTMLElement[]{
 const now=(p.settings??defaults())[k],log=now.scale==='log',width=()=>{const [lo,hi]=viewport(p,curves)[k];return hi-lo};
 const far=(key:'step'|'minorStep'|'from',label:string,title:string,most:number)=>{const i=entry(name+label,now[key]===undefined?'':String(now[key]),t=>{if(!t.trim()){settings(s=>{delete s[k][key]});return}const v=number(t);if(v===undefined)return;if(key!=='from'&&(v<=0||width()/v>most)){refuse(v<=0?'間距要大於 0':`間距太小，這段範圍最多分 ${most} 格`);return}settings(s=>{s[k][key]=v})},true);i.placeholder=key==='from'?'0':log?'十倍':'自動';i.title=title;i.disabled=log;return i};
 const mark=(level:'major'|'minor')=>choice(name+(level==='major'?'主':'次')+'刻度線',MARKS,level==='minor'&&!minorsOf(a,k)&&now.minorStep===undefined?'none':markOf(a,k,level),v=>style(axisStyle(k,()=>({[level]:v}))));
 const f=now.format?now.format.style+now.format.digits:'';
 return [row('主刻度',far('step','主刻度間距','每隔多少標一個數字；留空自動決定',MOST),mark('major')),row('次刻度',far('minorStep','次刻度間距','數字之間每隔多少一條短線；留空自動決定',MOST_MINOR),mark('minor')),row('起點',far('from','刻度起點','從這個值開始數刻度，例如要標 1、3、5 就填 1',MOST)),
  row('數字',choice(name+'數字格式',[...FORMATS,...(FORMATS.some(([v])=>v===f)?[]:[[f,'自訂']])] as [string,string][],f,v=>settings(s=>{if(v)s[k].format={style:v.startsWith('sci')?'sci':'fixed',digits:Number(v.slice(-1))};else delete s[k].format})))];
}
/** The lines of the axes themselves and those across the plot. */
export function gridSection(a:Appearance,right:boolean,style:Restyle,refuse:Refuse):Section{
 const kinds=[['left','major','水平','Y 軸主格線'],['x','major','垂直','X 軸主格線'],['left','minor','次要水平','Y 軸次格線'],['x','minor','次要垂直','X 軸次格線'],...(right?[['right','major','右軸','右 Y 軸主格線']]:[])] as [Key,'major'|'minor',string,string][];
 const line=([k,level,text,name]:typeof kinds[number])=>{const g=gridOf(a,k,level),key=level==='major'?'grid':'minorGrid',set=(c:Partial<GridLine>)=>style(q=>axisStyle(k,()=>({[key]:{...gridOf(q,k,level),...c}}))(q)),on=flag(g.on?'顯示':'不顯示',g.on,()=>set({on:!g.on}));on.setAttribute('aria-label',name);return row(text,on,g.on?lineButton(name,g,set,refuse):null)};
 const now=a.open?'open':axisDecoration(a).frame?'box':'half',shown=kinds.filter(([k,level])=>gridOf(a,k,level).on).map(q=>q[2]);
 return {key:'grid',name:'格線與外框',note:shown.join('、')||'沒有格線',rows:[...kinds.map(line),
  row('外框',pictures('外框',[['box','四邊','<path d="M4.500 2.500H21.500V15.500H4.500Z"/>'],['half','左和下','<path d="M4.500 2.500V15.500H21.500"/>'],...(a.open?[['open','簡潔','<path d="M4.500 2.500V15.500H21.500" opacity=".45"/>'] as const]:[])] as ['box'|'half'|'open',string,string][],now,v=>{if(v!=='open')style(()=>({open:undefined,frame:v==='box'}))}),
   lineButton('外框',{color:a.axisColor,width:a.axisWidth??(a.open?1:1.3),dash:''},c=>style(()=>({...(c.color?{axisColor:c.color}:{}),...(c.width?{axisWidth:c.width}:{})})),refuse,()=>[],true))]};
}
/** Axes that leave out a part in the middle. */
export function breakRows(host:BenchHost,p:Plot,curves:Curve[],axes:readonly (readonly [Key,string])[],settings:Change,number:Num):HTMLElement[]{
 const cfg=p.settings??defaults(),view=viewport(p,curves),un=(k:Key,v:number)=>cfg[k].scale==='log'?10**v:v,out:HTMLElement[]=[];
 const set=(k:Key,from:number,to:number)=>{const [a,b]=view[k].map(v=>un(k,v));if(!(from>a&&to<b&&from<to)){host.report(`省略的範圍要在 ${Number(a.toPrecision(4))} 到 ${Number(b.toPrecision(4))} 之間`);return false}settings(s=>{s[k].break={from,to}});return true};
 for(const [k,name] of axes){const b=cfg[k].break;if(!b)continue;
  out.push(row('省略 '+name.replace(' 軸',''),...rangeFields({key:p.id+k+'break',names:[`${name}省略起點`,`${name}省略終點`],now:[b.from,b.to],number,say:t=>host.report(t),again:()=>host.redraw(),set:(lo,hi)=>set(k,lo!,hi!)}),iconAct('close',`${name}不省略`,()=>settings(s=>{delete s[k].break}))))}
 const free=axes.filter(([k])=>!cfg[k].break);
 if(free.length)out.push(row(out.length?'':'斷軸',...free.map(([k,name])=>{const b=deed('gap',axes.length>1?name:'省略中間一段',()=>{const [lo,hi]=view[k],round=(v:number)=>Number(un(k,v).toPrecision(3)),a=round(lo+(hi-lo)*.4),z=round(lo+(hi-lo)*.6);if(a<z)set(k,a,z);else set(k,un(k,lo+(hi-lo)*.4),un(k,lo+(hi-lo)*.6))});b.title=`省略${name}中間一段`;return b})));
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
 const live=()=>{const q=host.plots().find(q=>q.id===p.id)??p;return q.insets??(q.inset?[q.inset]:[])},all=p.insets??(p.inset?[p.inset]:[]),set=(next:PlotInset[])=>host.dispatch({type:'plot-edit',plotId:p.id,patch:{inset:undefined,insets:next.length?next:undefined}}),free=PLACES.map(q=>q[0]).filter(k=>!all.some(i=>!i.box&&i.position===k)),out:HTMLElement[]=[];
 for(const [n,i] of all.entries()){
  const edit=(change:Partial<PlotInset>)=>set(live().map((q,k)=>{if(k!==n)return q;const next={...q,...change};for(const f of ['box','left','right','traceIds'] as const)if(next[f]===undefined)delete next[f];return next})),field={number,say:(t:string)=>host.report(t),again:()=>host.redraw()};
  const own=curves.some(c=>c.axis!=='right'&&!c.hidden)?'left':'right',up=rangeFields({...field,key:`${p.id}inset${n}y`,names:[`放大 ${n+1} Y 下限`,`放大 ${n+1} Y 上限`],now:[i[own]?.min,i[own]?.max],auto:['自動','自動'],set:(lo,hi)=>{
   if(lo===undefined&&hi===undefined||i[own]&&(lo===undefined||hi===undefined)){edit({[own]:undefined});return}const part=curves.filter(c=>!c.hidden&&(c.axis??'left')===own).flatMap(c=>c.points.filter(q=>q.x>=i.min&&q.x<=i.max&&Number.isFinite(q.y)).map(q=>q.y)),[a,b]=sorted([lo??Number(Math.min(...part).toPrecision(3)),hi??Number(Math.max(...part).toPrecision(3))]);
   if(!(a!<b!)){host.report('這兩個數字不能當範圍');return false}edit({[own]:{min:a!,max:b!}});return true}});
  const seen=curves.filter(c=>!c.hidden&&!c.map),which=seen.length>1?styleButton(`放大 ${n+1} 的曲線`,()=>[el('span','b-face-note',i.traceIds?`${seen.filter(c=>i.traceIds!.includes(c.id)).length} 條`:'全部')],again=>{const now=live()[n]?.traceIds;return seen.map(c=>{const on=!now||now.includes(c.id),b=act('',()=>{const all=new Set(now??seen.map(q=>q.id));if(on)all.delete(c.id);else all.add(c.id);if(!all.size)return;edit({traceIds:all.size===seen.length?undefined:[...all]});again()},'b-pick',c.name),mark=el('i','b-swatch');mark.style.cssText=`background:${c.color};width:14px`;const tick=el('span','b-pick-tick');if(on)tick.append(glyph('tick'));b.setAttribute('aria-pressed',String(on));b.append(tick,mark,el('span','b-pick-name',...richNodes(c.name)));return b})}):null;
  out.push(row(all.length>1?`X 範圍 ${n+1}`:'X 範圍',...rangeFields({...field,key:`${p.id}inset${n}`,names:[`放大 ${n+1} 起點`,`放大 ${n+1} 終點`],now:[i.min,i.max],digits:6,set:(lo,hi)=>edit({min:lo!,max:hi!})}),iconAct('close',`移除放大 ${n+1}`,()=>set(live().filter((_,k)=>k!==n)))),row('Y 範圍',...up),
   row('位置',choice(`放大 ${n+1} 位置`,[...PLACES.filter(([k])=>k===i.position||free.includes(k)),...(i.box?[['own','自己擺的'] as const]:[])] as [PlotInset['position']|'own',string][],i.box?'own':i.position,v=>{if(v!=='own')edit({position:v,box:undefined})}),which));
 }
 if(free.length&&all.length<4&&curves.some(c=>!c.hidden&&!c.map))out.push(deeds(deed('inset',all.length?'再加一個':'加一個放大框',()=>addInset(host,p,curves))));
 return out;
}
/** One more magnified part, in the corner with the most room. */
export function addInset(host:BenchHost,p:Plot,curves:Curve[]):boolean{
 const all=p.insets??(p.inset?[p.inset]:[]),free=PLACES.map(q=>q[0]).filter(k=>!all.some(i=>!i.box&&i.position===k));if(!free.length||all.length>3)return false;
 const scale=(p.settings??defaults()).x.scale,[a,b]=viewport(p,curves).x,un=(v:number)=>Number((scale==='log'?10**v:v).toPrecision(4)),position=roomyCorner(p,curves,free);
 return host.dispatch({type:'plot-edit',plotId:p.id,patch:{inset:undefined,insets:[...all,{min:un(a+(b-a)*.4),max:un(a+(b-a)*.6),position}]}});
}
/** One more reference line, in the middle of the axis with curves. */
export const addLine=(p:Plot,curves:Curve[])=>(s:Settings)=>{const axis=curves.some(c=>!c.hidden&&c.axis!=='right')?'left':'right';s.references.push({axis,value:middle(p,curves,axis)})};
/** Lines at a fixed value of an axis. */
export function lineRows(p:Plot,curves:Curve[],settings:Change,number:Num,refuse:Refuse):HTMLElement[]{
 const cfg=p.settings??defaults(),axes=[['left','Y'],['x','X'],...(curves.some(c=>c.axis==='right'&&!c.hidden)||cfg.references.some(r=>r.axis==='right')?[['right','右 Y'] as const]:[])] as const,many=cfg.references.length>1;
 const out=cfg.references.map((r,n)=>row(many?`第 ${n+1} 條`:'位置',choice(`參考線 ${n+1} 的軸`,axes,r.axis,axis=>settings(s=>{s.references[n]={...s.references[n],axis,value:middle(p,curves,axis)}})),entry(`參考線 ${n+1} 的位置`,String(Number(r.value.toPrecision(7))),t=>{const v=number(t);if(v!==undefined)settings(s=>{s.references[n].value=v})},true),lineButton(`參考線 ${n+1} `,{...REFERENCE_LINE,...(r.color?{color:r.color}:{}),...(r.width?{width:r.width}:{}),...(r.dash===undefined?{}:{dash:r.dash})},c=>settings(s=>{Object.assign(s.references[n],c)}),refuse,()=>{const words=entry(`參考線 ${n+1} 的文字`,r.text??'',t=>settings(s=>{if(t.trim())s.references[n].text=t.trim();else delete s.references[n].text}));words.placeholder='例如 −3 dB';return [row('文字',richField(words))]}),iconAct('close',`移除參考線 ${n+1}`,()=>settings(s=>{s.references.splice(n,1)}))));
 for(const r of out)r.classList.add('b-ref');
 if(curves.some(c=>!c.hidden))out.push(deeds(deed('ref',out.length?'再加一條':'加一條參考線',()=>settings(addLine(p,curves)))));
 return out;
}
/** A round value in the middle of an axis: a new line is always in sight. */
function middle(p:Plot,curves:Curve[],axis:'x'|'left'|'right'):number{
 const [a,b]=viewport(p,curves)[axis],look=(p.settings??defaults())[axis],log=look.scale==='log',v=look.break?axisMap([a,b],look).from(look.reversed?.75:.25):(a+b)/2;if(log)return Number((10**v).toPrecision(2));
 const step=10**Math.floor(Math.log10((b-a)/4));return Number((Math.round(v/step)*step).toPrecision(12));
}
/** Grid of a round chart. */
export function roundRows(p:Plot,settings:Change,number:Num,refuse:Refuse):HTMLElement[]{
 const cfg=p.settings??defaults(),radius=entry('半徑',cfg.rfRadius===undefined?'':String(cfg.rfRadius),t=>{if(!t.trim()){settings(s=>{delete s.rfRadius});return}const v=number(t);if(v!==undefined)settings(s=>{s.rfRadius=v})},true);radius.placeholder='自動';radius.title='圖的外圈代表多大的 |S|';
 const look=(g:{lineWidth:number;labelSize:number;labelColor:string},color:string,set:(c:{lineWidth?:number;labelSize?:number;labelColor?:string})=>void,tint:(c:string)=>void)=>lineButton('格線',{color,width:g.lineWidth,dash:''},c=>{if(c.color)tint(c.color);if(c.width)set({lineWidth:Math.max(.2,Math.min(3,c.width))})},refuse,()=>[row('數字',amount('格線數字大小',g.labelSize,5,18,labelSize=>set({labelSize}),refuse),paint('格線數字顏色',g.labelColor,labelColor=>set({labelColor})))],true);
 if(p.kind==='smith'){
  const g=cfg.smithAppearance??smithAppearanceDefaults(cfg.rfAppearance),set=(c:Partial<typeof g>)=>settings(s=>{s.smithAppearance={...(s.smithAppearance??g),...c}});
  return [row('疏密',choice('格線疏密',[['dense','密'],['basic','疏']] as const,g.density,density=>set({density})),flag('數字',g.labels,()=>set({labels:!g.labels}))),row('樣式',look(g,p.grid==='y'?g.yColor:g.zColor,set,v=>set({gridColor:v,...(p.grid==='y'?{yColor:v}:p.grid==='z'?{zColor:v}:{})}))),row('半徑',radius)];
 }
 const g=cfg.polarAppearance??polarAppearanceDefaults(cfg.rfAppearance),set=(c:Partial<typeof g>)=>settings(s=>{s.polarAppearance={...(s.polarAppearance??g),...c}});
 return [row('圈數',amount('圈數',g.rings,2,10,v=>set({rings:Math.round(v)}),refuse),flag('數字',g.labels,()=>set({labels:!g.labels}))),row('角度間隔',choice('角度間隔',([15,30,45,60,90] as const).map(n=>[String(n),n+'°'] as const),String(g.angleStep),v=>set({angleStep:Number(v) as typeof g.angleStep}))),row('樣式',look(g,g.gridColor,set,gridColor=>set({gridColor}))),row('半徑',radius)];
}
