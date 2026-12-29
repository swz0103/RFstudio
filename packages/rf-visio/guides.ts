import {type Drawing,portDirection,portPosition,shapeBounds,shapePorts,type Shape} from "./drawing";
import {previewDrag,type Drag,type Point} from "./interaction";
import {isLoose} from "./junction";
import {MM} from "./symbols";
/** A line things stand on; without ends it crosses the whole view. */
export type Guide={axis:"x"|"y";position:number;from?:number;to?:number};
/** The free space between two things in one row (`x`) or column (`y`); `even` when another space beside it is as wide. */
export interface Gap{readonly axis:"x"|"y";readonly from:number;readonly to:number;readonly at:number;readonly even:boolean}
interface Box{x:number;y:number;width:number;height:number}
type Axis="x"|"y";
/** A port counts across the way its wire leaves: side ports for the height, those above and below for the place along the row. */
type Side=Point&{readonly across:Axis};
const apart=(a:Box,b:Box,k:Axis)=>{const o=other(k);return a[o]>=end(b,o)-.02||end(a,o)<=b[o]+.02};
const other=(k:Axis):Axis=>k==="x"?"y":"x",size=(k:Axis)=>k==="x"?"width" as const:"height" as const,end=(b:Box,k:Axis)=>b[k]+b[size(k)],same=(a:number,b:number)=>Math.abs(a-b)<.02;
const FAR=120*MM,NOTED=60*MM;
/** Neighbours that share the band of `b`, nearest first: those before it and those behind it. */
function beside(b:Box,list:readonly Box[],k:Axis):[Box[],Box[]]{
 const o=other(k),row=list.filter(q=>q[o]<end(b,o)-.02&&end(q,o)>b[o]+.02);
 return [row.filter(q=>end(q,k)<=b[k]+.02).sort((p,q)=>end(q,k)-end(p,k)),row.filter(q=>q[k]>=end(b,k)-.02).sort((p,q)=>p[k]-q[k])];
}
/** Where dragged things come to lie. Ports, middles and edges of what is near pull, and so does a space as wide as the
 * one beside it; elsewhere the grid decides. With a grid the result always stands on whole millimetres. */
