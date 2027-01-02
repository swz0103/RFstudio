import {typedNumber} from '../../packages/model/typed-number';
import type {DrawnKind,Plot} from '../../packages/model/plot';
import {defaults,type Settings} from '../../packages/model/plot';
import {TIDY_LINE} from '../../packages/chart/multi';
import {isReflection,rfModeLabels,isTwoPortMetricMode,isAdvancedPhaseMode,type RfMode} from '../../packages/model/projection-version';
import {openContextMenu} from './menu';
import type {TracePatch} from '../../packages/app/plot-commands';
import {act,choice,el,entry,iconAct,refill} from './dom';
import type {Chosen} from './chart/chosen';
import {orderable} from './chart/curve-order';
import {lookSections} from './chart/look';
import {openAddCurve} from './chart/add-curve';
import {figureRows,previewChart} from './chart/figure-rows';
import {readyLooks} from './chart/ready-looks';
import {deed,deeds,pictures,reveal} from './picture-rows';
import {sectionList,sectionWith} from './sections';
import {richField,richNodes} from './rich-field';
import {lineButton,row} from './style-buttons';
import {combineRows} from './chart/combine';
import {MarkerPanel} from './chart/markers';
import {curveExtras} from './data/curve-extras';
import {symbolRows,withPoints} from './chart/symbols';
import type {BenchHost} from './host';
import {FIGURE_FILES,type FigureOutput} from './output';

