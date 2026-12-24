import {wireConflicts,locateWireConflicts} from "./arrange";
import {type Drawing,type Connector,portPosition,shapeBounds,setWireBends,validateBends,wirePoints,wireCornerEnvelopes} from "./drawing";
type Point={x:number;y:number};
type Rect={left:number;right:number;top:number;bottom:number};
export function segmentClear(a:Point,b:Point,rects:Rect[]):boolean{
 if(a.x!==b.x&&a.y!==b.y)return false;
 return !rects.some(r=>a.x===b.x?
  a.x>r.left&&a.x<r.right&&Math.max(a.y,b.y)>r.top&&Math.min(a.y,b.y)<r.bottom:
  a.y>r.top&&a.y<r.bottom&&Math.max(a.x,b.x)>r.left&&Math.min(a.x,b.x)<r.right);
}
export function simplifyRoute(points:Point[]):Point[]{
 const out:Point[]=[];
 for(const p of points){
  const q=out[out.length-1],prev=out[out.length-2];
  if(q&&p.x===q.x&&p.y===q.y)continue;
  if(prev&&q&&((prev.x===q.x&&q.x===p.x&&(q.y-prev.y)*(p.y-q.y)>=0)||(prev.y===q.y&&q.y===p.y&&(q.x-prev.x)*(p.x-q.x)>=0)))out.pop();
  out.push(p);
 }
 return out;
}
/** Bounded visibility grid fallback. Direction is part of the state so
 * the shortest path includes a bend penalty. Adjacent grid edges suffice
 * because all obstacles are axis-aligned expanded rectangles. */
export function gridRoute(a:Point,b:Point,rects:Rect[],xs:Set<number>,ys:Set<number>,penalty:number):Point[]{
 if(rects.length>128)throw Error("Complex route exceeds 128-obstacle search budget; add manual waypoints");
 const x=[...xs].sort((a,b)=>a-b),y=[...ys].sort((a,b)=>a-b),nx=x.length,ny=y.length;
 if(nx*ny>70000)throw Error("Complex route exceeds visibility-grid budget; add manual waypoints");
 const point=(n:number):Point=>({x:x[n%nx],y:y[Math.floor(n/nx)]});
 const node=(p:Point)=>y.indexOf(p.y)*nx+x.indexOf(p.x);
 const start=node(a)*3,target=node(b);
 const dist=new Float64Array(nx*ny*3).fill(Infinity),prev=new Int32Array(dist.length).fill(-1);
 // Manhattan distance is a consistent lower bound even with the
 // nonnegative direction-change cost. Cache each undirected grid edge.
 const edgeCache=new Uint8Array(nx*ny*2);
 const heuristic=(p:Point)=>Math.abs(p.x-b.x)+Math.abs(p.y-b.y);
 type Entry={state:number;cost:number;score:number};
 const less=(a:Entry,b:Entry)=>a.score<b.score||(a.score===b.score&&(a.cost>b.cost||(a.cost===b.cost&&a.state<b.state)));
 const heap:Entry[]=[];
 const push=(e:Entry)=>{let i=heap.length;heap.push(e);while(i){const p=(i-1)>>1;if(!less(e,heap[p]))break;heap[i]=heap[p];i=p;}heap[i]=e;};
 const pop=()=>{const top=heap[0],last=heap.pop()!;if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&less(heap[j+1],heap[j]))j++;if(!less(heap[j],last))break;heap[i]=heap[j];i=j;}heap[i]=last;}return top;};
 dist[start]=0;push({state:start,cost:0,score:heuristic(a)});
 let end=-1,expanded=0;
 while(heap.length){
  const cur=pop();if(cur.cost!==dist[cur.state])continue;
  if(++expanded>nx*ny*6)throw Error("Complex route exceeds search budget; add manual waypoints");
  const n=Math.floor(cur.state/3),dir=cur.state%3;
  if(n===target){end=cur.state;break;}
  const col=n%nx,row=Math.floor(n/nx),p=point(n);
  const adjacent:[number,number][]=[];
  if(col>0)adjacent.push([n-1,1]);if(col+1<nx)adjacent.push([n+1,1]);
  if(row>0)adjacent.push([n-nx,2]);if(row+1<ny)adjacent.push([n+nx,2]);
  for(const [next,nd] of adjacent){
   const q=point(next),edge=2*Math.min(n,next)+(nd===1?0:1);
   if(!edgeCache[edge])edgeCache[edge]=segmentClear(p,q,rects)?1:2;
   if(edgeCache[edge]===2)continue;
   const state=next*3+nd,cost=cur.cost+Math.abs(p.x-q.x)+Math.abs(p.y-q.y)+(dir&&dir!==nd?penalty:0);
   if(cost<dist[state]){dist[state]=cost;prev[state]=cur.state;push({state,cost,score:cost+heuristic(q)});}
  }
 }
 if(end<0)throw Error("No clear orthogonal route; add manual waypoints");
 const path:Point[]=[];for(let s=end;s>=0;s=prev[s])path.push(point(Math.floor(s/3)));
 const result=simplifyRoute(path.reverse());
 if(result.length>66||result.some((p,i)=>i>0&&!segmentClear(result[i-1],p,rects)))throw Error("Route exceeds waypoint limit");
 return result;
}

