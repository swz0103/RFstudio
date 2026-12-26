import type {Plot} from '../../packages/model/plot';
import {defaults,type Settings} from '../../packages/model/plot';
import {appearancePreset,type Appearance,type ChartFont} from '../../packages/model/appearance';
import {benchPalette,LOOKS,lookAppearance,lookOf,originPalette} from '../../packages/model/origin-style';
import {renderPlot,TIDY_LINE} from '../../packages/chart/multi';
import {isReflection,rfModeLabels,isTwoPortMetricMode,isAdvancedPhaseMode,type RfMode} from '../../packages/model/projection-version';
import {fontOptions} from '../../packages/format/fonts';
import {openContextMenu} from './menu';
import type {TracePatch} from '../../packages/app/plot-commands';
import {act,choice,el,entry,iconAct,refill} from './dom';
import {flag,insetRows,lineRows,linkRow,numberRow,breakRows,roundRows,row,setScale,tickRow} from './chart/axes';
import {combineRows} from './chart/combine';
import {MarkerPanel} from './chart/markers';
import {openStyles} from './chart/styles';
import {curveExtras} from './data/curve-extras';
import {symbolRows,withPoints} from './chart/symbols';
import {arrange,DPI,english,LIMITS,USES} from './figure';
import type {BenchHost} from './host';
import type {FigureOutput} from './output';

