import {type Drawing,type Connector,portPosition,shapeBounds,setWireBends,validateBends,wirePoints,wireCornerEnvelopes} from "./drawing";
type Point={x:number;y:number};
type Rect={left:number;right:number;top:number;bottom:number};
function clear(a:Point,b:Point,rects:Rect[]):boolean{
 if(a.x!==b.x&&a.y!==b.y)return false;
 return !rects.some(r=>a.x===b.x?
  a.x>r.left&&a.x<r.right&&Math.max(a.y,b.y)>r.top&&Math.min(a.y,b.y)<r.bottom:
  a.y>r.top&&a.y<r.bottom&&Math.max(a.x,b.x)>r.left&&Math.min(a.x,b.x)<r.right);
}
function simplify(points:Point[]):Point[]{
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
function gridRoute(a:Point,b:Point,rects:Rect[],xs:Set<number>,ys:Set<number>,penalty:number):Point[]{
 if(rects.length>32)throw Error("Complex route exceeds 32-obstacle search budget; add manual waypoints");
 const x=[...xs].sort((a,b)=>a-b),y=[...ys].sort((a,b)=>a-b),nx=x.length,ny=y.length;
 const point=(n:number):Point=>({x:x[n%nx],y:y[Math.floor(n/nx)]});
 const node=(p:Point)=>y.indexOf(p.y)*nx+x.indexOf(p.x);
 const start=node(a)*3,target=node(b);
 const dist=new Float64Array(nx*ny*3).fill(Infinity),prev=new Int32Array(dist.length).fill(-1);
 type Entry={state:number;cost:number};
 const heap:Entry[]=[];
 const push=(e:Entry)=>{let i=heap.length;heap.push(e);while(i){const p=(i-1)>>1;if(heap[p].cost<=e.cost)break;heap[i]=heap[p];i=p;}heap[i]=e;};
 const pop=()=>{const top=heap[0],last=heap.pop()!;if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1].cost<heap[j].cost)j++;if(heap[j].cost>=last.cost)break;heap[i]=heap[j];i=j;}heap[i]=last;}return top;};
 dist[start]=0;push({state:start,cost:0});
 let end=-1;
 while(heap.length){
  const cur=pop();if(cur.cost!==dist[cur.state])continue;
  const n=Math.floor(cur.state/3),dir=cur.state%3;
  if(n===target){end=cur.state;break;}
  const col=n%nx,row=Math.floor(n/nx),p=point(n);
  const adjacent:[number,number][]=[];
  if(col>0)adjacent.push([n-1,1]);if(col+1<nx)adjacent.push([n+1,1]);
  if(row>0)adjacent.push([n-nx,2]);if(row+1<ny)adjacent.push([n+nx,2]);
  for(const [next,nd] of adjacent){
   const q=point(next);if(!clear(p,q,rects))continue;
   const state=next*3+nd,cost=cur.cost+Math.abs(p.x-q.x)+Math.abs(p.y-q.y)+(dir&&dir!==nd?penalty:0);
   if(cost<dist[state]){dist[state]=cost;prev[state]=cur.state;push({state,cost});}
  }
 }
 if(end<0)throw Error("No clear orthogonal route; add manual waypoints");
 const path:Point[]=[];for(let s=end;s>=0;s=prev[s])path.push(point(Math.floor(s/3)));
 const result=simplify(path.reverse());
 if(result.length>66||result.some((p,i)=>i>0&&!clear(result[i-1],p,rects)))throw Error("Route exceeds waypoint limit");
 return result;
}

/** Explicit bounded orthogonal routing: fast two-bend path, then grid fallback. Non-endpoint
 * visible shapes use expanded bounds. Cardinally oriented endpoint bodies
 * also block traversal through their interior, but allow port boundary contact. No path is silently accepted on failure. */
export function obstacleAvoidingBends(d:Drawing,w:Connector,clearance=12,avoidWires=false,sharpOutput=w.autoRouteClearance!==undefined):Point[]{
 if(!Number.isFinite(clearance)||clearance<0||clearance>1000)throw Error("Invalid routing clearance");
 const a=portPosition(d,w.from),b=portPosition(d,w.to);
 const rects=d.shapes.filter(s=>!s.hidden&&s.id!==w.from.shapeId&&s.id!==w.to.shapeId).map(s=>{
  const q=shapeBounds(s);
  return {left:q.x-clearance,right:q.x+q.width+clearance,top:q.y-clearance,bottom:q.y+q.height+clearance};
 });
 // Optional wire clearance. Shared terminal wires are exempt
 // (intentional junctions); diagonal/manual segments use conservative
 // bounding rectangles. Transparent and hidden connectors are excluded.
 if(avoidWires){
  const visible=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
  const endpoint=(e:Connector['from'])=>JSON.stringify([e.shapeId,e.portId]),terminals=new Set([endpoint(w.from),endpoint(w.to)]);
  for(const other of d.connectors){
   if(other.id===w.id||(other.style?.opacity??1)===0||!visible.has(other.from.shapeId)||!visible.has(other.to.shapeId)||[other.from,other.to].some(e=>terminals.has(endpoint(e))))continue;
   const points=wirePoints(d,other),gap=Math.max(1,clearance,other.autoRouteAvoidWires?other.autoRouteClearance??0:0)+(other.style?.strokeWidth??2)/2+(w.style?.strokeWidth??2)/2+(sharpOutput?0:w.style?.cornerRadius??0);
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
  const p=simplify(raw);
  if(p.length<2||p.some((q,i)=>i>0&&!clear(p[i-1],q,rects)))return;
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
export function refreshDynamicRoutes(d:Drawing):Drawing{
 const visible=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
 // First refresh component-only routes, then routes that avoid other wires.
 // Earlier routes see later old paths, later routes see all previously staged
 // paths. The larger clearance of two dynamic wires governs both directions.
 // On failure no staged document escapes.
 const active=d.connectors.filter(w=>w.autoRouteClearance!==undefined&&visible.has(w.from.shapeId)&&visible.has(w.to.shapeId));
 let staged=d;
 for(const target of [...active.filter(w=>!w.autoRouteAvoidWires),...active.filter(w=>w.autoRouteAvoidWires)]){
  const w=staged.connectors.find(c=>c.id===target.id)!;
  const bends=validateBends(obstacleAvoidingBends(staged,w,w.autoRouteClearance!,w.autoRouteAvoidWires===true,true));
  if(JSON.stringify(bends)!==JSON.stringify(w.bends))staged={...staged,connectors:staged.connectors.map(c=>c.id===w.id?{...c,bends}:c)};
 }
 return staged;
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
 // All route calculations/validation precede document creation.
 const changes=new Map<string,Point[]>();let staged=d;
 for(const target of targets){
  const w=staged.connectors.find(c=>c.id===target.id)!;
  const bends=validateBends(obstacleAvoidingBends(staged,w,clearance,avoidWires,dynamic));changes.set(w.id,bends);
  // Preserve atomicity: only internal staged copies are changed while each
  // later wire sees the earlier accepted routes. No partial result is returned.
  if(avoidWires)staged=setWireBends(staged,w.id,bends);
 }
 const connectors=d.connectors.map(w=>{const bends=changes.get(w.id);if(!bends)return w;const next={...w,bends};delete next.autoRouteClearance;delete next.autoRouteAvoidWires;if(dynamic){next.autoRouteClearance=clearance;if(avoidWires)next.autoRouteAvoidWires=true;}return next;});
 return {drawing:{...d,connectors},count:targets.length};
}

