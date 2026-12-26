import type {Curve,Plot} from '../../packages/chart/multi';
import {renderPlot} from '../../packages/chart/multi';
import {defaults} from '../../packages/model/plot';
import type {DisplaySize} from '../../packages/model/plot-geometry';
import {openContextMenu} from './menu';
import {attachLegend} from './chart/legend';
import {attachView} from './chart/view';
import {act,el,entry,iconAct,press,refill} from './dom';
import {FileList,columnTrace,networkTrace,newPlot,parameterGrid,shortName} from './files';
import {tableChoice} from '../../packages/app/resolve-plot';
import type {TablePlace} from './data-page';
import type {BenchHost} from './host';
import {attachNotes,signs} from './notes';
import {PropsPanel,type Tab} from './props';
import {attachReadout} from './readout';
import {arrange,pageSize} from './figure';
import type {FigureOutput} from './output';

const LARGEST=2.2;
const KEEP='rf-studio-bench-drawers';
type Side='data'|'style';
/** Chart page: the drawing fills the sheet, files on the left and style on the right slide in beside it. */
export class ChartPage {
 readonly root=el('section','b-page b-chart');
 private readonly stage=el('div','b-stage');private readonly plots=el('div');private readonly tabs=el('div','b-tabs');
 private readonly left=el('aside','b-drawer left');private readonly right=el('aside','b-drawer right');
 private readonly files:FileList;private readonly props:PropsPanel;private readonly bar:Record<string,HTMLButtonElement>={};
 private open=new Set<Side>();private boxing=false;/** Point shown because the table asked for it. */private marked?:{plot:string;traceId:string;index:number}|undefined;
 constructor(private readonly host:BenchHost,private readonly out:FigureOutput,/** Show one value in the table. */private readonly table:(id:string,at:TablePlace)=>void){
  this.files=new FileList(host,()=>{},s=>parameterGrid(host,s,()=>this.current()));
  this.props=new PropsPanel(host,()=>this.current(),()=>this.toggle('style',false),out);
  this.left.setAttribute('aria-label','資料');this.right.setAttribute('aria-label','樣式');
  this.left.append(el('div','b-panel-head',el('h2','','資料'),iconAct('close','收合資料',()=>this.toggle('data',false))),this.files.root);this.right.append(this.props.root);
  const b=this.bar;b.data=act('資料',()=>this.toggle('data'),'b-tab b-side');b.style=act('樣式',()=>this.toggle('style'),'b-tab b-side');
  b.undo=iconAct('undo','復原 (Ctrl+Z)',()=>host.undo());b.redo=iconAct('redo','重做 (Ctrl+Y)',()=>host.redo());
  b.box=iconAct('box','框選放大',()=>this.tool(this.boxing?'scroll':'box'));b.fit=iconAct('fit','看全部',()=>this.fit());
  this.plots.id='plots';this.stage.append(this.plots);
  this.root.append(this.left,el('div','b-center',this.stage,el('div','b-bar',b.data,el('div','b-bar-mid',this.tabs),el('div','b-tools',b.undo,b.redo,b.box,b.fit),b.style)),this.right);
  try{for(const s of JSON.parse(localStorage.getItem(KEEP)??'[]') as Side[])if(s==='data'||s==='style')this.open.add(s)}catch{/* preference only */}
  this.sides();
  let timer=0;const fit=()=>{clearTimeout(timer);timer=window.setTimeout(()=>{if(!this.stage.clientWidth||this.drawn===this.stageSize())return;if(host.busy())fit();else this.draw()},60)};new ResizeObserver(fit).observe(this.stage);
 }
 /** Stage size the chart was last drawn for; drawing again for the same size would only wipe the cursor. */
 private drawn='';private stageSize(){return this.stage.clientWidth+'x'+this.stage.clientHeight}
 /** With a single chart there is nothing to overview, so it is always the open one. */
 get view(){const plots=this.host.plots();return this.host.plotView()??(plots.length===1?plots[0].id:undefined)}
 current():Plot|undefined{const id=this.view;return this.host.plots().find(p=>p.id===id)}
 private get area():DisplaySize|undefined{const w=this.stage.clientWidth,h=this.stage.clientHeight;return w>60&&h>60?{width:w,height:h}:undefined}
 /** The style drawer is where a figure is made, so the stage then shows the sheet that will be written. */
 private get paper(){const p=this.current();return !!p&&p.traces.length>0&&p.aspectRatio===undefined&&this.open.has('style')}
 get display():DisplaySize|undefined{const p=this.current(),box=this.area;if(!p||!box)return box;return arrange(p,this.host.curves(p),this.paper?pageSize(p,this.out.page):box)}
 private sides(){for(const [s,n] of [['data',this.left],['style',this.right]] as const){n.hidden=!this.open.has(s)||s==='style'&&!this.current();this.bar[s].setAttribute('aria-pressed',String(this.open.has(s)))}}
 toggle(side:Side,on=!this.open.has(side)){if(this.open.has(side)===on)return;if(on)this.open.add(side);else this.open.delete(side);this.sides();this.panels();if(side==='style')this.draw();this.blank();try{localStorage.setItem(KEEP,JSON.stringify([...this.open]))}catch{/* preference only */}}
 /** Open the style drawer at one of its tabs. False when there is no chart to style. */
 style(tab:Tab,label?:string):boolean{if(!this.current())return false;this.toggle('style',true);this.props.open(tab,label);return true}
 private tool(mode:'scroll'|'box'){this.boxing=mode==='box';this.draw();this.update()}
 private fit(){const p=this.current();if(!p)return;const s=structuredClone(p.settings??defaults());for(const k of ['x','left','right'] as const)s[k]={scale:s[k].scale};delete s.rfRadius;this.host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:s}})}
 add(kind:Plot['kind']='xy'){const p=newPlot(this.host,kind);if(this.host.dispatch({type:'add',plot:p},p.id))this.toggle('data',true)}
 private readonly events=(p:Plot)=>({
  pick:(t:import('./chart/pick').FormatTarget|null)=>{if(this.boxing||!t)return;this.toggle('style',true);if(t.kind==='curve')this.props.select(t.traceId);else this.props.show(t.kind==='legend'?'圖例':t.axis==='x'?'X 軸下限':t.axis==='left'?'Y 軸下限':'右 Y 軸下限')},
  values:(_:string,v:ReadonlyMap<string,string>)=>this.props.showValues(v),
  menu:(e:MouseEvent,hit:{traceId:string;index:number}|null,at:{x:number;y:number}|null)=>{const h=this.host;openContextMenu([
   ...(hit&&this.place(p,hit)?[{label:'看這一列數值',run:()=>{const q=this.place(p,hit)!;this.table(q.id,q.at)}},'-' as const]:[]),
   ...(hit?[{label:'加標記',run:()=>{h.dispatch({type:'marker-add',plotId:p.id,traceId:hit.traceId,index:hit.index})}}]:[]),
   ...(at?[{label:'加文字',run:()=>this.note(p,at,e)}]:[]),
   ...(p.markers.length?[{label:'移除全部標記',run:()=>{const q=structuredClone(p);q.markers=[];h.dispatch({type:'replace',plots:h.plots().map(v=>v.id===p.id?q:v)})}}]:[]),
   {label:'改樣式',run:()=>{this.toggle('style',true);if(hit)this.props.select(hit.traceId)}},'-',
   {label:'框選放大',run:()=>this.tool('box')},{label:'看全部',run:()=>this.fit()},'-',
   {label:'複製圖片',run:()=>void this.copy(p)},{label:'輸出',run:()=>void this.out.image(p)}],e.clientX,e.clientY,'圖表')},
 });
 /** Where the numbers of a point stand; a curve made from others has no row of its own. */
 private place(p:Plot,hit:{traceId:string;index:number}):{id:string;at:TablePlace}|undefined{
  const t=p.traces.find(q=>q.id===hit.traceId);if(!t||t.derivation||t.bins!==undefined||t.map)return undefined;const d=this.host.parsed(t.sourceId);if(!d)return undefined;
  if(d.net)return {id:t.sourceId,at:{row:hit.index,param:t.param,sheet:0,x:0}};const {sheet,x}=tableChoice(t.mode);return {id:t.sourceId,at:{row:hit.index,param:t.param,sheet,x}};
 }
 /** Mark one value of a table in the chart that shows it; without such a chart a new one is made. */
 locate(id:string,at:TablePlace){
  const h=this.host,s=h.sources().find(q=>q.id===id),net=!!h.parsed(id)?.net;if(!s)return;
  const own=(p:Plot,exact:boolean)=>p.traces.find(t=>{const q=!t.hidden&&t.sourceId===id&&this.place(p,{traceId:t.id,index:at.row})?.at;return !!q&&(net||q.sheet===at.sheet)&&(!exact||q.param===at.param&&(net||q.x===at.x))}),plots=[...h.plots()].sort((a,b)=>Number(b.id===this.view)-Number(a.id===this.view));
  let p=plots.find(q=>own(q,true))??(net?plots.find(q=>own(q,false)):undefined),t=p&&(own(p,true)??own(p,false));
  if(!p||!t){p=newPlot(h,'xy',shortName(s));const [i,j]=at.param.split(',').map(Number);p.traces.push(t=net?networkTrace(h,p,s,i,j):columnTrace(h,p,s,at.sheet,at.x,Number(at.param),h.parsed(id)?.sheets?.[at.sheet]?.columns[Number(at.param)]??h.parsed(id)?.table?.columns[Number(at.param)]??'數值'));if(!h.dispatch({type:'add',plot:p},p.id))return}
  else if(this.view!==p.id)h.openPlot(p.id);
  this.marked={plot:p.id,traceId:t.id,index:at.row};this.draw();if(!this.stage.querySelector('.b-pin'))h.report('這一點不在圖的範圍內，請按「看全部」');
 }
 private note(p:Plot,at:{x:number;y:number},e:MouseEvent){
  const box=this.stage.getBoundingClientRect(),i=entry('圖上的文字','',v=>{close();if(!v.trim())return;const s=structuredClone(p.settings??defaults());s.notes.push({...at,text:v.trim()});this.host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:s}})});
  i.classList.add('b-note-entry');i.placeholder='輸入文字，按 Enter';i.style.width='240px';i.style.left=e.clientX-box.left+'px';i.style.top=e.clientY-box.top+'px';const bar=signs(i);bar.classList.add('b-note-signs');bar.style.left=i.style.left;bar.style.top=e.clientY-box.top+40+'px';let gone=false;const close=()=>{if(gone)return;gone=true;i.remove();bar.remove()};i.addEventListener('blur',close);this.stage.append(i,bar);i.focus({preventScroll:true});
 }
 async copy(p=this.current()){if(p)await this.out.copy(p)}
 /** One press writes the file: this chart, or all of them from the overview. */
 export(){const p=this.current();if(p)return void this.out.image(p);if(this.host.plots().length)return void this.out.all();this.host.report('還沒有圖表可以輸出；請先匯入量測檔')}
 /** The open chart, or all of them side by side. */
 draw(){
  const p=this.current();if(!p){refill(this.plots,this.overview());return}
  const curves=this.host.curves(p),size=this.display,chart=el('div');chart.innerHTML=renderPlot(p,curves,true,size??false);refill(this.plots,el('div','plot-canvas',chart));
  this.attach(chart,p,curves,size);attachLegend(chart,p,patch=>this.host.dispatch({type:'plot-edit',plotId:p.id,patch}),()=>!this.host.busy());attachView(this.host,chart,p,curves,size,()=>this.boxing);
 }
 /** The sheet is shown at most this much larger than on paper, so that small print stays small. */
 private attach(chart:HTMLElement,p:Plot,curves:Curve[],size:DisplaySize|undefined){this.drawn=this.stageSize();chart.classList.add('b-canvas');this.stage.classList.toggle('b-paper-view',this.paper);const area=this.area;if(this.paper&&size&&area){const k=Math.min((area.width-72)/size.width,(area.height-72)/size.height,this.out.page.widthMm/25.4*96*LARGEST/size.width);chart.classList.add('paper');chart.classList.toggle('clear',this.out.page.clear);chart.style.width=size.width*k+'px';chart.style.height=size.height*k+'px'}const at=attachReadout(this.host,chart,p,curves,size,this.events(p),this.marked?.plot===p.id?{...this.marked,gone:()=>{this.marked=undefined}}:undefined);if(at&&!this.boxing)attachNotes(this.host,chart,p,curves,size,at)}
 /** All charts at once: as many columns as keep every chart readable. */
 private overview():DocumentFragment{
  this.drawn=this.stageSize();this.stage.classList.remove('b-paper-view');const f=document.createDocumentFragment(),plots=this.host.plots(),box=this.area;if(!plots.length||!box)return f;
  let best={n:1,score:0};for(let n=1;n<=Math.min(4,plots.length);n++){const w=box.width/n,h=box.height/Math.ceil(plots.length/n),score=Math.min(w/1.6,h);if(score>best.score)best={n,score}}
  const rows=Math.ceil(plots.length/best.n),size={width:Math.floor(box.width/best.n),height:Math.max(230,Math.floor(box.height/rows)-30)},grid=el('div','b-overview');grid.style.setProperty('--n',String(best.n));
  for(const p of plots){const t=act('',()=>this.host.openPlot(p.id),'b-tile','打開 '+p.title),d=el('div','b-tile-chart'),curves=this.host.curves(p);d.innerHTML=renderPlot({...p,id:p.id+'-tile'},curves,false,arrange(p,curves,size));t.append(el('span','b-tile-name',p.title),d);grid.append(t)}
  f.append(grid);return f;
 }
 private blank(){this.stage.querySelector('.b-empty')?.remove();const empty=this.empty();if(empty)this.stage.append(empty)}
 private empty():HTMLElement|null{
  const host=this.host,p=this.current();if(p?.traces.length||!p&&host.plots().length)return null;
  const has=host.sources().length>0;
  return el('div','b-empty',el('h2','',has?'選一個參數來畫':'把量測檔拖到這裡'),el('p','',has?this.open.has('data')?'點左邊檔案下面的 S21 或任何一欄':'打開資料，再點 S21 或任何一欄':'S1P 到 S16P、CSV、TXT、XLSX'),
   el('div','b-actions',has?this.open.has('data')?null:act('打開資料',()=>this.toggle('data',true),'b-primary'):act('匯入量測檔',()=>press('file'),'b-primary'),has?null:act('示範資料',()=>void this.host.project.demo())));
 }
 panels(){
  if(this.open.has('data'))this.files.render();if(this.open.has('style'))this.props.render();
 }
 update(){
  const host=this.host,plots=host.plots(),view=this.view,tabs:HTMLElement[]=[];
  if(plots.length>1)tabs.push(this.tab('全部',view===undefined,()=>host.openPlot(undefined)));
  for(const p of plots){const b=this.tab(p.title||'未命名',p.id===view,()=>host.openPlot(p.id));
   b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();openContextMenu([{label:'複製這張圖',run:()=>{const id=host.newId();host.dispatch({type:'duplicate',id:p.id,newId:id},id)}},{label:'往前移',run:()=>{host.dispatch({type:'move',id:p.id,direction:-1})}},{label:'往後移',run:()=>{host.dispatch({type:'move',id:p.id,direction:1})}},'-',{label:'刪除',run:()=>{host.dispatch({type:'remove',id:p.id})}}],e.clientX,e.clientY,'圖表分頁')};tabs.push(b)}
  const add=iconAct('plus','新增圖表',e=>{const r=(e.currentTarget as HTMLElement).getBoundingClientRect();openContextMenu([{label:'直角座標圖',run:()=>this.add('xy')},{label:'史密斯圖',run:()=>this.add('smith')},{label:'極座標圖',run:()=>this.add('polar')}],r.left,r.top-110,'新增圖表')});tabs.push(add);
  refill(this.tabs,...tabs);
  const h=host.history();this.bar.undo.disabled=!h.past;this.bar.redo.disabled=!h.future;
  const p=this.current();this.bar.box.hidden=p?.kind!=='xy'||!p.traces.length;this.bar.fit.hidden=!p?.traces.length;
  this.bar.box.setAttribute('aria-pressed',String(this.boxing));
  this.blank();
  this.sides();this.panels();
 }
 private tab(text:string,on:boolean,run:()=>void){const b=act(text,run,'b-tab');b.setAttribute('aria-pressed',String(on));b.title=text;return b}
}
