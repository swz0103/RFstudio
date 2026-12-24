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







