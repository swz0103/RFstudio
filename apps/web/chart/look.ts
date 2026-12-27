import {isAdvancedPhaseMode,isTwoPortMetricMode} from '../../../packages/model/projection-version';
import {appearancePreset,type Appearance,type ChartFont,type TextPart} from '../../../packages/model/appearance';
import {defaults,type LegendStyle,type Plot,type Settings} from '../../../packages/model/plot';
import {fontOptions} from '../../../packages/format/fonts';
import {act,choice,el,entry} from '../dom';
import {english,LIMITS} from '../figure';
import type {BenchHost} from '../host';
import type {FigureOutput} from '../output';
import type {Section} from '../sections';
import {amount,flag,lineButton,paint,row,textButton} from '../style-buttons';
import {AXES,axisRows,breakRows,gridSection,insetRows,lineRows,linkRow,roundRows,setScale,type Restyle} from './axes';
import {INKS,inkNow,LEGEND,setInk,setLegend,type Ink} from './inks';
const PARTS:readonly (readonly [TextPart,string])[]=[['title','圖名'],['names','軸名稱'],['ticks','刻度數字'],['legend','圖例'],['marks','標記']];
/** How a chart looks, sorted by the thing that is looked at. */
export function lookSections(host:BenchHost,out:FigureOutput,p:Plot,settings:(change:(s:Settings)=>void)=>void,number:(text:string)=>number|undefined,refuse:(why:string)=>void):Section[]{
 const cfg=p.settings??defaults(),curves=host.curves(p),key=p.kind==='xy'?'appearance':'rfAppearance',a:Appearance=cfg[key]??appearancePreset('standard'),xy=p.kind==='xy',list:Section[]=[];
 const style:Restyle=change=>settings(s=>{const now=s[key]??a,q={...now,...change(now)};for(const k of Object.keys(q) as (keyof Appearance)[])if(q[k]===undefined)delete q[k];s[key]=q}),one=(v:(string|undefined)[])=>{const u=[...new Set(v.filter((x):x is string=>!!x))];return u.length===1?u[0]:''};
 const auto:Record<'x'|'left'|'right',string>={x:one(curves.map(c=>c.xLabel)),left:one(curves.filter(c=>c.axis!=='right').map(c=>c.yLabel)),right:one(curves.filter(c=>c.axis==='right').map(c=>c.yLabel))};
 // The chart itself.
 const chart:(Node|null)[]=[],ink=inkNow(p);
 if(p.traces.length&&p.traces.every(t=>!t.derivation&&!!host.parsed(t.sourceId)?.net&&(!xy||!isTwoPortMetricMode(t.mode)&&!isAdvancedPhaseMode(t.mode))))chart.push(row('類型',choice('圖表類型',[['xy','直角座標'],['smith','史密斯圖'],['polar','極座標']] as const,p.kind,kind=>{if(!host.dispatch({type:'plot-edit',plotId:p.id,patch:{kind}}))host.redraw()})));
 chart.push(row('圖名',entry('圖名',p.title,v=>{host.dispatch({type:'plot-edit',plotId:p.id,patch:{title:v}})}),flag('顯示',a.title,()=>style(q=>({title:!q.title})))));
 if(p.traces.length)chart.push(row('配色',choice('配色',[...(ink?[]:[['','自訂']]),...INKS] as [Ink|'',string][],ink,v=>{if(v)setInk(host,p,v)})));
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
 const place=cfg.legendAuto?'auto':cfg.legend,places=[...LEGEND,...(cfg.legend==='bottom'&&!cfg.legendAuto?[['bottom','下方']]:[])] as [string,string][],legend:(Node|null)[]=[row('位置',choice('圖例',places,place,v=>settings(s=>setLegend(s,v))))];
 if(p.traces.length&&(cfg.legendAuto||cfg.legend!=='none')){
  const start:LegendStyle={background:'#ffffff',opacity:.94,border:true,columns:0},now=cfg.legendStyle??start,set=(change:Partial<LegendStyle>)=>settings(s=>{s.legendStyle={...(s.legendStyle??start),...change}}),frame=flag(now.border?'顯示':'不顯示',now.border,()=>set({border:!now.border})),ground=flag(now.opacity>0?'顯示':'不顯示',now.opacity>0,()=>set({opacity:now.opacity>0?0:1}));frame.setAttribute('aria-label','圖例外框');ground.setAttribute('aria-label','圖例底');
  legend.push(row('外框',frame,now.border?lineButton('圖例外框',{color:now.borderColor??a.axisColor,width:now.borderWidth??.8,dash:''},c=>set({...(c.color?{borderColor:c.color}:{}),...(c.width?{borderWidth:c.width}:{})}),refuse,()=>[],true):null),row('底色',ground,now.opacity>0?paint('圖例底色',now.background,background=>set({background,opacity:1})):null));
  if(p.traces.length>1)legend.push(row('欄數',choice('圖例欄數',[['0','自動'],...[1,2,3,4,5].map(n=>[String(n),n+' 欄'] as const)] as [string,string][],String(now.columns),v=>set({columns:Number(v)}))));
 }
 list.push({key:'legend',name:'圖例',note:cfg.legendPosition?'自己擺的':places.find(([k])=>k===place)?.[1],rows:legend});
 if(!xy){list.push({key:'grid',name:'格線',rows:[p.kind==='smith'?row('種類',choice('格線',[['z','阻抗 Z'],['y','導納 Y'],['zy','Z 與 Y']],p.grid,v=>{host.dispatch({type:'plot-edit',plotId:p.id,patch:{grid:v}})})):null,...roundRows(p,settings,number,refuse)]});return list}
 // One section for each axis.
 for(const [k,name] of AXES){
  if(k==='right'&&!p.traces.some(q=>q.axis==='right'))continue;const now=cfg[k];
  const limit=(side:'min'|'max')=>{const i=entry(name+(side==='min'?'下限':'上限'),now[side]===undefined?'':String(Number(now[side]!.toPrecision(7))),v=>{if(!v.trim()){settings(s=>{delete s[k][side]});return}const n=number(v);if(n!==undefined)settings(s=>{s[k][side]=n})},true);i.placeholder='自動';return i};
  const title=entry(name+'名稱',cfg.axisTitles?.[k]??'',v=>settings(s=>{const t={...s.axisTitles};if(v.trim())t[k]=v.trim();else delete t[k];s.axisTitles=t}));title.placeholder=auto[k]||'自動';title.title='上標寫 ^{2}，下標寫 _{21}，希臘字母寫 \\mu、\\Omega';
  const from=now.min===undefined?'自動':Number(now.min.toPrecision(4)),to=now.max===undefined?'自動':Number(now.max.toPrecision(4));
  list.push({key:k,name,note:now.min===undefined&&now.max===undefined?'自動範圍':`${from} – ${to}`,rows:[row('名稱',title,flag('反向',!!now.reversed,()=>settings(s=>{if(s[k].reversed)delete s[k].reversed;else s[k].reversed=true}),'從大到小')),row('範圍',limit('min'),el('span','b-dash','–'),limit('max'),flag('對數',now.scale==='log',()=>settings(s=>setScale(s,k,s[k].scale!=='log')))),
   ...axisRows(p,curves,k,name,a,style,settings,number,refuse),...(p.traces.length?breakRows(host,p,curves,[[k,name]],settings,number):[]),k==='x'?linkRow(host,p,curves):null]});
 }
 list.push(gridSection(a,p.traces.some(q=>q.axis==='right'),style,refuse));
 const insets=(p.insets??(p.inset?[p.inset]:[])).length;
 list.push({key:'refs',name:'參考線',note:cfg.references.length?cfg.references.length+' 條':'',rows:lineRows(p,curves,settings,number,refuse)},{key:'inset',name:'局部放大',note:insets?insets+' 個':'',rows:insetRows(host,p,curves,number)});
 return list.filter(s=>s.rows.length);
}
export const stylesLink=(run:(from:HTMLElement)=>void)=>el('div','b-actions',act('我的樣式',e=>run(e.currentTarget as HTMLElement)));
