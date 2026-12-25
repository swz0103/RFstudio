import {type Connector,type Drawing,type Endpoint,type Shape,addShape,connect,expandGroups,portPosition,selectionBounds,shapePorts,wirePoints} from "./drawing";
import {refreshSmart,portDirection,smartBends} from "./smart-route";
import {spec,type SymbolKind} from "./symbols";
type Point={x:number;y:number};
/** Space left between two parts that are joined for the user. */
export const JOIN_GAP=70;
export const freePort=(d:Drawing,e:Endpoint)=>!d.connectors.some(w=>[w.from,w.to].some(o=>o.shapeId===e.shapeId&&o.portId===e.portId));
const isInput=(d:Drawing,e:Endpoint)=>{const s=d.shapes.find(s=>s.id===e.shapeId)!,t=spec(s.kind).through??[];return t.some(p=>p[0]===e.portId)&&!t.some(p=>p[1]===e.portId)||!t.length&&/^in/.test(e.portId)};
/** A new wire that finds its own way, drawn from output to input. */
export function autoWire(d:Drawing,id:string,a:Endpoint,b:Endpoint,style?:Connector["style"]):Drawing{
 const turn=isInput(d,a)&&!isInput(d,b),w:Connector={id,from:turn?b:a,to:turn?a:b,autoRouteClearance:10,...(style?{style}:{})};
 return connect(d,{...w,bends:smartBends(d,w)});
}
export interface Join{readonly from:Endpoint;readonly to:Endpoint;readonly shift:Point}
/** The free port of another part that `ids` would be joined to if released here, and the move that lines both up.
 * Ports have to face each other, so parts that merely stand side by side are left alone. */
