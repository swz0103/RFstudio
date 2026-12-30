import {type Connector,type Drawing,type Shape,transformPoint,wirePoints} from './drawing';
import {hitWire,type Point} from './interaction';
import {dotRadius,isLoose,lineOnNode,middleOf} from './junction';
/** How long a wire is made for the hand, in pixels, however short it is drawn. */
const LEAST=18,SIDE=5;
/** Within the dot itself; beside it the wires are meant. */
export const onDot=(d:Drawing,s:Shape,p:Point)=>{const c=middleOf(s);return Math.hypot(p.x-c.x,p.y-c.y)<=dotRadius(lineOnNode(d,s.id)??2)};
/** The wire that is meant at this point, also when a part or a joint reaches over it. `over` is the part there, `inside` when the point is
 *  really in it and not only beside it. Beside a part its wires go first; a very short one also takes the last bit of the lead it ends on. */
export function aimWire(d:Drawing,p:Point,zoom:number,over?:{readonly id:string;readonly inside:boolean}):string|undefined{
 if(!over)return hitWire(d,p,7/zoom)??undefined;if(!over.inside)return hitWire(d,p,SIDE/zoom)??undefined;
 const s=d.shapes.find(s=>s.id===over.id);if(!s)return undefined;const dot=isLoose(s),seen=new Set(d.shapes.filter(q=>!q.hidden).map(q=>q.id));let best:string|undefined,least=SIDE/zoom;
 for(const w of d.connectors){
  if(w.from.shapeId!==s.id&&w.to.shapeId!==s.id||!seen.has(w.from.shapeId)||!seen.has(w.to.shapeId))continue;const l=wirePoints(d,w),long=lengthOf(l)*zoom;if(long>=LEAST)continue;
  for(const [e,line] of [[w.from,l],[w.to,[...l].reverse()]] as const){if(e.shapeId!==s.id)continue;const a=line[0],b=line.find(q=>Math.hypot(q.x-a.x,q.y-a.y)>.01);if(!b)continue;
   const n=Math.hypot(b.x-a.x,b.y-a.y),u={x:(b.x-a.x)/n,y:(b.y-a.y)/n},along=(p.x-a.x)*u.x+(p.y-a.y)*u.y,off=Math.abs((p.x-a.x)*u.y-(p.y-a.y)*u.x),reach=Math.min((LEAST-long)/2/zoom,Math.min(s.width,s.height)/4);
   if(off<least&&(dot?along>=dotRadius(lineOnNode(d,s.id)??2)*.35&&along<=n:along>=-reach&&along<=n)){least=off;best=w.id}}
 }
 // A wire that only runs across a part and has nothing to do with it.
 return best??across(d,p,s,3/zoom);
}
const lengthOf=(l:readonly Point[])=>l.slice(1).reduce((n,q,i)=>n+Math.hypot(q.x-l[i].x,q.y-l[i].y),0);
const across=(d:Drawing,p:Point,s:Shape,reach:number)=>{const other:Connector[]=d.connectors.filter(w=>w.from.shapeId!==s.id&&w.to.shapeId!==s.id);return s.kind==='annotation'||isLoose(s)||!other.length?undefined:hitWire({...d,connectors:other},p,reach)??undefined};
/** In the box of the part, without the bit around it that makes it easier to hit. */
export const within=(s:Shape,p:Point)=>{const q=transformPoint(s,p.x,p.y,true);return q.x>=0&&q.x<=s.width&&q.y>=0&&q.y<=s.height};
