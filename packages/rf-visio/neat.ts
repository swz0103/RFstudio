/** Small steps in lines and joints that crowd each other are never meant: what was drawn or moved a millimetre beside the straight way goes there. */
import {type Connector,type Drawing,type Endpoint,type WireStyle,portPosition,shapePorts,wirePoints} from "./drawing";
import {behind,freePort,isSymbol,shiftAll} from "./join";
import {facing,healNodes,isLoose,middleOf,tapWire} from "./junction";
import {hangers} from "./keep-wired";
import {drawWire} from "./line";
import {layWire,ways,wirePieces} from "./smart-route";
import {MM} from "./symbols";
type P={x:number;y:number};
const STEP=1.05*MM,CROWD=3.05*MM;
/** How far the second end of a line would have to go for a straight way between two ports that face each other. */
function beside(d:Drawing,w:Connector,reach:number):P|undefined{
 if(w.path||w.cable||w.from.shapeId===w.to.shapeId)return undefined;const a=portPosition(d,w.from),b=portPosition(d,w.to);let best:P|undefined,least=reach;
 for(const u of ways(d,w.from))for(const v of ways(d,w.to)){if(u.x!==-v.x||u.y!==-v.y||(b.x-a.x)*u.x+(b.y-a.y)*u.y<=0)continue;const by=u.x?{x:0,y:a.y-b.y}:{x:a.x-b.x,y:0},n=Math.abs(by.x+by.y);if(n<=.01)return undefined;if(n<=least){least=n;best=by}}
 return best;
}
const relay=(d:Drawing,id:string):Drawing=>({...d,connectors:d.connectors.map(w=>w.id===id?layWire(d,w):w)});
/** The set moves over; the wires it has to others are laid anew. */
const over=(d:Drawing,set:ReadonlySet<string>,by:P):Drawing=>{const n=shiftAll(d,set,by);return {...n,connectors:n.connectors.map(w=>set.has(w.from.shapeId)!==set.has(w.to.shapeId)&&!w.path&&!w.cable&&w.autoRouteClearance!==undefined?layWire(n,w):w)}};
/** A line with a small step is straight again: the smaller part of the drawing that hangs on one of its ends moves over. In a ring,
 * where both ends hang together, one part moves when its other lines get no more corners by that. A ground may be further off. */