/** Explicit bounded orthogonal routing: fast two-bend path, then grid fallback. Non-endpoint
 * visible shapes use expanded bounds. Cardinally oriented endpoint bodies
 * also block traversal through their interior, but allow port boundary contact. No path is silently accepted on failure. */
export function obstacleAvoidingBends(d:Drawing,w:Connector,clearance=12,avoidWires=false,sharpOutput=w.autoRouteClearance!==undefined,terminalGuards:readonly {point:Point;gap:number}[]=[],batchClearances:ReadonlyMap<string,number>=new Map()):Point[]{
 if(!Number.isFinite(clearance)||clearance<0||clearance>1000)throw Error("Invalid routing clearance");
 const a=portPosition(d,w.from),b=portPosition(d,w.to);
 const rects=d.shapes.filter(s=>!s.hidden&&s.id!==w.from.shapeId&&s.id!==w.to.shapeId).map(s=>{
  const q=shapeBounds(s);
  return {left:q.x-clearance,right:q.x+q.width+clearance,top:q.y-clearance,bottom:q.y+q.height+clearance};
 });
 for(const {point:p,gap} of terminalGuards)rects.push({left:p.x-gap,right:p.x+gap,top:p.y-gap,bottom:p.y+gap});
 // Optional wire clearance. Shared terminal wires are exempt
 // (intentional junctions); diagonal/manual segments use conservative
 // bounding rectangles. Transparent and hidden connectors are excluded.
 if(avoidWires){
  const visible=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
  const endpoint=(e:Connector['from'])=>JSON.stringify([e.shapeId,e.portId]),terminals=new Set([endpoint(w.from),endpoint(w.to)]);
  for(const other of d.connectors){
   if(other.id===w.id||(other.style?.opacity??1)===0||!visible.has(other.from.shapeId)||!visible.has(other.to.shapeId)||[other.from,other.to].some(e=>terminals.has(endpoint(e))))continue;
   const points=wirePoints(d,other),gap=Math.max(1,clearance,other.autoRouteAvoidWires?other.autoRouteClearance??0:0,batchClearances.get(other.id)??0)+(other.style?.strokeWidth??2)/2+(w.style?.strokeWidth??2)/2+(sharpOutput?0:w.style?.cornerRadius??0);
   for(let i=1;i<points.length;i++){
    const p=points[i-1],q=points[i];if(p.x===q.x&&p.y===q.y)continue;
    rects.push({left:Math.min(p.x,q.x)-gap,right:Math.max(p.x,q.x)+gap,top:Math.min(p.y,q.y)-gap,bottom:Math.max(p.y,q.y)+gap});
    if(rects.length>128)throw Error('Wire clearance exceeds 128 obstacle segment budget');
   }
   // A quadratic corner can leave the two segment rectangles. Protect
   // its convex control hull as well as the original centerline.
   for(const box of wireCornerEnvelopes(d,other)){
    rects.push({left:box.left-gap,right:box.right+gap,top:box.top-gap,bottom:box.bottom+gap});
    if(rects.length>128)throw Error('Wire clearance exceeds 128 obstacle segment budget');
   }
  }
 }
 // A route may be tangent to the expanded obstacle, never cross its interior.
 if(rects.some(r=>[a,b].some(p=>p.x>r.left&&p.x<r.right&&p.y>r.top&&p.y<r.bottom)))throw Error("Port is inside an obstacle clearance area");
 // Protect the bodies of orthogonally rotated endpoint symbols as well.
 // Snap tiny trigonometric round-off at their transformed perimeter ports.
 // Arbitrary-angle bounding boxes are conservative and would incorrectly
 // trap a real port, so their previous behavior is preserved.
 for(const shape of d.shapes.filter(s=>!s.hidden&&(s.id===w.from.shapeId||s.id===w.to.shapeId))){
  if(Math.abs((shape.rotation??0)/90-Math.round((shape.rotation??0)/90))>1e-10)continue;
  const q=shapeBounds(shape),r={left:q.x,right:q.x+q.width,top:q.y,bottom:q.y+q.height};
  for(const p of [w.from.shapeId===shape.id?a:null,w.to.shapeId===shape.id?b:null]){
   if(!p)continue;
   const eps=1e-8*Math.max(1,q.width,q.height);
   if(Math.abs(p.x-r.left)<=eps)r.left=p.x;
   if(Math.abs(p.x-r.right)<=eps)r.right=p.x;
   if(Math.abs(p.y-r.top)<=eps)r.top=p.y;
   if(Math.abs(p.y-r.bottom)<=eps)r.bottom=p.y;
  }
  rects.push(r);
 }
 if(rects.some(r=>[a,b].some(p=>p.x>r.left&&p.x<r.right&&p.y>r.top&&p.y<r.bottom)))throw Error("Port is inside an endpoint body");
 const xs=new Set([a.x,b.x,(a.x+b.x)/2]),ys=new Set([a.y,b.y,(a.y+b.y)/2]);
 for(const r of rects){xs.add(r.left);xs.add(r.right);ys.add(r.top);ys.add(r.bottom);}
 let best:Point[]|undefined,cost=Infinity;
 function consider(raw:Point[]){
  const p=simplifyRoute(raw);
  if(p.length<2||p.some((q,i)=>i>0&&!segmentClear(p[i-1],q,rects)))return;
  const length=p.slice(1).reduce((sum,q,i)=>sum+Math.abs(q.x-p[i].x)+Math.abs(q.y-p[i].y),0);
  const score=length+Math.max(1,clearance)*(p.length-2);
  if(score<cost){best=p;cost=score;}
 }
 for(const x of xs)consider([a,{x,y:a.y},{x,y:b.y},b]);
 for(const y of ys)consider([a,{x:a.x,y},{x:b.x,y},b]);
 if(!best)best=gridRoute(a,b,rects,xs,ys,Math.max(1,clearance));
 return best.slice(1,-1);
}
export function routeAroundObstacles(d:Drawing,id:string,clearance=12):Drawing{
 const wire=d.connectors.find(w=>w.id===id);
 if(!wire)throw Error("Unknown wire");
 return setWireBends(d,id,obstacleAvoidingBends(d,wire,clearance));
}

