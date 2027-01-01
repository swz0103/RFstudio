import {changeView,selectRange,viewport,zoomRange} from '../../../packages/chart/viewport';
import {renderPlot,type Curve,type Plot} from '../../../packages/chart/multi';
import type {DisplaySize} from '../../../packages/model/plot-geometry';
import {rightPull} from '../frame/panes';
import type {BenchHost} from '../host';

type AxisKey='x'|'left'|'right';type Turn=Parameters<typeof changeView>[2];
/** Parts of the drawing that are pulled themselves, so a pull there never draws a box. */
export const OWN='[data-legend],[data-inset],[data-note],[data-marker],[data-reference],[data-drawn],[data-axis-title],.b-handle';
/** Room beside the plot that belongs to an axis. */
const BESIDE=76,BELOW=48;
/** Wheel zoom at the pointer, a box to zoom into, and axes that are pulled along. Over the numbers of an axis only that axis changes. It uses the geometry of the renderer. */
export function attachView(host:Pick<BenchHost,'dispatch'|'report'>,chart:HTMLElement,plot:Plot,curves:Curve[],size:DisplaySize|undefined,boxing:()=>boolean,/** Something is being drawn on the chart. */drawing:()=>boolean,again:()=>void){
 const svg=chart.querySelector('svg');if(!svg||plot.kind!=='xy'||!curves.some(c=>!c.hidden))return;
 const seen=viewport(plot,curves,size??false),l=seen.layout,x0=l.left,x1=l.width-l.right,y0=l.top,y1=l.height-l.bottom;
 const at=(e:MouseEvent)=>{const m=svg.getScreenCTM()?.inverse();if(!m)return null;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m);return {x:(p.x-x0)/(x1-x0),y:1-(p.y-y0)/(y1-y0)}};
 const inside=(p:{x:number;y:number}|null):p is {x:number;y:number}=>!!p&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1,legend=(e:Event)=>!!(e.target as Element).closest('[data-legend]');
 const beside=(p:{x:number;y:number}|null):AxisKey|undefined=>{if(!p)return undefined;if(p.x>=0&&p.x<=1&&p.y<0&&-p.y*(y1-y0)<=BELOW)return 'x';if(p.y<0||p.y>1)return undefined;return p.x<0&&-p.x*(x1-x0)<=BESIDE?'left':seen.dual&&p.x>1&&(p.x-1)*(x1-x0)<=BESIDE?'right':undefined};
 const only=(axis:AxisKey|undefined,f:Turn):Turn=>(r,k,along)=>axis&&axis!==k?r:f(r,k,along);
 const change=(f:Turn)=>{try{return host.dispatch({type:'plot-edit',plotId:plot.id,patch:{settings:changeView(plot,curves,f)}})}catch(e){host.report(e instanceof Error?e.message:String(e));return false}};
 // While the axes are pulled the picture follows; the project changes once, when the button is let go.
 let frame=0;const draw=(f:Turn)=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{try{const s=renderPlot({...plot,settings:changeView(plot,curves,f)},curves,true,size??false);svg.innerHTML=s.slice(s.indexOf('>')+1,s.lastIndexOf('</svg>'))}catch{/* stays as it was */}})};
 const pull=(axis:AxisKey|undefined)=>{const by=(dx:number,dy:number):Turn=>{const m=svg.getScreenCTM()!;return only(axis,(r,k,along)=>{const d=(along(1)<along(0)?-1:1)*(r[1]-r[0])*(k==='x'?-dx/m.a/(x1-x0):dy/m.d/(y1-y0));return [r[0]+d,r[1]+d]})};
  return {move(dx:number,dy:number){svg.classList.add('b-moving');draw(by(dx,dy))},end(dx:number,dy:number,ok:boolean){cancelAnimationFrame(frame);svg.classList.remove('b-moving');if(!ok||!change(by(dx,dy)))again()}}};
 svg.style.touchAction=boxing()||drawing()?'none':'pan-y';svg.style.cursor=boxing()||drawing()?'crosshair':'default';
 // The wheel can turn several times between two pictures: the next one shows them together.
 let turns:Turn[]=[];
 svg.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey&&scrolls(svg))return;const p=at(e),axis=beside(p);if(legend(e)||!p||!inside(p)&&!axis)return;e.preventDefault();const factor=Math.exp(Math.max(-1,Math.min(1,e.deltaY*(e.deltaMode===1?.04:e.deltaMode===2?.5:.0015))));turns.push(only(axis,(r,k,along)=>zoomRange(r,along(k==='x'?p.x:p.y),factor)));
  if(turns.length===1)requestAnimationFrame(()=>{const all=turns;turns=[];if(svg.isConnected)change((r,k,along)=>all.reduce((q,f)=>f(q,k,along),r))})},{passive:false});
 rightPull(svg,e=>{const p=at(e),axis=beside(p);return legend(e)||!inside(p)&&!axis?undefined:pull(axis)},true);
 let start:{x:number;y:number;id:number;px:number;py:number}|null=null,box:SVGRectElement|null=null;const stop=()=>{box?.remove();box=null;start=null;svg.classList.remove('b-boxing')};
 // A pull that is nearly level or upright takes only that direction; the other axis keeps its range.
 const flat=(e:PointerEvent)=>({x:Math.abs(e.clientX-start!.px)<12,y:Math.abs(e.clientY-start!.py)<12});
 let along:{id:number;x:number;y:number;work:ReturnType<typeof pull>;moved:boolean}|null=null;
 svg.addEventListener('pointerdown',e=>{const p=at(e);if(e.button||box||drawing()||(e.target as Element).closest(OWN))return;const axis=beside(p);if(axis){along={id:e.pointerId,x:e.clientX,y:e.clientY,work:pull(axis),moved:false};return}
  if(!boxing()&&e.pointerType==='touch'||!inside(p))return;e.preventDefault();start={...p,id:e.pointerId,px:e.clientX,py:e.clientY}});
 const show=(e:PointerEvent)=>{svg.setPointerCapture(e.pointerId);svg.classList.add('b-boxing');
  box=document.createElementNS('http://www.w3.org/2000/svg','rect');for(const [k,v] of [['fill','#17774f'],['fill-opacity','.08'],['stroke','#17774f'],['pointer-events','none']])box.setAttribute(k,v);svg.append(box)};
 svg.addEventListener('pointermove',e=>{
  if(along&&along.id===e.pointerId){if(!(e.buttons&1)){along=null;return}const dx=e.clientX-along.x,dy=e.clientY-along.y;if(!along.moved){if(Math.hypot(dx,dy)<5)return;along.moved=true;svg.setPointerCapture(e.pointerId)}along.work.move(dx,dy);return}
  const p=at(e);if(!start||start.id!==e.pointerId||!p)return;if(!box){if(!(e.buttons&1)){start=null;return}if(Math.hypot(e.clientX-start.px,e.clientY-start.py)<6)return;show(e)}const f=flat(e),x=Math.max(0,Math.min(1,p.x)),y=Math.max(0,Math.min(1,p.y));
  for(const [k,v] of [['x',f.x?x0:x0+Math.min(x,start.x)*(x1-x0)],['y',f.y?y0:y1-Math.max(y,start.y)*(y1-y0)],['width',f.x?x1-x0:Math.abs(x-start.x)*(x1-x0)],['height',f.y?y1-y0:Math.abs(y-start.y)*(y1-y0)]] as const)box!.setAttribute(k,String(v))});
 const finish=(e:PointerEvent,ok:boolean)=>{const a=along;if(!a||a.id!==e.pointerId)return false;along=null;if(a.moved)a.work.end(e.clientX-a.x,e.clientY-a.y,ok);return true};
 svg.addEventListener('pointerup',e=>{if(finish(e,true)||!start||start.id!==e.pointerId)return;const a=start,p=at(e),drawn=!!box,f=flat(e);stop();if(p&&drawn&&!(f.x&&f.y))change((r,k,along)=>f[k==='x'?'x':'y']?r:selectRange(r,along(Math.max(0,Math.min(1,k==='x'?a.x:a.y))),along(Math.max(0,Math.min(1,k==='x'?p.x:p.y)))))});
 svg.addEventListener('pointercancel',e=>{finish(e,false);stop()});svg.addEventListener('lostpointercapture',stop);
}
/** A picture on a page that is longer than the window leaves the wheel to the page; with Ctrl it still zooms. */
function scrolls(n:Element):boolean{for(let e=n.parentElement;e&&e.id!=='bench';e=e.parentElement)if(e.scrollHeight>e.clientHeight+1&&/auto|scroll/.test(getComputedStyle(e).overflowY))return true;return false}
