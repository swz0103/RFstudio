import {isAdvancedPhaseMode,isTwoPortMetricMode} from '../../../packages/model/projection-version';
import {appearancePreset,type Appearance,type ChartFont,type TextPart} from '../../../packages/model/appearance';
import {defaults,DRAWN_LINE,LEGEND_SIZE,type Drawn,type DrawnKind,typeLimit,type LegendStyle,type Plot,type Settings} from '../../../packages/model/plot';
import {fontOptions} from '../../../packages/format/fonts';
import {act,choice,el,entry,iconAct} from '../dom';
import {english,LIMITS} from '../figure';
import type {BenchHost} from '../host';
import type {FigureOutput} from '../output';
import {deed,deeds,more,pictures} from '../picture-rows';
import {rangeFields} from '../range';
import {richField} from '../rich-field';
import type {Section} from '../sections';
import {closePopover} from '../popover';
import {amount,areaButton,flag,lineButton,paint,row,styleButton,textButton} from '../style-buttons';
import {AXES,axisRows,breakRows,gridSection,insetRows,lineRows,linkRow,roundRows,setScale,type Restyle} from './axes';
import {dropPalette,inkList,inkNow,keepPalette,LEGEND,palettes,setInk,setLegend,type Ink} from './inks';
const PARTS:readonly (readonly [TextPart,string])[]=[['title','圖名'],['names','軸名稱'],['ticks','刻度數字'],['legend','圖例'],['marks','標記']];
/** The colours of the curves one by one, and sets of them under names of the user's own. */
function inkButton(host:BenchHost,p:Plot){
 const now=()=>host.plots().find(q=>q.id===p.id)??p,dot=(c:string)=>{const i=el('i','b-dot');i.style.background=c;return i};
 return styleButton('配色樣式',()=>now().traces.slice(0,4).map(t=>dot(t.color)),again=>{
  const name=el('input','b-input'),save=()=>{const n=name.value.trim();if(!n){name.focus();return}try{keepPalette({name:n,colors:now().traces.map(t=>t.color)});host.report(`已存成配色「${n}」`);closePopover(true);host.redraw()}catch(e){host.report((e as Error).message)}};
  name.placeholder='取個名字';name.maxLength=40;name.setAttribute('aria-label','配色名稱');name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save()}};
  return [...now().traces.map((t,i)=>row(t.name,paint(`第 ${i+1} 條的顏色`,t.color,color=>{host.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,patch:{color}});again()}))),el('div','b-style-save',name,act('存成配色',save)),...palettes().map(q=>el('div','b-style-line',act('',()=>{setInk(host,now(),`my:${q.name}`);again()},'b-pick',`套用配色 ${q.name}`),iconAct('close',`刪除配色 ${q.name}`,()=>{dropPalette(q.name);again();host.redraw()})))].map((n,i,all)=>{const q=palettes()[i-(all.length-palettes().length)];if(q)n.firstElementChild!.append(el('span','b-pick-name',q.name),...q.colors.slice(0,6).map(dot));return n});
 });
}
const KIND_PICTURES=[['xy','直角座標','<path d="M5.500 2.500V14.500H23"/><path d="M7 11C11 1 14 14 22 5"/>'],['smith','史密斯圖','<circle cx="13" cy="9" r="7"/><path d="M6 9H20"/><circle cx="16.500" cy="9" r="3.500"/>'],['polar','極座標','<circle cx="13" cy="9" r="7"/><circle cx="13" cy="9" r="3.500"/><path d="M13 2V16M6 9H20"/>']] as const;
/** Where the legend stands, as a small chart. */
const corner=(k:string)=>{const box='<path d="M3.500 2.500H22.500V15.500H3.500Z" opacity=".55"/>',at=(x:number,y:number)=>`<path class="s" d="M${x} ${y}h8v4h-8z"/>`;return k==='auto'?box+'<path d="M5 13C9 3 13 12 21 11" opacity=".55"/><path d="M13 4.500h8v4h-8z" stroke-dasharray="1.500 1.300"/>':k==='none'?box+'<path d="M8 13 18 5"/>':k==='bottom'?'<path d="M3.500 1.500H22.500V10.500H3.500Z" opacity=".55"/>'+at(9,12.5):box+at(k.endsWith('left')?5:13,k.startsWith('top')?4:10)};
export interface DrawnWork{/** The figure that was pressed. */readonly at:number|undefined;pick(at:number|undefined):void;draw(kind:DrawnKind):void}
const FIGURES=[['box','畫方框','<rect x="5" y="4" width="16" height="10"/>'],['round','畫圓','<ellipse cx="13" cy="9" rx="8" ry="5.500"/>'],['line','畫直線','<path d="M5 14 21 4"/>'],['arrow','畫箭頭','<path d="M5 14 19 5M13.500 5H19V10"/>']] as const;
/** Figures drawn on the chart: new ones, and the look of the one that was pressed. */
function drawnRows(all:readonly Drawn[],work:DrawnWork,settings:(change:(s:Settings)=>void)=>void,refuse:(why:string)=>void):(Node|null)[]{
 const n=work.at,d=n===undefined?undefined:all[n],out:(Node|null)[]=[row('新增',pictures('新增圖形',FIGURES,'',k=>work.draw(k)))];if(n===undefined||!d){if(all.length)out.push(el('p','b-note','點圖上的圖形來改樣式'));return out}
 const set=(c:Partial<Drawn>)=>settings(s=>{const q=s.drawn![n];Object.assign(q,c);for(const k of ['fill','opacity'] as const)if(q[k]===undefined)delete q[k]}),look={...DRAWN_LINE,...d};
 out.push(row('線條',lineButton('圖形線條',{color:look.color,width:look.width,dash:look.dash},c=>set(c),refuse)));
 if(d.kind==='box'||d.kind==='round'){const on=d.fill!==undefined,f=flag(on?'顯示':'不顯示',on,()=>set(on?{fill:undefined,opacity:undefined}:{fill:'#9fbbe0',opacity:.25}));f.setAttribute('aria-label','圖形填色顯示');out.push(row('填色',f,on?areaButton('圖形填色',{color:d.fill!,opacity:d.opacity??1},c=>set({...(c.color?{fill:c.color}:{}),...(c.opacity===undefined?{}:{opacity:c.opacity})}),refuse):null))}
 out.push(deeds(deed('bin','刪除這個圖形',()=>{work.pick(undefined);settings(s=>{s.drawn!.splice(n,1);if(!s.drawn!.length)delete s.drawn})})));return out;
}
/** How a chart looks, sorted by the thing that is looked at. */
export function lookSections(host:BenchHost,out:FigureOutput,p:Plot,settings:(change:(s:Settings)=>void)=>void,number:(text:string)=>number|undefined,refuse:(why:string)=>void,drawn:DrawnWork):Section[]{
 const cfg=p.settings??defaults(),curves=host.curves(p),key=p.kind==='xy'?'appearance':'rfAppearance',a:Appearance=cfg[key]??appearancePreset('standard'),xy=p.kind==='xy',list:Section[]=[];
 const style:Restyle=change=>settings(s=>{const now=s[key]??a,q={...now,...change(now)};for(const k of Object.keys(q) as (keyof Appearance)[])if(q[k]===undefined)delete q[k];s[key]=q}),one=(v:(string|undefined)[])=>{const u=[...new Set(v.filter((x):x is string=>!!x))];return u.length===1?u[0]:''};
 const auto:Record<'x'|'left'|'right',string>={x:one(curves.map(c=>c.xLabel)),left:one(curves.filter(c=>c.axis!=='right').map(c=>c.yLabel)),right:one(curves.filter(c=>c.axis==='right').map(c=>c.yLabel))};
 // The chart itself.
 const chart:(Node|null)[]=[],ink=inkNow(p);
 if(p.traces.length&&p.traces.every(t=>!t.derivation&&!!host.parsed(t.sourceId)?.net&&(!xy||!isTwoPortMetricMode(t.mode)&&!isAdvancedPhaseMode(t.mode))))chart.push(row('類型',pictures('曲線圖類型',KIND_PICTURES,p.kind,kind=>{if(!host.dispatch({type:'plot-edit',plotId:p.id,patch:{kind}}))host.redraw()})));
 chart.push(row('圖名',richField(entry('圖名',p.title,v=>{host.dispatch({type:'plot-edit',plotId:p.id,patch:{title:v}})})),flag('顯示',a.title,()=>style(q=>({title:!q.title})))));
 if(p.traces.length)chart.push(row('配色',choice('配色',[...(ink?[]:[['','自訂']]),...inkList()] as [Ink|'',string][],ink,v=>{if(v)setInk(host,p,v)}),inkButton(host,p)));
 const keys=(['x','left','right'] as const).filter(k=>auto[k]&&english(auto[k])!==auto[k]),on=keys.length>0&&keys.every(k=>cfg.axisTitles?.[k]===english(auto[k]));
 if(xy&&keys.length)chart.push(row('語言',flag('中文',!on,()=>settings(s=>{const t={...s.axisTitles};for(const k of keys)delete t[k];s.axisTitles=t})),flag('English',on,()=>settings(s=>{const t={...s.axisTitles};for(const k of keys)t[k]=english(auto[k]);s.axisTitles=t}))));
 list.push({key:'chart',name:'圖',note:p.title,rows:chart});
 // Letters: the whole chart, then each part that differs from it.
 const pt=out.page.pt,known=fontOptions.some(([k])=>k===a.font),base=(k:TextPart)=>({font:k==='ticks'||k==='marks'?a.font:a.textFont??a.font,pt,bold:k==='names'&&xy&&(a.titleBold??(a.frame!==undefined&&!a.open)),color:a.textColor});
 const size=amount('字級',pt,LIMITS.pt[0],LIMITS.pt[1],v=>{out.set({pt:v});host.redraw()},refuse,'pt');size.title='印在紙上的大小';
 const parts=PARTS.filter(([k])=>k==='title'?a.title:k==='names'||k==='ticks'?xy:k==='legend'?cfg.legendAuto||cfg.legend!=='none':p.markers.length>0);
 list.push({key:'text',name:'文字',note:`${fontOptions.find(([k])=>k===a.font)?.[1]??'預設'} ${pt} pt`,rows:[row('整張圖',choice('字體',[...fontOptions,...(known?[]:[[a.font,'預設']])] as [ChartFont,string][],a.font,v=>style(()=>({font:v,textFont:undefined}))),size),
  ...parts.map(([k,name])=>row(name,textButton(name,a.parts?.[k]??{},base(k),t=>style(q=>{const all={...q.parts};if(t)all[k]=t;else delete all[k];return {parts:Object.keys(all).length?all:undefined}}),refuse)))]});
 // Legend.
 const place=cfg.legendAuto?'auto':cfg.legend,places=[...LEGEND,...(cfg.legend==='bottom'&&!cfg.legendAuto?[['bottom','下方']]:[])] as [string,string][],legend:(Node|null)[]=[row('位置',pictures('圖例',[...LEGEND.map(([k,n])=>[k,n,corner(k)] as const),...(cfg.legend==='bottom'&&!cfg.legendAuto?[['bottom','下方',corner('bottom')] as const]:[])] as [string,string,string][],cfg.legendPosition?'':place,v=>settings(s=>setLegend(s,v))))];
 if(p.traces.length&&(cfg.legendAuto||cfg.legend!=='none')){
  const start:LegendStyle={background:'#ffffff',opacity:.94,border:true,columns:0},now=cfg.legendStyle??start,set=(change:Partial<LegendStyle>)=>settings(s=>{s.legendStyle={...(s.legendStyle??start),...change}}),frame=flag(now.border?'顯示':'不顯示',now.border,()=>set({border:!now.border})),ground=flag(now.opacity>0?'顯示':'不顯示',now.opacity>0,()=>set({opacity:now.opacity>0?0:1}));frame.setAttribute('aria-label','圖例外框');ground.setAttribute('aria-label','圖例底');
  legend.push(row('外框',frame,now.border?lineButton('圖例外框',{color:now.borderColor??a.axisColor,width:now.borderWidth??.8,dash:''},c=>set({...(c.color?{borderColor:c.color}:{}),...(c.width?{borderWidth:c.width}:{})}),refuse,()=>[],true):null),row('底色',ground,now.opacity>0?paint('圖例底色',now.background,background=>set({background})):null),now.opacity>0?row('透明度',amount('圖例底透明度',Math.round((1-now.opacity)*100),0,95,v=>set({opacity:1-v/100}),refuse,'%')):null);
  // In millimetres on paper, like the figure itself. Larger letters make the box larger too.
  const box=out.legend(p);if(box){const side=(name:string,key:'wide'|'high',value:number,usual:number)=>{const at=(k:number)=>(k*usual+10)*box.mm;return amount(name,Math.round(value*10)/10,Math.floor(at(LEGEND_SIZE[0])*10)/10,Math.ceil(at(LEGEND_SIZE[1])*10)/10,v=>set({[key]:Math.max(LEGEND_SIZE[0],Math.min(LEGEND_SIZE[1],+((v/box.mm-10)/usual).toFixed(4)))}),refuse,key==='high'?'mm':'')},own=now.wide!==undefined||now.high!==undefined;
   legend.push(row('大小',side('圖例寬','wide',box.wide,box.usual[0]),el('span','b-dash','×'),side('圖例高','high',box.high,box.usual[1]),flag('自動',!own,()=>{if(own)settings(s=>{delete s.legendStyle!.wide;delete s.legendStyle!.high})})))}
  if(p.traces.length>1)legend.push(row('欄數',choice('圖例欄數',[['0','自動'],...[1,2,3,4,5].map(n=>[String(n),n+' 欄'] as const)] as [string,string][],String(now.columns),v=>set({columns:Number(v)}))));
 }
 list.push({key:'legend',name:'圖例',note:cfg.legendPosition?'自己擺的':places.find(([k])=>k===place)?.[1],rows:legend});
 if(!xy){list.push({key:'grid',name:'格線',rows:[p.kind==='smith'?row('種類',choice('格線',[['z','阻抗 Z'],['y','導納 Y'],['zy','Z 與 Y']],p.grid,v=>{host.dispatch({type:'plot-edit',plotId:p.id,patch:{grid:v}})})):null,...roundRows(p,settings,number,refuse)]});return list}
 // One section for each axis.
 for(const [k,name] of AXES){
  if(k==='right'&&!p.traces.some(q=>q.axis==='right'))continue;const now=cfg[k];
  const range=rangeFields({key:p.id+k,names:[name+'下限',name+'上限'],now:[now.min,now.max],number,say:t=>host.report(t),again:()=>host.redraw(),auto:['自動','自動'],set:(lo,hi)=>settings(s=>{typeLimit(s[k],'min',lo);typeLimit(s[k],'max',hi)})});
  const title=entry(name+'名稱',cfg.axisTitles?.[k]??'',v=>settings(s=>{const t={...s.axisTitles};if(v.trim())t[k]=v.trim();else delete t[k];s.axisTitles=t}));title.placeholder=auto[k]||'自動';
  const [major,minor,start,digits]=axisRows(p,curves,k,name,a,style,settings,number,refuse),main=[major,digits],rest=[minor,start];
  const from=now.min===undefined?'自動':Number(now.min.toPrecision(4)),to=now.max===undefined?'自動':Number(now.max.toPrecision(4));
  list.push({key:k,name,note:now.min===undefined&&now.max===undefined?'自動範圍':`${from} – ${to}`,rows:[row('名稱',richField(title),flag('反向',!!now.reversed,()=>settings(s=>{if(s[k].reversed)delete s[k].reversed;else s[k].reversed=true}),'從大到小')),row('範圍',...range,flag('對數',now.scale==='log',()=>settings(s=>setScale(s,k,s[k].scale!=='log')))),
   ...main,more('axis',...rest,...(p.traces.length?breakRows(host,p,curves,[[k,name]],settings,number):[]),k==='x'?linkRow(host,p,curves):null)]});
 }
 list.push(gridSection(a,p.traces.some(q=>q.axis==='right'),style,refuse));
 const insets=(p.insets??(p.inset?[p.inset]:[])).length;
 list.push({key:'refs',name:'參考線',note:cfg.references.length?cfg.references.length+' 條':'',rows:lineRows(p,curves,settings,number,refuse)},{key:'inset',name:'局部放大',note:insets?insets+' 個':'',rows:insetRows(host,p,curves,number)},{key:'drawn',name:'圖形',note:cfg.drawn?.length?cfg.drawn.length+' 個':'',rows:drawnRows(cfg.drawn??[],drawn,settings,refuse)});
 return list.filter(s=>s.rows.length);
}