/** Explicit dynamic routing intent; ordinary/manual bends remain untouched. */
export function enableDynamicRoute(d:Drawing,id:string,clearance=12):Drawing{
 const routed=routeAroundObstacles(d,id,clearance);
 return {...routed,connectors:routed.connectors.map(w=>w.id===id?{...w,autoRouteClearance:clearance}:w)};
}
type RouteIntent={id:string;clearance:number;dynamic:boolean;avoidWires:boolean};
function applyRouteIntent(d:Drawing,w:Connector,bends:Point[],intent:RouteIntent):Drawing{
 const next:Connector={...w,bends};
 delete next.autoRouteClearance;delete next.autoRouteAvoidWires;
 if(intent.dynamic){next.autoRouteClearance=intent.clearance;if(intent.avoidWires)next.autoRouteAvoidWires=true;}
 if(JSON.stringify(next)===JSON.stringify(w))return d;
 return {...d,connectors:d.connectors.map(c=>c.id===w.id?next:c)};
}
/** Pending routes are deliberately not obstacles: stale geometry after
 * simultaneous edits may cross a port even when new joint routes exist.
 * Every later route sees accepted earlier geometry and the larger dynamic
 * clearance. Try deterministic bounded alternative orderings on failure; never emit
 * a partially planned document or claim a globally optimal solution. */
