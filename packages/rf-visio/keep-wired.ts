/** What happens to wires when the parts they hold on to go away, or go to another side. */
import {addShape,wirePoints,shapePorts,connect,defaultWireStyle,portDirection,portPosition,type Connector,type Drawing,type Endpoint,type Shape} from './drawing';
import {LOOSE,isLoose} from './junction';
import {isDrawn,places} from './places';
import {layWire} from './smart-route';
import {spec} from './symbols';
const EARTH:ReadonlySet<string>=new Set(['ground','via']),SUPPLY:ReadonlySet<string>=new Set(['vdd','vgg']);
/** The signal goes through between these two ports, so a plain line can take the place of the part. Between the drain and the
 * source of a transistor it can not: that would join the supply to ground. */
const straight=(s:Shape,a:string,b:string)=>{const t=spec(s.kind);return t.group!=='電晶體'&&(shapePorts(s).length===2||!!s.ports||s.kind==='block'||!t.through||t.through.some(p=>p.includes(a)&&p.includes(b)))};
/** Grounds and supplies that hang on these parts and on nothing else: they go where the parts go. */
export function hangers(d:Drawing,ids:readonly string[]):string[]{
 const own=new Set(ids),on=new Map<string,boolean>();for(const w of d.connectors)for(const [e,o] of [[w.from,w.to],[w.to,w.from]])on.set(e.shapeId,(on.get(e.shapeId)??true)&&own.has(o.shapeId));
 return d.shapes.filter(s=>(EARTH.has(s.kind)||SUPPLY.has(s.kind))&&!own.has(s.id)&&!s.locked&&!s.groupId&&!s.hidden&&on.get(s.id)).map(s=>s.id);
}
/** Wires of a part that is taken out from between two others become one, unless that would tie something to ground. */
export function bridgeParts(d:Drawing,gone:ReadonlySet<string>):Drawing{
 let out=d;const at=(w:Connector,id:string)=>w.to.shapeId===id?w.to:w.from,away=(w:Connector,id:string)=>w.to.shapeId===id?w.from:w.to;
 const one=(s:Shape,two:readonly Connector[])=>{
  const into=(w:Connector)=>w.to.shapeId===s.id,[a,b]=into(two[0])?two:[two[1],two[0]];if(away(a,s.id).shapeId===away(b,s.id).shapeId)return;
  const end=(w:Connector)=>{const l=w.style??defaultWireStyle;return into(w)?{arrow:l.startArrow,head:l.startHead}:{arrow:l.endArrow,head:l.endHead}},u=end(a),v=end(b),{startHead:_s,endHead:_e,...look}=a.style??defaultWireStyle,{bends:_b,label:_l,...rest}=a,label=a.label??b.label,cut={...out,connectors:out.connectors.filter(w=>w!==a&&w!==b)};
  out=connect(cut,layWire({...cut,shapes:cut.shapes.filter(q=>q.id!==s.id)},{...rest,from:away(a,s.id),to:away(b,s.id),style:{...look,startArrow:u.arrow,endArrow:v.arrow,...(u.head?{startHead:u.head}:{}),...(v.head?{endHead:v.head}:{})},...(label?{label}:{})}));
 };
 for(const s of d.shapes){if(!gone.has(s.id)||s.locked||isLoose(s))continue;const on=()=>out.connectors.filter(w=>(w.from.shapeId===s.id)!==(w.to.shapeId===s.id)&&!w.cable),all=on();
  if(all.length===2&&at(all[0],s.id).portId!==at(all[1],s.id).portId){if(straight(s,at(all[0],s.id).portId,at(all[1],s.id).portId)&&!all.some(w=>EARTH.has(d.shapes.find(q=>q.id===away(w,s.id).shapeId)!.kind)))one(s,all);continue}
  // Wires that met at one port stay joined there.
  for(const port of new Set(all.map(w=>at(w,s.id).portId))){const met=on().filter(w=>at(w,s.id).portId===port&&!gone.has(away(w,s.id).shapeId));if(met.length===2)one(s,met);else if(met.length>2){
   const p=portPosition(d,{shapeId:s.id,portId:port}),id=s.id+'-'+port,node:Shape={id,kind:'node',bare:true,x:p.x-LOOSE/2,y:p.y-LOOSE/2,width:LOOSE,height:LOOSE,label:''},side=(w:Connector)=>{const l=wirePoints(d,w),q=w.to.shapeId===s.id?l[l.length-2]:l[1],x=q.x-p.x,y=q.y-p.y;return Math.abs(x)>=Math.abs(y)?x<0?'in':'out':y<0?'top':'bottom'};if(out.shapes.some(q=>q.id===id))continue;
   out={...addShape(out,node),connectors:out.connectors.map(w=>!met.includes(w)?w:w.to.shapeId===s.id?{...w,to:{shapeId:id,portId:side(w)}}:{...w,from:{shapeId:id,portId:side(w)}})}}}
 }
 return out;
}
/** A part with two ends that is turned or flipped in its line stays in that line: each wire keeps its place and takes the end that is there now. */
export function endsInPlace(before:Drawing,after:Drawing):Drawing{
 const swap=new Set(after.shapes.filter((s,i)=>{const was=before.shapes[i];if(!was||was===s||was.id!==s.id||isLoose(s)||s.x!==was.x||s.y!==was.y)return false;const p=shapePorts(s);if(p.length!==2)return false;
  const at=(d:Drawing,k:number)=>portPosition(d,{shapeId:s.id,portId:p[k].id}),near=(j:number,k:number)=>{const a=at(before,j),b=at(after,k);return Math.hypot(a.x-b.x,a.y-b.y)<.1};return near(0,1)&&near(1,0)}).map(s=>s.id));
 if(!swap.size)return after;const other=(e:Endpoint):Endpoint=>swap.has(e.shapeId)?{...e,portId:shapePorts(after.shapes.find(s=>s.id===e.shapeId)!).find(p=>p.id!==e.portId)!.id}:e;
 return {...after,connectors:after.connectors.map(w=>swap.has(w.from.shapeId)||swap.has(w.to.shapeId)?{...w,from:other(w.from),to:other(w.to)}:w)};
}
/** Every side of a plain box or a drawn shape will do; the ports of a real part mean something and are never changed. */
const anySide=(s:Shape)=>!s.locked&&(s.kind==='block'&&!s.ports&&!s.glyph&&!s.bare||isDrawn(s)&&s.kind!=='annotation'&&places(s).length>1);
/** A box that was moved to the other side of its neighbour is held by the side that faces it now. */
export function turnEnds(before:Drawing,after:Drawing,moved:ReadonlySet<string>):Drawing{
 const shapes=new Map(after.shapes.map(s=>[s.id,s])),reach=(d:Drawing,e:Endpoint,o:Endpoint)=>{const p=portPosition(d,e),q=portPosition(d,o),v=portDirection(d,e);return {ahead:(q.x-p.x)*v.x+(q.y-p.y)*v.y,far:Math.hypot(q.x-p.x,q.y-p.y)}};let out=after;
 for(const w0 of after.connectors){if(w0.cable||w0.bends&&!w0.path&&w0.autoRouteClearance===undefined||moved.has(w0.from.shapeId)===moved.has(w0.to.shapeId)||!before.connectors.some(q=>q.id===w0.id))continue;let w=w0;
  for(const side of ['from','to'] as const){const e=w[side],o=w[side==='from'?'to':'from'],s=shapes.get(e.shapeId);if(!s||!anySide(s)||reach(before,e,o).ahead<-.01||reach(out,e,o).ahead>-.01)continue;
   const used=new Set(out.connectors.flatMap(q=>q.id===w.id?[]:[q.from,q.to]).filter(q=>q.shapeId===s.id).map(q=>q.portId)),all=places(s).map(p=>({e:{shapeId:s.id,portId:p.id},...reach(out,{shapeId:s.id,portId:p.id},o)})).filter(q=>q.ahead>.01).sort((a,b)=>Number(used.has(a.e.portId))-Number(used.has(b.e.portId))||a.far-b.far)[0];
   if(!all)continue;const {bends:_b,...rest}=w;w={...rest,[side]:all.e}}
  if(w!==w0)out={...out,connectors:out.connectors.map(q=>q.id===w.id?w:q)};
 }
 return out;
}
const DRAWN=['rectangle','roundbox','ellipse','rhombus','hexagon','triangle','trapezoid','blockarrow'] as const;
export const OTHER_SHAPES:readonly Shape['kind'][]=DRAWN;
export const canReshape=(s:Shape)=>(DRAWN as readonly string[]).includes(s.kind)&&!s.locked&&!s.glyph&&!s.rings;
/** Another figure with the size, look, text and wires of the one that stands there. */
export function reshape(d:Drawing,ids:readonly string[],kind:Shape['kind']):Drawing{
 const set=new Set(ids),shapes=d.shapes.map(s=>set.has(s.id)&&canReshape(s)?{...s,kind}:s),now=new Map(shapes.map(s=>[s.id,s])),old=new Map(d.shapes.map(s=>[s.id,s]));
 const hold=(e:Endpoint):Endpoint=>{const s=now.get(e.shapeId)!;if(!set.has(e.shapeId)||places(s).some(p=>p.id===e.portId))return e;const from=places(old.get(e.shapeId)!).find(p=>p.id===e.portId),to=[...places(s)].sort((a,b)=>Math.hypot(a.x-(from?.x??0),a.y-(from?.y??0))-Math.hypot(b.x-(from?.x??0),b.y-(from?.y??0)))[0];return to?{...e,portId:to.id}:e};
 return {...d,shapes,connectors:d.connectors.map(w=>set.has(w.from.shapeId)||set.has(w.to.shapeId)?{...w,from:hold(w.from),to:hold(w.to)}:w)};
}
