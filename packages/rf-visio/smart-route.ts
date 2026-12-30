import {type Connector,type Drawing,type Endpoint,type WirePath,portDirection,portPosition,shapeBounds,shapePorts,wirePoints} from "./drawing";
import {MM,netOf} from "./page-setup";
import {spec} from "./symbols";
import {gridRoute,segmentClear,simplifyRoute} from "./routing";
export {portDirection} from "./drawing";
type Point={x:number;y:number};
type Rect={left:number;right:number;top:number;bottom:number};
/** Space kept between a wire and the parts it passes, and the straight piece leaving a port. */
export const WIRE_GAP=3*MM,STUB=4*MM;
const REACH=30*MM;
/** Corners stand on whole millimetres of the page, or on its own steps where those are finer. */
function wholeOf(d:Drawing){
 const n=netOf(d.page),step=n.step/Math.max(1,Math.round(n.step/MM)),put=(v:number,o:number,to:(v:number)=>number)=>+(to(+((v-o)/step).toFixed(3))*step+o).toFixed(3);
 const near=(p:Point):Point=>({x:put(p.x,n.x,Math.round),y:put(p.y,n.y,Math.round)}),out=(r:Rect):Rect=>({left:put(r.left,n.x,Math.floor),right:put(r.right,n.x,Math.ceil),top:put(r.top,n.y,Math.floor),bottom:put(r.bottom,n.y,Math.ceil)});return {step,near,out};
}
const inside=(p:Point,r:Rect)=>p.x>r.left&&p.x<r.right&&p.y>r.top&&p.y<r.bottom;
const box=(d:Drawing,id:string,gap:number):Rect=>{const b=shapeBounds(d.shapes.find(s=>s.id===id)!);return {left:b.x-gap,right:b.x+b.width+gap,top:b.y-gap,bottom:b.y+b.height+gap}};
/** Close to a part that stands right beside an end the wire keeps as far away as it can. */
const NEAR=[WIRE_GAP,2*MM,MM];
/** Parts a wire has to go around. Text, and frames drawn around either end, do not block it. */
function obstacles(d:Drawing,ends:readonly Point[],own:readonly string[]):Rect[]{
 return d.shapes.filter(s=>!s.hidden&&!own.includes(s.id)&&s.kind!=="annotation").flatMap(s=>{const gap=NEAR.find(g=>{const r=box(d,s.id,g);return !ends.some(p=>inside(p,r))});return gap===undefined?[]:[box(d,s.id,gap)]});
}
/** A straight line may pass a part at a millimetre. In front of a port that looks at it, it may come right up to it: there the two are joined. */
function straightClear(d:Drawing,w:Pick<Connector,"from"|"to">,a:Point,b:Point):boolean{
 return obstacles(d,[a,b],[w.from.shapeId,w.to.shapeId]).every(r=>segmentClear(a,b,[r]))||d.shapes.filter(s=>!s.hidden&&s.id!==w.from.shapeId&&s.id!==w.to.shapeId&&s.kind!=="annotation").every(s=>{
  const near=box(d,s.id,MM-.01);if([a,b].some(p=>inside(p,near))||segmentClear(a,b,[near]))return true;
  return s.kind!=="node"&&segmentClear(a,b,[box(d,s.id,-.01)])&&shapePorts(s).some(q=>{const e={shapeId:s.id,portId:q.id},p=portPosition(d,e),v=portDirection(d,e);return a.y===b.y?!v.x&&Math.abs(p.y-a.y)<=MM&&(p.x-a.x)*(p.x-b.x)<0:!v.y&&Math.abs(p.x-a.x)<=MM&&(p.y-a.y)*(p.y-b.y)<0});
 });
}
/** An antenna stands on its foot: a line may leave there downwards or to either side. The drain and the source of a
 * transistor also let a line go off to the side away from the gate, so what stands level with them needs no corner. */
