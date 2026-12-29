import type {Curve,Plot} from '../../packages/chart/multi';
import type {DisplaySize} from '../../packages/model/plot-geometry';
import {nearest} from '../../packages/chart/multi';
import {chartGeometry} from '../../packages/model/plot-geometry';
import {rfDisplayRange} from '../../packages/model/rf-radius';
import {hitTarget,projection,type FormatTarget} from './chart/pick';
import {el,refill} from './dom';
import type {BenchHost} from './host';

const num=(v:number,d=4)=>String(Number(v.toPrecision(d))).replace('-','−');
const unitOf=(label?:string)=>/\(([^)]+)\)/.exec(label??'')?.[1]??'';
export interface ReadoutEvents {
 /** `more` when it should join what was pressed before. */pick(target:FormatTarget|null,more:boolean):void;
 values(at:string,values:ReadonlyMap<string,string>):void;
 /** What the point belongs to, written behind the name of its curve. */name?(traceId:string,index:number):string;
 /** A press on or near a point of a curve. */point?(hit:{traceId:string;index:number}):void;
 menu(e:MouseEvent,hit:{traceId:string;index:number}|null,at:{x:number;y:number}|null,on:FormatTarget|null):void;
 /** What is under the pointer: something to press, or the empty plane. */over?(on:FormatTarget|null,plane:boolean):string;
}
/** Cursor for one chart: on XY every curve is read at the same X, on round charts the nearest point
 * is read as reflection and impedance. Drawn over the SVG, so exports never contain it. */
