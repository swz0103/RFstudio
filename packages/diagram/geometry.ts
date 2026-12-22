/** Pure geometry for the vector diagram: rotation, bounds, connection points, hit tests, resizing. */
import {SHAPES,type Dir} from './shapes';
import type {Diagram,DiagramShape,DiagramConnector,ConnectorEnd} from './model';
import {routeOrthogonal} from './route';

export interface Point{x:number;y:number}
export interface Rect{x:number;y:number;w:number;h:number}
export interface Anchor extends Point{dir:Dir}
export type Handle='nw'|'n'|'ne'|'e'|'se'|'s'|'sw'|'w';
export const HANDLES:Handle[]=['nw','n','ne','e','se','s','sw','w'];

const ORDER:Dir[]=['up','right','down','left'];
export const DIR_VECTOR:Record<Dir,Point>={up:{x:0,y:-1},right:{x:1,y:0},down:{x:0,y:1},left:{x:-1,y:0}};
/** Rotate a direction clockwise by a multiple of 90°. */
export const rotateDir=(d:Dir,deg:number):Dir=>ORDER[(ORDER.indexOf(d)+Math.round(deg/90)%4+4)%4];
export const center=(s:Pick<DiagramShape,'x'|'y'|'w'|'h'>):Point=>({x:s.x+s.w/2,y:s.y+s.h/2});
const quarter=(r:number)=>r===90||r===270;

/** Axis-aligned bounds of the (rotated) shape on the page. */
export function bounds(s:DiagramShape):Rect{
 const c=center(s);return quarter(s.rotation)?{x:c.x-s.h/2,y:c.y-s.w/2,w:s.h,h:s.w}:{x:s.x,y:s.y,w:s.w,h:s.h};
}
/** Place the shape so its rotated bounds equal `r` (inverse of `bounds`). */
export function setBounds(s:DiagramShape,r:Rect){
 const cx=r.x+r.w/2,cy=r.y+r.h/2;
 if(quarter(s.rotation)){s.w=r.h;s.h=r.w}else{s.w=r.w;s.h=r.h}
 s.x=cx-s.w/2;s.y=cy-s.h/2;
}
/** Shape-local (unrotated box) coordinates to page coordinates; rotation is clockwise about the centre. */
export function localToPage(s:DiagramShape,lx:number,ly:number):Point{
 const dx=lx-s.w/2,dy=ly-s.h/2,c=center(s);
 switch(s.rotation){
  case 90:return {x:c.x-dy,y:c.y+dx};
  case 180:return {x:c.x-dx,y:c.y-dy};
  case 270:return {x:c.x+dy,y:c.y-dx};
  default:return {x:c.x+dx,y:c.y+dy};
 }
}
export function anchors(s:DiagramShape):Anchor[]{
 return SHAPES[s.type].points.map(p=>({...localToPage(s,p.x*s.w,p.y*s.h),dir:rotateDir(p.dir,s.rotation)}));
}
export function anchor(s:DiagramShape,point:number):Anchor{
 const a=anchors(s)[point];if(!a)throw Error('連接點不存在');return a;
}
export const inside=(p:Point,r:Rect,pad=0)=>p.x>=r.x-pad&&p.x<=r.x+r.w+pad&&p.y>=r.y-pad&&p.y<=r.y+r.h+pad;
export const contains=(outer:Rect,inner:Rect)=>inner.x>=outer.x&&inner.y>=outer.y&&inner.x+inner.w<=outer.x+outer.w&&inner.y+inner.h<=outer.y+outer.h;
export function normalizeRect(a:Point,b:Point):Rect{return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)}}
export function union(rects:Rect[]):Rect|undefined{
 if(!rects.length)return undefined;
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(const r of rects){x0=Math.min(x0,r.x);y0=Math.min(y0,r.y);x1=Math.max(x1,r.x+r.w);y1=Math.max(y1,r.y+r.h)}
 return {x:x0,y:y0,w:x1-x0,h:y1-y0};
}
export const snap=(v:number,grid:number)=>grid>0?Math.round(v/grid)*grid:v;

