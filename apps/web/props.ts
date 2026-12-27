import type {Plot} from '../../packages/model/plot';
import {defaults,type Settings} from '../../packages/model/plot';
import {TIDY_LINE} from '../../packages/chart/multi';
import {isReflection,rfModeLabels,isTwoPortMetricMode,isAdvancedPhaseMode,type RfMode} from '../../packages/model/projection-version';
import {openContextMenu} from './menu';
import type {TracePatch} from '../../packages/app/plot-commands';
import {act,choice,el,entry,iconAct,refill} from './dom';
import {lookSections,stylesLink} from './chart/look';
import {sectionList,sectionWith} from './sections';
import {lineButton,row} from './style-buttons';
import {combineRows} from './chart/combine';
import {MarkerPanel} from './chart/markers';
import {openStyles} from './chart/styles';
import {curveExtras} from './data/curve-extras';
import {symbolRows,withPoints} from './chart/symbols';
import {DPI,LIMITS,USES} from './figure';
import type {BenchHost} from './host';
import {FIGURE_FILES,type FigureOutput} from './output';

const TABS=[['look','外觀'],['curves','曲線'],['marks','標記'],['file','檔案']] as const;
export type Tab=typeof TABS[number][0];
/** Everything about the figure in one place: how it looks, its curves, and the file it becomes. */
export class PropsPanel {
 readonly root=el('div','b-props');/** Fixes the window at the side. */pin:HTMLElement|null=null;private tab:Tab='look';private trace='';private part='chart';private want='';private readonly marks:MarkerPanel;private values:ReadonlyMap<string,string>=new Map();
 constructor(private readonly host:BenchHost,private readonly current:()=>Plot|undefined,private readonly close:()=>void,private readonly out:FigureOutput){this.marks=new MarkerPanel(host,()=>this.render())}
 /** The curve the settings belong to. */
 get curve(){return this.trace}
 select(traceId:string){this.trace=traceId;this.tab='curves';this.render()}
 /** One of the tabs, with the wanted setting ready for typing when the chart has it. */
 open(tab:Tab,label=''){this.tab=tab;this.want=label;this.render();if(label)this.focus(label)}
 show(label:string){this.open('look',label)}
 /** The section of one thing on the chart. */
 turn(part:string){this.tab='look';this.part=part;this.render();this.root.querySelector('.b-sec.on')?.scrollIntoView({block:'nearest'})}
 private focus(label:string){this.root.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.focus()}
 /** Live cursor values; updates text only so an open field keeps its focus. */
 showValues(values:ReadonlyMap<string,string>){this.values=values;for(const n of Array.from(this.root.querySelectorAll<HTMLElement>('[data-value]')))n.textContent=values.get(n.dataset.value!)??''}
 render(){
  const p=this.current(),host=this.host;if(!p){refill(this.root);return}
  const active=document.activeElement instanceof HTMLElement&&this.root.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null,scroll=this.root.querySelector('.b-props-body')?.scrollTop??0;
  if(!p.traces.some(t=>t.id===this.trace))this.trace=p.traces[0]?.id??'';
  const t=p.traces.find(t=>t.id===this.trace);
  const settings=(change:(s:Settings)=>void)=>{const next=structuredClone(host.plots().find(q=>q.id===p.id)?.settings??defaults());change(next);if(!host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:next}}))this.render()};
  const trace=(patch:TracePatch)=>{if(t&&!host.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,patch}))this.render()};
  const number=(text:string)=>{const v=Number(text.replace('−','-').trim());if(!text.trim()||!Number.isFinite(v)){host.report('請輸入數字');this.render();return undefined}return v};
  const refuse=(why:string)=>{host.report(why);this.render()},tabs=TABS.map(([k,n])=>{const b=act(n,()=>{this.tab=k;this.render()},'b-tab');b.setAttribute('aria-pressed',String(this.tab===k));return b}),body=el('div','b-props-body',...(this.tab==='curves'?this.curves(p,t,trace,number,refuse):this.tab==='marks'?this.marks.render(p,settings,refuse):this.tab==='file'?this.file(p):this.look(p,settings,number,refuse)));
  const {page}=this.out;
  refill(this.root,el('div','b-props-head',...tabs,this.pin,iconAct('close','關閉圖表細節',this.close)),body,el('div','b-props-out',act('輸出',()=>void this.out.image(p),'b-primary'),choice('檔案格式',FIGURE_FILES,page.format,v=>{this.out.set({format:v});host.redraw()}),el('span','b-note',`${page.widthMm} × ${page.heightMm} mm`)));
  body.scrollTop=scroll;if(active)this.focus(active);
 }
 private look(p:Plot,settings:(change:(s:Settings)=>void)=>void,number:(text:string)=>number|undefined,refuse:(why:string)=>void):HTMLElement[]{
  const list=lookSections(this.host,this.out,p,settings,number,refuse);if(this.want){this.part=sectionWith(list,this.want)??this.part;this.want=''}
  if(this.part&&!list.some(s=>s.key===this.part))this.part='chart';
  return [sectionList(list,this.part,k=>{this.part=k;this.render()}),stylesLink(from=>openStyles(this.host,p,from))];
 }
 private curves(p:Plot,t:Plot['traces'][number]|undefined,trace:(patch:TracePatch)=>void,number:(text:string)=>number|undefined,refuse:(why:string)=>void):HTMLElement[]{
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
   group.append(row('線',lineButton('',{color:t.color,width:t.width??(p.settings?.tidy?TIDY_LINE:1.8),dash:t.dash??''},c=>trace(c),refuse)),
    row('資料點',choice('資料點',[['line','只畫線'],['both','線與點'],['points','只畫點'],...(p.kind==='xy'?[['bars','長條'] as const]:[])],t.display??'line',v=>trace({display:v,...withPoints(t,v,host.curves(p).find(c=>c.id===t.id)?.points.length??0)}))),...symbolRows(t,trace,number,refuse));
   group.append(...curveExtras(host,p,t,trace,number,refuse));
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
 private file(p:Plot):HTMLElement[]{
  const {out,host}=this,{page}=out,set=(change:Parameters<FigureOutput['set']>[0])=>{out.set(change);host.redraw()},use=(Object.keys(USES) as (keyof typeof USES)[]).find(k=>USES[k][1]===page.widthMm&&USES[k][2]===page.heightMm)??'own';
  const size=(k:'widthMm'|'heightMm',label:string)=>entry(label,String(page[k]),v=>{const n=Number(v),[lo,hi]=LIMITS[k];if(!(n>=lo&&n<=hi)){host.report(`${label}要在 ${lo} 到 ${hi} 之間`);this.render();return}set({[k]:n})},true);
  const clear=act('透明',()=>set({clear:!page.clear}),'b-flag');clear.setAttribute('aria-pressed',String(page.clear));
  const list=el('div','',row('用途',choice('用途',[...(Object.keys(USES) as (keyof typeof USES)[]).map(k=>[k,USES[k][0]] as const),['own','自訂'] as const],use,v=>{if(v==='own')return;const [,widthMm,heightMm,pt]=USES[v];set({widthMm,heightMm,pt})})),
   row('大小',size('widthMm','寬'),el('span','b-dash','×'),size('heightMm','高'),el('span','b-dash','mm')),
   page.format==='png'?row('解析度',choice('解析度',DPI.map(v=>[String(v),v+' dpi'] as const),String(page.dpi),v=>set({dpi:Number(v)}))):null,row('底色',clear));
  return [list,el('div','b-group'),el('div','b-actions',act('複製圖片',()=>void out.copy(p)),act('CSV 數據',()=>void out.csv(p)),act('列印',()=>out.print([p])),host.plots().length>1?act(`全部 ${host.plots().length} 張`,()=>void out.all()):null),...combineRows(host,out,p)];
 }
}