export function findJoin(d:Drawing,ids:readonly string[],reach:number):Join|undefined{
 const own=new Set(ids),ends=(mine:boolean)=>d.shapes.filter(s=>!s.hidden&&!s.locked&&own.has(s.id)===mine).flatMap(s=>shapePorts(s).map(p=>({shapeId:s.id,portId:p.id}))).filter(e=>freePort(d,e));
 // Parts already wired to each other need no second wire.
 const wired=new Set(d.connectors.flatMap(w=>[w.from.shapeId+' '+w.to.shapeId,w.to.shapeId+' '+w.from.shapeId]));
 const others=ends(false).map(e=>({e,p:portPosition(d,e),v:portDirection(d,e)}));let best:Join|undefined,least=Infinity;
 for(const e of ends(true)){
  const p=portPosition(d,e),u=portDirection(d,e);
  for(const o of others){
   if(u.x!==-o.v.x||u.y!==-o.v.y||wired.has(e.shapeId+' '+o.e.shapeId))continue;
   const along=(p.x-o.p.x)*o.v.x+(p.y-o.p.y)*o.v.y,side=o.v.x?p.y-o.p.y:p.x-o.p.x;
   if(along<-reach/2||along>reach+JOIN_GAP||Math.abs(side)>reach/2)continue;
   const score=Math.abs(side)*2+Math.abs(along-JOIN_GAP);if(score>=least)continue;least=score;
   const push=along<JOIN_GAP/2?JOIN_GAP-along:0;
   best={from:o.e,to:e,shift:{x:(o.v.x?0:-side)+o.v.x*push,y:(o.v.x?-side:0)+o.v.y*push}};
  }
 }
 return best;
}
export function applyJoin(d:Drawing,ids:readonly string[],j:Join,wireId:string,style?:Connector["style"]):Drawing{
 const own=new Set(ids),moved={...d,shapes:d.shapes.map(s=>own.has(s.id)?{...s,x:s.x+j.shift.x,y:s.y+j.shift.y}:s)};
 return refreshSmart(d,autoWire(moved,wireId,j.from,j.to,style));
}
/** A two-port part dropped on a wire goes into that wire. Returns the wire under its middle. */
export function findSplice(d:Drawing,id:string,tolerance:number):string|undefined{
 const s=d.shapes.find(s=>s.id===id);if(!s||s.hidden||s.locked)return;const pair=spec(s.kind).through?.[0];if(!pair||s.ports||d.connectors.some(w=>w.from.shapeId===id||w.to.shapeId===id))return;
 const c={x:s.x+s.width/2,y:s.y+s.height/2},a=portDirection(d,{shapeId:id,portId:pair[0]}),flat=a.x!==0;
 for(const w of d.connectors){if(d.shapes.some(q=>q.hidden&&(q.id===w.from.shapeId||q.id===w.to.shapeId)))continue;const p=wirePoints(d,w);
  for(let i=1;i<p.length;i++){const u=p[i-1],v=p[i],level=u.y===v.y;if(level!==flat||u.x===v.x&&u.y===v.y)continue;
   if(level?Math.abs(c.y-u.y)<=tolerance&&c.x>Math.min(u.x,v.x)&&c.x<Math.max(u.x,v.x):Math.abs(c.x-u.x)<=tolerance&&c.y>Math.min(u.y,v.y)&&c.y<Math.max(u.y,v.y))return w.id}}
 return undefined;
}
/** Room for one more part in a straight wire: everything behind the wire moves along. A loop, or a locked part, stays. */
function makeRoom(d:Drawing,id:string,w:Connector,pair:readonly [string,string]):Drawing{
 const a=portPosition(d,w.from),b=portPosition(d,w.to),flat=a.y===b.y;if(wirePoints(d,w).some(p=>flat?p.y!==a.y:p.x!==a.x)||a.x===b.x&&a.y===b.y)return d;
 const p=portPosition(d,{shapeId:id,portId:pair[0]}),q=portPosition(d,{shapeId:id,portId:pair[1]}),size=Math.abs(flat?p.x-q.x:p.y-q.y),k:'x'|'y'=flat?'x':'y',sign=Math.sign(b[k]-a[k]),length=Math.abs(b[k]-a[k]),short=size+2*JOIN_GAP-length;
 const behind=new Set(expandGroups(d,[w.to.shapeId]));for(let n=0;n!==behind.size;){n=behind.size;for(const c of d.connectors)if(c.id!==w.id){if(behind.has(c.from.shapeId))behind.add(c.to.shapeId);if(behind.has(c.to.shapeId))behind.add(c.from.shapeId)}for(const s of expandGroups(d,[...behind]))behind.add(s)}
 const move=short>0&&!behind.has(w.from.shapeId)&&!behind.has(id)&&!d.shapes.some(s=>behind.has(s.id)&&s.locked)?short:0,total=length+move,room=Math.min(JOIN_GAP,Math.max(0,(total-size)/2)),now=((p[k]+q[k])/2-a[k])*sign,mid=Math.max(room+size/2,Math.min(total-room-size/2,now)),by=(mid-now)*sign;
 const next=refreshSmart(d,{...d,shapes:d.shapes.map(s=>s.id===id?{...s,[k]:s[k]+by}:move&&behind.has(s.id)?{...s,[k]:s[k]+move*sign}:s)});
 // The part already lies on this wire, which would lead around it; the way it is put into is the straight one.
 return {...next,connectors:next.connectors.map(c=>c.id===w.id?{...c,bends:[]}:c)};
}
export function applySplice(whole:Drawing,id:string,wireId:string,newId:string):Drawing{
 const old=whole.connectors.find(w=>w.id===wireId),part=whole.shapes.find(s=>s.id===id),ends=part&&spec(part.kind).through?.[0];if(!old||!ends)throw Error("Unknown wire");const d=makeRoom(whole,id,old,ends);
 const w=d.connectors.find(w=>w.id===wireId),s=d.shapes.find(s=>s.id===id),pair=s&&spec(s.kind).through?.[0];if(!w||!s||!pair)throw Error("Unknown wire");
 const path=wirePoints(d,w),c={x:s.x+s.width/2,y:s.y+s.height/2};let k=1,gap=Infinity;
 for(let i=1;i<path.length;i++){const u=path[i-1],v=path[i],t=Math.hypot(c.x-Math.max(Math.min(c.x,Math.max(u.x,v.x)),Math.min(u.x,v.x)),c.y-Math.max(Math.min(c.y,Math.max(u.y,v.y)),Math.min(u.y,v.y)));if(t<gap){gap=t;k=i}}
 const u=path[k-1],v=path[k],flat=u.y===v.y,p=portPosition(d,{shapeId:id,portId:pair[0]}),shift=flat?{x:0,y:u.y-p.y}:{x:u.x-p.x,y:0};
 const [first,last]=((flat?(v.x-u.x)*portDirection(d,{shapeId:id,portId:pair[0]}).x:(v.y-u.y)*portDirection(d,{shapeId:id,portId:pair[0]}).y)<0)?pair:[pair[1],pair[0]];
 const next={...d,shapes:d.shapes.map(q=>q.id===id?{...q,x:q.x+shift.x,y:q.y+shift.y}:q),connectors:d.connectors.filter(q=>q.id!==wireId)};
 const own=w.autoRouteClearance===undefined?{autoRouteClearance:10}:{autoRouteClearance:w.autoRouteClearance},base={...own,...(w.style?{style:w.style}:{})};
 const a:Connector={...base,id:w.id,from:w.from,to:{shapeId:id,portId:first},...(w.label?{label:w.label}:{})},b:Connector={...base,id:newId,from:{shapeId:id,portId:last},to:w.to};
 const one=connect(next,{...a,bends:smartBends(next,a)});return connect(one,{...b,bends:smartBends(one,b)});
}
/** Shape of the library in its own size, centred on a point. */
export function newShape(id:string,kind:SymbolKind,at:Point,style:Shape["style"]):Shape{
 const c=spec(kind);return {id,kind,x:Math.round(at.x-c.width/2),y:Math.round(at.y-c.height/2),width:c.width,height:c.height,label:["rectangle","ellipse","image","node"].includes(kind)?"":c.name,...(style?{style}:{})};
}
/** The next part, placed in front of a port, lined up with it and wired. Moves along until the place is empty. */
export function attachNext(d:Drawing,from:Endpoint,kind:SymbolKind,ids:readonly [string,string],style?:Shape["style"],wire?:Connector["style"]):Drawing{
 // An antenna hangs above the chain: what it receives goes on to the right, a power amplifier drives it from the left.
 const aerial=['antenna','array'].includes(d.shapes.find(q=>q.id===from.shapeId)!.kind),want=aerial?kind==='pa':isInput(d,from);
 const way=portDirection(d,from),turned=aerial&&way.y!==0,v=turned?{x:want?-1:1,y:0}:way,port=portPosition(d,from),p=turned?{x:port.x,y:port.y+way.y*30}:port;let s=newShape(ids[0],kind,p,style);const ports=shapePorts(s);if(!ports.length)throw Error("這個圖形不能接線");
 // The side that already faces back is used first; otherwise the part is turned until its first port does.
 const probe=()=>addShape({version:1,shapes:[],connectors:[]},s),facing=()=>ports.filter(q=>{const u=portDirection(probe(),{shapeId:s.id,portId:q.id});return u.x===-v.x&&u.y===-v.y});
 const pairs=spec(kind).through??[],fit=(q:{id:string})=>want?pairs.some(t=>t[1]===q.id):pairs.some(t=>t[0]===q.id)||!pairs.length;
 let choice=facing().find(fit);
 for(const turn of want?["flip",90,180,270] as const:[90,180,270] as const){if(choice)break;s={...s,rotation:0,flipX:false};s=turn==="flip"?{...s,flipX:true}:{...s,rotation:turn};choice=facing().find(fit)}
 if(!choice){s=newShape(ids[0],kind,p,style);choice=facing()[0]}
 for(const turn of [90,180,270]){if(choice)break;s={...s,rotation:turn};choice=facing()[0]}
 if(!choice)throw Error("這個圖形不能接線");
 if(!s.rotation)delete s.rotation;if(!s.flipX)delete s.flipX;
 const q=portPosition(probe(),{shapeId:s.id,portId:choice.id});s={...s,x:s.x+p.x-q.x+v.x*JOIN_GAP,y:s.y+p.y-q.y+v.y*JOIN_GAP};
 const taken=()=>{const b=selectionBounds(addShape({version:1,shapes:[],connectors:[]},s),[s.id]);return d.shapes.some(o=>!o.hidden&&o.kind!=="annotation"&&o.id!==from.shapeId&&b.x<o.x+o.width+8&&o.x<b.x+b.width+8&&b.y<o.y+o.height+8&&o.y<b.y+b.height+8&&!(o.x<b.x&&o.y<b.y&&o.x+o.width>b.x+b.width&&o.y+o.height>b.y+b.height))};
 for(let i=0;i<12&&taken();i++)s=v.x?{...s,y:s.y+48}:{...s,x:s.x+48};
 return refreshSmart(d,autoWire(addShape(d,s),ids[1],from,{shapeId:s.id,portId:choice.id},wire));
}
