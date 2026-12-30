/** Several equal parts side by side, their gates or drains joined by one line, as in a power amplifier. */
import {type Drawing,type Shape,type WireStyle,portDirection,portPosition,shapeBounds,shapePorts} from "./drawing";
import {MM} from "./symbols";
import {drawWire} from "./line";
import {wireNear} from "./junction";
type P={x:number;y:number};
/** What can be joined, with the ports it is done with. Transistors come before all else in the choice; grounds and supplies are left out. */
export function parallelSides(d:Drawing,ids:ReadonlySet<string>):{name:string;port:string;ids:string[]}[]{
 const all=d.shapes.filter(s=>ids.has(s.id)&&!s.hidden&&s.kind!=='node'),having=(port:string)=>(s:Shape)=>shapePorts(s).some(p=>p.id===port),fets=all.filter(having('gate')),of=fets.length>1?fets:all.filter(s=>having('in')(s)&&having('out')(s)),names=fets.length>1?[['閘極','gate'],['汲極','drain']]:[['輸入端','in'],['輸出端','out']];
 return names.flatMap(([name,port])=>{const list=of.filter(having(port));if(list.length<2)return [];const v=portDirection(d,{shapeId:list[0].id,portId:port});return list.every(s=>{const u=portDirection(d,{shapeId:s.id,portId:port});return u.x===v.x&&u.y===v.y})?[{name,port,ids:list.map(s=>s.id)}]:[]});
}
/** One line past all these ports, 4 mm away from them. Where the parts stand behind each other in the direction of their ports,
 * each goes out 2 mm and then aside, past the parts. */
export function joinParallel(d:Drawing,ids:readonly string[],port:string,fresh:()=>string,style:WireStyle):Drawing{
 const ends=ids.map(id=>({e:{shapeId:id,portId:port},p:portPosition(d,{shapeId:id,portId:port})})),v=portDirection(d,ends[0].e),spread=(k:'x'|'y')=>Math.max(...ends.map(q=>q.p[k]))-Math.min(...ends.map(q=>q.p[k]));
 const out:'x'|'y'=v.x?'x':'y',side:'x'|'y'=v.x?'y':'x',sign=v.x||v.y,behind=spread(out)>spread(side),run=behind?out:side,bus=behind?side:out,whole=(n:number,up:boolean)=>(up?Math.ceil(n/MM-1e-6):Math.floor(n/MM+1e-6))*MM;
 ends.sort((a,b)=>a.p[run]-b.p[run]);if(ends.some((q,i)=>i&&q.p[run]-ends[i-1].p[run]<2*MM))throw Error('元件疊在一起；先排開再並聯');
 const boxes=ids.map(id=>shapeBounds(d.shapes.find(s=>s.id===id)!)),far=behind?whole(Math.max(...boxes.map(b=>bus==='x'?b.x+b.width:b.y+b.height)),true)+4*MM:whole(sign>0?Math.max(...ends.map(q=>q.p[out])):Math.min(...ends.map(q=>q.p[out])),sign>0)+sign*4*MM;
 const point=(along:number,at:number):P=>run==='x'?{x:along,y:at}:{x:at,y:along},level=(p:P)=>p[run]+(behind?sign*2*MM:0),way=(p:P):P[]=>behind?[point(level(p),p[bus]),point(level(p),far)]:[point(p[run],far)];
 const a=ends[0],b=ends[ends.length-1];let next=drawWire(d,{at:a.p,port:a.e},{at:b.p,port:b.e},fresh(),fresh,style,{bends:[...way(a.p),...way(b.p).reverse()]});
 for(const q of ends.slice(1,-1)){const bends=way(q.p),at=bends.pop()!,hit=wireNear(next,at,1,q.e);if(!hit)throw Error('接不上匯流線');next=drawWire(next,{at:q.p,port:q.e},{at,wire:hit.id},fresh(),fresh,style,bends.length?{bends}:{})}
 return next;
}