export function guidedDrag(d:Drag,p:Point,grid:number,tolerance:number):{drawing:Drawing;guides:Guide[];gaps:Gap[]}{
 if(!Number.isFinite(tolerance)||tolerance<0)throw Error("Invalid snap tolerance");
 const raw=previewDrag(d,p,0);if(raw===d.base)return {drawing:raw,guides:[],gaps:[]};
 const ids=new Set(d.ids),solid=(s:Shape)=>!s.hidden&&!isLoose(s),moving=raw.shapes.filter(s=>ids.has(s.id)&&solid(s));
 const net=previewDrag(d,p,grid),at=(q:Drawing)=>{const i=d.base.shapes.findIndex(s=>ids.has(s.id));return {x:q.shapes[i].x-d.base.shapes[i].x,y:q.shapes[i].y-d.base.shapes[i].y}},free=at(raw),by={...at(net)};
 if(!moving.length)return {drawing:net,guides:[],gaps:[]};
 const boxes=moving.map(shapeBounds),x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y)),box:Box={x,y,width:Math.max(...boxes.map(b=>b.x+b.width))-x,height:Math.max(...boxes.map(b=>b.y+b.height))-y};
 const near=raw.shapes.filter(s=>!ids.has(s.id)&&solid(s)).map(s=>({s,b:shapeBounds(s)})).filter(({b})=>(["x","y"] as const).every(k=>b[k]<end(box,k)+FAR&&end(b,k)>box[k]-FAR));
 const ports=(list:readonly Shape[])=>list.flatMap(s=>shapePorts(s).map((q):Side=>{const e={shapeId:s.id,portId:q.id};return {...portPosition(raw,e),across:portDirection(raw,e).x?'y':'x'}})),own=ports(moving),theirs=ports(near.map(q=>q.s)),fixed=near.map(q=>q.b);
 const marks=(b:Box,k:Axis)=>[[b[k],1],[b[k]+b[size(k)]/2,.8],[end(b,k),1]] as const;
 const lines=d.lines??[],rounds=(k:Axis,v:number)=>{if(!grid)return true;const t=(d.origin[k]+free[k]+v-(d.zero?.[k]??0))/MM;return Math.abs(t-Math.round(t))<2e-3};
 for(const k of ["x","y"] as const){
  let best=Infinity,found:number|undefined;const offer=(v:number,weight:number)=>{const l=Math.abs(v);if(l<=tolerance&&l*weight<best&&rounds(k,v)){best=l*weight;found=v}};
  if(!(tolerance>0))continue;
  for(const [v] of marks(box,k))for(const g of lines)if(g.axis===k&&Math.abs(g.position-v)<=tolerance&&Math.abs(g.position-v)*.3<best){best=Math.abs(g.position-v)*.3;found=g.position-v}
  for(const a of own)if(a.across===k)for(const b of theirs)if(b.across===k)offer(b[k]-a[k],.6);
  for(const [i,[v,w]] of marks(box,k).entries())for(const b of fixed)for(const [j,[t]] of marks(b,k).entries())if(i===j||i!==1&&j!==1&&apart(box,b,k))offer(t-v,w);
  const [before,behind]=beside(box,fixed,k),w=box[size(k)];
  if(before[0]&&behind[0])offer((end(before[0],k)+behind[0][k]-w)/2-box[k],.7);
  const past=before.find(q=>end(q,k)<=before[0][k]+.02),next=behind.find(q=>q[k]>=end(behind[0],k)-.02);
  if(past)offer(end(before[0],k)+before[0][k]-end(past,k)-box[k],.7);
  if(next)offer(behind[0][k]-(next[k]-end(behind[0],k))-w-box[k],.7);
  if(found!==undefined)by[k]=free[k]+found;
 }
 const drawing={...d.base,shapes:d.base.shapes.map(s=>ids.has(s.id)?{...s,x:s.x+by.x,y:s.y+by.y}:s)},move={x:by.x-free.x,y:by.y-free.y},now:Box={...box,x:box.x+move.x,y:box.y+move.y};
 return {drawing,...marksOf(now,own.map(q=>({...q,x:q.x+move.x,y:q.y+move.y})),fixed,theirs,lines)};
}
/** What the place has in common with its neighbours: at most two lines each way, and the space on either side. */
function marksOf(now:Box,own:readonly Side[],fixed:readonly Box[],theirs:readonly Side[],lines:readonly Guide[]):{guides:Guide[];gaps:Gap[]}{
 const guides:Guide[]=[],gaps:Gap[]=[];
 for(const k of ["x","y"] as const){
  const o=other(k),seen=new Map<string,{g:Guide;rank:number}>(),add=(v:number,rank:number,from:number,to:number)=>{const id=v.toFixed(1),q=seen.get(id);if(q){q.g.from=Math.min(q.g.from!,from,now[o]);q.g.to=Math.max(q.g.to!,to,end(now,o));q.rank=Math.min(q.rank,rank)}else seen.set(id,{g:{axis:k,position:v,from:Math.min(from,now[o]),to:Math.max(to,end(now,o))},rank})};
  for(const a of own)for(const b of theirs)if(a.across===k&&b.across===k&&same(a[k],b[k]))add(b[k],0,b[o],b[o]);
  for(const [i,v] of [now[k],now[k]+now[size(k)]/2,end(now,k)].entries())for(const b of fixed)for(const [j,t] of [b[k],b[k]+b[size(k)]/2,end(b,k)].entries())if(same(v,t)&&(i===j||i!==1&&j!==1&&apart(now,b,k)))add(t,i===1?1:2,b[o],end(b,o));
  for(const g of lines)if(g.axis===k&&[now[k],now[k]+now[size(k)]/2,end(now,k)].some(v=>same(v,g.position)))guides.push({axis:k,position:g.position});
  guides.push(...[...seen.values()].sort((a,b)=>a.rank-b.rank).slice(0,2).map(q=>q.g));
  const [before,behind]=beside(now,fixed,k),a=before[0],b=behind[0],past=a&&before.find(q=>end(q,k)<=a[k]+.02),next=b&&behind.find(q=>q[k]>=end(b,k)-.02),l=a?now[k]-end(a,k):NaN,r=b?b[k]-end(now,k):NaN,m=past?a[k]-end(past,k):NaN,n=next?next[k]-end(b,k):NaN;
  const middle=(u:Box,v:Box)=>(Math.max(u[o],v[o])+Math.min(end(u,o),end(v,o)))/2,put=(u:Box,v:Box,even:boolean)=>{const from=end(u,k),to=v[k];if(to-from>.5&&(even||to-from<=NOTED))gaps.push({axis:k,from,to,at:middle(u,v),even})};
  if(a)put(a,now,same(l,r)||same(l,m));if(b)put(now,b,same(l,r)||same(r,n));if(a&&past&&same(l,m))put(past,a,true);if(b&&next&&same(r,n))put(b,next,true);
 }
 return {guides,gaps};
}
