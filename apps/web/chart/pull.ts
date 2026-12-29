import {renderDrawn,type Curve,type Plot} from '../../../packages/chart/multi';
import {niceStep} from '../../../packages/chart/axes';
import {defaults,DRAWN_MOST,type Drawn,type DrawnKind,type Settings} from '../../../packages/model/plot';
import {chartGeometry,type DisplaySize} from '../../../packages/model/plot-geometry';
import {rfDisplayRange} from '../../../packages/model/rf-radius';
import {el} from '../dom';
import {drag} from '../frame/panes';
import type {BenchHost} from '../host';
import {projection,type FormatTarget} from './pick';

const num=(v:number,d=5)=>String(Number(v.toPrecision(d))).replace('-','−'),unit=(name?:string)=>{const u=/\(([^()]+)\)\s*$/.exec(name??'')?.[1];return u?' '+u:''};
type XY={x:number;y:number};type View=ReturnType<typeof projection>;
const live=(host:BenchHost,id:string)=>host.plots().find(q=>q.id===id);
/** Change the settings of a chart as it is now. */
export function change(host:BenchHost,id:string,f:(s:Settings)=>void):boolean{const p=live(host,id);if(!p)return false;const s=structuredClone(p.settings??defaults());f(s);if(s.drawn&&!s.drawn.length)delete s.drawn;return host.dispatch({type:'plot-edit',plotId:id,patch:{settings:s}})}
/** A line lands on round values that are still finer than the eye can place it. */
function round(v:number,view:View,axis:'x'|'left'|'right',log:boolean){if(log)return Number(v.toPrecision(3));const [a,b]=view.range[axis],step=niceStep(b-a,200);return Number((Math.round(v/step)*step).toPrecision(10))}
const box=(d:Drawn)=>d.kind==='box'||d.kind==='round';
/** Markers, reference lines, text, figures and the names of the axes go where they are pulled. */
export function attachPulls(host:BenchHost,chart:HTMLElement,p:Plot,curves:Curve[],size:DisplaySize|undefined,/** The figure whose ends can be taken. */held:()=>number|undefined,again:()=>void){
 const svg=chart.querySelector('svg');if(!svg)return;const cfg=p.settings??defaults(),visible=curves.filter(c=>!c.hidden);
 const at=(e:MouseEvent)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()!.inverse()),tip=el('div','b-cursor-box b-pull-tip');tip.setAttribute('aria-hidden','true');
 /** `move` says what stands beside the pointer meanwhile; `done` is only asked after a real pull. */
 const pull=(g:SVGElement,start:(e:PointerEvent)=>{move(d:XY,to:DOMPoint,e:PointerEvent):string;done():boolean}|undefined)=>{
  g.style.touchAction='none';g.addEventListener('pointerdown',e=>{
   if(e.button||host.busy())return;const work=start(e);if(!work)return;const from=at(e);let moved=false;
   drag(e,m=>{if(!moved&&Math.hypot(m.clientX-e.clientX,m.clientY-e.clientY)<4)return;moved=true;const q=at(m),text=work.move({x:q.x-from.x,y:q.y-from.y},q,m);if(!text){tip.remove();return}tip.textContent=text;if(!tip.isConnected)chart.append(tip);const r=chart.getBoundingClientRect(),x=m.clientX-r.left;tip.style.left=(x+16+tip.offsetWidth>r.width?x-tip.offsetWidth-12:x+16)+'px';tip.style.top=Math.max(2,m.clientY-r.top-tip.offsetHeight-8)+'px'},
    m=>{tip.remove();if(moved&&!(m.type==='pointerup'&&svg.isConnected&&work.done()))again()});
  });
 };
 const shift=(g:SVGElement,dx:number,dy:number)=>{g.style.translate=`${dx}px ${dy}px`};
 let view:View|undefined;if(p.kind==='xy')try{view=projection(p,curves,size??false)}catch{return}
 // A marker keeps to its curve.
 const place=(()=>{if(view)return (c:Curve,i:number)=>({x:view!.X(c.points[i].x),y:view!.Y(c.points[i].y,c.axis)});const g=chartGeometry(p,visible.length,false,size??false),R=g.radius/rfDisplayRange(visible,p.settings?.rfRadius);return (c:Curve,i:number)=>({x:g.cx+c.points[i].x*R,y:g.cy-c.points[i].y*R})})();
 for(const g of Array.from(svg.querySelectorAll<SVGGElement>('[data-marker]'))){
  const slot=Number(g.dataset.marker),m=p.markers[slot],c=visible.find(q=>q.id===m?.traceId);if(!m||!c?.points[m.index])continue;g.style.cursor='ew-resize';
  pull(g,()=>{const home=place(c,m.index);let next=m.index;return {move(_,to){
   // Along X first, so that a steep flank does not send the marker away; the height only tells points at the same X apart.
   let best=Infinity;for(let i=0;i<c.points.length;i++){const q=c.points[i];if(!Number.isFinite(q.x)||!Number.isFinite(q.y))continue;const s=place(c,i),d=view?Math.abs(s.x-to.x)+Math.abs(s.y-to.y)*.02:Math.hypot(s.x-to.x,s.y-to.y);if(d<best){best=d;next=i}}
   const s=place(c,next),q=c.points[next];shift(g,s.x-home.x,s.y-home.y);return view?`${num(q.x,6)}${unit(c.xLabel)}，${num(q.y)}${unit(c.yLabel)}`:`${num(Math.hypot(q.x,q.y),4)} ∠ ${num(Math.atan2(q.y,q.x)*180/Math.PI,4)}°`},
   done:()=>next!==m.index&&host.dispatch({type:'marker-update',plotId:p.id,slot,expected:m,index:next})}});
 }
 if(!view)return;const v=view,clampX=(x:number)=>Math.max(v.box.left,Math.min(v.box.right,x)),clampY=(y:number)=>Math.max(v.box.top,Math.min(v.box.bottom,y));
 for(const g of Array.from(svg.querySelectorAll<SVGGElement>('[data-reference]'))){
  const n=Number(g.dataset.reference),r=cfg.references[n];if(!r)continue;const upright=r.axis==='x',axis=r.axis;g.style.cursor=upright?'ew-resize':'ns-resize';
  pull(g,()=>{const home=axis==='x'?v.X(r.value):v.Y(r.value,axis);let next=r.value;return {move(_,to){next=round(axis==='x'?v.x(clampX(to.x)):v.y(clampY(to.y),axis),v,axis,cfg[axis].scale==='log');const d=(axis==='x'?v.X(next):v.Y(next,axis))-home;shift(g,upright?d:0,upright?0:d);return num(next,6)+unit(visible.map(c=>axis==='x'?c.xLabel:(c.axis??'left')===axis?c.yLabel:undefined).find(q=>!!q))},done:()=>change(host,p.id,s=>{s.references[n].value=next})}});
 }
 for(const g of Array.from(svg.querySelectorAll<SVGGElement>('[data-note]'))){
  const n=Number(g.dataset.note),q=cfg.notes[n];if(!q)continue;g.classList.add('b-chart-note');
  pull(g,e=>{const head=(e.target as Element).tagName==='path';let by:XY={x:0,y:0},to:DOMPoint|undefined;const from=at(e);return {move(d,now){by=d;to=now;if(!head)shift(g,d.x,d.y);else tipLine(svg,from,now);return ''},done:()=>change(host,p.id,s=>{const o=s.notes[n];if(head&&to){o.to={x:v.x(to.x),y:v.y(to.y)};return}o.x=v.x(v.X(q.x)+by.x);o.y=v.y(v.Y(q.y)+by.y)})}});
 }
 for(const g of Array.from(svg.querySelectorAll<SVGTextElement>('[data-axis-title]'))){
  const k=g.dataset.axisTitle as 'x'|'left'|'right',was=cfg.titleShift?.[k]??{x:0,y:0},W=v.width,H=svg.viewBox.baseVal.height;
  pull(g,()=>{const m=svg.getScreenCTM()!,r=g.getBoundingClientRect(),f=svg.getBoundingClientRect(),keep=(d:number,lo:number,hi:number)=>Math.max(Math.min(0,lo),Math.min(Math.max(0,hi),d));let to=was;return {move(d){
   let dx=keep(d.x,(f.left-r.left)/m.a,(f.right-r.right)/m.a),dy=keep(d.y,(f.top-r.top)/m.d,(f.bottom-r.bottom)/m.d);if(Math.hypot(was.x*W+dx,was.y*H+dy)<6){dx=-was.x*W;dy=-was.y*H}
   to={x:Number((was.x+dx/W).toFixed(5)),y:Number((was.y+dy/H).toFixed(5))};shift(g,dx,dy);return to.x||to.y?'':'原本的位置'},done:()=>change(host,p.id,s=>{const t={...s.titleShift};if(to.x||to.y)t[k]=to;else delete t[k];if(Object.keys(t).length)s.titleShift=t;else delete s.titleShift})}});
 }
 const all=cfg.drawn??[],redraw=(g:SVGGElement,d:Drawn)=>{const t=document.createElementNS('http://www.w3.org/2000/svg','g');t.innerHTML=renderDrawn([d],v.X,v.Y,true);g.replaceChildren(...Array.from(t.firstElementChild?.children??[]))};
 for(const g of Array.from(svg.querySelectorAll<SVGGElement>('[data-drawn]'))){
  const n=Number(g.dataset.drawn),d=all[n];if(!d)continue;g.style.cursor='move';
  const moved=(by:XY):Drawn=>({...d,x1:v.x(v.X(d.x1)+by.x),y1:v.y(v.Y(d.y1)+by.y),x2:v.x(v.X(d.x2)+by.x),y2:v.y(v.Y(d.y2)+by.y)});
  pull(g,()=>{let next=d;return {move(by){hideHandles(svg);next=moved(by);redraw(g,next);return ''},done:()=>change(host,p.id,s=>{s.drawn![n]=next})}});
  if(held()!==n)continue;
  const ends:(readonly ['x1'|'x2','y1'|'y2'])[]=box(d)?[['x1','y1'],['x2','y1'],['x1','y2'],['x2','y2']]:[['x1','y1'],['x2','y2']];
  for(const [kx,ky] of ends){const h=document.createElementNS('http://www.w3.org/2000/svg','rect'),x=v.X(d[kx]),y=v.Y(d[ky]);for(const [k,w] of [['class','b-handle'],['x',x-4],['y',y-4],['width',8],['height',8],['rx',1.5]] as const)h.setAttribute(k,String(w));svg.append(h);
   pull(h,()=>{let next=d;return {move(_,to,e){const fixed={x:v.X(d[kx==='x1'?'x2':'x1']),y:v.Y(d[ky==='y1'?'y2':'y1'])},q=e.shiftKey?even(box(d),fixed,to):to;next={...d,[kx]:v.x(q.x),[ky]:v.y(q.y)};redraw(g,next);h.setAttribute('x',String(q.x-4));h.setAttribute('y',String(q.y-4));return ''},done:()=>change(host,p.id,s=>{s.drawn![n]=next})}})}
 }
}
const hideHandles=(svg:SVGSVGElement)=>{for(const h of Array.from(svg.querySelectorAll('.b-handle')))h.remove()};
function tipLine(svg:SVGSVGElement,from:XY,to:XY){let l=svg.querySelector('.b-tip-line');if(!l){l=document.createElementNS('http://www.w3.org/2000/svg','path');l.setAttribute('class','b-tip-line');svg.append(l)}l.setAttribute('d',`M${from.x} ${from.y}L${to.x} ${to.y}`)}
/** With Shift a box is square, and a line keeps to steps of 45°. */
function even(square:boolean,from:XY,to:XY):XY{const dx=to.x-from.x,dy=to.y-from.y;if(square){const s=Math.max(Math.abs(dx),Math.abs(dy));return {x:from.x+(dx<0?-s:s),y:from.y+(dy<0?-s:s)}}const a=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4,l=dx*Math.cos(a)+dy*Math.sin(a);return {x:from.x+l*Math.cos(a),y:from.y+l*Math.sin(a)}}
/** One figure is drawn from where the button goes down to where it is let go. */
export function attachDrawing(host:BenchHost,chart:HTMLElement,p:Plot,curves:Curve[],size:DisplaySize|undefined,kind:DrawnKind,made:(at:number)=>void){
 const svg=chart.querySelector('svg');if(!svg||p.kind!=='xy')return;let v:View;try{v=projection(p,curves,size??false)}catch{return}const at=(e:MouseEvent)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()!.inverse()),keep=(q:XY)=>({x:Math.max(v.box.left,Math.min(v.box.right,q.x)),y:Math.max(v.box.top,Math.min(v.box.bottom,q.y))});
 svg.addEventListener('pointerdown',e=>{
  if(e.button||host.busy())return;e.stopImmediatePropagation();const from=keep(at(e)),g=document.createElementNS('http://www.w3.org/2000/svg','g');let d:Drawn|undefined;svg.append(g);
  drag(e,m=>{const q=at(m),to=keep(m.shiftKey?even(kind==='box'||kind==='round',from,q):q);if(!d&&Math.hypot(to.x-from.x,to.y-from.y)<5)return;d={kind,x1:v.x(from.x),y1:v.y(from.y),x2:v.x(to.x),y2:v.y(to.y)};g.innerHTML=renderDrawn([d],v.X,v.Y,false)},m=>{
   g.remove();if(!d||m.type!=='pointerup')return;const one=d,n=p.settings?.drawn?.length??0;if(n>=DRAWN_MOST){host.report(`一張圖最多 ${DRAWN_MOST} 個圖形`);return}made(n);change(host,p.id,s=>{(s.drawn??=[]).push(one)})});
 },true);
}
/** One step of the arrow keys for what was pressed last. False when it does not move that way. */
export function nudge(host:BenchHost,p:Plot,curves:Curve[],size:DisplaySize|undefined,t:FormatTarget|undefined,dx:number,dy:number,far:boolean):boolean{
 if(!t||!('at' in t)||t.at===undefined||host.busy())return false;const n=t.at,by=far?10:1;
 if(t.kind==='marker'){const m=p.markers[n],c=curves.find(q=>q.id===m?.traceId),way=dx||dy;if(!m||!c||!way)return false;let i=m.index,left=by;for(let k=i+way;k>=0&&k<c.points.length&&left;k+=way)if(Number.isFinite(c.points[k].x)&&Number.isFinite(c.points[k].y)){i=k;left--}return i===m.index||host.dispatch({type:'marker-update',plotId:p.id,slot:n,expected:m,index:i})}
 if(p.kind!=='xy')return false;let v:View;try{v=projection(p,curves,size??false)}catch{return false}const cfg=p.settings??defaults();
 if(t.kind==='reference'){const r=cfg.references[n],way=r?.axis==='x'?dx:dy;if(!r||!way)return false;const log=cfg[r.axis].scale==='log',[a,b]=v.range[r.axis],step=niceStep(b-a,200)*by*way;return change(host,p.id,s=>{s.references[n].value=log?Number((r.value*10**step).toPrecision(5)):Number((r.value+step).toPrecision(10))})}
 const px=dx*by,py=-dy*by;if(t.kind==='note'&&cfg.notes[n])return change(host,p.id,s=>{const o=s.notes[n];o.x=v.x(v.X(o.x)+px);o.y=v.y(v.Y(o.y)+py)});
 if(t.kind==='drawn'&&cfg.drawn?.[n])return change(host,p.id,s=>{const d=s.drawn![n];d.x1=v.x(v.X(d.x1)+px);d.x2=v.x(v.X(d.x2)+px);d.y1=v.y(v.Y(d.y1)+py);d.y2=v.y(v.Y(d.y2)+py)});
 return false;
}
