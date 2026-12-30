/** One tool draws every line. An end that is let go on a port or on another line holds on to it; any other end stays where it was put. */
import {type CableKind,type Connector,type Drawing,type Endpoint,type Shape,type WirePath,type WireStyle,addCubicPath,addPolyline,addShape,connect,defaultStyle,defaultWireStyle,portPosition,transformPoint,vectorNodes,wireCurve,wirePoints} from "./drawing";
import {LOOSE,healNodes,isLoose,middleOf,tapWire,wireNear} from "./junction";
import {freePort,isInput} from "./join";
import {layWire} from "./smart-route";
import {isOpenLine} from "./line-touch";
import {PLAIN_HEAD} from "./line-ends";
type P={x:number;y:number};
/** Where an end is: at a port, on a wire, or just there. */
export interface Spot{readonly at:P;readonly port?:Endpoint;readonly wire?:string;/** A drawn line; it becomes a wire when something holds on to it. */readonly line?:string}
export const holds=(s:Spot)=>!!(s.port||s.wire||s.line);
const SIDES=[['in',-1,0],['out',1,0],['top',0,-1],['bottom',0,1]] as const;
/** An end that holds on to nothing. It has no picture of its own. */
export const looseEnd=(id:string,at:P):Shape=>({id,kind:'node',bare:true,x:at.x-LOOSE/2,y:at.y-LOOSE/2,width:LOOSE,height:LOOSE,label:''});
/** The place for an end in the drawing, with the sides a wire that comes from `other` may use. */
function hold(d:Drawing,s:Spot,other:P,id:()=>string):{d:Drawing;ends:Endpoint[]}{
 const drawn=!!s.line;if(s.line){if(d.shapes.some(q=>q.id===s.line))d=lineToWire(d,s.line,id(),id);const e=d.shapes.find(q=>isLoose(q)&&Math.hypot(middleOf(q).x-s.at.x,middleOf(q).y-s.at.y)<.1);s={at:s.at,...(e?{port:{shapeId:e.id,portId:'in'}}:{})}}
 let node=s.port&&d.shapes.find(q=>q.id===s.port!.shapeId&&isLoose(q))?.id;if(s.port&&!node)return {d,ends:[s.port]};
 if(!node){node=id();const own=d.connectors.some(w=>w.id===s.wire),hit=s.wire||drawn?wireNear(own?{...d,connectors:d.connectors.filter(w=>w.id===s.wire)}:d,s.at,1):undefined;d=hit?tapWire(d,hit,looseEnd(node,s.at),id()):addShape(d,looseEnd(node,s.at))}
 const at=middleOf(d.shapes.find(q=>q.id===node)!),all=SIDES.map(([portId,x,y])=>({e:{shapeId:node!,portId:portId as string},to:x*(other.x-at.x)+y*(other.y-at.y)})),free=all.filter(q=>freePort(d,q.e));
 return {d,ends:(free.length?free:all).sort((a,b)=>b.to-a.to).slice(0,2).map(q=>q.e)};
}
const length=(p:readonly P[])=>p.reduce((n,q,i)=>i?n+Math.hypot(q.x-p[i-1].x,q.y-p[i-1].y)+30:0,0);
/** The connector between two spots; `bends` are the corners that were set by hand. */
export function drawWire(d:Drawing,a:Spot,b:Spot,id:string,fresh:()=>string,style:WireStyle,how:{readonly bends?:readonly P[];readonly path?:WirePath;readonly cable?:CableKind}={}):Drawing{
 const by=how.bends??[],u=hold(d,a,by[0]??b.at,fresh),v=hold(u.d,b,by[by.length-1]??a.at,fresh),way=how.path??v.d.page?.wires,free=!style.startArrow&&!style.endArrow;let best:Connector|undefined,least=Infinity;
 for(const from of u.ends)for(const to of v.ends){if(from.shapeId===to.shapeId&&(from.portId===to.portId||isLoose(v.d.shapes.find(q=>q.id===from.shapeId)!)))continue;const turn=free&&!by.length&&isInput(v.d,from)&&!isInput(v.d,to),w:Connector={id,from:turn?to:from,to:turn?from:to,style,...(how.cable?{cable:how.cable}:{})},laid=by.length?{...w,bends:by.map(p=>({...p}))}:layWire(v.d,w,way),n=length(wirePoints(v.d,laid));if(n<least-1e-6){least=n;best=laid}}
 if(!best)throw Error('線的兩端在同一個地方');return connect(v.d,best);
}
/** One end of a connector goes somewhere else. */
export function moveEnd(d:Drawing,id:string,side:'from'|'to',to:Spot,fresh:()=>string):Drawing{
 const w=d.connectors.find(q=>q.id===id);if(!w)throw Error('Unknown wire');const other=portPosition(d,w[side==='from'?'to':'from']),h=hold({...d,connectors:d.connectors.filter(q=>q!==w)},to,other,fresh);let best:Connector|undefined,least=Infinity;
 for(const e of h.ends){const far=w[side==='from'?'to':'from'],o=h.d.shapes.find(q=>q.id===far.shapeId)!,back=isLoose(o)?SIDES.map(s=>({shapeId:o.id,portId:s[0] as string})).filter(q=>freePort(h.d,q)):[far];
  for(const f of back){if(f.shapeId===e.shapeId&&(f.portId===e.portId||isLoose(o)))continue;const laid=layWire(h.d,{...w,from:side==='from'?e:f,to:side==='to'?e:f}),n=length(wirePoints(h.d,laid));if(n<least-1e-6){least=n;best=laid}}}
 if(!best)throw Error('線的兩端在同一個地方');return tidyLines(healNodes(d,connect(h.d,best)));
}
/** Ends nobody holds any more go, and a connector without any hold is an ordinary line again. */
export function tidyLines(d:Drawing):Drawing{
 let out=d;const count=(id:string)=>out.connectors.filter(w=>w.from.shapeId===id||w.to.shapeId===id).length,loose=(id:string)=>{const s=out.shapes.find(q=>q.id===id)!;return isLoose(s)&&!s.locked&&!s.groupId&&count(id)===1};
 for(const w of d.connectors)if(!w.cable&&loose(w.from.shapeId)&&loose(w.to.shapeId)){
  const s=w.style??defaultWireStyle,id=w.from.shapeId,at=out.shapes.findIndex(q=>q.id===id),old=out.shapes[at],c=w.path==='curved'?wireCurve(out,w):undefined,p=c?[c.a,...c.c,c.b]:wirePoints(out,w).filter((q,i,l)=>!i||Math.hypot(q.x-l[i-1].x,q.y-l[i-1].y)>.01).map(q=>({...q}));
  for(const [i,e] of [[0,w.from],[p.length-1,w.to]] as const)p[i]=middleOf(out.shapes.find(q=>q.id===e.shapeId)!);const level=p.filter((q,i,l)=>!i||i===l.length-1||c||Math.abs((q.x-l[i-1].x)*(l[i+1].y-q.y)-(q.y-l[i-1].y)*(l[i+1].x-q.x))>.01);
  const rest={...out,shapes:out.shapes.filter(q=>q.id!==id&&q.id!==w.to.shapeId),connectors:out.connectors.filter(q=>q!==w)},n=c?addCubicPath(rest,id,level,false):addPolyline(rest,id,level,false);
  out={...n,shapes:n.shapes.map(q=>q.id===id?{...q,...(old.layer===undefined?{}:{layer:old.layer}),label:w.label??'',style:{...defaultStyle,...q.style,stroke:s.stroke,strokeWidth:s.strokeWidth,lineType:s.lineType,opacity:s.opacity,fill:'none',...(s.startArrow?{startHead:s.startHead??PLAIN_HEAD}:{}),...(s.endArrow?{endHead:s.endHead??PLAIN_HEAD}:{}),...(s.cap?{cap:s.cap}:{})}}:q)};
 }
 const idle=new Set(out.shapes.filter(s=>isLoose(s)&&!s.locked&&!count(s.id)).map(s=>s.id));return idle.size?{...out,shapes:out.shapes.filter(s=>!idle.has(s.id))}:out;
}
/** A drawn line as a wire with two open ends; it looks the same. */
export function lineToWire(d:Drawing,shape:string,id:string,fresh:()=>string):Drawing{const p=linePoints(d.shapes.find(q=>q.id===shape));if(!p)throw Error('Unknown line');return holdLine(d,shape,true,{at:p[0]},id,fresh)}
/** The corners of a drawn line that wires can hold on to. */
export function linePoints(s:Shape|undefined):P[]|undefined{if(!s||s.locked||s.hidden||s.groupId||!isOpenLine(s))return undefined;const v=vectorNodes(s);return !v||v.closed||v.cubic?undefined:v.points.map(q=>transformPoint(s,q.x*s.width/100,q.y*s.height/100))}
/** The nearest point of a drawn line within reach. */
export function lineNear(d:Drawing,p:P,reach:number,not=''):{id:string;at:P;a:P;b:P}|undefined{
 let best:{id:string;at:P;a:P;b:P}|undefined,least=reach;
 for(const s of d.shapes){if(s.id===not||p.x<s.x-reach-2&&!s.rotation)continue;const l=linePoints(s);if(l)for(let i=1;i<l.length;i++){const a=l[i-1],b=l[i],x=b.x-a.x,y=b.y-a.y,n=x*x+y*y;if(n<1)continue;const t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/n)),at={x:a.x+t*x,y:a.y+t*y},far=Math.hypot(at.x-p.x,at.y-p.y);if(far<least){least=far;best={id:s.id,at,a,b}}}}
 return best;
}
/** A drawn line whose end `i` was pulled to something it can hold becomes a connector and keeps its look. */
export function holdLine(d:Drawing,shape:string,first:boolean,to:Spot,id:string,fresh:()=>string,other?:Spot):Drawing{
 const s=d.shapes.find(q=>q.id===shape),v=s&&isOpenLine(s)?vectorNodes(s):undefined;if(!s||!v||v.closed||v.cubic)throw Error('Unknown line');
 const p=v.points.map(q=>transformPoint(s,q.x*s.width/100,q.y*s.height/100)),far=other??{at:p[first?p.length-1:0]},a=s.style??defaultStyle,mid=p.slice(1,-1),slant=!mid.length&&Math.abs(to.at.x-far.at.x)>.05&&Math.abs(to.at.y-far.at.y)>.05;
 const n=drawWire({...d,shapes:d.shapes.filter(q=>q!==s)},first?to:far,first?far:to,id,fresh,{stroke:a.stroke,strokeWidth:a.strokeWidth,lineType:a.lineType,opacity:a.opacity,startArrow:!!a.startHead,endArrow:!!a.endHead,...(a.startHead?{startHead:a.startHead}:{}),...(a.endHead?{endHead:a.endHead}:{}),...(a.cap?{cap:a.cap}:{})},mid.length?{bends:mid}:slant?{path:'straight'}:{});
 return s.label?{...n,connectors:n.connectors.map(w=>w.id===id?{...w,label:s.label}:w)}:n;
}