export function ways(d:Drawing,e:Endpoint):Point[]{
 const v=portDirection(d,e),s=d.shapes.find(s=>s.id===e.shapeId)!;if(!s.ports&&spec(s.kind).group==="電晶體"&&e.portId!=="gate"&&shapePorts(s).some(p=>p.id==="gate")){const g=portDirection(d,{shapeId:s.id,portId:"gate"});if(g.x*v.x+g.y*v.y===0)return [v,{x:-g.x,y:-g.y}]}
 return !s.ports&&spec(s.kind).group==="天線"&&spec(s.kind).ports[0]!.y===1?[v,{x:v.y,y:v.x},{x:-v.y,y:-v.x}]:[v];
}
/** Right-angled route that leaves each port outwards; empty when a straight line already does. */
export function smartBends(d:Drawing,w:Pick<Connector,"id"|"from"|"to">):Point[]{
 let best:Point[]=[],least=Infinity;const others=neighbours(d,w),a=portPosition(d,w.from),b=portPosition(d,w.to);
 for(const u of ways(d,w.from))for(const v of ways(d,w.to)){const bends=route(d,w,u,v,others),c=price([a,...bends,b],others);if(c<least-1e-9){least=c;best=bends}}
 return best;
}
/** How long, how bent and how close to other lines a route is. */
function price(path:readonly Point[],others:readonly Segment[]):number{
 let sum=0;for(let i=1;i<path.length;i++){const s=path[i-1],t=path[i];sum+=Math.abs(s.x-t.x)+Math.abs(s.y-t.y)+(i>1?30:0)+overlap(s,t,others)*4+meets(s,t,i<path.length-1,others)*40}return sum;
}
function route(d:Drawing,w:Pick<Connector,"id"|"from"|"to">,u:Point,v:Point,others:readonly Segment[]):Point[]{
 const near=1e-6,a=portPosition(d,w.from),end=portPosition(d,w.to),b={x:Math.abs(end.x-a.x)<near?a.x:end.x,y:Math.abs(end.y-a.y)<near?a.y:end.y};
 // Facing each other on one line: nothing to bend.
 if(u.x===-v.x&&u.y===-v.y&&(u.x?Math.abs(a.y-b.y)<near&&(b.x-a.x)*u.x>0:Math.abs(a.x-b.x)<near&&(b.y-a.y)*u.y>0)&&straightClear(d,w,a,b))return [];
 // Two parts close together leave less room than two full stubs need.
 const facing=u.x===-v.x&&u.y===-v.y,deep=(e:Endpoint,at:Point,way:Point)=>{const r=box(d,e.shapeId,0),n=way.x?(way.x>0?r.right-at.x:at.x-r.left):way.y>0?r.bottom-at.y:at.y-r.top;return n>1?n:0},m=deep(w.from,a,u),n=deep(w.to,b,v),room=(u.x?(b.x-a.x)*u.x:(b.y-a.y)*u.y)-m-n,stub=facing&&room>0?Math.min(STUB,room/2):STUB;
 // A socket on the face of an instrument: the stub counts from the edge.
 const whole=wholeOf(d),tight=facing&&room>0&&room<2*whole.step,leave=(e:Point,way:Point,reach:number)=>{const o={x:e.x+way.x*reach,y:e.y+way.y*reach},g=whole.near(o);return tight?o:way.x?{x:g.x,y:e.y}:{x:e.x,y:g.y}};
 // Where another part stands right in front of a port the wire turns before it.
 const rest=d.shapes.filter(s=>!s.hidden&&s.id!==w.from.shapeId&&s.id!==w.to.shapeId&&s.kind!=="annotation"&&spec(s.kind).ports.length>0&&s.kind!=="node"),out=(e:Point,way:Point,deep:number)=>{
  const hits=(reach:number,gap:number)=>rest.some(s=>{const r=box(d,s.id,gap),o=leave(e,way,deep+reach);return inside(o,r)&&!inside(e,box(d,s.id,MM))});if(facing||!hits(stub,MM))return leave(e,way,deep+stub);
  for(const gap of [2*MM,MM])for(const reach of [3*MM,2*MM,MM])if(reach<stub&&!hits(reach,gap-.01))return leave(e,way,deep+reach);return leave(e,way,deep+stub)};
 const p=out(a,u,m),q=out(b,v,n),wide=(r:Rect)=>{const o=whole.out(r);return [a,b,p,q].some(e=>inside(e,o))?r:o};
 const own=[w.from.shapeId,w.to.shapeId].map(id=>box(d,id,0)).map(r=>({left:r.left-Math.min(WIRE_GAP,stub/2),right:r.right+Math.min(WIRE_GAP,stub/2),top:r.top-Math.min(WIRE_GAP,stub/2),bottom:r.bottom+Math.min(WIRE_GAP,stub/2)})).filter(r=>!inside(p,r)&&!inside(q,r)).map(wide);
 const around=obstacles(d,[a,b,p,q],[w.from.shapeId,w.to.shapeId]).map(wide),rects=[...around,...own];
 const mid=whole.near({x:(p.x+q.x)/2,y:(p.y+q.y)/2}),xs=new Set([p.x,q.x,mid.x]),ys=new Set([p.y,q.y,mid.y]);
 for(const r of rects){xs.add(r.left);xs.add(r.right);ys.add(r.top);ys.add(r.bottom)}
 for(const s of [-6,-3,3,6]){const o=whole.near({x:mid.x+s*MM,y:mid.y+s*MM});xs.add(o.x);ys.add(o.y)}
 let best:Point[]|undefined,least=Infinity;
 const consider=(raw:readonly Point[])=>{
  // The straight pieces at the ports lie beside their own part, so only other parts can block those.
  const full=[a,...raw,b].filter((o,i,l)=>!i||o.x!==l[i-1].x||o.y!==l[i-1].y);
  for(let i=1;i<full.length;i++){const m=full[i-1],n=full[i],stub=i===1||i===full.length-1;if(!segmentClear(m,n,stub?around:rects))return;if(i>1){const o=full[i-2];if((m.x-o.x)*(n.x-m.x)<0||(m.y-o.y)*(n.y-m.y)<0)return}}
  const path=simplifyRoute(full);
  const c=price(path,others);if(c<least-1e-9){least=c;best=path}
 };
 // One corner is best, also when the parts leave less than a full stub on either side of it.
 if(u.x*v.x+u.y*v.y===0){const c=u.x?{x:b.x,y:a.y}:{x:a.x,y:b.y},far=(e:Point,way:Point)=>(c.x-e.x)*way.x+(c.y-e.y)*way.y;if(far(a,u)>=m+MM-.01&&far(b,v)>=n+MM-.01)consider([c])}
 for(const x of xs)consider([p,{x,y:p.y},{x,y:q.y},q]);
 for(const y of ys)consider([p,{x:p.x,y},{x:q.x,y},q]);
 if(!best)for(const x of xs)for(const y of ys){consider([p,{x,y:p.y},{x,y},{x:q.x,y},q]);consider([p,{x:p.x,y},{x,y},{x,y:q.y},q])}
 if(!best)try{consider(gridRoute(p,q,rects,xs,ys,30))}catch{/* No clear way: the plain elbow below still shows the connection. */}
 if(!best)return u.x?[p,{x:p.x,y:q.y},q]:[p,{x:q.x,y:p.y},q];
 return best.slice(1,-1);
}
type Segment=readonly [Point,Point];
const same=(a:Endpoint,b:Endpoint)=>a.shapeId===b.shapeId&&a.portId===b.portId;
/** Segments of the other visible wires, except those that belong to the same junction. */
function neighbours(d:Drawing,w:Pick<Connector,"id"|"from"|"to">):Segment[]{
 const out:Segment[]=[],seen=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
 for(const o of d.connectors){if(o.id===w.id||!seen.has(o.from.shapeId)||!seen.has(o.to.shapeId)||[o.from,o.to].some(e=>same(e,w.from)||same(e,w.to)))continue;const p=wirePoints(d,o);for(let i=1;i<p.length;i++)out.push([p[i-1],p[i]])}
 // A port that is still free wants its own way out: a corner right there would look like a connection.
 const a=portPosition(d,w.from),b=portPosition(d,w.to),l=Math.min(a.x,b.x)-REACH,r=Math.max(a.x,b.x)+REACH,t=Math.min(a.y,b.y)-REACH,m=Math.max(a.y,b.y)+REACH;
 for(const s of d.shapes){if(s.hidden||s.bare||s.id===w.from.shapeId||s.id===w.to.shapeId||s.x>r||s.x+s.width<l||s.y>m||s.y+s.height<t)continue;for(const q of shapePorts(s)){const e={shapeId:s.id,portId:q.id};if(d.connectors.some(c=>same(c.from,e)||same(c.to,e)))continue;const p=portPosition(d,e),v=portDirection(d,e);out.push([p,{x:p.x+v.x*STUB,y:p.y+v.y*STUB}])}}
 return out;
}
/** Corners that lie on another line, or another line's corner on this one: they look joined and are not. */
function meets(a:Point,b:Point,corner:boolean,others:readonly Segment[]):number{
 const on=(p:Point,s:Point,t:Point)=>p.x>=Math.min(s.x,t.x)-1&&p.x<=Math.max(s.x,t.x)+1&&p.y>=Math.min(s.y,t.y)-1&&p.y<=Math.max(s.y,t.y)+1;let n=0;
 for(const [c,e] of others){if(corner&&on(b,c,e))n++;if(on(c,a,b)||on(e,a,b))n++}return n;
}
function overlap(a:Point,b:Point,others:readonly Segment[]):number{
 let sum=0;for(const [c,e] of others){
  if(a.y===b.y&&c.y===e.y&&Math.abs(a.y-c.y)<1.9*MM)sum+=Math.max(0,Math.min(Math.max(a.x,b.x),Math.max(c.x,e.x))-Math.max(Math.min(a.x,b.x),Math.min(c.x,e.x)));
  else if(a.x===b.x&&c.x===e.x&&Math.abs(a.x-c.x)<1.9*MM)sum+=Math.max(0,Math.min(Math.max(a.y,b.y),Math.max(c.y,e.y))-Math.max(Math.min(a.y,b.y),Math.min(c.y,e.y)));
 }return sum;
}
const auto=(w:Connector)=>w.autoRouteClearance!==undefined;
/** Parts whose ports were moved a little, onto whole millimetres: in an older drawing the wires that end there are laid again, or they would run askew. */
const SHIFTED:ReadonlySet<string>=new Set(["opamp","comparator","diffpair","cascode","dff","airbridge"]);
export function squareWires(d:Drawing):Drawing{
 const ids=new Set(d.shapes.filter(s=>SHIFTED.has(s.kind)&&!s.ports).map(s=>s.id));if(!ids.size)return d;let next=d;
 for(const w of d.connectors){if(w.path||w.cable||!ids.has(w.from.shapeId)&&!ids.has(w.to.shapeId))continue;const p=wirePoints(d,w);if(p.every((q,i)=>!i||Math.abs(q.x-p[i-1].x)<1e-6||Math.abs(q.y-p[i-1].y)<1e-6))continue;const laid=layWire(next,w);next={...next,connectors:next.connectors.map(c=>c.id===w.id?laid:c)}}
 return next;
}
/** The wire laid anew by the program, of its own kind or of the given one. */
export function layWire(d:Drawing,w:Connector,path:WirePath|""=w.path??""):Connector{
 const {bends:_b,path:_p,autoRouteClearance:_c,autoRouteAvoidWires:_a,...rest}=w;return path?{...rest,path}:{...rest,autoRouteClearance:WIRE_GAP,bends:smartBends(d,rest)};
}
/** Route again the automatic wires that a change affects: their own parts moved, or something now stands in the way.
 * Every other wire stays exactly where it was. Never fails: a wire without a clear way keeps a plain elbow. */