function stageWireAvoidance(d:Drawing,intents:readonly RouteIntent[]):Drawing{
 if(!intents.length)return d;
 const attempt=(order:readonly RouteIntent[])=>{
  let staged=d;const pending=new Set(order.map(v=>v.id)),batchClearances=new Map<string,number>();
  for(const intent of order){
   const w=staged.connectors.find(c=>c.id===intent.id)!;
   pending.delete(w.id);
   const obstacles={...staged,connectors:staged.connectors.filter(c=>!pending.has(c.id))};
   // A pending wire may request a larger clearance than the current wire.
   // Reserve its terminal neighborhoods before committing an earlier path.
   // This avoids trapping a later terminal even when the earlier path
   // clears the terminal's component body.
   const terminalGuards=order.filter(v=>pending.has(v.id)).flatMap(v=>{
    const other=staged.connectors.find(c=>c.id===v.id)!;
    const visible=new Set(staged.shapes.filter(s=>!s.hidden).map(s=>s.id));
    if((other.style?.opacity??1)===0||!visible.has(other.from.shapeId)||!visible.has(other.to.shapeId))return [];
    const key=(e:Connector['from'])=>JSON.stringify([e.shapeId,e.portId]);
    if([other.from,other.to].some(e=>[w.from,w.to].some(t=>key(t)===key(e))))return [];
    const gap=Math.max(1,intent.clearance,v.clearance)+(other.style?.strokeWidth??2)/2+(w.style?.strokeWidth??2)/2+(intent.dynamic?0:w.style?.cornerRadius??0)+(v.dynamic?0:other.style?.cornerRadius??0);
    return [other.from,other.to].map(e=>({point:portPosition(staged,e),gap}));
   });
   const bends=validateBends(obstacleAvoidingBends(obstacles,w,intent.clearance,true,intent.dynamic,terminalGuards,batchClearances));
   staged=applyRouteIntent(staged,w,bends,intent);
   batchClearances.set(w.id,intent.clearance);
  }return staged;
 };
 // Preserve document, reverse and clearance-priority order semantics.
 // Only if these fail, explore other orderings. Never reorder the document
 // itself and never commit a partially built route set. For <=4 wires the
 // permutation cap covers every ordering; larger groups have a fixed budget.
 const seen=new Set<string>();let first:unknown,attempts=0;
 const tryOrder=(order:readonly RouteIntent[]):Drawing|undefined=>{
  const key=JSON.stringify(order.map(v=>v.id));if(seen.has(key)||attempts>=24)return;
  seen.add(key);attempts++;
  try{return attempt(order);}catch(e){if(first===undefined)first=e;return;}
 };
 const priority=[...intents].sort((a,b)=>b.clearance-a.clearance);
 for(const order of [intents,[...intents].reverse(),priority]){const q=tryOrder(order);if(q)return q;}
 if(intents.length<=4){
  const visit=(prefix:RouteIntent[],remaining:RouteIntent[]):Drawing|undefined=>{
   if(!remaining.length)return tryOrder(prefix);
   for(let i=0;i<remaining.length;i++){const q=visit([...prefix,remaining[i]],remaining.filter((_,j)=>j!==i));if(q)return q;}
  };
  const q=visit([],priority);if(q)return q;
 }else{
  // Bounded deterministic pivot candidates: highest-clearance order
  // with a different wire routed first, then document order rotations.
  for(let i=1;i<priority.length&&attempts<24;i++){const q=tryOrder([priority[i],...priority.filter((_,j)=>j!==i)]);if(q)return q;}
  for(let i=1;i<intents.length&&attempts<24;i++){const q=tryOrder([...intents.slice(i),...intents.slice(0,i)]);if(q)return q;}
 }
 throw first??Error('No joint route within ordering budget');
}
export function refreshDynamicRoutes(d:Drawing):Drawing{
 const visible=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
 const active=d.connectors.filter(w=>w.autoRouteClearance!==undefined&&visible.has(w.from.shapeId)&&visible.has(w.to.shapeId));
 let staged=d;
 for(const target of active.filter(w=>!w.autoRouteAvoidWires)){
  const w=staged.connectors.find(c=>c.id===target.id)!;
  const intent={id:w.id,clearance:w.autoRouteClearance!,dynamic:true,avoidWires:false};
  const bends=validateBends(obstacleAvoidingBends(staged,w,intent.clearance,false,true));staged=applyRouteIntent(staged,w,bends,intent);
 }
 return stageWireAvoidance(staged,active.filter(w=>w.autoRouteAvoidWires).map(w=>({id:w.id,clearance:w.autoRouteClearance!,dynamic:true,avoidWires:true})));
}

