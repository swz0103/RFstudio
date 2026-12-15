import {Drawing,Connector,portPosition,shapeBounds,setWireBends} from "./drawing";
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
  if(prev&&q&&((prev.x===q.x&&q.x===p.x)||(prev.y===q.y&&q.y===p.y)))out.pop();
  out.push(p);
 }
 return out;
}
/** Explicit bounded orthogonal routing: at most two bends. The endpoint
 * shapes and text labels are excluded; only visible non-endpoint shape
 * bounding boxes are obstacles. No path is silently accepted on failure. */
export function obstacleAvoidingBends(d:Drawing,w:Connector,clearance=12):Point[]{
 if(!Number.isFinite(clearance)||clearance<0||clearance>1000)throw Error("Invalid routing clearance");
 const a=portPosition(d,w.from),b=portPosition(d,w.to);
 const rects=d.shapes.filter(s=>!s.hidden&&s.id!==w.from.shapeId&&s.id!==w.to.shapeId).map(s=>{
  const q=shapeBounds(s);
  return {left:q.x-clearance,right:q.x+q.width+clearance,top:q.y-clearance,bottom:q.y+q.height+clearance};
 });
 // A route may be tangent to the expanded obstacle, never cross its interior.
 if(rects.some(r=>[a,b].some(p=>p.x>r.left&&p.x<r.right&&p.y>r.top&&p.y<r.bottom)))throw Error("Port is inside an obstacle clearance area");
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
 if(!best)throw Error("No clear two-bend route; add manual waypoints");
 return best.slice(1,-1);
}
export function routeAroundObstacles(d:Drawing,id:string,clearance=12):Drawing{
 const wire=d.connectors.find(w=>w.id===id);
 if(!wire)throw Error("Unknown wire");
 return setWireBends(d,id,obstacleAvoidingBends(d,wire,clearance));
}
