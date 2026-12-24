/** Origin-style on-screen interaction for XY plots: a data reader (crosshair + nearest-point readout)
 * and double-click shortcuts that open the matching format controls. Everything drawn here lives in
 * the live DOM only; exports are produced from renderPlot and never see these overlays. */
import type {Plot,Curve} from '../../../packages/chart/multi';
import type {ChartDisplay} from '../../../packages/model/plot-geometry';
import {viewport} from '../../../packages/chart/viewport';
import {transform} from '../../../packages/chart/settings';
import {formatTick} from '../../../packages/chart/axes';
export type FormatTarget={kind:'axis';axis:'x'|'left'|'right'}|{kind:'legend'}|{kind:'curve';traceId:string};
export interface Hit {curve:Curve;index:number;px:number;py:number;distance:number}

/** Screen projection identical to the renderer (same viewport, same transform). */
export function projection(plot:Plot,curves:Curve[],compact:ChartDisplay=false){
 const visible=curves.filter(c=>!c.hidden),v=viewport(plot,visible,compact),cfg=plot.settings;
 const {width:w,height:h,left:l,right:r,top:t,bottom:b}=v.layout;
 const X=(x:number)=>l+(transform(x,cfg?.x??{scale:'linear'})-v.x[0])/(v.x[1]-v.x[0])*(w-l-r);
 const Y=(y:number,axis:'left'|'right'='left')=>{const d=axis==='right'?v.right:v.left;return h-b-(transform(y,cfg?.[axis]??{scale:'linear'})-d[0])/(d[1]-d[0])*(h-t-b)};
 return {X,Y,box:{left:l,right:w-r,top:t,bottom:h-b},dual:v.dual,visible};
}
/** Nearest drawable point to an SVG coordinate, in screen distance; null when nothing within `limit`. */
export function nearestPoint(plot:Plot,curves:Curve[],sx:number,sy:number,limit=Infinity,compact:ChartDisplay=false):Hit|null{
 const {X,Y,visible}=projection(plot,curves,compact);let best:Hit|null=null;
 for(const c of visible){const pts=c.points;for(let i=0;i<pts.length;i++){const q=pts[i];if(!Number.isFinite(q.x)||!Number.isFinite(q.y))continue;const px=X(q.x),py=Y(q.y,c.axis);if(!Number.isFinite(px)||!Number.isFinite(py))continue;const d=Math.hypot(px-sx,py-sy);if(d<limit&&(!best||d<best.distance))best={curve:c,index:i,px,py,distance:d}}}
 return best;
}
/** Which part of the chart a point falls on: an axis band, the legend or a curve. */
export function hitTarget(plot:Plot,curves:Curve[],sx:number,sy:number,legend?:DOMRect|null,compact:ChartDisplay=false):FormatTarget|null{
 const {box,dual}=projection(plot,curves,compact);
 if(legend&&sx>=legend.x&&sx<=legend.x+legend.width&&sy>=legend.y&&sy<=legend.y+legend.height)return {kind:'legend'};
 const inX=sx>=box.left-4&&sx<=box.right+4,inY=sy>=box.top-4&&sy<=box.bottom+4;
 if(inX&&sy>box.bottom-6&&sy<=box.bottom+48)return {kind:'axis',axis:'x'};
 if(inY&&sx<box.left+6&&sx>=box.left-76)return {kind:'axis',axis:'left'};
 if(inY&&sx>box.right-6&&sx<=box.right+76)return dual?{kind:'axis',axis:'right'}:{kind:'axis',axis:'left'};
 const hit=inX&&inY?nearestPoint(plot,curves,sx,sy,10,compact):null;
 return hit?{kind:'curve',traceId:hit.curve.id}:null;
}

function toSvg(svg:SVGSVGElement,e:MouseEvent){const m=svg.getScreenCTM()?.inverse();return m?new DOMPoint(e.clientX,e.clientY).matrixTransform(m):null}

