import type {PlotInset} from '../../../packages/model/plot';
import type {Plot} from '../../../packages/chart/multi';
import type {BenchHost} from '../host';
const NS='http://www.w3.org/2000/svg',LEAST=.1;
/** Magnified parts are moved by dragging and sized at their lower right corner, inside the plot `area` of the drawing. */
export function attachInsets(host:BenchHost,chart:HTMLElement,p:Plot,area:{left:number;right:number;top:number;bottom:number},available:()=>boolean){
 const svg=chart.querySelector('svg'),all=p.insets??(p.inset?[p.inset]:[]);if(!svg)return;const W=area.right-area.left,H=area.bottom-area.top;
 for(const g of Array.from(svg.querySelectorAll<SVGGElement>('[data-inset]'))){
  const n=Number(g.dataset.inset),frame=g.querySelector<SVGRectElement>(':scope>rect');if(!all[n]||!frame)continue;
  const box={x:Number(frame.getAttribute('x')),y:Number(frame.getAttribute('y')),w:Number(frame.getAttribute('width')),h:Number(frame.getAttribute('height'))},grip=document.createElementNS(NS,'path');
  grip.setAttribute('d',`M${box.x+box.w-13} ${box.y+box.h}H${box.x+box.w}V${box.y+box.h-13}Z`);grip.setAttribute('class','b-inset-grip');g.append(grip);g.classList.add('b-inset');
  const ghost=document.createElementNS(NS,'rect');ghost.setAttribute('class','b-inset-ghost');
  let from:{x:number;y:number;id:number;size:boolean}|undefined,next:typeof box|undefined;
  const at=(e:PointerEvent)=>{const m=svg.getScreenCTM()!.inverse();return new DOMPoint(e.clientX,e.clientY).matrixTransform(m)},stop=()=>{ghost.remove();from=undefined;next=undefined};
  g.addEventListener('pointerdown',e=>{if(e.button||!available())return;e.preventDefault();const q=at(e);from={x:q.x,y:q.y,id:e.pointerId,size:e.target===grip};g.setPointerCapture(e.pointerId)});
  g.addEventListener('pointermove',e=>{
   if(!from||from.id!==e.pointerId)return;const q=at(e),dx=q.x-from.x,dy=q.y-from.y;if(!next&&Math.hypot(dx,dy)<3)return;const keep=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
   next=from.size?{...box,w:keep(box.w+dx,W*LEAST,area.right-box.x),h:keep(box.h+dy,H*LEAST,area.bottom-box.y)}:{...box,x:keep(box.x+dx,area.left,area.right-box.w),y:keep(box.y+dy,area.top,area.bottom-box.h)};
   for(const [k,v] of [['x',next.x],['y',next.y],['width',next.w],['height',next.h]] as const)ghost.setAttribute(k,String(v));if(!ghost.isConnected)svg.append(ghost)});
  g.addEventListener('pointerup',e=>{
   if(!from||from.id!==e.pointerId)return;const b=next;stop();if(!b)return;const r=(v:number)=>Number(v.toFixed(4)),own={x:r((b.x-area.left)/W),y:r((b.y-area.top)/H),w:r(b.w/W),h:r(b.h/H)};
   const position=`${own.y+own.h/2<.5?'top':'bottom'}-${own.x+own.w/2<.5?'left':'right'}` as PlotInset['position'],now=host.plots().find(q=>q.id===p.id),list=now&&(now.insets??(now.inset?[now.inset]:[]));if(!list?.[n])return;
   host.dispatch({type:'plot-edit',plotId:p.id,patch:{inset:undefined,insets:list.map((q,i)=>i===n?{...q,position,box:own}:q)}})});
  g.addEventListener('pointercancel',stop);g.addEventListener('lostpointercapture',()=>{if(from)stop()});
 }
}