const TABS=[['look','外觀'],['curves','曲線'],['marks','標記'],['file','檔案']] as const;
const SHOWN=[['line','只畫線','<path d="M3 13C9 2 15 16 23 5"/>'],['both','線與點','<path d="M4 13 10 6 16 11 22 5"/><g class="s"><circle cx="4" cy="13" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="11" r="2"/><circle cx="22" cy="5" r="2"/></g>'],['points','只畫點','<g class="s"><circle cx="4" cy="13" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="11" r="2"/><circle cx="22" cy="5" r="2"/></g>']] as const;
export type Tab=typeof TABS[number][0];
/** Everything about the figure in one place: how it looks, its curves, and the file it becomes. */
export class PropsPanel {
 readonly root=el('div','b-props');/** Fixes the window at the side. */pin:HTMLElement|null=null;private tab:Tab='look';private part='chart';private figure:number|undefined;private want='';private readonly marks:MarkerPanel;private values:ReadonlyMap<string,string>=new Map();
 constructor(private readonly host:BenchHost,private readonly current:()=>Plot|undefined,private readonly close:()=>void,private readonly out:FigureOutput,private readonly on:{readonly chosen:Chosen;/** Other curves were chosen here. */picked():void;draw(kind:DrawnKind):void}){this.marks=new MarkerPanel(host,()=>this.render())}
 /** The settings of the chosen curves. */
 select(){this.tab='curves';this.render()}
 /** One of the tabs, with the wanted setting ready for typing when the chart has it. */
 open(tab:Tab,label=''){this.tab=tab;this.want=label;this.render();if(label)this.focus(label)}
 show(label:string){this.open('look',label)}
 /** The section of one thing on the chart. */
 turn(part:string,at?:number){this.tab='look';this.part=part;this.figure=part==='drawn'?at:undefined;this.render();this.root.querySelector('.b-sec.on')?.scrollIntoView({block:'nearest'})}
 private focus(label:string){reveal(this.root.querySelector<HTMLElement>(`[aria-label="${CSS.escape(label)}"]`))}
 /** Live cursor values; updates text only so an open field keeps its focus. */
 showValues(values:ReadonlyMap<string,string>){this.values=values;for(const n of Array.from(this.root.querySelectorAll<HTMLElement>('[data-value]')))n.textContent=values.get(n.dataset.value!)??''}
 render(){
  const p=this.current(),host=this.host;if(!p){refill(this.root);return}
  const active=document.activeElement instanceof HTMLElement&&this.root.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null,scroll=this.root.querySelector('.b-props-body')?.scrollTop??0;
  const some=this.on.chosen.on(p),t=some.at(-1),also=some.map(q=>q.id).filter(id=>id!==t?.id);
  const settings=(change:(s:Settings)=>void)=>{const next=structuredClone(host.plots().find(q=>q.id===p.id)?.settings??defaults());change(next);if(!host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:next}}))this.render()};
  const trace=(patch:TracePatch)=>{if(t&&!host.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,also:patch.name===undefined?also:[],patch}))this.render()};
  const number=(text:string)=>{const v=typedNumber(text);if(!Number.isFinite(v)){host.report('請輸入數字');this.render();return undefined}return v};
  const refuse=(why:string)=>{host.report(why);this.render()},tabs=TABS.map(([k,n])=>{const b=act(n,()=>{this.tab=k;this.render()},'b-tab');b.setAttribute('aria-pressed',String(this.tab===k));return b}),body=el('div','b-props-body',...(this.tab==='curves'?this.curves(p,some,trace,number,refuse):this.tab==='marks'?this.marks.render(p,settings,refuse):this.tab==='file'?this.file(p):this.look(p,settings,number,refuse)));
  const {page}=this.out;
  refill(this.root,el('div','b-props-head',...tabs,this.pin,iconAct('close','關閉曲線圖細節',this.close)),body,el('div','b-props-out',act('輸出',()=>void this.out.image(p),'b-primary'),act('預覽',()=>previewChart(host,this.out,p.id),'b-second'),choice('檔案格式',FIGURE_FILES,page.format,v=>{this.out.set({format:v});host.redraw()})));
  body.scrollTop=scroll;if(active)this.focus(active);
 }
 private look(p:Plot,settings:(change:(s:Settings)=>void)=>void,number:(text:string)=>number|undefined,refuse:(why:string)=>void):HTMLElement[]{
  const list=lookSections(this.host,this.out,p,settings,number,refuse,{at:this.figure,pick:n=>{this.figure=n;this.render()},draw:this.on.draw});if(this.want){this.part=sectionWith(list,this.want)??this.part;this.want=''}
  if(this.part&&!list.some(s=>s.key===this.part))this.part='chart';
  return [readyLooks(this.host,p),sectionList(list,this.part,k=>{this.part=k;this.render()})];
 }
 private curves(p:Plot,some:Plot['traces'],trace:(patch:TracePatch)=>void,number:(text:string)=>number|undefined,refuse:(why:string)=>void):HTMLElement[]{
  const host=this.host,out:HTMLElement[]=[],t=some.at(-1),many=some.length>1,ids=some.map(q=>q.id),rest=ids.slice(0,-1),chosen=this.on.chosen;
  const list=el('div','b-curves');
  for(const [n,q] of p.traces.entries()){
   const on=ids.includes(q.id),b=act('',e=>{if(e.shiftKey&&t){const from=p.traces.indexOf(t);for(const o of p.traces.slice(Math.min(from,n),Math.max(from,n)+1))if(!ids.includes(o.id)||o===q)chosen.pick(o.id,true)}else{if(!chosen.has(t?.id??'')&&t)chosen.pick(t.id);chosen.pick(q.id,e.ctrlKey||e.metaKey)}this.on.picked();this.render()},'b-curve'+(on?' on':'')+(q.hidden?' off':''));b.setAttribute('aria-pressed',String(on));orderable(host,p.id,q.id,n,b,list,()=>{if(!chosen.has(q.id)){chosen.pick(q.id);this.on.picked();this.render()}return chosen.on(p).map(o=>o.id)});
   const mark=el('i','b-swatch');mark.style.background=q.color;const v=el('span','b-curve-value',this.values.get(q.id)??'');v.dataset.value=q.id;b.append(mark,el('span','b-curve-name',...richNodes(q.name)),v);b.title=q.name;list.append(b);
  }
  out.push(p.traces.length?list:el('p','b-note','從左邊的資料點一個參數，就會畫出來'));
  out.push(deeds(deed('plus','加曲線',e=>openAddCurve(host,p.id,e.currentTarget as HTMLElement))));
  if(t){
   const group=el('div','b-group'),net=t.derivation?undefined:host.parsed(t.sourceId)?.net;
   group.append(many?el('p','b-note',`改的是這 ${some.length} 條曲線`):row('名稱',richField(entry('曲線名稱',t.name,v=>trace({name:v})))));
   if(!many&&net&&!isTwoPortMetricMode(t.mode)){
    const options:[string,string][]=[];for(let i=0;i<net.ports;i++)for(let j=0;j<net.ports;j++)options.push([`${i},${j}`,`S${i+1}${j+1}`]);
    const view=(param:string,mode:string)=>{const was=`S${t.param.split(',').map(n=>Number(n)+1).join('')}`,now=`S${param.split(',').map(n=>Number(n)+1).join('')}`;
     if(!host.dispatch({type:'trace-view',plotId:p.id,traceId:t.id,param,mode})){this.render();return}
     // A name that still starts with the old parameter would now be wrong.
     if(was!==now&&t.name.startsWith(was))host.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,patch:{name:now+t.name.slice(was.length)}})};
    group.append(row('資料',choice('資料',options,t.param,v=>view(v,t.mode==='vswr'&&!isReflection(v)?'db':t.mode))));
    if(p.kind==='xy')group.append(row('格式',choice('格式',(Object.entries(rfModeLabels) as [RfMode,string][]).filter(([m])=>!isTwoPortMetricMode(m)&&(m!=='vswr'||isReflection(t.param))&&(!isAdvancedPhaseMode(m)&&m!=='vswr'||t.projectionVersion===2)),t.mode,v=>view(t.param,v))));
   }
   group.append(row('線',lineButton('',{color:t.color,width:t.width??(p.settings?.tidy?TIDY_LINE:1.8),dash:t.dash??''},c=>trace(c),refuse)),
    row('資料點',pictures('資料點',[...SHOWN,...(p.kind==='xy'?[['bars','長條','<path class="s" d="M5 9h4v6H5zM11 4h4v11h-4zM17 7h4v8h-4z"/>'] as const]:[])],t.display??'line',v=>trace({display:v,...withPoints(t,v,host.curves(p).find(c=>c.id===t.id)?.points.length??0)}))),...symbolRows(t,trace,number,refuse));
   if(!many)group.append(...curveExtras(host,p,t,trace,number,refuse));
   if(p.kind==='xy'&&!t.map)group.append(row('Y 軸',choice('Y 軸',[['left','左'],['right','右']],t.axis??'left',v=>trace({axis:v}))));
   group.append(deeds(deed(t.hidden?'eye':'eyeoff',t.hidden?'顯示':'隱藏',()=>trace({hidden:!t.hidden})),deed('bin',many?`移除這 ${some.length} 條`:'移除這條',()=>host.dispatch({type:'trace-remove',plotId:p.id,traceId:t.id,also:rest})),...many?[]:this.transfer(p,t)));
   out.push(group);
  }
  return out;
 }
 /** Copy or move a curve, with its markers, to another chart of the same kind. */
 private transfer(p:Plot,t:Plot['traces'][number]):HTMLElement[]{
  const to=this.host.plots().filter(q=>q.id!==p.id&&q.kind===p.kind);if(!to.length)return [];const go=(q:Plot,move:boolean)=>()=>{if(this.host.dispatch({type:'trace-transfer',plotId:p.id,traceId:t.id,targetId:q.id,move}))this.host.report(`已${move?'移':'複製'}到「${q.title}」`)};
  return [deed('send','放到別張圖',e=>{const r=(e.currentTarget as HTMLElement).getBoundingClientRect();openContextMenu([...to.map(q=>({label:`複製到「${q.title}」`,run:go(q,false)})),'-',...to.map(q=>({label:`移到「${q.title}」`,run:go(q,true)}))],r.left,r.bottom+4,'放到別張圖')})];
 }
 private file(p:Plot):HTMLElement[]{
  const {out,host}=this;
  return [el('div','',...figureRows(host,out,()=>this.render())),el('div','b-group'),deeds(deed('copy','複製圖片',()=>void out.copy(p)),deed('csv','CSV 數據',()=>void out.csv(p)),deed('print','列印',()=>out.print([p])),host.plots().length>1?deed('sheets',`全部 ${host.plots().length} 張`,()=>void out.all()):null),...combineRows(host,out,p)];
 }
}
