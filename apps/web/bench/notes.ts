import type {Note,Plot} from '../../../packages/model/plot';
import {defaults} from '../../../packages/model/plot';
import {fontOptions} from '../../../packages/model/fonts';
import type {ChartFont} from '../../../packages/model/appearance';
import type {Curve} from '../../../packages/chart/multi';
import type {DisplaySize} from '../../../packages/model/plot-geometry';
import {act,choice,el,entry} from './dom';
import {closePopover,openPopover} from './popover';
import type {BenchHost} from './host';
/** What cannot be typed on a keyboard; the text field shows how each is written. */
const SIGNS=[['x²','^{2}'],['x₂','_{2}'],['μ','\\mu '],['Ω','\\Omega '],['°','°'],['λ','\\lambda '],['Γ','\\Gamma '],['Δ','\\Delta '],['π','\\pi '],['ω','\\omega '],['±','±'],['∠','∠']] as const;
/** Row of signs that go into `field` at the cursor. */
export function signs(field:HTMLInputElement):HTMLElement{
 return el('div','b-signs',...SIGNS.map(([face,text])=>{const b=act(face,()=>{const a=field.selectionStart??field.value.length,z=field.selectionEnd??a;field.setRangeText(text,a,z,'end');field.focus()},'b-link','插入 '+face);b.onmousedown=e=>e.preventDefault();return b}));
}
const change=(host:BenchHost,p:Plot,make:(notes:Note[])=>void)=>{const now=host.plots().find(q=>q.id===p.id);if(!now)return false;const s=structuredClone(now.settings??defaults());make(s.notes);return host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:s}})};
/** Text on the chart: click to change it, drag to move it, drag the arrow's tip to point elsewhere. */
export function attachNotes(host:BenchHost,chart:HTMLElement,p:Plot,_curves:Curve[],_size:DisplaySize|undefined,data:(e:MouseEvent)=>{x:number;y:number}|null){
 const notes=p.settings?.notes??[];
 for(const g of Array.from(chart.querySelectorAll<SVGGElement>('[data-note]'))){
  const i=Number(g.dataset.note),n=notes[i];if(!n)continue;g.classList.add('b-chart-note');
  let from:{x:number;y:number}|null=null,moved=false,tip=false;
  g.addEventListener('pointerdown',e=>{if(e.button)return;e.stopPropagation();e.preventDefault();from={x:e.clientX,y:e.clientY};moved=false;tip=(e.target as Element).tagName==='path';g.setPointerCapture(e.pointerId)});
  g.addEventListener('pointermove',e=>{if(!from)return;e.stopPropagation();const m=(g.ownerSVGElement!.getScreenCTM())!;if(Math.hypot(e.clientX-from.x,e.clientY-from.y)>3)moved=true;if(moved&&!tip)g.setAttribute('transform',`translate(${(e.clientX-from.x)/m.a} ${(e.clientY-from.y)/m.d})`)});
  g.addEventListener('pointerup',e=>{if(!from)return;e.stopPropagation();const start=from;from=null;
   if(!moved){edit(host,p,i,g);return}
   const a=data(new MouseEvent('x',{clientX:start.x,clientY:start.y})),b=data(e);g.removeAttribute('transform');if(!a||!b)return;
   change(host,p,list=>{const q=list[i];if(tip)q.to=b;else{q.x+=b.x-a.x;q.y+=b.y-a.y}})});
  g.addEventListener('click',e=>e.stopPropagation());
 }
}
export function edit(host:BenchHost,p:Plot,i:number,at:Element){
 const n=host.plots().find(q=>q.id===p.id)?.settings?.notes[i];if(!n)return;
 // The chart is drawn anew after every change, so the panel hangs on a point of its own.
 at.closest('svg')?.dispatchEvent(new PointerEvent('pointerleave'));const r=at.getBoundingClientRect(),pin=el('span','b-pin');pin.style.cssText=`position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;pointer-events:none`;document.getElementById('bench')!.append(pin);
 const set=(patch:Partial<Note>)=>change(host,p,list=>{Object.assign(list[i],patch);for(const k of ['font','size','color','to'] as const)if(list[i][k]===undefined)delete list[i][k]}),field=entry('圖上的文字',n.text,v=>{if(v.trim())set({text:v.trim()})});
 const color=el('input','b-color');color.type='color';color.value=n.color??'#171c21';color.setAttribute('aria-label','文字顏色');color.onchange=()=>set({color:color.value});
 const size=entry('文字大小',n.size?String(n.size):'',v=>{const k=Number(v);if(v.trim()&&!(k>=6&&k<=72)){host.report('大小要在 6 到 72 之間');return}set({size:v.trim()?k:undefined})},true);size.placeholder='自動';size.dataset.narrow='';
 const s=(host.plots().find(q=>q.id===p.id)?.settings??defaults()),arrow=act('箭頭',()=>{const on=!n.to;const lens=(k:'x'|'left')=>{const a=s[k];return a.min!==undefined&&a.max!==undefined?a.max-a.min:NaN};closePopover();
  if(on){const w=span(host,p);set({to:{x:n.x+(Number.isFinite(lens('x'))?lens('x'):w.x)*.12,y:n.y-(Number.isFinite(lens('left'))?lens('left'):w.y)*.15}});host.report('拖曳箭頭的尖端，指到要說明的地方')}else set({to:undefined})},'b-flag');arrow.setAttribute('aria-pressed',String(!!n.to));
 const box=el('div','b-picker b-ask b-note-edit',field,signs(field),el('div','b-note-row',choice('文字字體',[['','同圖表'],...fontOptions] as [string,string][],n.font??'',f=>{set({font:f?f as ChartFont:undefined})}),size,color),el('div','b-note-row',arrow,act('刪除',()=>{closePopover();change(host,p,list=>{list.splice(i,1)})},'b-link')));
 openPopover(pin,box,'input,button',()=>field);const gone=new MutationObserver(()=>{if(!box.isConnected){gone.disconnect();pin.remove()}});gone.observe(document.getElementById('bench')!,{childList:true});
}
function span(host:BenchHost,p:Plot){let a=Infinity,b=-Infinity,c=Infinity,d=-Infinity;for(const q of host.curves(p))for(const v of q.points)if(Number.isFinite(v.x)&&Number.isFinite(v.y)){a=Math.min(a,v.x);b=Math.max(b,v.x);c=Math.min(c,v.y);d=Math.max(d,v.y)}return {x:b>a?b-a:1,y:d>c?d-c:1}}
