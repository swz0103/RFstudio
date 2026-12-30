import {type Connector,type Drawing,type Endpoint,type Shape,addShape,connect,portPosition,portsAfterSwap,shapeBounds,shapePorts,topGroup,wirePoints} from "./drawing";
import {refreshSmart,portDirection,layWire,ways} from "./smart-route";
import {isLoose} from "./junction";
import {MM,spec,type SymbolKind} from "./symbols";
type Point={x:number;y:number};
/** Space in front of a part that is added at a port. */
export const JOIN_GAP=3*MM;
/** Parts let go this close to each other, port facing port, are wired; nobody means that from further away. */
const CLOSE=10*MM,LEVEL=1.05*MM;
/** Wire left on either side of a part that others gave way to. */
const ROOM=2*MM;
export const freePort=(d:Drawing,e:Endpoint)=>!d.connectors.some(w=>[w.from,w.to].some(o=>o.shapeId===e.shapeId&&o.portId===e.portId));
export const isInput=(d:Drawing,e:Endpoint)=>{const s=d.shapes.find(s=>s.id===e.shapeId)!,t=spec(s.kind).through??[];return t.some(p=>p[0]===e.portId)&&!t.some(p=>p[1]===e.portId)||!t.length&&/^in/.test(e.portId)};
/** A new wire that finds its own way, drawn from output to input. */
export function autoWire(d:Drawing,id:string,a:Endpoint,b:Endpoint,style?:Connector["style"]):Drawing{
 const turn=isInput(d,a)&&!isInput(d,b),w:Connector={id,from:turn?b:a,to:turn?a:b,...(style?{style}:{})};
 return connect(d,layWire(d,w,d.page?.wires));
}
/** Symbols of a schematic: two that touch at their ports are meant to be joined. Boxes, probes, plugs and instruments may touch as they are. */
export const isSymbol=(s:Shape)=>!s.glyph&&!["block","node"].includes(s.kind)&&spec(s.kind).ports.length>0&&!["儀器","探針與治具","接頭與線材","圖形"].includes(spec(s.kind).group);
export interface Join{readonly from:Endpoint;readonly to:Endpoint;readonly shift:Point}
/** The free port of another part that `ids` would be wired to if released here. The part stays where it is put;
 * only a height that is less than about a millimetre off is evened out, and symbols whose ports touch are moved 2 mm apart. */