export const DASH=[['','實線'],['5 3','虛線'],['1 3','點線'],['8 3 1 3','點虛線']] as const;
export const LEGEND=[['auto','自動避開曲線'],['top-right','右上'],['top-left','左上'],['bottom-right','右下'],['bottom-left','左下'],['none','不顯示']] as const;
const DASHES=['','5 3','1 3','8 3 1 3'];
export const INKS=[['bench','彩色'],['origin','Origin 色'],['mono','黑白']] as const;
export type Ink=typeof INKS[number][0];
export const inkOf=(ink:Ink,i:number)=>ink==='mono'?{color:i<4?'#000000':'#808080',dash:DASHES[i%4]}:{color:ink==='origin'?originPalette[i%originPalette.length]:benchPalette[i%benchPalette.length],dash:''};
export const inkNow=(p:Plot):Ink|''=>INKS.find(([k])=>p.traces.every((t,i)=>{const c=inkOf(k,i);return t.color.toLowerCase()===c.color&&(t.dash??'')===c.dash}))?.[0]??'';
export function setInk(host:BenchHost,p:Plot,v:Ink){const q=structuredClone(p);q.traces.forEach((t,i)=>Object.assign(t,inkOf(v,i)));host.dispatch({type:'replace',plots:host.plots().map(o=>o.id===p.id?q:o)})}
export function setLegend(s:Settings,v:string){s.legendAuto=v==='auto';if(v!=='auto')s.legend=v as Settings['legend'];else if(s.legend==='none'||s.legend==='bottom')s.legend='top-right';delete s.legendPosition}
const TABS=[['look','外觀'],['curves','曲線'],['marks','標記'],['file','檔案']] as const;
export type Tab=typeof TABS[number][0];
/** Everything about the figure in one place: how it looks, its curves, and the file it becomes. */
export class PropsPanel {
 readonly root=el('div','b-props');/** Fixes the window at the side. */pin:HTMLElement|null=null;private tab:Tab='look';private trace='';private readonly marks:MarkerPanel;private values:ReadonlyMap<string,string>=new Map();
 constructor(private readonly host:BenchHost,private readonly current:()=>Plot|undefined,private readonly close:()=>void,private readonly out:FigureOutput){this.marks=new MarkerPanel(host,()=>this.render())}
 /** The curve the settings belong to. */
 get curve(){return this.trace}
 select(traceId:string){this.trace=traceId;this.tab='curves';this.render()}
 /** One of the tabs, with the wanted setting ready for typing when the chart has it. */
 open(tab:Tab,label?:string){this.tab=tab;this.render();if(label)this.focus(label)}
 show(label:string){this.tab='look';this.render();this.focus(label)}
 private focus(label:string){this.root.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.focus()}
 /** Live cursor values; updates text only so an open field keeps its focus. */
 showValues(values:ReadonlyMap<string,string>){this.values=values;for(const n of Array.from(this.root.querySelectorAll<HTMLElement>('[data-value]')))n.textContent=values.get(n.dataset.value!)??''}
 render(){
  const p=this.current(),host=this.host;if(!p){refill(this.root);return}
  const active=document.activeElement instanceof HTMLElement&&this.root.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null,scroll=this.root.querySelector('.b-props-body')?.scrollTop??0;
  if(!p.traces.some(t=>t.id===this.trace))this.trace=p.traces[0]?.id??'';
  const cfg=p.settings??defaults(),t=p.traces.find(t=>t.id===this.trace);
  const settings=(change:(s:Settings)=>void)=>{const next=structuredClone(cfg);change(next);if(!host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:next}}))this.render()};
  const trace=(patch:TracePatch)=>{if(t&&!host.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,patch}))this.render()};
  const number=(text:string)=>{const v=Number(text.replace('−','-').trim());if(!text.trim()||!Number.isFinite(v)){host.report('請輸入數字');this.render();return undefined}return v};
  const tabs=TABS.map(([k,n])=>{const b=act(n,()=>{this.tab=k;this.render()},'b-tab');b.setAttribute('aria-pressed',String(this.tab===k));return b}),body=el('div','b-props-body',...(this.tab==='curves'?this.curves(p,t,trace,number):this.tab==='marks'?this.marks.render(p):this.tab==='file'?this.file(p):this.look(p,settings,number)));
  const {page}=this.out;
  refill(this.root,el('div','b-props-head',...tabs,this.pin,iconAct('close','關閉圖表細節',this.close)),body,el('div','b-props-out',act(page.format==='pdf'?'輸出 PDF':'輸出',()=>void this.out.image(p),'b-primary'),el('span','b-note',`${page.format.toUpperCase()}　${page.widthMm} × ${page.heightMm} mm`)));
  body.scrollTop=scroll;if(active)this.focus(active);
 }
 private curves(p:Plot,t:Plot['traces'][number]|undefined,trace:(patch:TracePatch)=>void,number:(text:string)=>number|undefined):HTMLElement[]{
  const host=this.host,out:HTMLElement[]=[];
  const list=el('div','b-curves');
  for(const q of p.traces){
   const b=act('',()=>{this.trace=q.id;this.render()},'b-curve'+(q.id===this.trace?' on':'')+(q.hidden?' off':''));b.setAttribute('aria-pressed',String(q.id===this.trace));
   const mark=el('i','b-swatch');mark.style.background=q.color;const v=el('span','b-curve-value',this.values.get(q.id)??'');v.dataset.value=q.id;b.append(mark,el('span','b-curve-name',q.name),v);b.title=q.name;list.append(b);
  }
  out.push(p.traces.length?list:el('p','b-note','從左邊的資料點一個參數，就會畫出來'));
  if(t){
   const group=el('div','b-group'),net=t.derivation?undefined:host.parsed(t.sourceId)?.net;
   group.append(row('名稱',entry('曲線名稱',t.name,v=>trace({name:v}))));
   if(net&&!isTwoPortMetricMode(t.mode)){
    const options:[string,string][]=[];for(let i=0;i<net.ports;i++)for(let j=0;j<net.ports;j++)options.push([`${i},${j}`,`S${i+1}${j+1}`]);
    const view=(param:string,mode:string)=>{const was=`S${t.param.split(',').map(n=>Number(n)+1).join('')}`,now=`S${param.split(',').map(n=>Number(n)+1).join('')}`;
     if(!host.dispatch({type:'trace-view',plotId:p.id,traceId:t.id,param,mode})){this.render();return}
     // A name that still starts with the old parameter would now be wrong.
     if(was!==now&&t.name.startsWith(was))host.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,patch:{name:now+t.name.slice(was.length)}})};
    group.append(row('資料',choice('資料',options,t.param,v=>view(v,t.mode==='vswr'&&!isReflection(v)?'db':t.mode))));
    if(p.kind==='xy')group.append(row('格式',choice('格式',(Object.entries(rfModeLabels) as [RfMode,string][]).filter(([m])=>!isTwoPortMetricMode(m)&&(m!=='vswr'||isReflection(t.param))&&(!isAdvancedPhaseMode(m)&&m!=='vswr'||t.projectionVersion===2)),t.mode,v=>view(t.param,v))));
   }
   const color=el('input','b-color');color.type='color';color.value=t.color;color.setAttribute('aria-label','顏色');color.onchange=()=>trace({color:color.value});
   group.append(row('顏色',color),row('線寬',entry('線寬',String(t.width??(p.settings?.tidy?TIDY_LINE:1.8)),v=>{const n=number(v);if(n!==undefined)trace({width:n})},true)),row('線型',choice('線型',DASH,t.dash??'',v=>trace({dash:v}))),
    row('資料點',choice('資料點',[['line','只畫線'],['both','線與點'],['points','只畫點'],...(p.kind==='xy'?[['bars','長條'] as const]:[])],t.display??'line',v=>trace({display:v,...withPoints(t,v,host.curves(p).find(c=>c.id===t.id)?.points.length??0)}))),...symbolRows(t,trace,number));
   group.append(...curveExtras(host,p,t,trace,number));
   if(p.kind==='xy'&&!t.map)group.append(row('Y 軸',choice('Y 軸',[['left','左'],['right','右']],t.axis??'left',v=>trace({axis:v}))));
   group.append(el('div','b-actions',act(t.hidden?'顯示':'隱藏',()=>trace({hidden:!t.hidden})),act('移除這條',()=>host.dispatch({type:'trace-remove',plotId:p.id,traceId:t.id})),...this.transfer(p,t)));
   out.push(group);
  }
  return out;
 }
 /** Copy or move a curve, with its markers, to another chart of the same kind. */
 private transfer(p:Plot,t:Plot['traces'][number]):HTMLElement[]{
  const to=this.host.plots().filter(q=>q.id!==p.id&&q.kind===p.kind);if(!to.length)return [];const go=(q:Plot,move:boolean)=>()=>{if(this.host.dispatch({type:'trace-transfer',plotId:p.id,traceId:t.id,targetId:q.id,move}))this.host.report(`已${move?'移':'複製'}到「${q.title}」`)};
  return [act('放到別張圖',e=>{const r=(e.currentTarget as HTMLElement).getBoundingClientRect();openContextMenu([...to.map(q=>({label:`複製到「${q.title}」`,run:go(q,false)})),'-',...to.map(q=>({label:`移到「${q.title}」`,run:go(q,true)}))],r.left,r.bottom+4,'放到別張圖')})];
 }
 private look(p:Plot,settings:(change:(s:Settings)=>void)=>void,number:(text:string)=>number|undefined):HTMLElement[]{
  const host=this.host,cfg=p.settings??defaults(),curves=host.curves(p),out:HTMLElement[]=[],key=p.kind==='xy'?'appearance':'rfAppearance',a:Appearance=cfg[key]??appearancePreset('standard'),style=(change:Partial<Appearance>)=>settings(s=>{s[key]={...a,...change}});
  if(p.kind==='xy'){
   const looks=el('div','b-looks');
   for(const [k,n] of LOOKS){
    const b=act('',()=>settings(s=>{s.appearance=lookAppearance(k,a);s.tidy=true}),'b-look',n),face=el('span','b-look-face'),q:Plot={...p,id:`${p.id}-${k}`,aspectRatio:undefined,markers:[],inset:undefined,insets:undefined,settings:{...cfg,appearance:{...lookAppearance(k,a),title:false},tidy:true,legend:'none',legendAuto:false,notes:[]}};
    try{face.innerHTML=renderPlot(q,curves,false,arrange(q,curves,{width:200,height:150}))}catch{/* the chart itself says why */}
    b.append(face,el('span','',n));b.setAttribute('aria-pressed',String(lookOf(a)===k));looks.append(b);
   }
   out.push(looks);
  }
  const list=el('div','b-group'),{page}=this.out;
  if(p.traces.length&&p.traces.every(t=>!t.derivation&&!!host.parsed(t.sourceId)?.net&&(p.kind!=='xy'||!isTwoPortMetricMode(t.mode)&&!isAdvancedPhaseMode(t.mode))))list.append(row('圖表類型',choice('圖表類型',[['xy','直角座標'],['smith','史密斯圖'],['polar','極座標']] as const,p.kind,kind=>{if(!host.dispatch({type:'plot-edit',plotId:p.id,patch:{kind}}))this.render()})));
  const pt=entry('字級',String(page.pt),v=>{const n=number(v),[lo,hi]=LIMITS.pt;if(n===undefined)return;if(n<lo||n>hi){host.report(`字級要在 ${lo} 到 ${hi} 之間`);this.render();return}this.out.set({pt:n});host.redraw()},true);pt.dataset.narrow='';pt.title='印在紙上的大小 (pt)';
  list.append(row('文字',choice('字體',[...fontOptions,...(fontOptions.some(([k])=>k===a.font)?[]:[[a.font,'預設']])] as [ChartFont,string][],a.font,v=>style({font:v})),pt,el('span','b-dash','pt')));
  const ink=inkNow(p);
  if(p.traces.length)list.append(row('配色',choice('配色',[...(ink?[]:[['','自訂']]),...INKS] as [Ink|'',string][],ink,v=>{if(v)setInk(host,p,v)})));
  list.append(row('圖例',choice('圖例',[...LEGEND,...(cfg.legend==='bottom'&&!cfg.legendAuto?[['bottom','下方']]:[])] as [string,string][],cfg.legendAuto?'auto':cfg.legend,v=>settings(s=>setLegend(s,v)))));
  if(p.traces.length&&(cfg.legendAuto||cfg.legend!=='none')){
   const now=cfg.legendStyle??{background:'#ffffff',opacity:.94,border:true,columns:0},set=(change:Partial<typeof now>)=>settings(s=>{s.legendStyle={...now,...change}}),paint=el('input','b-color');paint.type='color';paint.value=now.background;paint.setAttribute('aria-label','圖例底色');paint.onchange=()=>set({background:paint.value,opacity:1});
   list.append(row('圖例樣式',flag('外框',now.border,()=>set({border:!now.border})),flag('底色',now.opacity>0,()=>set({opacity:now.opacity>0?0:1})),now.opacity>0?paint:null));
   if(p.traces.length>1)list.append(row('圖例欄數',choice('圖例欄數',[['0','自動'],...[1,2,3,4,5].map(n=>[String(n),n+' 欄'] as const)] as [string,string][],String(now.columns),v=>set({columns:Number(v)}))));
  }
  if(p.kind==='smith')list.append(row('格線',choice('格線',[['z','阻抗 Z'],['y','導納 Y'],['zy','Z 與 Y']],p.grid,v=>{host.dispatch({type:'plot-edit',plotId:p.id,patch:{grid:v}})})));
  if(p.kind!=='xy')list.append(...roundRows(p,settings,number));
  const fonts=[...fontOptions,...(a.textFont&&!fontOptions.some(([k])=>k===a.textFont)?[[a.textFont,'預設'] as const]:[])] as [ChartFont,string][];
  list.append(row('名稱字體',choice('名稱字體',[['','和文字相同'],...fonts] as [ChartFont|'',string][],a.textFont??'',v=>settings(s=>{const q={...a};if(v)q.textFont=v;else delete q.textFont;s[key]=q}))));list.lastElementChild!.setAttribute('title','圖名、軸名稱、圖例和圖上的文字');
  list.append(row('圖名',entry('圖名',p.title,v=>{host.dispatch({type:'plot-edit',plotId:p.id,patch:{title:v}})}),flag('顯示',a.title,()=>style({title:!a.title}))));out.push(list);
  if(p.kind==='xy'){
   const axes=el('div','b-group'),auto:Record<string,string>={};
   const one=(v:(string|undefined)[])=>{const u=[...new Set(v.filter((x):x is string=>!!x))];return u.length===1?u[0]:''};
   auto.x=one(curves.map(c=>c.xLabel));auto.left=one(curves.filter(c=>c.axis!=='right').map(c=>c.yLabel));auto.right=one(curves.filter(c=>c.axis==='right').map(c=>c.yLabel));
   for(const [k,name] of [['x','X 軸'],['left','Y 軸'],['right','右 Y 軸']] as const){
    if(k==='right'&&!p.traces.some(q=>q.axis==='right'))continue;const now=cfg[k];
    const limit=(side:'min'|'max')=>{const i=entry(name+(side==='min'?'下限':'上限'),now[side]===undefined?'':String(Number(now[side]!.toPrecision(7))),v=>{if(!v.trim()){settings(s=>{delete s[k][side]});return}const n=number(v);if(n!==undefined)settings(s=>{s[k][side]=n})},true);i.placeholder='自動';return i};
    const title=entry(name+'名稱',cfg.axisTitles?.[k]??'',v=>settings(s=>{const t={...s.axisTitles};if(v.trim())t[k]=v.trim();else delete t[k];s.axisTitles=t}));title.placeholder=auto[k]||'自動';title.title='上標寫 ^{2}，下標寫 _{21}，希臘字母寫 \\mu、\\Omega';
    axes.append(row(name,title,flag('反向',!!now.reversed,()=>settings(s=>{if(now.reversed)delete s[k].reversed;else s[k].reversed=true}),'從大到小')),row('範圍',limit('min'),el('span','b-dash','–'),limit('max'),flag('對數',now.scale==='log',()=>settings(s=>setScale(s,k,now.scale!=='log')))),numberRow(name,now,k,settings,number));
   }
   if(p.traces.length)axes.append(...breakRows(host,p,curves,([['x','X 軸'],['left','Y 軸'],['right','右 Y 軸']] as const).filter(([k])=>k!=='right'||p.traces.some(q=>q.axis==='right')),settings,number));
   const ticks=tickRow(a,style),link=linkRow(host,p,curves);if(ticks)axes.append(ticks);if(link)axes.append(link);
   const keys=(['x','left','right'] as const).filter(k=>auto[k]&&english(auto[k])!==auto[k]),on=keys.length>0&&keys.every(k=>cfg.axisTitles?.[k]===english(auto[k]));
   if(keys.length)axes.append(row('語言',flag('中文',!on,()=>settings(s=>{const t={...s.axisTitles};for(const k of keys)delete t[k];s.axisTitles=t})),flag('English',on,()=>settings(s=>{const t={...s.axisTitles};for(const k of keys)t[k]=english(auto[k]);s.axisTitles=t}))));
   out.push(axes);const zoom=[...lineRows(p,curves,settings,number),...insetRows(host,p,curves,number)];if(zoom.length)out.push(el('div','b-group',...zoom));
  }
  out.push(el('div','b-actions',act('我的樣式',e=>openStyles(host,p,e.currentTarget as HTMLElement))));return out;
 }
 private file(p:Plot):HTMLElement[]{
  const {out,host}=this,{page}=out,set=(change:Parameters<FigureOutput['set']>[0])=>{out.set(change);host.redraw()},use=(Object.keys(USES) as (keyof typeof USES)[]).find(k=>USES[k][1]===page.widthMm&&USES[k][2]===page.heightMm)??'own';
  const size=(k:'widthMm'|'heightMm',label:string)=>entry(label,String(page[k]),v=>{const n=Number(v),[lo,hi]=LIMITS[k];if(!(n>=lo&&n<=hi)){host.report(`${label}要在 ${lo} 到 ${hi} 之間`);this.render();return}set({[k]:n})},true);
  const clear=act('透明',()=>set({clear:!page.clear}),'b-flag');clear.setAttribute('aria-pressed',String(page.clear));
  const list=el('div','',row('用途',choice('用途',[...(Object.keys(USES) as (keyof typeof USES)[]).map(k=>[k,USES[k][0]] as const),['own','自訂'] as const],use,v=>{if(v==='own')return;const [,widthMm,heightMm,pt]=USES[v];set({widthMm,heightMm,pt})})),
   row('大小',size('widthMm','寬'),el('span','b-dash','×'),size('heightMm','高'),el('span','b-dash','mm')),row('格式',choice('格式',[['png','PNG 圖片'],['svg','SVG 向量圖'],['pdf','PDF 向量圖']] as const,page.format,v=>set({format:v}))),
   page.format==='png'?row('解析度',choice('解析度',DPI.map(v=>[String(v),v+' dpi'] as const),String(page.dpi),v=>set({dpi:Number(v)}))):null,row('底色',clear));
  return [list,el('div','b-group'),el('div','b-actions',act('複製圖片',()=>void out.copy(p)),act('CSV 數據',()=>void out.csv(p)),act('列印',()=>out.print([p])),host.plots().length>1?act(`全部 ${host.plots().length} 張`,()=>void out.all()):null),...combineRows(host,out,p)];
 }
}