export function refreshSmart(before:Drawing|undefined,d:Drawing,only?:ReadonlySet<string>):Drawing{
 const old=new Map(before?.shapes.map(s=>[s.id,s])),oldWires=new Map(before?.connectors.map(w=>[w.id,w]));
 const moved=new Set(d.shapes.filter(s=>{const o=old.get(s.id);return !o||o!==s&&(["x","y","width","height","rotation","flipX","flipY","ports","kind","hidden"] as const).some(k=>o[k]!==s[k])}).map(s=>s.id));
 const seen=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));let next=d;
 for(const w of d.connectors){
  if(!seen.has(w.from.shapeId)||!seen.has(w.to.shapeId))continue;
  if(w.path==="straight")continue;
  if(!auto(w)){
   const was=oldWires.get(w.id);if(!before||!was||w.bends===undefined||was.bends!==w.bends||!moved.has(w.from.shapeId)&&!moved.has(w.to.shapeId))continue;
   const kept=followEnds(before,was,next,w);if(kept!==w)next={...next,connectors:next.connectors.map(c=>c.id===w.id?kept:c)};continue;
  }
  const o=oldWires.get(w.id),touched=!o||w.bends===undefined||moved.has(w.from.shapeId)||moved.has(w.to.shapeId)||!same(o.from,w.from)||!same(o.to,w.to);
  if(!touched){
   if(only)continue;
   if(!moved.size)continue;
   const path=wirePoints(d,w),rects=[...moved].filter(id=>seen.has(id)).map(id=>box(d,id,0)).filter(r=>!inside(path[0],r)&&!inside(path[path.length-1],r));
   if(path.every((p,i)=>!i||segmentClear(path[i-1],p,rects)))continue;
  }
  const bends=smartBends(next,w);
  if(JSON.stringify(bends)!==JSON.stringify(w.bends))next={...next,connectors:next.connectors.map(c=>c.id===w.id?{...c,bends}:c)};
 }
 return next;
}

