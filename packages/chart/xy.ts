import type {Point} from '../model/point';
export type {Point} from '../model/point';
// Compatibility entry point: numerical projection belongs to analysis.
export {networkTrace as trace} from '../analysis/network-projection';
/** Curves up to this length are drawn point by point. */
const DRAWN_WHOLE=3200;
/** Lists whose x never goes back: only their part in the frame has to be looked at. A list of points is never changed. */
const onward=new WeakMap<readonly Point[],boolean>();
function rises(p:readonly Point[]):boolean{let is=onward.get(p);if(is===undefined){is=true;for(let i=0;i<p.length&&is;i++)is=i?p[i].x>=p[i-1].x:!Number.isNaN(p[i].x);onward.set(p,is)}return is}
/** The points that draw the same picture as all of them: of each run of points in one column of the frame, the first, the last, the lowest and the highest. `across` tells
 * where an x stands in the frame and `has` whether the point has a place at all; what lies left or right of it counts as one column, so a small part of a long curve keeps all of its own points.
 * Points without a place break the line, and one of them is kept to say so.
 * Jugel, Jerzak, Hackenbroich and Markl, "M4", PVLDB 7(10), 2014, pp. 797-808, 10.14778/2732951.2732953: these four give the line without an error when
 * a column is one pixel of the OUTPUT (theorem 2), so `column` has to follow the screen or the file. It is half a pixel here because lines have soft edges. */
export function thin(p:readonly Point[],across:(x:number)=>number,has:(q:Point)=>boolean,left:number,right:number,column=.5):readonly Point[]{
 if(!(right>left)||!(column>0))throw Error('降採樣寬度錯誤');
 if(p.length<=DRAWN_WHOLE)return p;
 const out:Point[]=[],end=Math.ceil((right-left)/column)+1;let now=NaN,first=0,lo=0,hi=0,from=0,to=p.length;
 // The points next to the frame are kept: the line comes in from them.
 if(rises(p)){const a=across(p[0].x),z=across(p[to-1].x);if(a<=z){const find=(edge:number,after:boolean)=>{let i=0,j=p.length;while(i<j){const m=(i+j)>>1,x=across(p[m].x);if(after?x<=edge:x<edge)i=m+1;else j=m}return i};from=Math.max(0,find(left,false)-1);to=Math.min(p.length,find(right,true)+1)}}
 // first <= lo,hi <= last: rising indices without a set or a sort.
 const flush=(last:number)=>{if(Number.isNaN(now))return;const a=Math.min(lo,hi),b=Math.max(lo,hi);out.push(p[first]);if(a>first)out.push(p[a]);if(b>a)out.push(p[b]);if(last>b)out.push(p[last]);now=NaN};
 let broken=false;
 for(let i=from;i<to;i++){
  const x=has(p[i])?across(p[i].x):NaN;
  if(!Number.isFinite(x)){flush(i-1);if(!broken)out.push(p[i]);broken=true;continue}
  broken=false;const col=x<left?-1:x>right?end:Math.floor((x-left)/column);
  if(col!==now){flush(i-1);now=col;first=lo=hi=i}else{if(p[i].y<p[lo].y)lo=i;if(p[i].y>p[hi].y)hi=i}
 }
 flush(to-1);return out;
}
