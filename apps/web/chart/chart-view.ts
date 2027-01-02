import {describePlot} from '../../../packages/chart/describe';
import {renderPlot} from '../../../packages/chart/multi';
import {tableChoice} from '../../../packages/app/resolve-plot';
import {changeView,viewport} from '../../../packages/chart/viewport';
import {defaults,DRAWN_LINE,freeAxis,unzoomed,type Drawn,type DrawnKind,type Plot} from '../../../packages/model/plot';
import type {DisplaySize} from '../../../packages/model/plot-geometry';
import type {TablePlace} from '../data/table-view';
import {act,el,picture,refill} from '../dom';
import {arrange,pageSize} from '../figure';
import type {Pane} from '../frame/windows';
import type {BenchHost} from '../host';
import {openContextMenu} from '../menu';
import {plainText} from '../../../packages/format/rich-text';
import {edit as editNote} from '../notes';
import type {Chosen} from './chosen';
import {attachDrawing,attachPulls,change,nudge} from './pull';
import {previewChart} from './figure-rows';
import type {FigureOutput} from '../output';
import type {Tab} from '../props';
import {attachReadout} from '../readout';
import {colorHere,showPicked,typeHere} from './edit-here';
import {attachInsets} from './inset';
import {attachLegend} from './legend';
import type {FormatTarget} from './pick';
import {attachView} from './view';