/** Reroute a selected visible network atomically, preserving endpoint IDs and
 * line styles. Wires incident to hidden components are never modified.
 * By default avoids components; optional wire clearance treats visible, non-shared-terminal segments as obstacles. */
export function routeSelectedWires(d:Drawing,ids:readonly string[],scope:'internal'|'incident',clearance:number,dynamic=false,avoidWires=false){
 if(!['internal','incident'].includes(scope)||!Number.isFinite(clearance)||clearance<0||clearance>1000||!ids.length)throw Error('Invalid batch routing selection');
 const visible=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id)),selected=new Set(ids);
 if(ids.some(id=>!visible.has(id)))throw Error('Select visible objects only');
 const targets=d.connectors.filter(w=>visible.has(w.from.shapeId)&&visible.has(w.to.shapeId)&&(scope==='internal'?selected.has(w.from.shapeId)&&selected.has(w.to.shapeId):selected.has(w.from.shapeId)||selected.has(w.to.shapeId)));
 if(!targets.length||targets.length>128)throw Error('Select 1–128 connected wires');
 const intents=targets.map(w=>({id:w.id,clearance,dynamic,avoidWires}));
 if(avoidWires)return {drawing:stageWireAvoidance(d,intents),count:targets.length};
 let staged=d;
 for(const intent of intents){const w=staged.connectors.find(c=>c.id===intent.id)!;const bends=validateBends(obstacleAvoidingBends(staged,w,clearance,false,dynamic));staged=applyRouteIntent(staged,w,bends,intent);}
 return {drawing:staged,count:targets.length};
}


/** A local, immutable proposal. Do not replace manual waypoints, edit
 * locked terminals, or reroute neighbouring dynamic connections. */
function routeMetrics(d:Drawing,id:string){
 const points=wirePoints(d,d.connectors.find(w=>w.id===id)!);
 const length=points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-points[i].x,p.y-points[i].y),0);
 return {length,bends:simplifyRoute(points).length>2?simplifyRoute(points).length-2:0};
}
export function previewLocalRoute(d:Drawing,first:string,second:string,clearance:number,maxGrowth=Infinity,excluded:ReadonlySet<string>=new Set()){
 if(maxGrowth<0||Number.isNaN(maxGrowth))throw Error('最大增長比例須為非負數');
 if(!Number.isFinite(clearance)||clearance<1||clearance>1000)throw Error('間距須為 1 至 1000');
 const pair=(h:{a:string;b:string})=>h.a===first&&h.b===second||h.b===first&&h.a===second;
 if(!locateWireConflicts(d).some(pair))throw Error('請重新選擇交叉位置');
 const before=wireConflicts(d);
 let best:{drawing:Drawing;wireId:string;before:number;after:number}|undefined;
 for(const id of [first,second]){
  if(excluded.has(id))continue;
  const w=d.connectors.find(c=>c.id===id)!;
  if((w.bends?.length&&w.autoRouteClearance===undefined)||d.shapes.some(s=>(s.id===w.from.shapeId||s.id===w.to.shapeId)&&s.locked))continue;
  try{
   const drawing=stageWireAvoidance(d,[{id,clearance:Math.max(clearance,w.autoRouteClearance??0),dynamic:w.autoRouteClearance!==undefined,avoidWires:true}]);
   const oldLength=routeMetrics(d,id).length,newLength=routeMetrics(drawing,id).length;
   if(Number.isFinite(maxGrowth)&&newLength>oldLength*(1+maxGrowth/100)+1e-8)continue;
   const after=wireConflicts(drawing);
   if(after>=before||locateWireConflicts(drawing).some(pair))continue;
   if(best){
    const candidate=routeMetrics(drawing,id),previous=routeMetrics(best.drawing,best.wireId);
    const previousDelta=previous.length-routeMetrics(d,best.wireId).length;
    const delta=candidate.length-oldLength;
    const bendDelta=candidate.bends-routeMetrics(d,id).bends;
    const previousBendDelta=previous.bends-routeMetrics(d,best.wireId).bends;
    if(after>best.after||(after===best.after&&(delta>previousDelta+1e-8||(Math.abs(delta-previousDelta)<=1e-8&&(bendDelta>previousBendDelta||(bendDelta===previousBendDelta&&id>=best.wireId))))))continue;
   }
   best={drawing,wireId:id,before,after};
  }catch{continue;}
 }
 if(!best)throw Error('在目前間距、鎖定、手動折點和長度增長限制下沒有更好的單線路徑');
 return best;
}

