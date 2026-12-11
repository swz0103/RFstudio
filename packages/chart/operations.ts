import type {Point} from './xy';
/** Missing values split segments. Strictly increasing, finite X is required for interpolation. */
function validateX(points:Point[]){let last=-Infinity;for(const p of points){if(!Number.isFinite(p.x)||p.x<=last)throw Error('插值需要嚴格遞增且有限的 X 座標');last=p.x;}}
type Interpolate = (a:number,b:number,t:number)=>number;
const linear:Interpolate=(a,b,t)=>(1-t)*a+t*b;
function valueAt(points:Point[],x:number,interpolate:Interpolate):number{
  let lo=0,hi=points.length-1;
  while(lo<=hi){const m=(lo+hi)>>1;if(points[m].x===x)return points[m].y;if(points[m].x<x)lo=m+1;else hi=m-1;}
  if(hi<0||lo>=points.length)return NaN;const a=points[hi],b=points[lo];
  if(!Number.isFinite(a.y)||!Number.isFinite(b.y))return NaN;
  const y=interpolate(a.y,b.y,(x-a.x)/(b.x-a.x));return Number.isFinite(y)?y:NaN;
}
/** Use the union of knots inside the common domain, no extrapolation or gap bridging. */
function aligned(a:Point[],b:Point[],interpolate:Interpolate=linear){
  validateX(a);validateX(b);if(!a.length||!b.length)return [];
  const lo=Math.max(a[0].x,b[0].x),hi=Math.min(a[a.length-1].x,b[b.length-1].x);if(lo>hi)return [];
  const out:{x:number;a:number;b:number}[]=[];let i=0,j=0;
  while(i<a.length||j<b.length){const x=Math.min(a[i]?.x??Infinity,b[j]?.x??Infinity);if(a[i]?.x===x)i++;if(b[j]?.x===x)j++;if(x>=lo&&x<=hi)out.push({x,a:valueAt(a,x,interpolate),b:valueAt(b,x,interpolate)});}
  return out;
}
export interface IntersectionResult{points:Point[];coincident:[number,number][]}
export function intersections(a:Point[],b:Point[]):IntersectionResult{
  const knots=aligned(a,b),points:Point[]=[],coincident:[number,number][]=[];
  for(let i=0;i<knots.length;i++){
    const p=knots[i],q=knots[i+1];if(!Number.isFinite(p.a)||!Number.isFinite(p.b))continue;
    const d=p.a-p.b;if(d===0)points.push({x:p.x,y:p.a});
    if(!q||!Number.isFinite(q.a)||!Number.isFinite(q.b))continue;
    const e=q.a-q.b;
    if(d===0&&e===0){const last=coincident[coincident.length-1];if(last&&last[1]===p.x)last[1]=q.x;else coincident.push([p.x,q.x]);}
    else if((d<0&&e>0)||(d>0&&e<0)){const t=d/(d-e);points.push({x:p.x+(q.x-p.x)*t,y:p.a+(q.a-p.a)*t});}
  }
  let k=0;return {points:points.filter(p=>{while(k<coincident.length&&coincident[k][1]<p.x)k++;return k===coincident.length||p.x<coincident[k][0]}),coincident};
}
export type MathOp='add'|'sub'|'mul'|'div';
export function curveMath(a:Point[],b:Point[],op:MathOp):Point[]{
  if(!['add','sub','mul','div'].includes(op))throw Error('不支援的運算');
  const knots=aligned(a,b),out:Point[]=[];
  for(let i=0;i<knots.length;i++){
    const p=knots[i],q=knots[i-1];
    if(op==='div'&&q&&Number.isFinite(q.b)&&Number.isFinite(p.b)&&((q.b<0&&p.b>0)||(q.b>0&&p.b<0))){
      const x=q.x+(p.x-q.x)*(-q.b)/(p.b-q.b);if(x>q.x&&x<p.x)out.push({x,y:NaN});
    }
    const y=!Number.isFinite(p.a)||!Number.isFinite(p.b)?NaN:op==='add'?p.a+p.b:op==='sub'?p.a-p.b:op==='mul'?p.a*p.b:p.b===0?NaN:p.a/p.b;
    out.push({x:p.x,y:Number.isFinite(y)?y:NaN});
  }
  return out;
}
function wrapDegrees(value:number):number {
  const degrees=value%360;
  return degrees>=180?degrees-360:degrees< -180?degrees+360:degrees===0?0:degrees;
}
/** Align principal phases along the shortest arc. A half-turn keeps the observed step's sign. */
export function phaseCurveMath(a:Point[],b:Point[],op:MathOp):Point[]{
  if(op!=='add'&&op!=='sub')throw Error('相位數值不支援乘除');
  const knots=aligned(a,b,(from,to,t)=>{
    const step=to-from;
    return from+t*(step>180?step-360:step< -180?step+360:step);
  });
  return knots.map(({x,a,b})=>({x,y:wrapDegrees(op==='add'?a+b:a-b)}));
}
export function delta(a:Point,b:Point):Point{if(![a.x,a.y,b.x,b.y].every(Number.isFinite))throw Error('標記座標無效');return {x:b.x-a.x,y:b.y-a.y};}
/** Protect spreadsheet consumers from formula injection in text headers. */
export function csvCell(v:string|number):string{if(typeof v==='number')return Number.isFinite(v)?String(v):'';const s=/^\s*[=+\-@\t\r]/.test(v)||/^[\t\r]/.test(v)?"'"+v:v;return '"'+s.replaceAll('"','""')+'"';}
export function curveCsv(name:string,xLabel:string,yLabel:string,points:Point[]):string{return [[csvCell(xLabel),csvCell(yLabel),csvCell('曲線')].join(','),...points.map(p=>[csvCell(p.x),csvCell(p.y),csvCell(name)].join(','))].join('\r\n')+'\r\n';}
