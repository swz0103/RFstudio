import {changeView,selectRange,viewport,zoomRange} from '../../../packages/chart/viewport';
import type {Curve,Plot} from '../../../packages/chart/multi';
import type {DisplaySize} from '../../../packages/model/plot-geometry';
import {rightPull} from '../frame/panes';
import type {BenchHost} from '../host';

/** Wheel zoom at the pointer, and a box to zoom into: pulled with the left button, or on a touch screen while that tool is on. It uses the geometry of the renderer. */
export function attachView(host:BenchHost,chart:HTMLElement,plot:Plot,curves:Curve[],size:DisplaySize|undefined,boxing:()=>boolean){
 const svg=chart.querySelector('svg');if(!svg||plot.kind!=='xy'||!curves.some(c=>!c.hidden))return;
 const l=viewport(plot,curves,size??false).layout,x0=l.left,x1=l.width-l.right,y0=l.top,y1=l.height-l.bottom;
 const at=(e:MouseEvent)=>{const m=svg.getScreenCTM()?.inverse();if(!m)return null;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m);return {x:(p.x-x0)/(x1-x0),y:1-(p.y-y0)/(y1-y0)}};
 const inside=(p:{x:number;y:number}|null):p is {x:number;y:number}=>!!p&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1,legend=(e:Event)=>!!(e.target as Element).closest('[data-legend]');
 const change=(f:Parameters<typeof changeView>[2])=>{try{host.dispatch({type:'plot-edit',plotId:plot.id,patch:{settings:changeView(plot,curves,f)}})}catch(e){host.report(e instanceof Error?e.message:String(e))}};
 svg.style.touchAction=boxing()?'none':'pan-y';svg.style.cursor=boxing()?'crosshair':'default';
 svg.addEventListener('wheel',e=>{const p=at(e);if(legend(e)||!inside(p))return;e.preventDefault();const factor=Math.exp(Math.max(-1,Math.min(1,e.deltaY*(e.deltaMode===1?.04:e.deltaMode===2?.5:.0015))));change((r,k,along)=>zoomRange(r,along(k==='x'?p.x:p.y),factor))},{passive:false});
 // Pull with the right button to move the axes; they are set once the button is let go.
 rightPull(svg,e=>{if(legend(e)||!inside(at(e)))return undefined;return {move(dx,dy){svg.style.translate=`${dx}px ${dy}px`;svg.style.cursor='grabbing'},end(dx,dy,ok){svg.style.translate='';svg.style.cursor='default';const m=svg.getScreenCTM();if(ok&&m)change((r,k,along)=>{const d=(along(1)<along(0)?-1:1)*(r[1]-r[0])*(k==='x'?-dx/m.a/(x1-x0):dy/m.d/(y1-y0));return [r[0]+d,r[1]+d]})}}});
 let start:{x:number;y:number;id:number;px:number;py:number}|null=null,box:SVGRectElement|null=null;const stop=()=>{box?.remove();box=null;start=null;svg.classList.remove('b-boxing')};
 // A pull that is nearly level or upright takes only that direction; the other axis keeps its range.
 const flat=(e:PointerEvent)=>({x:Math.abs(e.clientX-start!.px)<12,y:Math.abs(e.clientY-start!.py)<12});
 svg.addEventListener('pointerdown',e=>{const p=at(e);if(e.button||box||!boxing()&&e.pointerType==='touch'||(e.target as Element).closest('[data-legend],[data-inset],[data-note]')||!inside(p))return;e.preventDefault();start={...p,id:e.pointerId,px:e.clientX,py:e.clientY}});
 const show=(e:PointerEvent)=>{svg.setPointerCapture(e.pointerId);svg.classList.add('b-boxing');
  box=document.createElementNS('http://www.w3.org/2000/svg','rect');for(const [k,v] of [['fill','#082850'],['fill-opacity','.08'],['stroke','#082850'],['pointer-events','none']])box.setAttribute(k,v);svg.append(box)};
 svg.addEventListener('pointermove',e=>{const p=at(e);if(!start||start.id!==e.pointerId||!p)return;if(!box){if(!(e.buttons&1)){start=null;return}if(Math.hypot(e.clientX-start.px,e.clientY-start.py)<6)return;show(e)}const f=flat(e),x=Math.max(0,Math.min(1,p.x)),y=Math.max(0,Math.min(1,p.y));
  for(const [k,v] of [['x',f.x?x0:x0+Math.min(x,start.x)*(x1-x0)],['y',f.y?y0:y1-Math.max(y,start.y)*(y1-y0)],['width',f.x?x1-x0:Math.abs(x-start.x)*(x1-x0)],['height',f.y?y1-y0:Math.abs(y-start.y)*(y1-y0)]] as const)box!.setAttribute(k,String(v))});
 svg.addEventListener('pointerup',e=>{if(!start||start.id!==e.pointerId)return;const a=start,p=at(e),drawn=!!box,f=flat(e);stop();if(p&&drawn&&!(f.x&&f.y))change((r,k,along)=>f[k==='x'?'x':'y']?r:selectRange(r,along(Math.max(0,Math.min(1,k==='x'?a.x:a.y))),along(Math.max(0,Math.min(1,k==='x'?p.x:p.y)))))});
 svg.addEventListener('pointercancel',stop);svg.addEventListener('lostpointercapture',stop);
}