export function levelWire(d:Drawing,id:string,reach=STEP):Drawing{
 const w=d.connectors.find(q=>q.id===id);if(!w)return d;const hung=[w.from,w.to].some(e=>hangers(d,[(e===w.from?w.to:w.from).shapeId]).includes(e.shapeId)),by=beside(d,w,hung?CROWD:reach);if(!by)return d;
 const to=behind(d,w,""),from=behind(d,{...w,from:w.to,to:w.from},""),back={x:-by.x,y:-by.y};if(to&&(!from||to.size<=from.size))return over(d,to,by);if(from)return over(d,from,back);
 const all=(n:Drawing)=>n.connectors.reduce((m,q)=>m+(q.from.shapeId===w.from.shapeId||q.to.shapeId===w.from.shapeId||q.from.shapeId===w.to.shapeId||q.to.shapeId===w.to.shapeId?wirePieces(n,q).length:0),0);
 for(const [e,move] of [[w.to,by],[w.from,back]] as const){const s=d.shapes.find(q=>q.id===e.shapeId)!;if(s.locked||s.groupId||isLoose(s))continue;const n=over(d,new Set([s.id,...hangers(d,[s.id])]),move);if(wirePieces(n,n.connectors.find(q=>q.id===id)!).length===2&&all(n)<all(d))return n}
 return d;
}
const corners=(d:Drawing,id:string)=>wirePieces(d,d.connectors.find(w=>w.id===id)!).length;
const wiresOn=(d:Drawing,id:string)=>d.connectors.filter(w=>w.from.shapeId===id||w.to.shapeId===id);
/** A line that ends on a joint of its own right beside another one goes to that one, as long as it gets no more corners. */
function shareJoint(d:Drawing,id:string):Drawing{
 for(const side of ["from","to"] as const){
  const w=d.connectors.find(q=>q.id===id);if(!w||w.path||w.cable)return d;const j=d.shapes.find(q=>q.id===w[side].shapeId)!;if(!isLoose(j)||wiresOn(d,j.id).length!==3)continue;
  for(const link of wiresOn(d,j.id)){if(link===w||link.path||link.cable)continue;const o=d.shapes.find(q=>q.id===(link.from.shapeId===j.id?link.to:link.from).shapeId)!,a=middleOf(j),b=middleOf(o),p=wirePoints(d,link);if(!isLoose(o)||wiresOn(d,o.id).length<3||w[side==="from"?"to":"from"].shapeId===o.id||Math.hypot(a.x-b.x,a.y-b.y)>CROWD||p.length>2&&wirePieces(d,link).length>2)continue;
   let best:Drawing|undefined,least=corners(d,id);
   for(const portId of ["in","out","top","bottom"]){const e:Endpoint={shapeId:o.id,portId};if(!freePort(d,e))continue;try{const n={...d,connectors:d.connectors.map(q=>q.id===id?{...q,[side]:e}:q)},laid=levelWire(relay(healNodes(d,n),id),id,CROWD),c=corners(laid,id);if(c<least||c===least&&!best){least=c;best=laid}}catch{/* This side does not do. */}}
   if(best){d=best;break}}
 }
 return d;
}
/** Where two lines from one port part ways a dot is seen, though no joint is stored. A line that ends right beside it gets its joint there. */
function shareFork(d:Drawing,id:string):Drawing{
 const far=(a:P,b:P)=>Math.hypot(a.x-b.x,a.y-b.y);
 for(const side of ["from","to"] as const){
  const w=d.connectors.find(q=>q.id===id);if(!w||w.path||w.cable)return d;const j=d.shapes.find(q=>q.id===w[side].shapeId)!,on=wiresOn(d,j.id);if(!isLoose(j)||j.locked||j.groupId||on.length!==3)continue;
  const whole=healNodes(d,{...d,connectors:d.connectors.filter(q=>q!==w)});if(whole.shapes.some(q=>q.id===j.id))continue;const line=whole.connectors.find(q=>on.some(o=>o.id===q.id)),spare=on.find(o=>o!==w&&o.id!==line?.id);if(!line||!spare||line.path||line.cable)continue;
  for(const end of ["from","to"] as const)for(const o of whole.connectors){
   const e=line[end],mine=(["from","to"] as const).find(k=>o[k].shapeId===e.shapeId&&o[k].portId===e.portId);if(o===line||!mine||o.path||o.cable||(mine==="from"?o.style?.startArrow:o.style?.endArrow))continue;
   const way=(q:Connector,start:boolean)=>{const l=[...wirePoints(whole,q)];return start?l:l.reverse()},a=way(line,end==="from"),b=way(o,mine==="from");let i=1;while(i<a.length&&i<b.length&&far(a[i],b[i])<.01)i++;if(i>=a.length||i>=b.length)continue;
   const s=a[i-1],u={x:a[i].x-s.x,y:a[i].y-s.y},v={x:b[i].x-s.x,y:b[i].y-s.y},along=Math.abs(u.x*v.y-u.y*v.x)<.01&&u.x*v.x+u.y*v.y>0,at=along?(far(s,a[i])<far(s,b[i])?a[i]:b[i]):s;if(far(at,a[0])<MM||far(at,middleOf(j))>CROWD)continue;
   const p=wirePoints(whole,line),segment=p.findIndex((q,k)=>k>0&&Math.abs(far(p[k-1],at)+far(at,q)-far(p[k-1],q))<.01);if(segment<1)continue;
   try{
    const n=tapWire(whole,{id:line.id,at,segment},j,spare.id),rest=b.slice(i).filter(q=>far(q,at)>.01),port:Endpoint={shapeId:j.id,portId:facing(at,rest[0])},bends=rest.slice(0,-1),forked={...n,connectors:n.connectors.map(q=>q.id===o.id?{...q,[mine]:port,bends:mine==="from"?bends:bends.reverse()}:q)};
    const free=["in","out","top","bottom"].map(portId=>({shapeId:j.id,portId})).filter(q=>freePort(forked,q)).map(q=>relay({...forked,connectors:[...forked.connectors,{...w,[side]:q}]},id)).sort((x,y)=>corners(x,id)-corners(y,id))[0];
    if(free&&corners(free,id)<=corners(d,id))return free;
   }catch{/* These two stay apart. */}
  }
 }
 return d;
}
/** What was just drawn, straight and with one joint where two would touch. */
export const neatWire=(d:Drawing,id:string):Drawing=>levelWire(shareFork(shareJoint(d,id),id),id);
/** Parts that were let go a millimetre beside the line of what they are wired to stand in that line. */
export function levelParts(d:Drawing,ids:readonly string[]):Drawing{
 const own=new Set(ids),by:{x?:number;y?:number}={},held={x:false,y:false};
 for(const w of d.connectors){const a=own.has(w.from.shapeId);if(a===own.has(w.to.shapeId)||w.path||w.cable)continue;const s=beside(d,w,STEP);
  if(!s){const p=wirePieces(d,w);if(p.length===2)held[p[0].y===p[1].y?"y":"x"]=true;continue}
  const k=s.y?"y" as const:"x" as const;
  const v=a?-s[k]:s[k];if(by[k]!==undefined&&Math.abs(by[k]!-v)>.01)held[k]=true;by[k]=v}
 const x=held.x?0:by.x??0,y=held.y?0:by.y??0;if(!x&&!y)return d;return over(d,own,{x,y});
}
/** A free port of the parts that were let go, straight in front of a line and no more than a millimetre from it. */
export function findMeet(d:Drawing,ids:readonly string[]):{port:Endpoint;wire:string;at:P;way:P}|undefined{
 const own=new Set(ids);let best:{port:Endpoint;wire:string;at:P;way:P}|undefined,least=STEP;
 for(const s of d.shapes)if(own.has(s.id)&&isSymbol(s)&&!s.locked&&!s.hidden)for(const q of shapePorts(s)){
  const port={shapeId:s.id,portId:q.id};if(!freePort(d,port))continue;const p=portPosition(d,port);
  for(const u of ways(d,port))for(const w of d.connectors){
   if(w.path||w.cable||own.has(w.from.shapeId)||own.has(w.to.shapeId))continue;const l=wirePoints(d,w);
   for(let i=1;i<l.length;i++){const a=l[i-1],b=l[i],flat=Math.abs(a.y-b.y)<.01;if(flat===!!u.x)continue;const at=flat?{x:p.x,y:a.y}:{x:a.x,y:p.y},far=(at.x-p.x)*u.x+(at.y-p.y)*u.y,[c,e,m]=flat?[a.x,b.x,p.x]:[a.y,b.y,p.y];if(m<Math.min(c,e)+MM||m>Math.max(c,e)-MM||Math.abs(far)>=least)continue;least=Math.abs(far);best={port,wire:w.id,at,way:u}}
  }
 }
 return best;
}
/** That port is wired to that line; the parts step back, so that 2 mm of wire are seen. */
export function meetWire(d:Drawing,ids:readonly string[],m:NonNullable<ReturnType<typeof findMeet>>,id:string,fresh:()=>string,style:WireStyle):Drawing{
 const p=portPosition(d,m.port),n=over(d,new Set(ids),{x:m.way.x?m.at.x-2*MM*m.way.x-p.x:0,y:m.way.y?m.at.y-2*MM*m.way.y-p.y:0});
 return neatWire(drawWire(n,{at:portPosition(n,m.port),port:m.port},{at:m.at,wire:m.wire},id,fresh,style),id);
}
/** A line that was just drawn is wired to the ports it passes a millimetre in front of: there it looks joined already. */
export function meetParts(before:Drawing,d:Drawing,id:string,fresh:()=>string,style:WireStyle):Drawing{
 const old=new Set(before.connectors.map(w=>w.id));let out=d;
 for(const s of d.shapes){const m=findMeet(out,[s.id]);if(m&&(m.wire===id||!old.has(m.wire)))try{out=meetWire(out,[s.id],m,fresh(),fresh,style)}catch{/* It stays free. */}}
 return out;
}
