import {renderPlot} from '../../../packages/chart/multi';
import {tableChoice} from '../../../packages/app/resolve-plot';
import {changeView,viewport} from '../../../packages/chart/viewport';
import {defaults,freeAxis,type Plot} from '../../../packages/model/plot';
import type {DisplaySize} from '../../../packages/model/plot-geometry';
import type {TablePlace} from '../data/table-view';
import {el,entry,refill} from '../dom';
import {arrange,pageSize} from '../figure';
import type {Pane} from '../frame/windows';
import type {BenchHost} from '../host';
import {openContextMenu} from '../menu';
import {plainText} from '../../../packages/format/rich-text';
import {attachNotes} from '../notes';
import {previewChart} from './figure-rows';
import {textTools} from '../rich-field';
import type {FigureOutput} from '../output';
import type {Tab} from '../props';
import {attachReadout} from '../readout';
import {attachInsets} from './inset';
import {attachLegend} from './legend';
import type {FormatTarget} from './pick';
import {attachView} from './view';

/** What the page around a chart does for it. */
export interface ChartOwner{
 /** A box is being drawn to zoom into. */boxing():boolean;box(on:boolean):void;
 /** Show the sheet that will be written instead of filling the window. */paper():boolean;
 /** Open the details at a tab, a setting or a curve. */details(tab:Tab,label?:string,trace?:string):void;
 /** Show the settings of what was pressed; the empty plane does not open them. */follow(target:FormatTarget):void;
 table(id:string,at:TablePlace):void;values(v:ReadonlyMap<string,string>):void;
}
/** Where the numbers of a point stand; a curve made from others has no row of its own. */
export function placeOf(host:BenchHost,p:Plot,hit:{traceId:string;index:number}):{id:string;at:TablePlace}|undefined{
 const t=p.traces.find(q=>q.id===hit.traceId);if(!t||t.derivation||t.bins!==undefined||t.map)return undefined;const d=host.parsed(t.sourceId);if(!d)return undefined;
 if(d.net)return {id:t.sourceId,at:{row:hit.index,param:t.param,sheet:0,x:0}};const {sheet,x}=tableChoice(t.mode);return {id:t.sourceId,at:{row:hit.index,param:t.param,sheet,x}};
}
export function seeAll(host:BenchHost,p:Plot){const s=structuredClone(p.settings??defaults());for(const k of ['x','left','right'] as const)s[k]=freeAxis(s[k]);delete s.rfRadius;host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:s}})}
/** One chart in its window. The drawing is laid out for the window it stands in, so no space around it is lost. */
export class ChartView implements Pane{
 readonly root=el('div','b-stage');readonly icon='chart';private drawn='';private shown='';private marked:{traceId:string;index:number}|undefined;
 constructor(private readonly host:BenchHost,readonly id:string,private readonly out:FigureOutput,private readonly owner:ChartOwner){
  this.root.addEventListener('dblclick',e=>{const p=this.plot;if(p&&!this.owner.boxing()&&!(e.target as Element).closest('input,button')){this.owner.details(this.lastHit?'curves':'look',undefined,this.lastHit);if(this.last&&!this.lastHit)this.owner.follow(this.last)}});
 }
 private lastHit:string|undefined;private last:FormatTarget|undefined;
 get plot():Plot|undefined{return this.host.plots().find(p=>p.id===this.id)}
 title(){return plainText(this.plot?.title??'')||'未命名'}
 private get size(){return this.root.clientWidth+'x'+this.root.clientHeight}
 /** All that decides how the chart looks, apart from its size and the numbers in the files; a change of those draws by itself. The project hands out copies, so the content is compared. */
 private get key(){return JSON.stringify([this.plot,this.paper,this.out.page,this.owner.boxing(),this.host.sources().length])}
 fit(){if(this.root.clientWidth<40)return;if(this.drawn!==this.size||this.shown!==this.key)this.draw()}
 private get paper(){const p=this.plot;return !!p&&p.traces.length>0&&p.aspectRatio===undefined&&this.owner.paper()}
 private get display():DisplaySize|undefined{const p=this.plot,width=this.root.clientWidth,height=this.root.clientHeight;if(!p||width<60||height<60)return undefined;const paper=pageSize(p,this.out.page);return arrange(p,this.host.curves(p),this.paper?paper:{width,height},paper)}
 /** Point at one value until the chart is pressed. False when it lies outside the axes. */
 mark(at:{traceId:string;index:number}):boolean{this.marked=at;this.draw();return !!this.root.querySelector('.b-pin')}
 draw(){
  const p=this.plot;if(!p||!this.root.isConnected)return;const host=this.host,curves=host.curves(p),size=this.display,chart=el('div','b-canvas'),paper=this.paper;this.drawn=this.size;this.shown=this.key;
  if(!p.traces.length){refill(this.root,el('div','b-empty',el('p','',host.sources().length?'點左邊的 S21 或任何一欄，就會畫在這裡':'先匯入量測檔')));this.root.oncontextmenu=e=>{e.preventDefault();e.stopPropagation()};return}
  chart.innerHTML=renderPlot(p,curves,true,size??false);refill(this.root,el('div','plot-canvas',chart));this.root.classList.toggle('b-paper-view',paper);
  if(paper&&size){const k=Math.min((this.root.clientWidth-24)/size.width,(this.root.clientHeight-24)/size.height);chart.classList.add('paper');chart.classList.toggle('clear',this.out.page.clear);chart.style.width=size.width*k+'px';chart.style.height=size.height*k+'px'}
  const at=attachReadout(host,chart,p,curves,size,{
   pick:t=>{this.last=t??undefined;this.lastHit=t?.kind==='curve'?t.traceId:undefined;if(t&&!this.owner.boxing())this.owner.follow(t)},values:(_,v)=>this.owner.values(v),menu:(e,hit,q)=>this.menu(p,e,hit,q)},this.marked&&{...this.marked,gone:()=>{this.marked=undefined}});
  if(at&&!this.owner.boxing())attachNotes(host,chart,p,curves,size,at);
  attachLegend(chart,p,patch=>host.dispatch({type:'plot-edit',plotId:p.id,patch}),()=>!host.busy());if(p.kind==='xy'&&(p.insets||p.inset)){const l=viewport(p,curves,size??false).layout;attachInsets(host,chart,p,{left:l.left,right:l.width-l.right,top:l.top,bottom:l.height-l.bottom},()=>!host.busy()&&!this.owner.boxing())}attachView(host,chart,p,curves,size,()=>this.owner.boxing());
 }
 /** Wheel-like steps from the keyboard. */
 zoom(factor:number){const p=this.plot;if(!p||p.kind!=='xy'||!p.traces.length)return;try{this.host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:changeView(p,this.host.curves(p),([a,b])=>{const m=(a+b)/2,h=(b-a)/2*factor;return [m-h,m+h]})}})}catch(e){this.host.report((e as Error).message)}}
 private menu(p:Plot,e:MouseEvent,hit:{traceId:string;index:number}|null,at:{x:number;y:number}|null){
  const h=this.host,o=this.owner,place=hit&&placeOf(h,p,hit);
  openContextMenu([...(place?[{label:'看這一列數值',run:()=>o.table(place.id,place.at)},'-' as const]:[]),
   ...(hit?[{label:'加標記',run:()=>{h.dispatch({type:'marker-add',plotId:p.id,traceId:hit.traceId,index:hit.index})}}]:[]),...(at?[{label:'加文字',run:()=>this.note(p,at,e)}]:[]),
   ...(p.markers.length?[{label:'移除全部標記',run:()=>{const q=structuredClone(p);q.markers=[];h.dispatch({type:'replace',plots:h.plots().map(v=>v.id===p.id?q:v)})}}]:[]),
   {label:'改樣式',shortcut:'Ctrl U',run:()=>o.details(hit?'curves':'look',undefined,hit?.traceId)},'-',{label:'框選放大',run:()=>o.box(true)},{label:'看全部',shortcut:'Ctrl R',run:()=>seeAll(h,p)},'-',
   {label:'複製圖片',shortcut:'Ctrl J',run:()=>void this.out.copy(p)},{label:'預覽輸出',run:()=>previewChart(h,this.out,p.id)},{label:'輸出',shortcut:'Ctrl G',run:()=>void this.out.image(p)}],e.clientX,e.clientY,'圖表');
 }
 private note(p:Plot,at:{x:number;y:number},e:MouseEvent){
  const box=this.root.getBoundingClientRect(),i=entry('圖上的文字','',v=>{close();if(!v.trim())return;const s=structuredClone(p.settings??defaults());s.notes.push({...at,text:v.trim()});this.host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:s}})});
  i.classList.add('b-note-entry');i.placeholder='輸入文字，按 Enter';i.style.width='240px';i.style.left=Math.max(4,Math.min(box.width-250,e.clientX-box.left))+'px';i.style.top=e.clientY-box.top+'px';const bar=textTools(i);bar.classList.add('b-note-signs');bar.style.left=i.style.left;bar.style.top=e.clientY-box.top+40+'px';
  let gone=false;const close=()=>{if(gone)return;gone=true;i.remove();bar.remove()};i.addEventListener('blur',close);this.root.append(i,bar);i.focus({preventScroll:true});
 }
}
