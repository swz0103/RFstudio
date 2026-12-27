import {defaults,LEGEND_SIZE,type Plot} from '../../../packages/model/plot';
import type {PlotPatch} from '../../../packages/app/plot-commands';

/** Pointer motion changes only the mounted SVG. Commit once on pointerup;
 * cancellation/lost capture restores the original transform without history. */
export function attachLegend(chart:HTMLElement,p:Plot,edit:(patch:PlotPatch)=>boolean,available:()=>boolean){
 const svg=chart.querySelector('svg'),g=chart.querySelector<SVGGElement>('[data-legend]');
 if(!svg||!g)return;
 g.style.cursor='move';g.style.touchAction='none';
 // The outline is only on the screen: files are drawn anew without it.
 const frame=document.createElementNS('http://www.w3.org/2000/svg','rect');frame.setAttribute('class','b-legend-frame');for(const [k,v] of [['x','-3'],['y','-3'],['width',String(Number(g.dataset.lw)+6)],['height',String(Number(g.dataset.lh)+6)],['rx','4']] as const)frame.setAttribute(k,v);g.append(frame);
 // The corner makes the box larger or smaller; the letters keep their size.
 const grip=document.createElementNS('http://www.w3.org/2000/svg','rect');grip.setAttribute('class','b-legend-grip');for(const [k,v] of [['x',String(Number(g.dataset.lw)-5)],['y',String(Number(g.dataset.lh)-5)],['width','10'],['height','10'],['rx','2']] as const)grip.setAttribute(k,v);g.append(grip);attachGrip(svg,g,frame,grip,p,edit,available);
 let drag:{id:number;start:DOMPoint;x0:number;y0:number;width:number;height:number;original:string|null;next?:{x:number;y:number;width:number;height:number}}|undefined;
 function cancel(){
  const d=drag;drag=undefined;g!.classList.remove('held');if(!d)return;
  if(d.original===null)g!.removeAttribute('transform');else g!.setAttribute('transform',d.original);
 }
 g.onpointerdown=e=>{
  if(e.button!==0||drag||!available()||!g.isConnected)return;
  const matrix=svg.getScreenCTM()?.inverse();if(!matrix)return;
  const tr=g.transform.baseVal.getItem(0).matrix;
  const width=Math.max(0,svg.viewBox.baseVal.width-Number(g.dataset.lw)),height=Math.max(0,svg.viewBox.baseVal.height-Number(g.dataset.lh));
  if(![width,height,tr.e,tr.f].every(Number.isFinite))return;
  e.preventDefault();g.classList.add('held');g.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,start:new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix),x0:tr.e,y0:tr.f,width,height,original:g.getAttribute('transform')};
 };
 g.onpointermove=e=>{
  const d=drag;if(!d||e.pointerId!==d.id)return;
  if(!available()){cancel();return}
  const matrix=svg.getScreenCTM()?.inverse();if(!matrix)return;
  const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix);
  const x=Math.max(0,Math.min(d.width,d.x0+q.x-d.start.x)),y=Math.max(0,Math.min(d.height,d.y0+q.y-d.start.y));
  if(![x,y].every(Number.isFinite))return;
  d.next=x===d.x0&&y===d.y0?undefined:{x:d.width?x/d.width:0,y:d.height?y/d.height:0,width:svg.viewBox.baseVal.width,height:svg.viewBox.baseVal.height};
  g.setAttribute('transform',`translate(${x} ${y})`);
 };
 g.onpointerup=e=>{
  const d=drag;if(!d||e.pointerId!==d.id)return;
  const next=d.next;cancel();
  if(next&&available()&&g.isConnected)edit({settings:{...structuredClone(p.settings??defaults()),legendPosition:next}});
 };
 g.onpointercancel=e=>{if(drag?.id===e.pointerId)cancel()};
 g.onlostpointercapture=e=>{if(drag?.id===e.pointerId)cancel()};
 g.ondblclick=()=>{
  if(!available()||!g.isConnected||!p.settings?.legendPosition)return;
  cancel();const next=structuredClone(p.settings);delete next.legendPosition;edit({settings:next});
 };
}
/** Pull the lower right corner of the legend: its upper left one stays where it is. */
function attachGrip(svg:SVGSVGElement,g:SVGGElement,frame:SVGElement,grip:SVGElement,p:Plot,edit:(patch:PlotPatch)=>boolean,available:()=>boolean){
 const lw=Number(g.dataset.lw),lh=Number(g.dataset.lh),[usualW,usualH]=g.dataset.usual?.split(' ').map(Number)??[lw-10,lh-10];if(!(usualW>0&&usualH>0)){grip.remove();return}
 const at=(e:PointerEvent)=>{const m=svg.getScreenCTM()?.inverse();return m?new DOMPoint(e.clientX,e.clientY).matrixTransform(m):undefined},hold=(v:number,usual:number)=>Math.max(LEGEND_SIZE[0],Math.min(LEGEND_SIZE[1],(v-10)/usual));
 let start:{id:number;x:number;y:number}|undefined,next:{wide:number;high:number}|undefined;
 const show=(w:number,h:number)=>{frame.setAttribute('width',String(w+6));frame.setAttribute('height',String(h+6));grip.setAttribute('x',String(w-5));grip.setAttribute('y',String(h-5))},stop=()=>{start=undefined;next=undefined;g.classList.remove('held');show(lw,lh)};
 grip.addEventListener('pointerdown',e=>{if(e.button||!available())return;const q=at(e);if(!q)return;e.preventDefault();e.stopPropagation();grip.setPointerCapture(e.pointerId);g.classList.add('held');start={id:e.pointerId,x:q.x,y:q.y}});
 grip.addEventListener('pointermove',e=>{const q=at(e);if(!start||e.pointerId!==start.id||!q)return;e.stopPropagation();const wide=hold(lw+q.x-start.x,usualW),high=hold(lh+q.y-start.y,usualH);next={wide,high};show(wide*usualW+10,high*usualH+10)});
 grip.addEventListener('pointerup',e=>{
  if(!start||e.pointerId!==start.id)return;e.stopPropagation();const size=next,box=svg.viewBox.baseVal,tr=g.transform.baseVal.getItem(0).matrix;stop();if(!size||!available()||!g.isConnected)return;
  const s=structuredClone(p.settings??defaults()),near=(v:number)=>Math.round(v*100)/100,wide=near(size.wide),high=near(size.high),free=(all:number,own:number,v:number)=>all>own?Math.max(0,Math.min(1,v/(all-own))):0;
  s.legendStyle={...(s.legendStyle??{background:'#ffffff',opacity:.94,border:true,columns:0}),wide,high};s.legendPosition={x:free(box.width,wide*usualW+10,tr.e),y:free(box.height,high*usualH+10,tr.f),width:box.width,height:box.height};edit({settings:s});
 });
 grip.addEventListener('pointercancel',stop);grip.addEventListener('lostpointercapture',()=>{if(start)stop()});grip.addEventListener('dblclick',e=>{e.stopPropagation();const s=structuredClone(p.settings??defaults());if(!s.legendStyle||!available())return;delete s.legendStyle.wide;delete s.legendStyle.high;edit({settings:s})});
}