/** Topmost shape whose bounds contain the point (later shapes are drawn on top). */
export function shapeAt(d:Diagram,p:Point,pad=0):DiagramShape|undefined{
 for(let i=d.shapes.length-1;i>=0;i--)if(inside(p,bounds(d.shapes[i]),pad))return d.shapes[i];
 return undefined;
}
/** Nearest connection point within `radius` of `p`, optionally restricted to one shape. */
export function nearestAnchor(d:Diagram,p:Point,radius:number,only?:string,exclude?:ConnectorEnd):{end:ConnectorEnd;at:Anchor}|undefined{
 let best:{end:ConnectorEnd;at:Anchor}|undefined,dist=radius;
 for(const s of d.shapes){
  if(only&&s.id!==only)continue;
  anchors(s).forEach((a,i)=>{
   if(exclude&&exclude.shape===s.id&&exclude.point===i)return;
   const k=Math.hypot(a.x-p.x,a.y-p.y);if(k<=dist){dist=k;best={end:{shape:s.id,point:i},at:a}}
  });
 }
 return best;
}
export function distanceToSegment(p:Point,a:Point,b:Point){
 const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy;
 const t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;
 return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy));
}
/** Orthogonal route of a connector through the current positions of the shapes it is glued to. */
export function connectorPath(d:Diagram,c:DiagramConnector):Point[]{
 const a=d.shapes.find(s=>s.id===c.from.shape),b=d.shapes.find(s=>s.id===c.to.shape);
 if(!a||!b)throw Error('連接線端點不存在');
 return routeOrthogonal(anchor(a,c.from.point),anchor(b,c.to.point),bounds(a),bounds(b));
}
export function connectorAt(d:Diagram,p:Point,tolerance:number):DiagramConnector|undefined{
 for(let i=d.connectors.length-1;i>=0;i--){
  const path=connectorPath(d,d.connectors[i]);
  for(let k=1;k<path.length;k++)if(distanceToSegment(p,path[k-1],path[k])<=tolerance)return d.connectors[i];
 }
 return undefined;
}
/** Point halfway along a polyline (by length), used for connector labels. */
export function midpoint(path:Point[]):Point{
 const lens=path.slice(1).map((p,i)=>Math.hypot(p.x-path[i].x,p.y-path[i].y)),total=lens.reduce((a,b)=>a+b,0);
 let left=total/2;
 for(let i=0;i<lens.length;i++){if(left<=lens[i]&&lens[i]>0){const t=left/lens[i];return {x:path[i].x+(path[i+1].x-path[i].x)*t,y:path[i].y+(path[i+1].y-path[i].y)*t}}left-=lens[i]}
 return path[0];
}
/** Handle positions around a bounding rectangle. */
export function handlePoints(r:Rect):Record<Handle,Point>{
 const x0=r.x,x1=r.x+r.w,y0=r.y,y1=r.y+r.h,xm=r.x+r.w/2,ym=r.y+r.h/2;
 return {nw:{x:x0,y:y0},n:{x:xm,y:y0},ne:{x:x1,y:y0},e:{x:x1,y:ym},se:{x:x1,y:y1},s:{x:xm,y:y1},sw:{x:x0,y:y1},w:{x:x0,y:ym}};
}
/** Drag a resize handle by (dx,dy); the opposite edge stays put, size never goes below `min`. */
export function resizeRect(r:Rect,h:Handle,dx:number,dy:number,min=4,grid=0):Rect{
 let x0=r.x,y0=r.y,x1=r.x+r.w,y1=r.y+r.h;
 if(h.includes('w'))x0=Math.min(snap(x0+dx,grid),x1-min);
 if(h.includes('e'))x1=Math.max(snap(x1+dx,grid),x0+min);
 if(h.startsWith('n'))y0=Math.min(snap(y0+dy,grid),y1-min);
 if(h.startsWith('s'))y1=Math.max(snap(y1+dy,grid),y0+min);
 return {x:x0,y:y0,w:x1-x0,h:y1-y0};
}
