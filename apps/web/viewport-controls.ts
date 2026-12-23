import type {ChartDisplay} from '../../packages/model/plot-geometry';
import {cameraControls} from './camera-controls';
import {defaults} from '../../packages/model/plot';
import {rfDisplayRange,zoomRfRadius} from '../../packages/model/rf-radius';
import type {Plot,Curve} from '../../packages/chart/multi';
import type {Settings} from '../../packages/chart/settings';
import {changeView,viewport,zoomRange,panRange,selectRange,resetView} from '../../packages/chart/viewport';

/** Pointer controls share exactly the same geometry and axis transforms as the SVG renderer. */
export function viewportControls(chart:HTMLElement,plot:Plot,curves:Curve[],commit:(settings:Settings)=>void,report:(error:unknown)=>void,compact:ChartDisplay=false):HTMLElement|null{
  const svg=chart.querySelector('svg');if(!svg)return null;
  if(plot.kind!=='xy'){const panel=circularViewportControls(plot,curves,commit,report);panel.append(cameraControls(svg));return panel;}
  const panel=document.createElement('div');panel.className='plot-controls';
  const label=document.createElement('label');label.textContent='檢視操作：';const mode=document.createElement('select');mode.setAttribute('aria-label','檢視操作');
  for(const [v,t] of [['scroll','滾輪縮放'],['pan','拖曳平移'],['box','框選放大']]){const opt=document.createElement('option');opt.value=v;opt.textContent=t;mode.append(opt);}
  // Preserve the transient tool selection across rerenders of this chart.
  mode.value=tools.get(plot.id)??'scroll';
  function updateTool(){tools.set(plot.id,mode.value);svg!.style.touchAction=mode.value==='scroll'?'pan-y':'none';svg!.style.cursor=mode.value==='pan'?'grab':mode.value==='box'?'crosshair':'default';}
  mode.onchange=updateTool;updateTool();label.append(mode);panel.append(label);
  const reset=document.createElement('button');reset.textContent='自動範圍';reset.onclick=()=>commit(resetView(plot));panel.append(reset);
  const l=viewport(plot,curves,compact).layout,x0=l.left,x1=l.width-l.right,y0=l.top,y1=l.height-l.bottom;
  function normalized(e:PointerEvent|WheelEvent){const m=svg!.getScreenCTM()?.inverse();if(!m)return null;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m);return {x:(p.x-x0)/(x1-x0),y:1-(p.y-y0)/(y1-y0)};}
  function inside(p:{x:number;y:number}){return p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;}
  function guarded(fn:()=>Settings){try{commit(fn());}catch(e){report(e);}}
  svg.addEventListener('wheel',e=>{if((e.target as Element).closest('[data-legend]'))return;const p=normalized(e);if(!p||!inside(p)||!curves.some(c=>!c.hidden))return;e.preventDefault();const factor=Math.exp(Math.max(-1,Math.min(1,e.deltaY*(e.deltaMode===1?.04:e.deltaMode===2?.5:.0015))));guarded(()=>changeView(plot,curves,(r,k)=>zoomRange(r,k==='x'?p.x:p.y,factor)));},{passive:false});
  let start:{x:number;y:number;id:number;mode:string}|null=null;let rect:SVGRectElement|null=null;
  function clean(){rect?.remove();rect=null;start=null;}
  svg.addEventListener('pointerdown',e=>{if(mode.value==='scroll'||e.button!==0||start||(e.target as Element).closest('[data-legend]'))return;const p=normalized(e);if(!p||!inside(p))return;e.preventDefault();start={...p,id:e.pointerId,mode:mode.value};svg.setPointerCapture(e.pointerId);if(start.mode==='box'){rect=document.createElementNS('http://www.w3.org/2000/svg','rect');rect.setAttribute('fill','#315d89');rect.setAttribute('fill-opacity','.12');rect.setAttribute('stroke','#315d89');rect.setAttribute('pointer-events','none');svg.append(rect);}});
  svg.addEventListener('pointermove',e=>{if(!start||start.id!==e.pointerId||!rect)return;const p=normalized(e);if(!p)return;const a={x:Math.max(0,Math.min(1,p.x)),y:Math.max(0,Math.min(1,p.y))};rect.setAttribute('x',String(x0+Math.min(a.x,start.x)*(x1-x0)));rect.setAttribute('y',String(y1-Math.max(a.y,start.y)*(y1-y0)));rect.setAttribute('width',String(Math.abs(a.x-start.x)*(x1-x0)));rect.setAttribute('height',String(Math.abs(a.y-start.y)*(y1-y0)));});
  svg.addEventListener('pointerup',e=>{if(!start||start.id!==e.pointerId)return;const a=start,p=normalized(e);clean();if(!p||Math.hypot(p.x-a.x,p.y-a.y)<.005)return;if(a.mode==='pan')guarded(()=>changeView(plot,curves,(r,k)=>panRange(r,k==='x'?a.x-p.x:a.y-p.y)));else guarded(()=>changeView(plot,curves,(r,k)=>selectRange(r,k==='x'?a.x:a.y,k==='x'?p.x:p.y)));});
  svg.addEventListener('pointercancel',clean);svg.addEventListener('lostpointercapture',clean);return panel;
}
const tools=new Map<string,string>();
export function clearViewportTools(){tools.clear();}

/** Centred range zoom only; never translate or distort the Smith grid. */
function circularViewportControls(plot:Plot,curves:Curve[],commit:(settings:Settings)=>void,report:(error:unknown)=>void):HTMLElement{
 const panel=document.createElement('div');panel.className='plot-controls';const kind=plot.kind==='smith'?'smith':'polar';
 const button=(label:string,factor?:number)=>{const b=document.createElement('button');b.textContent=label;b.onclick=()=>{try{const cfg=structuredClone(plot.settings??defaults());if(factor===undefined)delete cfg.rfRadius;else cfg.rfRadius=zoomRfRadius(rfDisplayRange(curves,cfg.rfRadius),factor,kind);commit(cfg)}catch(e){report(e)}};return b};
 panel.append('圓圖檢視：',button('放大圓圖',.8),button('縮小圓圖',1.25),button('自動半徑'));return panel;
}
