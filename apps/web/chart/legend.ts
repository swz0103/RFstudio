import {defaults,type Plot} from '../../../packages/model/plot';
import type {PlotPatch} from '../../../packages/app/plot-commands';

/** Pointer motion changes only the mounted SVG. Commit once on pointerup;
 * cancellation/lost capture restores the original transform without history. */
export function attachLegend(chart:HTMLElement,p:Plot,edit:(patch:PlotPatch)=>boolean,available:()=>boolean){
 const svg=chart.querySelector('svg'),g=chart.querySelector<SVGGElement>('[data-legend]');
 if(!svg||!g)return;
 g.style.cursor='move';g.style.touchAction='none';
 // The outline is only on the screen: files are drawn anew without it.
 const frame=document.createElementNS('http://www.w3.org/2000/svg','rect');frame.setAttribute('class','b-legend-frame');for(const [k,v] of [['x','-3'],['y','-3'],['width',String(Number(g.dataset.lw)+6)],['height',String(Number(g.dataset.lh)+6)],['rx','4']] as const)frame.setAttribute(k,v);g.append(frame);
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