/** Resolve the chosen pairs in order. Recompute each proposal against
 * the last accepted geometry. Failed attempts do not alter that geometry. */
function previewConflictOrder(base:Drawing,pairs:readonly {a:string;b:string}[],gap:number,maxGrowth=Infinity){
 if(!pairs.length||pairs.length>24||!Number.isFinite(gap)||gap<1||gap>1000)throw Error('請選 1 至 24 組連線，間距 1 至 1000');
 if(maxGrowth<0||Number.isNaN(maxGrowth))throw Error('最大增長比例須為非負數');
 const before=wireConflicts(base),updates=new Set<string>();
 let drawing=base;
 const steps=pairs.map(({a,b})=>{
  if(!locateWireConflicts(drawing).some(h=>h.a===a&&h.b===b||h.a===b&&h.b===a))return {a,b,reason:'已無衝突'};
  try{
   const plan=previewLocalRoute(drawing,a,b,gap,maxGrowth,updates);
   if(updates.has(plan.wireId))return {a,b,reason:'本次已改道'};
   drawing=plan.drawing;updates.add(plan.wireId);
   return {a,b,reason:'改道 '+plan.wireId};
  }catch(e){return {a,b,reason:e instanceof Error?e.message:String(e)};}
 });
 const metrics=[...updates].map(id=>{
  const before=routeMetrics(base,id),after=routeMetrics(drawing,id);
  return {id,before,after,growth:before.length===0?(after.length===0?0:Infinity):100*(after.length-before.length)/before.length};
 });
 return {drawing,steps,wires:[...updates],metrics,before,after:wireConflicts(drawing)};
}

/** Bounded deterministic search; always retain the original-order baseline. */
export function previewConflictBatch(base:Drawing,pairs:readonly {a:string;b:string}[],gap:number,maxGrowth=Infinity){
 let best=previewConflictOrder(base,pairs,gap,maxGrowth);
 const score=(plan:typeof best)=>[plan.after,plan.metrics.reduce((s,m)=>s+m.after.length-m.before.length,0),plan.metrics.reduce((s,m)=>s+m.after.bends-m.before.bends,0)];
 const canonical=[...pairs].map(({a,b})=>a<=b?{a,b}:{a:b,b:a}).sort((x,y)=>x.a<y.a?-1:x.a>y.a?1:x.b<y.b?-1:x.b>y.b?1:0);
 const signature=(plan:typeof best)=>JSON.stringify([...plan.wires].sort().map(id=>plan.drawing.connectors.find(w=>w.id===id)));
 const seen=new Set([JSON.stringify(pairs)]);
 const budget=Math.min(8,Math.max(2,Math.floor(48/pairs.length)));
 const consider=(order:typeof pairs)=>{
  const key=JSON.stringify(order);
  if(seen.has(key)||seen.size>=budget)return;
  seen.add(key);
  const candidate=previewConflictOrder(base,order,gap,maxGrowth);
  const a=score(candidate),b=score(best);
  if(a[0]<b[0]||(a[0]===b[0]&&(a[1]<b[1]-1e-8||(Math.abs(a[1]-b[1])<=1e-8&&(a[2]<b[2]||(a[2]===b[2]&&signature(candidate)<signature(best)))))))best=candidate;
 };
 consider(canonical);
 consider([...canonical].reverse());
 consider([...pairs].reverse());
 for(let i=1;i<pairs.length&&seen.size<budget;i++)consider([...pairs.slice(i),...pairs.slice(0,i)]);
 return best;
}
