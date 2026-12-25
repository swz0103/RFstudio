import type {Point} from '../model/point';
export type {Point} from '../model/point';
// Compatibility entry point: numerical projection belongs to analysis.
export {networkTrace as trace} from '../analysis/network-projection';
/** Reduce valid runs independently; collapse consecutive invalid points to a single break. */
export function downsample(p:Point[],width:number,valid:(q:Point)=>boolean=q=>Number.isFinite(q.x)&&Number.isFinite(q.y)):Point[]{
 if(!Number.isSafeInteger(width)||width<1)throw Error('降採樣寬度錯誤');
 if(p.length<=width*4)return p;
 const out:Point[]=[];const step=Math.ceil(p.length/width);
 let i=0;
 while(i<p.length){
  if(!valid(p[i])){out.push(p[i++]);while(i<p.length&&!valid(p[i]))i++;continue;}
  const start=i;while(i<p.length&&valid(p[i]))i++;
  for(let a=start;a<i;a+=step){const b=Math.min(i,a+step);let lo=a,hi=a;for(let k=a+1;k<b;k++){if(p[k].y<p[lo].y)lo=k;if(p[k].y>p[hi].y)hi=k;}// a <= lo,hi <= b-1: emit unique sorted indices without allocating Set/Array/sort.
   const first=Math.min(lo,hi),last=Math.max(lo,hi);out.push(p[a]);if(first>a)out.push(p[first]);if(last>first)out.push(p[last]);if(b-1>last)out.push(p[b-1]);}
 }
 return out;
}