export function attachReadout(host:BenchHost,chart:HTMLElement,plot:Plot,curves:Curve[],size:DisplaySize|undefined,events:ReadoutEvents,/** Point to mark from the start; it stays until the chart is pressed. */mark?:{traceId:string;index:number;gone():void}):((e:MouseEvent)=>{x:number;y:number}|null)|undefined{
 const svg=chart.querySelector('svg');if(!svg)return;
 const visible=curves.filter(c=>!c.hidden);
 const toSvg=(e:MouseEvent)=>{const m=svg.getScreenCTM()?.inverse();return m?new DOMPoint(e.clientX,e.clientY).matrixTransform(m):null};
 const layer=el('div','b-cursor'),line=el('div','b-cursor-line'),box=el('div','b-cursor-box');layer.append(line,box);layer.hidden=true;layer.setAttribute('aria-hidden','true');chart.append(layer);
 const place=(x:number,y:number)=>{const m=svg.getScreenCTM()!,o=chart.getBoundingClientRect(),p=new DOMPoint(x,y).matrixTransform(m);return {x:p.x-o.left,y:p.y-o.top}};
 const dots=new Map<string,HTMLElement>();
 const dot=(c:Curve,at:{x:number;y:number}|null)=>{let d=dots.get(c.id);if(!d){d=el('i','b-cursor-dot');d.style.borderColor=c.color;dots.set(c.id,d);layer.append(d)}d.hidden=!at;if(at){d.style.left=at.x+'px';d.style.top=at.y+'px'}};
 const show=(rows:[string,string,string][],title:string,anchor:{x:number;y:number})=>{
  refill(box,el('b','',title),...rows.map(([name,value,color])=>{const r=el('div','',el('span','',name),el('span','',value));(r.firstChild as HTMLElement).style.color=color;return r}));
  layer.hidden=false;const w=box.offsetWidth,h=box.offsetHeight;
  box.style.left=(anchor.x+18+w>chart.clientWidth?anchor.x-w-18:anchor.x+18)+'px';box.style.top=Math.max(4,Math.min(chart.clientHeight-h-4,anchor.y-h/2))+'px';
 };
 const hide=()=>{layer.hidden=true;events.values('',new Map())};
 let near:{traceId:string;index:number}|null=null,frame=0,last:MouseEvent|null=null;
 const own=(id:string,i:number)=>{const t=events.name?.(id,i);return t?'　'+t:''};
 let read:(p:DOMPoint)=>boolean;let locate:(c:Curve,i:number)=>DOMPoint;let target:(p:DOMPoint,onLegend:boolean)=>FormatTarget|null;let data:(p:DOMPoint)=>{x:number;y:number}|null=()=>null;
 if(plot.kind==='xy'){
  let view:ReturnType<typeof projection>;try{view=projection(plot,curves,size??false)}catch{return}
  const {X,Y,box:b}=view;
  target=(p,legend)=>legend?{kind:'legend'}:hitTarget(plot,curves,p.x,p.y,null,size??false);
  locate=(c,i)=>new DOMPoint(X(c.points[i].x),Y(c.points[i].y,c.axis));
  const invert=(f:(v:number)=>number,goal:number,lo:number,hi:number)=>{for(let k=0;k<60;k++){const m=(lo+hi)/2;if((f(m)<goal)===(f(lo)<f(hi)))lo=m;else hi=m}return (lo+hi)/2};
  const span=(pick:(c:Curve)=>number[])=>{const v=visible.flatMap(pick).filter(Number.isFinite);return v.length?[v.reduce((a,c)=>Math.min(a,c)),v.reduce((a,c)=>Math.max(a,c))]:[0,1]};
  let ranges:number[][]|undefined;
  data=p=>{if(p.x<b.left||p.x>b.right||p.y<b.top||p.y>b.bottom)return null;ranges??=[span(c=>c.points.map(q=>q.x)),span(c=>c.axis==='right'?[]:c.points.map(q=>q.y))];
   const wide=([lo,hi]:number[])=>[lo-(hi-lo||1)*2,hi+(hi-lo||1)*2],log=(k:'x'|'left')=>plot.settings?.[k].scale==='log';
   const rx=log('x')?ranges[0]:wide(ranges[0]),ry=log('left')?ranges[1]:wide(ranges[1]);
   return {x:invert(X,p.x,rx[0],rx[1]),y:invert(Y,p.y,ry[0],ry[1])}};
  read=p=>{
   if(p.x<b.left||p.x>b.right||p.y<b.top||p.y>b.bottom)return false;
   const map=visible.find(c=>c.map)?.map;
   if(map){const {xs,ys,z,label}=map.grid,at=data(p);if(!at)return false;const near1=(v:readonly number[],t:number)=>v.reduce((m,q,i)=>Math.abs(q-t)<Math.abs(v[m]-t)?i:m,0),i=near1(xs,at.x),j=near1(ys,at.y),v=z[j][i],one=visible.find(c=>c.map)!;line.hidden=true;near=null;show([[one.yLabel??'Y',num(ys[j]),''],[label,v===null?'沒有數值':num(v),'']],`${num(xs[i],6)} ${unitOf(one.xLabel)}`,place(p.x,p.y));return true}
   let lead:{c:Curve;i:number;d:number}|null=null;
   for(const c of visible){// Screen distance along X decides the shared position; ties go to the first curve.
    let lo=-1,d=Infinity;for(let i=0;i<c.points.length;i++){const q=c.points[i];if(!Number.isFinite(q.y))continue;const e=Math.abs(X(q.x)-p.x);if(e<d){d=e;lo=i}}
    if(lo>=0&&(!lead||d<lead.d-.5))lead={c,i:lo,d};
   }
   if(!lead)return false;
   const x=lead.c.points[lead.i].x,rows:[string,string,string][]=[],values=new Map<string,string>();near=null;let best=Infinity;
   for(const c of visible){
    if(c.map)continue;const i=nearest(c.points,x),q=c.points[i];if(i<0||Math.abs(X(q.x)-X(x))>12){dot(c,null);continue}
    const py=Y(q.y,c.axis),u=unitOf(c.yLabel);values.set(c.id,num(q.y));rows.push([c.name+(own(c.id,i)),num(q.y)+(u?' '+u:''),c.color]);dot(c,py>=b.top-1&&py<=b.bottom+1&&!view.blank(X(q.x),py)?place(X(q.x),py):null);
    if(Math.abs(py-p.y)<best){best=Math.abs(py-p.y);near={traceId:c.id,index:i}}
   }
   const top=place(X(x),b.top),bottom=place(X(x),b.bottom);line.hidden=false;Object.assign(line.style,{left:top.x+'px',top:top.y+'px',height:bottom.y-top.y+'px'});
   const title=num(x,6)+' '+unitOf(lead.c.xLabel);chart.dataset.readerX=String(x);events.values(title,values);
   show(rows.slice(0,8),title,{x:top.x,y:place(p.x,p.y).y});return true;
  };
 }else{
  const g=chartGeometry(plot,visible.length,false,size??false),R=g.radius/rfDisplayRange(visible,plot.settings?.rfRadius);
  locate=(c,i)=>new DOMPoint(g.cx+c.points[i].x*R,g.cy-c.points[i].y*R);
  target=(p,legend)=>{if(legend)return {kind:'legend'};return read(p)&&near?{kind:'curve',traceId:near.traceId}:null};
  read=p=>{
   let hit:{c:Curve;i:number}|null=null,d=28;
   for(const c of visible)for(let i=0;i<c.points.length;i++){const q=c.points[i],e=Math.hypot(g.cx+q.x*R-p.x,g.cy-q.y*R-p.y);if(e<d){d=e;hit={c,i}}}
   if(!hit)return false;
   const {c,i}=hit,q=c.points[i],t=plot.traces.find(t=>t.id===c.id),net=t&&!t.derivation?host.parsed(t.sourceId)?.net:undefined,rows:[string,string,string][]=[];near={traceId:c.id,index:i};line.hidden=true;
   const f=net&&net.freqHz.length===c.points.length?net.freqHz.at(i):undefined;
   rows.push([c.name+own(c.id,i),`${num(Math.hypot(q.x,q.y))} ∠ ${num(Math.atan2(q.y,q.x)*180/Math.PI)}°`,c.color]);
   const [a,b]=(t?.param??'').split(',').map(Number),z0=net?.z0[a];
   if(plot.kind==='smith'&&z0&&a===b&&z0.im===0){const den=(1-q.x)**2+q.y**2;if(den>1e-12){const re=z0.re*(1-q.x*q.x-q.y*q.y)/den,im=z0.re*2*q.y/den;rows.push(['阻抗',`${num(re)} ${im<0?'−':'+'} j${num(Math.abs(im))} Ω`,''])}}
   for(const v of visible)dot(v,v.id===c.id?place(g.cx+q.x*R,g.cy-q.y*R):null);
   show(rows,f===undefined?c.name:num(f/1e9,6)+' GHz',place(p.x,p.y));return true;
  };
 }
 let pin:HTMLElement|undefined;
 if(mark){const c=visible.find(q=>q.id===mark.traceId);if(c?.points[mark.index]&&read(locate(c,mark.index))){pin=layer.cloneNode(true) as HTMLElement;pin.classList.add('b-pin');layer.hidden=true;chart.append(pin)}}
 const onLegend=(e:Event)=>!!(e.target as Element).closest?.('[data-legend]');
 svg.addEventListener('pointermove',e=>{if(e.buttons){hide();return}last=e;frame||=requestAnimationFrame(()=>{frame=0;if(!last)return;const p=toSvg(last);if(p&&events.over){const t=onLegend(last)?null:part(last)??target(p,false);svg.style.cursor=events.over(t,!!data(p));const hot=t?.kind==='axis'?t.axis:'';if(hot)svg.dataset.hot=hot;else delete svg.dataset.hot}if(!p||onLegend(last)||!read(p)){near=null;hide()}})});
 svg.addEventListener('pointerleave',()=>{last=null;delete svg.dataset.hot;hide()});
 let down:{x:number;y:number}|null=null;
 svg.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};hide();if(pin){pin.remove();pin=undefined;mark!.gone()}});
 svg.addEventListener('click',e=>{if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>4)return;const p=toSvg(e);if(!p)return;if(events.point&&!onLegend(e)&&read(p)&&near)events.point(near);const more=e.ctrlKey||e.metaKey||e.shiftKey,item=more&&(e.target as Element).closest<SVGElement>('[data-legend] [data-plot-curve]');events.pick(item?{kind:'curve',traceId:visible[Number(item.dataset.plotCurve)].id}:part(e)??target(p,onLegend(e))??under(e,p),more)});
 const part=(e:Event):FormatTarget|null=>{const n=(e.target as Element).closest?.('[data-inset],[data-reference],[data-marker],[data-note],[data-drawn],[data-axis-title],[data-plot-edit=title]') as SVGElement|null;if(!n)return null;if(n.dataset.axisTitle)return {kind:'axis',axis:n.dataset.axisTitle as 'x'|'left'|'right'};for(const kind of ['inset','reference','marker','note','drawn'] as const)if(n.dataset[kind]!==undefined)return {kind,at:Number(n.dataset[kind])||0};return {kind:'title'}};
 // What was hit when no point of a curve is near: a bar, a filled area or a map, a grid line, or the plane itself.
 const under=(e:Event,p:DOMPoint):FormatTarget=>{
  const on=(e.target as Element).closest?.('[data-plot-curve],[data-color-bar]') as SVGElement|null,c=on&&(on.dataset.colorBar?visible.find(q=>q.map):visible[Number(on.dataset.plotCurve)]);if(c)return {kind:'curve',traceId:c.id};
  const near=[[0,0],[3,0],[-3,0],[0,3],[0,-3]].map(([x,y])=>new DOMPoint(p.x+x,p.y+y));return {kind:Array.from(svg.querySelectorAll('[data-grid],[data-grid] *')).some(g=>g instanceof SVGGeometryElement&&near.some(q=>g.isPointInStroke(q)))?'grid':'plane'};
 };
 svg.addEventListener('contextmenu',e=>{const p=toSvg(e);e.preventDefault();e.stopPropagation();if(p)read(p);const item=(e.target as Element).closest<SVGElement>('[data-legend] [data-plot-curve]');events.menu(e,near,p&&data(p),item?{kind:'curve',traceId:visible[Number(item.dataset.plotCurve)].id}:p&&(part(e)??target(p,onLegend(e))??under(e,p)))});
 return e=>{const p=toSvg(e);return p&&data(p)};
}
