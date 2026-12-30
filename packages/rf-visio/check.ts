/** Ends of a circuit that nothing is wired to yet. */
import {type Drawing,type Shape,portPosition,shapeBounds,shapePorts} from "./drawing";
import {isSymbol} from "./join";
import {isLoose,middleOf} from "./junction";
type P={x:number;y:number};
const known=new WeakMap<Drawing,readonly P[]>();
/** A box drawn round other parts is a frame, not a part. */
const frames=(d:Drawing,s:Shape)=>{const b=shapeBounds(s);return d.shapes.some(o=>{if(o===s||o.hidden||o.kind==="annotation")return false;const q=shapeBounds(o);return q.x>b.x&&q.y>b.y&&q.x+q.width<b.x+b.width&&q.y+q.height<b.y+b.height})};
/** Every free port of a circuit symbol, a wire that ends in the open, and boxes and instruments that have no wire at all. */
export function openEnds(d:Drawing):readonly P[]{
 const old=known.get(d);if(old)return old;const used=new Map<string,Set<string>>(),out:P[]=[];let n=new Map<string,number>();
 for(const w of d.connectors)for(const e of [w.from,w.to]){const s=used.get(e.shapeId);if(s)s.add(e.portId);else used.set(e.shapeId,new Set([e.portId]));n.set(e.shapeId,(n.get(e.shapeId)??0)+1)}
 for(const s of d.shapes){if(s.hidden)continue;if(isLoose(s)){if((n.get(s.id)??0)===1)out.push(middleOf(s));continue}if(s.kind==="node")continue;const own=used.get(s.id);if(!isSymbol(s)&&(own||frames(d,s)))continue;
  for(const p of shapePorts(s))if(!own?.has(p.id))out.push(portPosition(d,{shapeId:s.id,portId:p.id}))}
 known.set(d,out);return out;
}