/** What the next press on a chart does: a figure is drawn, a text written, a point of a curve marked. */
export type Pen=DrawnKind|'text'|'mark';
/** What the page around a chart does for it. */
export interface ChartOwner{
 /** A box is being drawn to zoom into. */boxing():boolean;box(on:boolean):void;
 /** What is about to be drawn on the chart. */drawing():Pen|undefined;draw(kind:Pen|undefined):void;
 /** The curves the settings go to. */readonly chosen:Chosen;
 /** Show the sheet that will be written instead of filling the window. */paper():boolean;
 /** Open the details at a tab, a setting or a curve. */details(tab:Tab,label?:string,trace?:string):void;
 /** Show the settings of what was pressed; the empty plane does not open them. */follow(target:FormatTarget):void;/** Not yet: the second press of two came. */wait():void;
 table(id:string,at:TablePlace):void;values(v:ReadonlyMap<string,string>):void;
}
export const DRAWN=[['box','方框'],['round','圓'],['line','直線'],['arrow','箭頭']] as const;
/** Where the numbers of a point stand; a curve made from others has no row of its own. */
export function placeOf(host:BenchHost,p:Plot,hit:{traceId:string;index:number}):{id:string;at:TablePlace}|undefined{
 const t=p.traces.find(q=>q.id===hit.traceId);if(!t||t.derivation||t.bins!==undefined||t.map)return undefined;const d=host.parsed(t.sourceId);if(!d)return undefined;
 if(d.net)return {id:t.sourceId,at:{row:hit.index,param:t.param,sheet:0,x:0}};const {sheet,x}=tableChoice(t.mode);return {id:t.sourceId,at:{row:hit.index,param:t.param,sheet,x}};
}
export function seeAll(host:BenchHost,p:Plot){const s=structuredClone(p.settings??defaults());for(const k of ['x','left','right'] as const)s[k]=freeAxis(s[k]);delete s.rfRadius;host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:s}})}
/** One chart in its window. The drawing is laid out for the window it stands in, so no space around it is lost. */
export class ChartView implements Pane{
 readonly root=el('div','b-stage');readonly icon='chart';
 /** After zooming one press leads back. */readonly extra=act('回到放大前',()=>{const p=this.plot;if(!p?.settings)return;const s=structuredClone(p.settings);for(const k of ['x','left','right'] as const)s[k]=unzoomed(s[k]);this.host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:s}})},'b-back');private drawn='';private shown='';private marked:{traceId:string;index:number}|undefined;
 constructor(private readonly host:BenchHost,readonly id:string,private readonly out:FigureOutput,private readonly owner:ChartOwner){
  this.root.addEventListener('dblclick',e=>{const p=this.plot,t=this.last;if(!p||this.owner.boxing()||(e.target as Element).closest('input,button,.b-rich-box,.b-note-signs'))return;this.owner.wait();if(t?.kind==='note'){editNote(this.host,p,t.at??0,this.root.querySelector(`[data-note="${t.at}"]`)??this.root);return}if(this.rename(p,e))return;const curve=t?.kind==='curve'?t.traceId:undefined;this.owner.details(curve?'curves':'look',undefined,curve);if(t&&!curve)this.owner.follow(t)});
 }
 private last:FormatTarget|undefined;
 get plot():Plot|undefined{return this.host.plots().find(p=>p.id===this.id)}
 title(){return plainText(this.plot?.title??'')||'未命名'}
 private get size(){return this.root.clientWidth+'x'+this.root.clientHeight}
 /** All that decides how the chart looks, apart from its size and the numbers in the files; a change of those draws by itself. The project hands out copies, so the content is compared. */
 private get key(){return JSON.stringify([this.plot,this.paper,this.out.page,this.owner.boxing(),this.owner.drawing(),this.host.sources().length])}
 fit(){if(this.root.clientWidth<40)return;if(this.drawn!==this.size||this.shown!==this.key)this.draw()}
 private get paper(){const p=this.plot;return !!p&&p.traces.length>0&&p.aspectRatio===undefined&&this.owner.paper()}
 private get display():DisplaySize|undefined{const p=this.plot,width=this.root.clientWidth,height=this.root.clientHeight;if(!p||width<60||height<60)return undefined;const paper=pageSize(p,this.out.page);return arrange(p,this.host.curves(p),this.paper?paper:{width,height},paper)}
 /** Point at one value until the chart is pressed. False when it lies outside the axes. */
 mark(at:{traceId:string;index:number}):boolean{this.marked=at;this.draw();return !!this.root.querySelector('.b-pin')}
 draw(){
  const p=this.plot;if(!p||!this.root.isConnected)return;const host=this.host,curves=host.curves(p),size=this.display,chart=el('div','b-canvas'),paper=this.paper;this.drawn=this.size;this.shown=this.key;
  if(!p.traces.length){this.extra.hidden=true;refill(this.root,el('div','b-empty',el('p','',host.sources().length?'點左邊的 S21 或任何一欄，就會畫在這裡':'先匯入量測檔')));this.root.oncontextmenu=e=>{e.preventDefault();e.stopPropagation()};return}
  {const s=p.settings;this.extra.hidden=!s||p.kind!=='xy'||![s.x,s.left,s.right].some(a=>a.typed)}const k=paper&&size?Math.min((this.root.clientWidth-24)/size.width,(this.root.clientHeight-24)/size.height):1;picture(chart,renderPlot(p,curves,true,size??false,Math.max(1,k*devicePixelRatio)),describePlot(p,curves));refill(this.root,el('div','plot-canvas',chart));this.root.classList.toggle('b-paper-view',paper);
  if(paper&&size){chart.classList.add('paper');chart.classList.toggle('clear',this.out.page.clear);chart.style.width=size.width*k+'px';chart.style.height=size.height*k+'px'}
  const at=attachReadout(host,chart,p,curves,size,{
   pick:(t,more)=>{const kind=this.owner.drawing();if(kind){if(kind==='text')this.write(p);else if(kind==='mark')this.markHere(p);return}this.pointed=undefined;this.pick(p,t,more);if(t&&!this.owner.boxing())this.owner.follow(t)},point:hit=>{this.pointed=hit},values:(_,v)=>this.owner.values(v),menu:(e,hit,q,on)=>this.menu(p,e,hit,q,on),
   over:(t,plane)=>this.owner.drawing()==='text'?'text':this.owner.boxing()||this.owner.drawing()?'crosshair':t?.kind==='axis'?t.axis==='x'?'ew-resize':'ns-resize':t&&t.kind!=='plane'?'pointer':plane&&p.kind==='xy'?'crosshair':'default'},this.marked&&{...this.marked,gone:()=>{this.marked=undefined}});
  this.spot=undefined;chart.addEventListener('pointerdown',e=>{const q=at?.(e);this.spot=q?{q,x:e.clientX,y:e.clientY}:undefined},true);
  const kind=this.owner.drawing(),again=()=>this.draw();if(kind&&kind!=='text'&&kind!=='mark')attachDrawing(host,chart,p,curves,size,kind,n=>{this.last={kind:'drawn',at:n};this.owner.draw(undefined);this.owner.follow(this.last)});
  else if(!this.owner.boxing()&&!kind)attachPulls(host,chart,p,curves,size,()=>this.last?.kind==='drawn'?this.last.at:undefined,again);
  attachLegend(chart,p,patch=>host.dispatch({type:'plot-edit',plotId:p.id,patch}),()=>!host.busy());if(p.kind==='xy'&&(p.insets||p.inset)){const l=viewport(p,curves,size??false).layout;attachInsets(host,chart,p,{left:l.left,right:l.width-l.right,top:l.top,bottom:l.height-l.bottom},()=>!host.busy()&&!this.owner.boxing())}attachView(host,chart,p,curves,size,()=>this.owner.boxing(),()=>!!this.owner.drawing(),again);this.halo(p);
 }
 /** Marks the chosen curves after they were chosen somewhere else. */
 show(){const id=this.owner.chosen.lead;this.last=this.plot?.traces.some(t=>t.id===id)?{kind:'curve',traceId:id}:undefined;this.draw()}
 private spot:{q:{x:number;y:number};x:number;y:number}|undefined;
 /** The point of a curve nearest to the last press. */
 private pointed:{traceId:string;index:number}|undefined;
 private markHere(p:Plot){
  const at=this.pointed;this.pointed=undefined;if(!at){this.host.report('這裡沒有曲線；請點靠近曲線的地方，Esc 取消');return}if(p.markers.some(m=>m.traceId===at.traceId&&m.index===at.index)){this.host.report('這一點已經有標記');return}
  this.owner.draw(undefined);if(this.host.dispatch({type:'marker-add',plotId:p.id,traceId:at.traceId,index:at.index})){this.last={kind:'marker',at:p.markers.length};this.draw();this.host.report('已加標記，方向鍵可以移動它')}
 }
 /** Text at the place that was pressed. */
 private write(p:Plot){const s=this.spot;this.owner.draw(undefined);if(s)this.note(p,s.q,{clientX:s.x,clientY:s.y})}
 /** The arrow keys move what was pressed last. */
 step(dx:number,dy:number,far:boolean):boolean{const p=this.plot;return !!p&&nudge(this.host,p,this.host.curves(p),this.display,this.last,dx,dy,far)}
 /** Wheel-like steps from the keyboard. */
 zoom(factor:number){const p=this.plot;if(!p||p.kind!=='xy'||!p.traces.length)return;try{this.host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:changeView(p,this.host.curves(p),([a,b])=>{const m=(a+b)/2,h=(b-a)/2*factor;return [m-h,m+h]})}})}catch(e){this.host.report((e as Error).message)}}
 private menu(p:Plot,e:MouseEvent,hit:{traceId:string;index:number}|null,at:{x:number;y:number}|null,on:FormatTarget|null){
  const h=this.host,o=this.owner,t=on?.kind==='curve'?p.traces.find(q=>q.id===on.traceId):undefined,near=hit&&(!t||t.id===hit.traceId)?hit:null,place=near&&placeOf(h,p,near),cut=on&&this.cutName(p,on),n=on&&'at' in on?on.at??0:0,axis=on?.kind==='axis'?on.axis:undefined,figure=on?.kind==='drawn'?p.settings?.drawn?.[n]:undefined,dye=(c:Partial<Drawn>)=>{change(h,p.id,s=>{Object.assign(s.drawn![n],c)})};if(t&&o.chosen.has(t.id))this.last=on??undefined;else this.pick(p,on);
  openContextMenu([...(t?[{label:'改顏色',run:()=>colorHere(e.clientX,e.clientY,'曲線顏色',t.color,color=>{h.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,also:this.others(p,t.id),patch:{color}})})}]:[]),
   ...(on?.kind==='note'?[{label:'改文字',run:()=>{const q=this.root.querySelector(`[data-note="${n}"]`);if(q)editNote(h,p,n,q)}}]:[]),...(figure?[{label:'改線條顏色',run:()=>colorHere(e.clientX,e.clientY,'圖形線條顏色',figure.color??DRAWN_LINE.color,color=>dye({color}))},...(figure.kind==='box'||figure.kind==='round'?[{label:'改填色',run:()=>colorHere(e.clientX,e.clientY,'圖形填色',figure.fill??'#ffffff',fill=>dye({fill,opacity:figure.opacity??.25}))}]:[])]:[]),...(axis&&p.settings?.titleShift?.[axis]?[{label:'軸名稱放回原位',run:()=>{change(h,p.id,s=>{delete s.titleShift![axis];if(!Object.keys(s.titleShift!).length)delete s.titleShift})}}]:[]),
   ...(on?.kind==='note'?[]:[{label:'改樣式',shortcut:'Ctrl U',run:()=>{if(t)o.details('curves',undefined,t.id);else{o.details('look');if(on)o.follow(on)}}}]),...(t?[{label:'隱藏',run:()=>{h.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,also:this.others(p,t.id),patch:{hidden:true}})}}]:[]),...(cut?[{label:'刪除'+cut,shortcut:'Del',run:()=>{this.cut(on)}}]:[]),'-',
   ...(near?[{label:'加標記',run:()=>{h.dispatch({type:'marker-add',plotId:p.id,traceId:near.traceId,index:near.index})}}]:[]),...(place?[{label:'看這一列數值',run:()=>o.table(place.id,place.at)}]:[]),...(at&&!t?[{label:'加文字',run:()=>this.note(p,at,e)}]:[]),...(p.kind==='xy'&&!t?[{label:'畫圖形',items:DRAWN.map(([k,name])=>({label:name,run:()=>o.draw(k)})),run:()=>{/* opens beside */}}]:[]),
   ...(p.markers.length>1?[{label:'移除全部標記',run:()=>{const q=structuredClone(p);q.markers=[];h.dispatch({type:'replace',plots:h.plots().map(v=>v.id===p.id?q:v)})}}]:[]),'-',{label:'看全部',shortcut:'Ctrl R',run:()=>seeAll(h,p)},'-',
   {label:'複製圖片',shortcut:'Ctrl J',run:()=>void this.out.copy(p)},{label:'預覽輸出',run:()=>previewChart(h,this.out,p.id)},{label:'輸出',shortcut:'Ctrl G',run:()=>void this.out.image(p)}],e.clientX,e.clientY,'曲線圖');
 }
 private note(p:Plot,at:{x:number;y:number},e:{clientX:number;clientY:number}){typeHere(this.root,{x:e.clientX,y:e.clientY},'圖上的文字','','輸入文字，按 Enter',v=>{if(!v)return;const s=structuredClone(p.settings??defaults());s.notes.push({...at,text:v});this.last={kind:'note',at:s.notes.length-1};this.host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:s}})})}
 // ---- what was pressed
 /** Keeps in mind what was pressed and lets it stand out. */
 private pick(p:Plot,on:FormatTarget|null|undefined,more=false){
  const was=this.last?.kind==='drawn'?this.last.at:-1,both=more&&on?.kind==='curve'&&this.last?.kind==='curve';if(on?.kind==='curve')this.owner.chosen.pick(on.traceId,both);this.last=on?.kind==='curve'?{kind:'curve',traceId:this.owner.chosen.lead}:on??undefined;
  if(on?.kind==='note')this.host.report('拖曳移動，連按兩下改文字，Delete 刪除');
  // The ends of a figure can be taken only while it is chosen.
  if((on?.kind==='drawn'?on.at:-1)!==was)this.draw();else this.halo(p);
 }
 /** The other curves that were chosen together with this one. */
 private others(p:Plot,id:string):string[]{const c=this.owner.chosen;return c.has(id)?c.on(p).map(t=>t.id).filter(q=>q!==id):[]}
 private halo(p=this.plot){const svg=this.root.querySelector('svg'),t=this.last;if(!svg||!p)return;const on=t?.kind==='curve'?p.traces.filter(q=>!q.hidden).flatMap((q,i)=>this.owner.chosen.has(q.id)?[i]:[]):[],part=t&&'at' in t&&t.at!==undefined?svg.querySelector(`[data-${t.kind}="${t.at}"]`):null;showPicked(svg,on,part)}
 /** Nothing is chosen any more. False when nothing was. */
 drop():boolean{const p=this.plot,had=!!p&&!!this.cutName(p,this.last);if(p)this.pick(p,undefined);return had}
 /** The name of a thing that can be taken off the chart. */
 private cutName(p:Plot,on:FormatTarget|undefined){const at=on&&'at' in on?on.at??0:0;switch(on?.kind){case 'curve':{const t=p.traces.find(q=>q.id===on.traceId),n=t?this.others(p,t.id).length:0;return n?`這 ${n+1} 條曲線`:t&&`「${plainText(t.name)}」`}case 'note':return p.settings?.notes[at]&&'這段文字';case 'drawn':return p.settings?.drawn?.[at]&&'這個圖形';case 'marker':return p.markers[at]&&'這個標記';case 'reference':return p.settings?.references[at]&&'這條參考線';case 'inset':return (p.insets??(p.inset?[p.inset]:[]))[at]&&'這個放大框';default:return undefined}}
 /** Takes off what was pressed last. */
 cut(on:FormatTarget|null|undefined=this.last):boolean{
  const p=this.plot,h=this.host,name=p&&on&&this.cutName(p,on);if(!name||h.busy())return false;const at='at' in on?on.at??0:0;let done=false;
  if(on.kind==='curve')done=h.dispatch({type:'trace-remove',plotId:p.id,traceId:on.traceId,also:this.others(p,on.traceId)});else if(on.kind==='marker')done=h.dispatch({type:'marker-remove',plotId:p.id,slot:at,expected:p.markers[at]});
  else if(on.kind==='reference'||on.kind==='note'||on.kind==='drawn')done=change(h,p.id,s=>{(on.kind==='reference'?s.references:on.kind==='note'?s.notes:s.drawn!).splice(at,1)});
  else{const list=(p.insets??(p.inset?[p.inset]:[])).filter((_,i)=>i!==at);done=h.dispatch({type:'plot-edit',plotId:p.id,patch:{inset:undefined,insets:list.length?list:undefined}})}
  if(done){this.last=undefined;h.report(`已刪除${name}，Ctrl+Z 可以復原`)}return done;
 }
 /** Two presses on a name write it where it stands. */
 private rename(p:Plot,e:MouseEvent):boolean{
  const h=this.host,text=document.elementsFromPoint(e.clientX,e.clientY).map(n=>n.closest('text')).find(n=>!!n&&this.root.contains(n));if(!text)return false;const r=text.getBoundingClientRect(),axis=text.dataset.axisTitle as 'x'|'left'|'right'|undefined,item=text.closest<SVGElement>('[data-legend] [data-plot-curve]'),turned=r.height>r.width*1.6;
  const at={x:axis==='left'||turned&&r.left<innerWidth/2?r.left:r.left+r.width/2-120,y:turned?r.top+r.height/2-16:r.top+r.height/2-16};
  if(axis){const cfg=p.settings??defaults();typeHere(this.root,at,'軸名稱',cfg.axisTitles?.[axis]??text.textContent??'','清空就自動命名',v=>{const s=structuredClone(cfg),t={...s.axisTitles};if(v)t[axis]=v;else delete t[axis];s.axisTitles=t;h.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:s}})});return true}
  if(text.closest('[data-plot-edit=title]')){typeHere(this.root,at,'曲線圖標題',p.title,'標題',title=>{h.dispatch({type:'plot-edit',plotId:p.id,patch:{title}})});return true}
  const t=item&&p.traces.filter(q=>!q.hidden)[Number(item.dataset.plotCurve)];if(t){typeHere(this.root,{x:r.left-6,y:at.y},'曲線名稱',t.name,'曲線名稱',name=>{if(name)h.dispatch({type:'trace-edit',plotId:p.id,traceId:t.id,patch:{name}})});return true}
  return false;
 }
}
