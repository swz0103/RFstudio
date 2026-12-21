/**
 * Right-angle connector routing (Visio-style "dynamic connector"). Each end leaves its
 * connection point along the point's outward direction, clears its own shape by a short stub,
 * and the middle is the cheapest of a few orthogonal candidates: fewest crossings of either
 * shape, then shortest with fewest bends.
 */
import type {Dir} from './shapes';
type Point={x:number;y:number};type Rect={x:number;y:number;w:number;h:number};
type End=Point&{dir:Dir};
const V:Record<Dir,Point>={up:{x:0,y:-1},right:{x:1,y:0},down:{x:0,y:1},left:{x:-1,y:0}};
export const STUB=14;

/** Distance from p along d until it leaves r (0 when already outside). */
function exitDistance(p:Point,d:Dir,r:Rect){
 const inX=p.x>=r.x&&p.x<=r.x+r.w,inY=p.y>=r.y&&p.y<=r.y+r.h;if(!inX||!inY)return 0;
 switch(d){case 'up':return p.y-r.y;case 'down':return r.y+r.h-p.y;case 'left':return p.x-r.x;default:return r.x+r.w-p.x}
}
/** Does the axis-aligned segment a–b pass through the interior of r? Touching an edge is fine. */
export function crosses(a:Point,b:Point,r:Rect,eps=.5){
 const x0=Math.min(a.x,b.x),x1=Math.max(a.x,b.x),y0=Math.min(a.y,b.y),y1=Math.max(a.y,b.y);
 return x1>r.x+eps&&x0<r.x+r.w-eps&&y1>r.y+eps&&y0<r.y+r.h-eps;
}
/** Drop repeated points and merge collinear runs. */
export function simplify(path:Point[]):Point[]{
 const out:Point[]=[];
 for(const p of path){
  const q={x:Number(p.x.toFixed(4)),y:Number(p.y.toFixed(4))},last=out[out.length-1];
  if(last&&last.x===q.x&&last.y===q.y)continue;
  if(out.length>=2){const a=out[out.length-2];if((a.x===last.x&&last.x===q.x)||(a.y===last.y&&last.y===q.y)){out[out.length-1]=q;continue}}
  out.push(q);
 }
 return out;
}
function cost(path:Point[],obstacles:Rect[],from:Dir,to:Dir){
 let length=0,hits=0,back=0;
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i];length+=Math.abs(b.x-a.x)+Math.abs(b.y-a.y);
  // The two stubs start inside their own shape by design; only the middle must stay clear.
  if(i>1&&i<path.length-1)for(const r of obstacles)if(crosses(a,b,r))hits++;
 }
 // Leaving against the stub direction makes a visible hairpin.
 if(path.length>=3){const v=V[from],a=path[1],b=path[2];if((b.x-a.x)*v.x+(b.y-a.y)*v.y<-.5)back++}
 if(path.length>=3){const v=V[to],a=path[path.length-2],b=path[path.length-3];if((b.x-a.x)*v.x+(b.y-a.y)*v.y<-.5)back++}
 const bends=simplify(path).length-2;
 return hits*1e6+back*1e3+length+bends*24;
}
export function routeOrthogonal(a:End,b:End,ra:Rect,rb:Rect,stub=STUB):Point[]{
 const va=V[a.dir],vb=V[b.dir],la=exitDistance(a,a.dir,ra)+stub,lb=exitDistance(b,b.dir,rb)+stub;
 const s={x:a.x+va.x*la,y:a.y+va.y*la},e={x:b.x+vb.x*lb,y:b.y+vb.y*lb};
 const x0=Math.min(ra.x,rb.x)-stub,x1=Math.max(ra.x+ra.w,rb.x+rb.w)+stub,y0=Math.min(ra.y,rb.y)-stub,y1=Math.max(ra.y+ra.h,rb.y+rb.h)+stub;
 const mx=(s.x+e.x)/2,my=(s.y+e.y)/2;
 const middles:Point[][]=[
  [{x:e.x,y:s.y}],[{x:s.x,y:e.y}],
  [{x:mx,y:s.y},{x:mx,y:e.y}],[{x:s.x,y:my},{x:e.x,y:my}],
 ];
 for(const X of [x0,x1])middles.push([{x:X,y:s.y},{x:X,y:e.y}]);
 for(const Y of [y0,y1])middles.push([{x:s.x,y:Y},{x:e.x,y:Y}]);
 // Gaps between the two shapes give clean Z-routes when they sit side by side.
 for(const X of [(ra.x+ra.w+rb.x)/2,(rb.x+rb.w+ra.x)/2])middles.push([{x:X,y:s.y},{x:X,y:e.y}]);
 for(const Y of [(ra.y+ra.h+rb.y)/2,(rb.y+rb.h+ra.y)/2])middles.push([{x:s.x,y:Y},{x:e.x,y:Y}]);
 // Three-bend detours: out along one stub, around the outside, back in.
 for(const X of [x0,x1])for(const Y of [y0,y1]){middles.push([{x:s.x,y:Y},{x:X,y:Y},{x:X,y:e.y}]);middles.push([{x:X,y:s.y},{x:X,y:Y},{x:e.x,y:Y}])}
 let best:Point[]=[],bestCost=Infinity;
 for(const m of middles){
  const path=[{x:a.x,y:a.y},s,...m,e,{x:b.x,y:b.y}];
  const c=cost(path,[ra,rb],a.dir,b.dir);
  if(c<bestCost){bestCost=c;best=path}
 }
 return simplify(best);
}
