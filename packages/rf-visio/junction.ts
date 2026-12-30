/** Where wires meet three ways or more a dot shows that they are joined. It is worked out from the wires, never stored, and as thick as they are. */
import {type Connector,type Drawing,type Endpoint,type Shape,addShape,connect,defaultWireStyle,portDirection,portPosition,wireCurve,wirePoints,defaultStyle} from "./drawing";
import {piece} from "./contours";
import {MM} from "./symbols";
type P={x:number;y:number};
const END=MM;
export interface Junction{readonly x:number;readonly y:number;readonly r:number;readonly color:string;readonly opacity:number;/** The part "node" that stands here. */readonly node?:string}
const NODE_PORTS=[['in',-1,0],['out',1,0],['top',0,-1],['bottom',0,1]] as const,OFF=.6;
const plainNode=(s:Shape)=>s.kind==='node'&&!s.glyph;
/** Size of an end that holds on to nothing: too small to see, and exact in binary. */
export const LOOSE=.25;
export const isLoose=(s:Shape)=>s.kind==='node'&&!!s.bare;
export const middleOf=(s:Shape):P=>({x:s.x+s.width/2,y:s.y+s.height/2});
/** Radius of the dot on lines of this width. */
export const dotRadius=(line:number)=>+Math.max(1,line*1.55).toFixed(2);
/** Small filled circles that already stand in the drawing. */
export const drawnDots=(d:Drawing):Shape[]=>d.shapes.filter(s=>!s.hidden&&!s.bare&&s.width<=14&&s.height<=14&&s.style?.fill!=='none'&&(s.kind==='node'||s.kind==='ellipse'||s.glyph?.length===1&&s.glyph[0].kind==='ellipse'));
/** The way of a wire as it is seen: up to the middle of a node, not only to its rim. */
export function seenPoints(d:Drawing,w:Connector):P[]{
 const p=wirePoints(d,w),end=(e:Endpoint)=>{const s=d.shapes.find(s=>s.id===e.shapeId);return s&&plainNode(s)?middleOf(s):undefined},a=end(w.from),b=end(w.to);return [...(a?[a]:[]),...p,...(b?[b]:[])];
}
export function junctions(d:Drawing):Junction[]{
 const shapes=new Map(d.shapes.filter(s=>!s.hidden).map(s=>[s.id,s] as const)),wires=d.connectors.filter(w=>shapes.has(w.from.shapeId)&&shapes.has(w.to.shapeId)&&(w.style?.opacity??1)>0&&!w.cable),up=new Map<string,string>();
 const root=(k:string):string=>{let r=k;while(up.has(r))r=up.get(r)!;return r},key=(e:Endpoint)=>plainNode(shapes.get(e.shapeId)!)?e.shapeId:JSON.stringify([e.shapeId,e.portId]);
 for(const w of wires){const a=root(key(w.from)),b=root(key(w.to));if(a!==b)up.set(a,b)}
 const nets=new Map<string,Connector[]>();for(const w of wires){const k=root(key(w.from)),l=nets.get(k);if(l)l.push(w);else nets.set(k,[w])}
 const dots=drawnDots(d).filter(s=>!plainNode(s)),out:Junction[]=[];
 for(const net of nets.values()){if(net.length<2)continue;
  const paths=net.map(w=>({w,p:seenPoints(d,w).filter((q,i,l)=>!i||Math.hypot(q.x-l[i-1].x,q.y-l[i-1].y)>.01)})).filter(q=>q.p.length>1),done:P[]=[];
  // Only an end or a corner can be a joint; two wires that merely cross are not.
  const spots:{at:P;port?:Endpoint}[]=[...paths.flatMap(({w,p})=>[{at:p[0],port:w.from},{at:p[p.length-1],port:w.to}]),...paths.flatMap(({w,p})=>w.path==='curved'?[]:p.slice(1,-1).map(at=>({at})))];
  for(const {at,port} of spots){if(done.some(q=>Math.hypot(q.x-at.x,q.y-at.y)<OFF))continue;done.push(at);
   const ways:number[]=[],look=(q:P)=>{const a=Math.atan2(q.y-at.y,q.x-at.x);if(!ways.some(b=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))<.17))ways.push(a)};let line=0,color='',opacity=1;
   for(const {w,p} of paths){let on=false;for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],x=b.x-a.x,y=b.y-a.y,n=x*x+y*y,t=((at.x-a.x)*x+(at.y-a.y)*y)/n,l=Math.sqrt(n);if(t*l<-OFF||t*l>l+OFF||Math.abs((at.x-a.x)*y-(at.y-a.y)*x)/l>OFF)continue;on=true;if(t*l>OFF)look(a);if(l-t*l>OFF)look(b)}
    const s=w.style??defaultWireStyle;if(on&&s.strokeWidth>line){line=s.strokeWidth;color=s.stroke;opacity=s.opacity}}
   const s=port&&shapes.get(port.shapeId),node=s&&plainNode(s)&&!s.bare?s.id:undefined;
   if(s&&!plainNode(s)){const v=portDirection(d,port!);look({x:at.x-v.x*9,y:at.y-v.y*9})}
   if(ways.length>2&&!dots.some(q=>{const c=middleOf(q);return Math.hypot(c.x-at.x,c.y-at.y)<=q.width/2+1}))out.push({x:at.x,y:at.y,r:dotRadius(line),color,opacity,...(node?{node}:{})});
  }}
 return out;
}
/** Width of the thickest wire on a node, if there is any. */
export const lineOnNode=(d:Drawing,id:string):number|undefined=>{const l=d.connectors.filter(w=>w.from.shapeId===id||w.to.shapeId===id).map(w=>(w.style??defaultWireStyle).strokeWidth);return l.length?Math.max(...l):undefined};
/** The same drawing with every dot as a circle of its own, for programs that do not know them. */
export function withDots(d:Drawing):Drawing{
 const ids=new Set(d.shapes.map(s=>s.id)),at=new Map<string,Junction>(),extra:Shape[]=[];let n=0;
 const look=(j:Junction)=>({x:+(j.x-j.r).toFixed(3),y:+(j.y-j.r).toFixed(3),width:2*j.r,height:2*j.r,label:'',style:{...defaultStyle,stroke:j.color,strokeWidth:.25,lineType:'solid' as const,fill:j.color,opacity:j.opacity}});
 for(const j of junctions(d)){if(j.node)continue;const own=d.shapes.find(s=>isLoose(s)&&!s.hidden&&Math.hypot(middleOf(s).x-j.x,middleOf(s).y-j.y)<OFF);if(own){at.set(own.id,j);continue}let id='';do id='dot'+ ++n;while(ids.has(id));extra.push({id,kind:'ellipse',...look(j)})}
 // The wires of a joint hold on to its dot.
 return at.size||extra.length?{...d,shapes:[...d.shapes.map(s=>{const j=at.get(s.id);if(!j)return s;const {bare:_b,...q}=s;return {...q,...look(j)}}),...extra]}:d;
}
/** The wire that passes a place, and the nearest point on it: also a corner, but not closer than a millimetre to an end. */
export function wireNear(d:Drawing,p:P,reach:number,not?:Endpoint):{id:string;at:P;segment:number}|undefined{
 const hidden=new Set(d.shapes.filter(s=>s.hidden).map(s=>s.id));let best:{id:string;at:P;segment:number}|undefined,least=reach;
 for(const w of d.connectors){if(w.cable||hidden.has(w.from.shapeId)||hidden.has(w.to.shapeId)||not&&[w.from,w.to].some(e=>e.shapeId===not.shapeId&&e.portId===not.portId))continue;
  const l=wirePoints(d,w);for(let i=1;i<l.length;i++){const a=l[i-1],b=l[i],x=b.x-a.x,y=b.y-a.y,n=Math.hypot(x,y);if(n<.01)continue;const m=Math.min(.5,END/n),t=Math.max(i>1?0:m,Math.min(i<l.length-1?1:1-m,((p.x-a.x)*x+(p.y-a.y)*y)/n/n)),at={x:a.x+t*x,y:a.y+t*y},far=Math.hypot(at.x-p.x,at.y-p.y);if(far<least){least=far;best={id:w.id,at,segment:i}}}}
 return best;
}
export const facing=(from:P,to:P)=>{const x=to.x-from.x,y=to.y-from.y;return NODE_PORTS.find(([,u,v])=>Math.abs(x)>=Math.abs(y)?u===Math.sign(x||1):v===Math.sign(y))![0]};
/** Opens a wire at one of its points and puts a node there; both halves keep the way they had. */
export function tapWire(d:Drawing,hit:{id:string;at:P;segment:number},node:Shape,newId:string):Drawing{
 const w=d.connectors.find(w=>w.id===hit.id);if(!w)throw Error('Unknown wire');const p=wirePoints(d,w),i=hit.segment,s={...node,x:hit.at.x-node.width/2,y:hit.at.y-node.height/2},look=w.style??defaultWireStyle;
 const {endHead:_e,...first}=look,{startHead:_s,...second}=look,{bends:_b,label,...rest}=w,apart=(q:P)=>Math.hypot(q.x-hit.at.x,q.y-hit.at.y)>.01,head=p.slice(0,i).filter(apart),tail=p.slice(i).filter(apart);
 const bow=w.path==='curved'?wireCurve(d,w):undefined,t=(i-1+Math.hypot(hit.at.x-p[i-1].x,hit.at.y-p[i-1].y)/Math.max(1e-9,Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y)))/(p.length-1),run=(l:P[],from:number,to:number)=>w.path==='straight'?{}:bow?{bends:piece(bow,from,to).c!.map(q=>({...q}))}:{bends:l};
 const next=addShape({...d,connectors:d.connectors.filter(q=>q!==w)},s);
 return connect(connect(next,{...rest,to:{shapeId:s.id,portId:facing(hit.at,head[head.length-1]??p[0])},style:{...first,endArrow:false},...run(head.slice(1),0,t),...(label?{label}:{})}),{...rest,id:newId,from:{shapeId:s.id,portId:facing(hit.at,tail[0]??p[p.length-1])},style:{...second,startArrow:false},...run(tail.slice(0,-1),t,1)});
}
/** A node that has just lost its third wire goes, and the two that are left are one again. */
export function healNodes(before:Drawing,after:Drawing):Drawing{
 const on=(d:Drawing,id:string)=>d.connectors.filter(w=>w.from.shapeId===id||w.to.shapeId===id);let out=after;
 for(const s of after.shapes){if(!plainNode(s)||s.locked||s.groupId||on(before,s.id).length<3)continue;const two=on(out,s.id);if(two.length!==2)continue;
  const at=(w:Connector)=>w.to.shapeId===s.id,[a,b]=at(two[0])?two:[two[1],two[0]],away=(w:Connector)=>at(w)?w.from:w.to;if(two.some(w=>w.path==='curved'||w.from.shapeId===w.to.shapeId)||away(a).shapeId===away(b).shapeId&&away(a).portId===away(b).portId)continue;
  const c=middleOf(s),to=(w:Connector)=>{const p=wirePoints(out,w);return (at(w)?p:p.reverse()).slice(1,-1)},bends=[...to(a),c,...to(b).reverse()],ends=[portPosition(out,away(a)),portPosition(out,away(b))],all=[ends[0],...bends,ends[1]],
   kept=all.filter((q,i)=>!i||i===all.length-1||Math.abs((q.x-all[i-1].x)*(all[i+1].y-q.y)-(q.y-all[i-1].y)*(all[i+1].x-q.x))>.01).slice(1,-1),head=(w:Connector)=>{const l=w.style??defaultWireStyle;return at(w)?{arrow:l.startArrow,head:l.startHead}:{arrow:l.endArrow,head:l.endHead}},u=head(a),v=head(b),{startHead:_s,endHead:_e,...look}=a.style??defaultWireStyle,{bends:_b,...rest}=a,label=a.label??b.label;
  out=connect({...out,shapes:out.shapes.filter(q=>q.id!==s.id),connectors:out.connectors.filter(w=>w!==a&&w!==b)},{...rest,from:away(a),to:away(b),style:{...look,startArrow:u.arrow,endArrow:v.arrow,...(u.head?{startHead:u.head}:{}),...(v.head?{endHead:v.head}:{})},...(a.path==='straight'?{}:{bends:kept}),...(label?{label}:{})});
 }
 return out;
}
