/** Origin-style on-screen interaction for XY plots: a data reader (crosshair + nearest-point readout)
 * and double-click shortcuts that open the matching format controls. Everything drawn here lives in
 * the live DOM only; exports are produced from renderPlot and never see these overlays. */
import type {Plot,Curve} from '../../../packages/chart/multi';
import type {ChartDisplay} from '../../../packages/model/plot-geometry';
import {viewport} from '../../../packages/chart/viewport';
import {defaults,transform} from '../../../packages/chart/settings';
import {axisMap} from '../../../packages/chart/axis-map';
export type FormatTarget={kind:'axis';axis:'x'|'left'|'right'}|{kind:'legend'|'title'|'reference'|'inset'|'marker'|'grid'|'plane'|'note'|'drawn';/** Which one of them. */at?:number}|{kind:'curve';traceId:string};
export interface Hit {curve:Curve;index:number;px:number;py:number;distance:number}

const within=(t:number,gap?:readonly [number,number])=>!!gap&&t>gap[0]&&t<gap[1];
/** Screen projection identical to the renderer (same viewport, same transform). */
export function projection(plot:Plot,curves:Curve[],compact:ChartDisplay=false){
 const visible=curves.filter(c=>!c.hidden),v=viewport(plot,visible,compact),cfg=plot.settings??defaults(),mx=axisMap(v.x,cfg.x),my={left:axisMap(v.left,cfg.left),right:axisMap(v.right,cfg.right)};
 const {width:w,height:h,left:l,right:r,top:t,bottom:b}=v.layout;
 const X=(x:number)=>l+mx.at(transform(x,cfg.x))*(w-l-r);
 const Y=(y:number,axis:'left'|'right'='left')=>h-b-my[axis].at(transform(y,cfg[axis]))*(h-t-b);
 const back=(v:number,axis:'x'|'left'|'right')=>cfg[axis].scale==='log'?10**v:v;
 return {X,Y,/** The value at a place of the drawing. */x:(px:number)=>back(mx.from((px-l)/(w-l-r)),'x'),y:(py:number,axis:'left'|'right'='left')=>back(my[axis].from((h-b-py)/(h-t-b)),axis),range:v,width:w,height:h,box:{left:l,right:w-r,top:t,bottom:h-b},/** Inside the blank of a broken axis. */
  blank:(x:number,y:number)=>within((x-l)/(w-l-r),mx.gap)||within((h-b-y)/(h-t-b),my.left.gap),dual:v.dual,visible};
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



/** Opens the format controls for a target inside a plot card. Returns the element that received focus. */