/** Installs the data reader and double-click shortcuts on a rendered XY chart. */
export function attachOriginInteraction(chart:HTMLElement,plot:Plot,curves:Curve[],open:(target:FormatTarget)=>void,compact:ChartDisplay=false):void{
 const svg=chart.querySelector('svg');if(!svg||plot.kind!=='xy')return;
 let proj:ReturnType<typeof projection>;try{proj=projection(plot,curves,compact)}catch{return}
 const {box}=proj;
 // HTML overlay (not SVG) so the chart's own <svg> stays byte-identical to what is exported.
 const div=(cls:string)=>{const d=document.createElement('div');d.className=cls;return d};
 const layer=div('data-reader'),vLine=div('reader-v'),hLine=div('reader-h'),dot=div('reader-dot'),panel=div('reader-box');
 const line1=div('reader-x'),line2=div('reader-y'),line3=div('reader-name');panel.append(line1,line2,line3);layer.append(vLine,hLine,dot,panel);layer.hidden=true;layer.setAttribute('aria-hidden','true');
 chart.style.position='relative';chart.append(layer);
 let frame=0,last:MouseEvent|null=null;
 const hide=()=>{layer.hidden=true;delete chart.dataset.readerX;delete chart.dataset.readerY;delete chart.dataset.readerTrace};
 const update=()=>{frame=0;const e=last;if(!e)return;const p=toSvg(svg,e);if(!p||p.x<box.left||p.x>box.right||p.y<box.top||p.y>box.bottom||(e.target as Element)?.closest?.('[data-legend]')){hide();return}
  const hit=nearestPoint(plot,curves,p.x,p.y,Infinity,compact);const m=svg.getScreenCTM();if(!hit||!m){hide();return}
  const q=hit.curve.points[hit.index],origin=chart.getBoundingClientRect();
  const at=(x:number,y:number)=>{const c=new DOMPoint(x,y).matrixTransform(m);return {x:c.x-origin.left,y:c.y-origin.top}};
  const c=at(hit.px,hit.py),tl=at(box.left,box.top),br=at(box.right,box.bottom);
  Object.assign(vLine.style,{left:c.x+'px',top:tl.y+'px',height:(br.y-tl.y)+'px'});Object.assign(hLine.style,{top:c.y+'px',left:tl.x+'px',width:(br.x-tl.x)+'px'});
  Object.assign(dot.style,{left:c.x+'px',top:c.y+'px',borderColor:hit.curve.color});
  line1.textContent=`X = ${formatTick(Number(q.x.toPrecision(6)))}`;line2.textContent=`Y = ${formatTick(Number(q.y.toPrecision(6)))}`;line3.textContent=hit.curve.name;
  layer.hidden=false;const w=panel.offsetWidth,h=panel.offsetHeight;let bx=c.x+14,by=c.y-h-12;if(bx+w>br.x)bx=c.x-w-14;if(by<tl.y)by=c.y+14;
  Object.assign(panel.style,{left:bx+'px',top:by+'px'});chart.dataset.readerX=String(q.x);chart.dataset.readerY=String(q.y);chart.dataset.readerTrace=hit.curve.id;
 };
 svg.addEventListener('pointermove',e=>{if(e.buttons){hide();return}last=e;if(!frame)frame=requestAnimationFrame(update)});
 svg.addEventListener('pointerleave',()=>{last=null;hide()});
 svg.addEventListener('pointerdown',hide);
 // Capture phase: decide the target before other handlers (e.g. legend reset) re-render the chart.
 svg.addEventListener('dblclick',e=>{if((e.target as Element).closest('[data-plot-edit]'))return;const p=toSvg(svg,e);if(!p)return;const g=svg.querySelector<SVGGElement>('[data-legend]');let legend:DOMRect|null=null;if(g){const tr=g.transform.baseVal.numberOfItems?g.transform.baseVal.getItem(0).matrix:null;legend=new DOMRect(tr?.e??0,tr?.f??0,Number(g.dataset.lw),Number(g.dataset.lh))}
  const target=(e.target as Element).closest?.('[data-legend]')?{kind:'legend' as const}:hitTarget(plot,curves,p.x,p.y,legend,compact);if(!target)return;
  // Let any re-render triggered by the same event finish, then open the controls on the live card.
  setTimeout(()=>open(target),0);},true);
}

/** Opens the format controls for a target inside a plot card. Returns the element that received focus. */
/** Scrolls the format pane so `group` (and `focus`, if given) sit just below the pane's sticky header. */
function reveal(group:HTMLElement,focus:HTMLElement=group){
 const pane=group.closest<HTMLElement>('.plot-inspector');if(!pane){focus.scrollIntoView({block:'nearest'});return}
 let header=0;for(const h of Array.from(pane.querySelectorAll<HTMLElement>(':scope > h4, :scope > .insp-tabs')))if(getComputedStyle(h).position==='sticky')header+=h.offsetHeight;
 const box=pane.getBoundingClientRect(),g=group.getBoundingClientRect(),f=focus.getBoundingClientRect();
 let top=pane.scrollTop+g.top-box.top-header-6;
 // Keep the focused control visible when the group is taller than the pane.
 if(f.bottom-g.top>pane.clientHeight-header-12)top=pane.scrollTop+f.top-box.top-header-24;
 pane.scrollTop=Math.max(0,top);
}
export function openFormatTarget(card:HTMLElement,plotId:string,target:FormatTarget):HTMLElement|null{
 const flash=(n:HTMLElement)=>{n.classList.add('format-flash');setTimeout(()=>n.classList.remove('format-flash'),1200)};
 if(target.kind==='curve'){
  const id='fold-'+('trace:'+plotId+':'+target.traceId).replace(/[^\w-]/g,'_');
  const button=card.querySelector<HTMLButtonElement>(`button[aria-controls="${CSS.escape(id)}"]`);if(!button)return null;
  if(button.getAttribute('aria-expanded')!=='true')button.click();
  const li=button.closest('li');if(li){reveal(li);flash(li)}button.focus({preventScroll:true});return button;
 }
 const details=Array.from(card.querySelectorAll<HTMLDetailsElement>('details')).find(d=>d.querySelector(':scope>summary')?.textContent==='圖表屬性與註解');if(!details)return null;
 details.open=true;
 const label=target.kind==='legend'?'圖例位置':target.axis==='x'?'X 軸標題':target.axis==='left'?'左 Y 軸標題':'右 Y 軸標題';
 const control=details.querySelector<HTMLElement>(`[aria-label="${label}"]`);if(!control)return null;
 const row=(control.closest('.plot-controls') as HTMLElement|null)??control;reveal(details,row);flash(row);control.focus({preventScroll:true});return control;
}