/** A route laid by hand keeps its shape while its parts move: the pieces next to the ports stay straight. */
function followEnds(before:Drawing,was:Connector,d:Drawing,w:Connector):Connector{
 const old=wirePoints(before,was),a=portPosition(d,w.from),b=portPosition(d,w.to),da={x:a.x-old[0].x,y:a.y-old[0].y},end=old[old.length-1],db={x:b.x-end.x,y:b.y-end.y};
 if(!da.x&&!da.y&&!db.x&&!db.y)return w;const bends=w.bends!.map(p=>({...p}));
 if(da.x===db.x&&da.y===db.y)return {...w,bends:bends.map(p=>({x:p.x+da.x,y:p.y+da.y}))};
 if(w.path)return {...w,bends:[{x:bends[0].x+da.x,y:bends[0].y+da.y},{x:bends[1].x+db.x,y:bends[1].y+db.y}]};
 if(!bends.length)return a.x===b.x||a.y===b.y?w:{...w,autoRouteClearance:WIRE_GAP,bends:smartBends(d,w)};
 const first=bends[0],last=bends[bends.length-1],start={...w.bends![0]},stop={...w.bends![bends.length-1]};
 if(start.y===old[0].y)first.y=a.y;else if(start.x===old[0].x)first.x=a.x;
 if(stop.y===end.y)last.y=b.y;else if(stop.x===end.x)last.x=b.x;
 // One bend serving both ends, or a middle piece that would become slanted: find a new way instead.
 const path=[a,...bends,b],was2=old.every((p,i)=>!i||p.x===old[i-1].x||p.y===old[i-1].y);
 if(was2&&path.some((p,i)=>i>0&&p.x!==path[i-1].x&&p.y!==path[i-1].y))return {...w,autoRouteClearance:WIRE_GAP,bends:smartBends(d,w)};
 return {...w,bends};
}
/** Move one straight piece of a wire sideways. The ends stay on their ports; the wire is laid by hand from then on. */
export function moveWirePiece(d:Drawing,id:string,segment:number,by:Point):Drawing{
 const w=d.connectors.find(w=>w.id===id);if(!w||w.path)throw Error("Unknown wire");const p=wirePieces(d,w).map(q=>({...q}));if(segment<1||segment>=p.length)throw Error("Unknown wire piece");
 const level=p[segment].y===p[segment-1].y,shift=level?{x:0,y:by.y}:{x:by.x,y:0};
 if(segment===1)p.splice(1,0,{...p[0]});const k=segment===1?2:segment;if(k===p.length-1)p.splice(p.length-1,0,{...p[p.length-1]});
 for(const i of [k-1,k])p[i]={x:p[i].x+shift.x,y:p[i].y+shift.y};
 const bends=simplifyRoute(p).slice(1,-1);
 return {...d,connectors:d.connectors.map(c=>{if(c.id!==id)return c;const n={...c,bends};delete n.autoRouteClearance;delete n.autoRouteAvoidWires;return n})};
}
/** Corner points of a wire without the ones that lie on a straight line. */
export const wirePieces=(d:Drawing,w:Connector):Point[]=>simplifyRoute(wirePoints(d,w));
/** Every corner on whole steps again: the program's own routes are laid anew, routes laid by hand keep their shape. */
export function straightenWires(d:Drawing):Drawing{
 const {near}=wholeOf(d),seen=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));let next=d;
 for(const w of d.connectors){
  if(w.path||!w.bends?.length||!seen.has(w.from.shapeId)||!seen.has(w.to.shapeId))continue;
  const a=portPosition(d,w.from),b=portPosition(d,w.to),keep=(k:"x"|"y",v:number)=>v===a[k]||v===b[k],n=auto(w)?layWire(next,w):{...w,bends:w.bends.map(p=>{const g=near(p);return {x:keep("x",p.x)?p.x:g.x,y:keep("y",p.y)?p.y:g.y}})};
  next={...next,connectors:next.connectors.map(c=>c.id===w.id?n:c)};
 }
 return next;
}