export function findJoin(d:Drawing,ids:readonly string[]):Join|undefined{
 const own=new Set(ids),ends=(mine:boolean)=>d.shapes.filter(s=>!s.hidden&&!s.locked&&!isLoose(s)&&own.has(s.id)===mine).flatMap(s=>shapePorts(s).map(p=>({shapeId:s.id,portId:p.id}))).filter(e=>freePort(d,e));
 // Parts already wired to each other need no second wire.
 const wired=new Set(d.connectors.flatMap(w=>[w.from.shapeId+' '+w.to.shapeId,w.to.shapeId+' '+w.from.shapeId]));
 const others=ends(false).flatMap(e=>ways(d,e).map(v=>({e,p:portPosition(d,e),v})));let best:Join|undefined,least=Infinity;
 for(const e of ends(true))for(const u of ways(d,e)){
  const p=portPosition(d,e);
  for(const o of others){
   if(u.x!==-o.v.x||u.y!==-o.v.y||wired.has(e.shapeId+' '+o.e.shapeId))continue;
   const along=(p.x-o.p.x)*o.v.x+(p.y-o.p.y)*o.v.y,side=o.v.x?p.y-o.p.y:p.x-o.p.x;
   const touch=along<.95*MM;if(along<-2*LEVEL||along>CLOSE+.05*MM||Math.abs(side)>LEVEL||Math.abs(along)>=least||touch&&![e,o.e].every(q=>isSymbol(d.shapes.find(s=>s.id===q.shapeId)!)))continue;least=Math.abs(along);const back=touch?2*MM-along:0;
   best={from:o.e,to:e,shift:{x:o.v.x?o.v.x*back:-side,y:o.v.x?-side:o.v.y*back}};
  }
 }
 return best;
}
export function applyJoin(d:Drawing,ids:readonly string[],j:Join,wireId:string,style?:Connector["style"]):Drawing{
 const own=new Set(ids),moved={...d,shapes:d.shapes.map(s=>own.has(s.id)?{...s,x:s.x+j.shift.x,y:s.y+j.shift.y}:s)};
 return refreshSmart(d,autoWire(moved,wireId,j.from,j.to,style));
}
/** A two-port part dropped on a wire goes into that wire, when there is room for it. Returns the wire under its middle. */
export function findSplice(d:Drawing,id:string,tolerance:number):string|undefined{
 const s=d.shapes.find(s=>s.id===id);if(!s||s.hidden||s.locked)return;const pair=spec(s.kind).through?.[0];if(!pair||s.ports||d.connectors.some(w=>w.from.shapeId===id||w.to.shapeId===id))return;
 const c={x:s.x+s.width/2,y:s.y+s.height/2},[m,n]=pair.map(portId=>portPosition(d,{shapeId:id,portId})),a=portDirection(d,{shapeId:id,portId:pair[0]}),flat=a.x!==0,need=Math.abs(flat?m.x-n.x:m.y-n.y)+2*MM-.01;let tight:string|undefined;
 for(const w of d.connectors){if(d.shapes.some(q=>q.hidden&&(q.id===w.from.shapeId||q.id===w.to.shapeId)))continue;const p=wirePoints(d,w);
  for(let i=1;i<p.length;i++){const u=p[i-1],v=p[i],level=u.y===v.y;if(level!==flat)continue;const short=Math.abs(v.x-u.x)+Math.abs(v.y-u.y)<need;
   if(level?Math.abs(c.y-u.y)<=tolerance&&c.x>Math.min(u.x,v.x)&&c.x<Math.max(u.x,v.x):Math.abs(c.x-u.x)<=tolerance&&c.y>Math.min(u.y,v.y)&&c.y<Math.max(u.y,v.y)){if(!short)return w.id;if(tight===undefined&&behind(d,w,id))tight=w.id}}}
 return tight;
}
/** Everything that follows this wire and gives way when something changes in it; nothing when that is held in place or leads back to its start. */
export function behind(d:Drawing,w:Connector,id:string):Set<string>|undefined{
 const seen=new Set([w.to.shapeId]),next=[w.to.shapeId];
 while(next.length){const at=next.pop()!,take=(q:string)=>{if(!seen.has(q)){seen.add(q);next.push(q)}};for(const o of d.connectors)if(o.id!==w.id){if(o.from.shapeId===at)take(o.to.shapeId);if(o.to.shapeId===at)take(o.from.shapeId)}const g=topGroup(d.shapes.find(s=>s.id===at)!);if(g!==undefined)for(const s of d.shapes)if(topGroup(s)===g)take(s.id)}
 if(seen.has(w.from.shapeId)||seen.has(id))return undefined;
 // A text goes with the part it stands beside.
 const middle=(s:Shape)=>({x:s.x+s.width/2,y:s.y+s.height/2}),solid=d.shapes.filter(s=>!s.hidden&&s.id!==id&&s.kind!=="annotation"&&!isLoose(s)&&shapePorts(s).length);
 for(const s of d.shapes)if(s.kind==="annotation"&&!s.locked&&topGroup(s)===undefined&&!seen.has(s.id)){const c=middle(s),far=(o:Shape)=>Math.hypot(Math.max(o.x-c.x,0,c.x-o.x-o.width),Math.max(o.y-c.y,0,c.y-o.y-o.height)),o=[...solid].sort((a,b)=>far(a)-far(b))[0];if(o&&far(o)<15*MM&&seen.has(o.id))seen.add(s.id)}
 return d.shapes.some(s=>seen.has(s.id)&&s.locked)?undefined:seen;
}
/** These parts and the wires among them somewhere else. */
export const shiftAll=(d:Drawing,move:ReadonlySet<string>,by:Point):Drawing=>({...d,shapes:d.shapes.map(s=>move.has(s.id)?{...s,x:s.x+by.x,y:s.y+by.y}:s),connectors:d.connectors.map(c=>c.bends&&move.has(c.from.shapeId)&&move.has(c.to.shapeId)?{...c,bends:c.bends.map(p=>({x:p.x+by.x,y:p.y+by.y}))}:c)});
/** A part with two ends that is dropped on a wire that runs the other way is turned to go into it, forward along the wire. */
export function turnInto(d:Drawing,id:string,tolerance:number):Drawing|undefined{
 const s=d.shapes.find(s=>s.id===id),pair=s&&spec(s.kind).through?.[0];if(!s||!pair||s.ports||shapePorts(s).length!==2)return undefined;let out:Drawing|undefined;
 for(const turn of [90,270]){const rotation=((s.rotation??0)+turn)%360,q:Shape={...s,rotation};if(!rotation)delete q.rotation;const n={...d,shapes:d.shapes.map(o=>o===s?q:o)},w=findSplice(n,id,Math.min(tolerance,2.5*MM));if(!w)continue;
  const wire=n.connectors.find(o=>o.id===w)!,p=wirePoints(n,wire),c={x:s.x+s.width/2,y:s.y+s.height/2},v=portDirection(n,{shapeId:id,portId:pair[0]}),i=p.findIndex((b,k)=>k>0&&(v.x?b.y===p[k-1].y&&Math.abs(c.y-b.y)<=tolerance&&(c.x-b.x)*(c.x-p[k-1].x)<0:b.x===p[k-1].x&&Math.abs(c.x-b.x)<=tolerance&&(c.y-b.y)*(c.y-p[k-1].y)<0));
  out??=n;if(i>0&&(p[i].x-p[i-1].x)*v.x+(p[i].y-p[i-1].y)*v.y<0)return n}
 return out;
}
/** The part of a circuit that a new one is dropped on, when that one can take its place with all its wires. */
export function findReplaced(d:Drawing,kind:SymbolKind,at:Point):string|undefined{
 if(!isSymbol({kind} as Shape))return undefined;
 return [...d.shapes].reverse().find(s=>{if(s.hidden||s.locked||s.groupId||s.ports||!isSymbol(s)||isLoose(s))return false;const b=shapeBounds(s);return Math.abs(at.x-b.x-b.width/2)<=b.width*.3&&Math.abs(at.y-b.y-b.height/2)<=b.height*.3&&!!portsAfterSwap(d,s.id,kind)})?.id;
}
/** Room for the part in a wire that is too short for it: what follows moves on, just far enough. */
function makeRoom(d:Drawing,id:string,wireId:string,length:number,u:Point,v:Point):{by:Point;drawing:Drawing}{
 const none={by:{x:0,y:0},drawing:d},w=d.connectors.find(w=>w.id===wireId)!,flat=u.y===v.y,free=Math.abs(flat?v.x-u.x:v.y-u.y);if(free>=length+2*MM-.01)return none;const move=behind(d,w,id);if(!move)return none;
 const by=Math.ceil((length+2*ROOM-free)/MM-1e-6)*MM,x=flat?Math.sign(v.x-u.x)*by:0,y=flat?0:Math.sign(v.y-u.y)*by;
 return {by:{x,y},drawing:shiftAll(d,move,{x,y})};
}
/** Into the wire, where the part was dropped; when the wire is too short, what follows gives way. */
export function applySplice(d:Drawing,id:string,wireId:string,newId:string):Drawing{
 const w=d.connectors.find(w=>w.id===wireId),s=d.shapes.find(s=>s.id===id),pair=s&&spec(s.kind).through?.[0];if(!w||!s||!pair)throw Error("Unknown wire");
 const path=wirePoints(d,w),c={x:s.x+s.width/2,y:s.y+s.height/2};let k=1,gap=Infinity;
 for(let i=1;i<path.length;i++){const u=path[i-1],v=path[i],t=Math.hypot(c.x-Math.max(Math.min(c.x,Math.max(u.x,v.x)),Math.min(u.x,v.x)),c.y-Math.max(Math.min(c.y,Math.max(u.y,v.y)),Math.min(u.y,v.y)));if(t<gap){gap=t;k=i}}
 const u=path[k-1],flat=u.y===path[k].y,p=portPosition(d,{shapeId:id,portId:pair[0]}),q=portPosition(d,{shapeId:id,portId:pair[1]}),long=Math.abs(flat?p.x-q.x:p.y-q.y),{by,drawing}=makeRoom(d,id,wireId,long,u,path[k]),v={x:path[k].x+by.x,y:path[k].y+by.y},mid=flat?(u.x+v.x-p.x-q.x)/2:(u.y+v.y-p.y-q.y)/2,x=flat?'x' as const:'y' as const,low=Math.min(u[x],v[x])+MM-Math.min(p[x],q[x]),high=Math.max(u[x],v[x])-MM-Math.max(p[x],q[x]),along=by.x||by.y?mid:Math.max(Math.min(0,high),low),shift=flat?{x:along,y:u.y-p.y}:{x:u.x-p.x,y:along};
 const [first,last]=((flat?(v.x-u.x)*portDirection(d,{shapeId:id,portId:pair[0]}).x:(v.y-u.y)*portDirection(d,{shapeId:id,portId:pair[0]}).y)<0)?pair:[pair[1],pair[0]];
 const next={...drawing,shapes:drawing.shapes.map(q=>q.id===id?{...q,x:q.x+shift.x,y:q.y+shift.y}:q),connectors:drawing.connectors.filter(q=>q.id!==wireId)};
 const base={...(w.style?{style:w.style}:{}),...(w.path?{path:w.path}:{}),...(w.cable?{cable:w.cable}:{})};
 const a:Connector={...base,id:w.id,from:w.from,to:{shapeId:id,portId:first},...(w.label?{label:w.label}:{})},b:Connector={...base,id:newId,from:{shapeId:id,portId:last},to:w.to};
 const one=connect(next,layWire(next,a));return connect(one,layWire(one,b));
}
/** Shape of the library in its own size, centred on a point. */
export function newShape(id:string,kind:SymbolKind,at:Point,style:Shape["style"]):Shape{
 const c=spec(kind);return {id,kind,x:+(at.x-c.width/2).toFixed(4),y:+(at.y-c.height/2).toFixed(4),width:c.width,height:c.height,label:["rectangle","ellipse","image","node"].includes(kind)?"":c.name,...(style?{style}:{})};
}
/** Grounds and supplies stand close to what they end. */
const CLOSING=['ground','via','vdd','vgg'];
/** The next part, placed in front of a port, lined up with it and wired. Moves along until the place is empty. */
export function attachNext(d:Drawing,from:Endpoint,kind:SymbolKind,ids:readonly [string,string],style?:Shape["style"],wire?:Connector["style"]):Drawing{
 // An antenna hangs above the chain: what it receives goes on to the right, a power amplifier drives it from the left.
 const aerial=['antenna','array'].includes(d.shapes.find(q=>q.id===from.shapeId)!.kind),want=aerial?kind==='pa':isInput(d,from);
 const way=portDirection(d,from),turned=aerial&&way.y!==0,v=turned?{x:want?-1:1,y:0}:way,port=portPosition(d,from),p=turned?{x:port.x,y:port.y+way.y*6*MM}:port;let s=newShape(ids[0],kind,p,style);const ports=shapePorts(s);if(!ports.length)throw Error("這個圖形不能接線");
 // The side that already faces back is used first; otherwise the part is turned until its first port does.
 const probe=()=>addShape({version:1,shapes:[],connectors:[]},s),facing=()=>ports.filter(q=>{const u=portDirection(probe(),{shapeId:s.id,portId:q.id});return u.x===-v.x&&u.y===-v.y});
 const pairs=spec(kind).through??[],fit=(q:{id:string})=>want?pairs.some(t=>t[1]===q.id):pairs.some(t=>t[0]===q.id)||!pairs.length;
 let choice=facing().find(fit);
 for(const turn of want?["flip",90,180,270] as const:[90,180,270] as const){if(choice)break;s={...s,rotation:0,flipX:false};s=turn==="flip"?{...s,flipX:true}:{...s,rotation:turn};choice=facing().find(fit)}
 if(!choice){s=newShape(ids[0],kind,p,style);choice=facing()[0]}
 for(const turn of [90,180,270]){if(choice)break;s={...s,rotation:turn};choice=facing()[0]}
 if(!choice)throw Error("這個圖形不能接線");
 if(!s.rotation)delete s.rotation;if(!s.flipX)delete s.flipX;
 const gap=CLOSING.includes(kind)?2*MM:JOIN_GAP,q=portPosition(probe(),{shapeId:s.id,portId:choice.id});s={...s,x:s.x+p.x-q.x+v.x*gap,y:s.y+p.y-q.y+v.y*gap};
 // What stands in the way, as it is seen: a turned part takes the room it has now.
 const others=d.shapes.filter(o=>!o.hidden&&o.kind!=="annotation"&&!isLoose(o)&&o.id!==from.shapeId).map(o=>shapeBounds(o)),own=shapeBounds(s),free=(x:number,y:number,rim:number)=>!others.some(o=>own.x+x<o.x+o.width+rim&&o.x<own.x+x+own.width+rim&&own.y+y<o.y+o.height+rim&&o.y<own.y+y+own.height+rim&&!(o.x<own.x+x&&o.y<own.y+y&&o.x+o.width>own.x+x+own.width&&o.y+o.height>own.y+y+own.height));
 // Straight ahead, if need be close to its neighbours; else beside it, at the nearest free place.
 let shift={x:0,y:0};if(!free(0,0,MM-.01))for(let i=4;i<=150;i++){const put=[i,-i].map(k=>v.x?{x:0,y:k*MM}:{x:k*MM,y:0}).find(q=>free(q.x,q.y,2*MM));if(put){shift=put;break}}
 s={...s,x:s.x+shift.x,y:s.y+shift.y};
 return refreshSmart(d,autoWire(addShape(d,s),ids[1],from,{shapeId:s.id,portId:choice.id},wire));
}
