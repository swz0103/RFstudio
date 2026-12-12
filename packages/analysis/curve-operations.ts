import type {Point} from '../model/point';
import {wrapDegrees,interpolatePrincipalDegrees} from '../rf-core/phase';
/** Missing values split segments. Strictly increasing, finite X is required for interpolation. */
function validateX(points:readonly Point[]){let last=-Infinity;for(const p of points){if(!Number.isFinite(p.x)||p.x<=last)throw Error('插值需要嚴格遞增且有限的 X 座標');last=p.x;}}
type Interpolate = (a:number,b:number,t:number)=>number;
const linear:Interpolate=(a,b,t)=>(1-t)*a+t*b;
/** Cursors point just past the current knot. No binary search or extrapolation. */
function valueAt(points:readonly Point[],x:number,next:number,interpolate:Interpolate):number{
 const a=points[next-1],b=points[next];
 if(a?.x===x)return a.y;
 if(!a||!b||!Number.isFinite(a.y)||!Number.isFinite(b.y))return NaN;
 const y=interpolate(a.y,b.y,(x-a.x)/(b.x-a.x));
 return Number.isFinite(y)?y:NaN;
}
/** Merge sorted grids once, yielding only the common domain. Missing samples split runs. */
function* aligned(a:readonly Point[],b:readonly Point[],interpolate:Interpolate=linear){
 validateX(a);validateX(b);if(!a.length||!b.length)return;
 const lo=Math.max(a[0].x,b[0].x),hi=Math.min(a[a.length-1].x,b[b.length-1].x);
 if(lo>hi)return;
 let i=0,j=0;
 while(i<a.length||j<b.length){
  const x=Math.min(a[i]?.x??Infinity,b[j]?.x??Infinity);
  if(x>hi)break;
  if(a[i]?.x===x)i++;
  if(b[j]?.x===x)j++;
  if(x>=lo)yield {x,a:valueAt(a,x,i,interpolate),b:valueAt(b,x,j,interpolate)};
 }
}
export interface IntersectionResult{points:Point[];coincident:[number,number][]}
export function intersections(a:readonly Point[],b:readonly Point[]):IntersectionResult{
  const points:Point[]=[],coincident:[number,number][]=[];
  type Knot={x:number;a:number;b:number};
  function segment(p:Knot,q?:Knot){
    if(!Number.isFinite(p.a)||!Number.isFinite(p.b))return;
    const d=p.a-p.b;if(d===0)points.push({x:p.x,y:p.a});
    if(!q||!Number.isFinite(q.a)||!Number.isFinite(q.b))return;
    const e=q.a-q.b;
    if(d===0&&e===0){const last=coincident[coincident.length-1];if(last&&last[1]===p.x)last[1]=q.x;else coincident.push([p.x,q.x]);}
    else if((d<0&&e>0)||(d>0&&e<0)){const t=d/(d-e);points.push({x:p.x+(q.x-p.x)*t,y:p.a+(q.a-p.a)*t});}
  }
  let previous:Knot|undefined;
  for(const next of aligned(a,b)){if(previous)segment(previous,next);previous=next;}
  if(previous)segment(previous);
  let k=0;return {points:points.filter(p=>{while(k<coincident.length&&coincident[k][1]<p.x)k++;return k===coincident.length||p.x<coincident[k][0]}),coincident};
}
export type MathOp='add'|'sub'|'mul'|'div';
export function curveMath(a:readonly Point[],b:readonly Point[],op:MathOp):Point[]{
  if(!['add','sub','mul','div'].includes(op))throw Error('不支援的運算');
  const out:Point[]=[];let q:{x:number;a:number;b:number}|undefined;
  for(const p of aligned(a,b)){
    if(op==='div'&&q&&Number.isFinite(q.b)&&Number.isFinite(p.b)&&((q.b<0&&p.b>0)||(q.b>0&&p.b<0))){
      const x=q.x+(p.x-q.x)*(-q.b)/(p.b-q.b);if(x>q.x&&x<p.x)out.push({x,y:NaN});
    }
    const y=!Number.isFinite(p.a)||!Number.isFinite(p.b)?NaN:op==='add'?p.a+p.b:op==='sub'?p.a-p.b:op==='mul'?p.a*p.b:p.b===0?NaN:p.a/p.b;
    out.push({x:p.x,y:Number.isFinite(y)?y:NaN});q=p;
  }
  return out;
}
/** Align principal phases along the shortest arc. A half-turn keeps the observed step's sign. */
export function phaseCurveMath(a:readonly Point[],b:readonly Point[],op:MathOp):Point[]{
  if(op!=='add'&&op!=='sub')throw Error('相位數值不支援乘除');
  const out:Point[]=[];
  for(const {x,a:av,b:bv} of aligned(a,b,interpolatePrincipalDegrees)){
    out.push({x,y:wrapDegrees(op==='add'?av+bv:av-bv)});
  }
  return out;
}
export function delta(a:Point,b:Point):Point{if(![a.x,a.y,b.x,b.y].every(Number.isFinite))throw Error('標記座標無效');return {x:b.x-a.x,y:b.y-a.y};}
