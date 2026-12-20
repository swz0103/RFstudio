import {type Drawing,type Shape,shapeBounds,vectorNodes,measureVectorBounds,expandGroups,assertLockedUnchanged,validateBends,wirePoints} from "./drawing";
export type Alignment="left"|"center"|"right"|"top"|"middle"|"bottom";
type Unit={members:Shape[];x:number;y:number;width:number;height:number};

/** Treat each selected group as one rigid object, including transformed bounds. */
function selection(d:Drawing,ids:readonly string[],min:number,geometry=false):Unit[]{
 const requested=new Set(ids);
 if(d.shapes.filter(s=>requested.has(s.id)).length!==requested.size)throw Error("Invalid selection");
 const set=new Set(expandGroups(d,ids)),groups=new Map<string,Shape[]>();
 for(const s of d.shapes){
  if(!set.has(s.id))continue;
  const key=s.groupId===undefined?"shape:"+s.id:"group:"+s.groupId;
  const members=groups.get(key);
  if(members)members.push(s);else groups.set(key,[s]);
 }
 if(groups.size<min)throw Error("Select at least "+min+" independent objects or groups");
 return [...groups.values()].map(members=>{
  const bounds=members.map(s=>{if(geometry&&vectorNodes(s)){const b=measureVectorBounds(d,s.id);return {x:b.left,y:b.top,width:b.width,height:b.height};}return shapeBounds(s);});
  const x=Math.min(...bounds.map(b=>b.x)),y=Math.min(...bounds.map(b=>b.y));
  return {members,x,y,width:Math.max(...bounds.map(b=>b.x+b.width))-x,height:Math.max(...bounds.map(b=>b.y+b.height))-y};
 });
}
function translate(d:Drawing,units:Unit[],delta:(u:Unit)=>{x:number;y:number}):Drawing{
 const offsets=new Map<string,{x:number;y:number}>(),owners=new Map<string,Unit>();
 for(const u of units){const v=delta(u);for(const s of u.members){offsets.set(s.id,v);owners.set(s.id,u);}}
 const next={...d,shapes:d.shapes.map(s=>{
  const v=offsets.get(s.id);if(!v||v.x===0&&v.y===0)return s;
  const x=s.x+v.x,y=s.y+v.y;
  if(![x,y,x+s.width,y+s.height].every(Number.isFinite))throw Error("Invalid arranged geometry");
  return {...s,x,y};
 }),connectors:d.connectors.map(w=>{const a=owners.get(w.from.shapeId),b=owners.get(w.to.shapeId),v=offsets.get(w.from.shapeId);return !a||a!==b||!v||v.x===0&&v.y===0||w.bends===undefined?w:{...w,bends:validateBends(w.bends.map(p=>({x:p.x+v.x,y:p.y+v.y})))};})};
 assertLockedUnchanged(d,next);
 return next;
}
export function alignShapes(d:Drawing,ids:readonly string[],mode:Alignment,referenceId?:string,geometry=false):Drawing{
 const units=selection(d,ids,2,geometry);
 const reference=referenceId===undefined?undefined:units.find(u=>u.members.some(s=>s.id===referenceId));
 if(referenceId!==undefined&&!reference)throw Error("Reference object must be selected");
 const targets=reference?[reference]:units;
 const left=Math.min(...targets.map(x=>x.x)),right=Math.max(...targets.map(x=>x.x+x.width)),top=Math.min(...targets.map(x=>x.y)),bottom=Math.max(...targets.map(x=>x.y+x.height));
 return translate(d,units,u=>{
  switch(mode){
  case "left":return {x:left-u.x,y:0};
  case "center":return {x:(left+right-u.width)/2-u.x,y:0};
  case "right":return {x:right-u.x-u.width,y:0};
  case "top":return {x:0,y:top-u.y};
  case "middle":return {x:0,y:(top+bottom-u.height)/2-u.y};
  case "bottom":return {x:0,y:bottom-u.y-u.height};
  default:throw Error("Invalid alignment");
  }
 });
}
export function distributeShapes(d:Drawing,ids:readonly string[],axis:"horizontal"|"vertical",spacing?:number,geometry=false,mode:'edge'|'center'='edge',referenceId?:string):Drawing{
 if(axis!=="horizontal"&&axis!=="vertical")throw Error("Invalid distribution axis");
 const units=selection(d,ids,3,geometry),pos=axis==="horizontal"?"x":"y",size=axis==="horizontal"?"width":"height";
 if(mode!=='edge'&&mode!=='center')throw Error("Invalid distribution mode");
 const reference=referenceId===undefined?undefined:units.find(u=>u.members.some(s=>s.id===referenceId));if(referenceId!==undefined&&!reference)throw Error('Reference object must be selected');
 if(mode==='center'){
  const center=(u:Unit)=>u[pos]+u[size]/2;units.sort((a,b)=>center(a)-center(b));
  const first=center(units[0]),last=center(units[units.length-1]),pitch=spacing??(last-first)/(units.length-1);
  if(!Number.isFinite(pitch)||pitch<0)throw Error("Invalid center spacing");
  const start=reference?center(reference)-units.indexOf(reference)*pitch:first;const positions=new Map(units.map((u,i)=>[u,start+i*pitch]));return translate(d,units,u=>{const offset=u===reference?0:positions.get(u)!-center(u);return {x:axis==='horizontal'?offset:0,y:axis==='vertical'?offset:0};});
 }
 units.sort((a,b)=>a[pos]-b[pos]);
 const start=units[0][pos],end=Math.max(...units.map(x=>x[pos]+x[size]));
 if(spacing!==undefined&&(!Number.isFinite(spacing)||spacing<0))throw Error("Invalid spacing");
 const gap=spacing??(end-start-units.reduce((n,x)=>n+x[size],0))/(units.length-1);
 if(gap<0)throw Error("Insufficient space for non-overlapping distribution");
 const anchorIndex=reference?units.indexOf(reference):0;
 let cursor=reference?reference[pos]-units.slice(0,anchorIndex).reduce((sum,u)=>sum+u[size]+gap,0):start;
 const positions=new Map<Unit,number>();
 for(const u of units){positions.set(u,cursor);cursor+=u[size]+gap;}
 return translate(d,units,u=>({x:axis==="horizontal"&&u!==reference?positions.get(u)!-u.x:0,y:axis==="vertical"&&u!==reference?positions.get(u)!-u.y:0}));
}

/** Match each group's or individual object's width or height to a selected reference.
 * Uniform scaling maintains rotation, aspect ratio, relative ports and group geometry.
 * The chosen bounding-box center remains fixed; stroke and text styling are unchanged. */
export function matchShapeSize(d:Drawing,ids:readonly string[],referenceId:string,axis:'width'|'height',geometry=false):Drawing{
 if(axis!=='width'&&axis!=='height')throw Error('Invalid size dimension');const units=selection(d,ids,2,geometry),ref=units.find(u=>u.members.some(s=>s.id===referenceId));if(!ref)throw Error('Reference object must be selected');if(!Number.isFinite(ref[axis])||ref[axis]<=1e-9)throw Error('Reference size is zero');
 const transforms=new Map<string,{factor:number;x:number;y:number}>(),owners=new Map<string,Unit>();for(const unit of units){if(unit===ref)continue;if(unit[axis]<=1e-9)throw Error('Cannot scale zero geometry extent');const factor=ref[axis]/unit[axis];if(!Number.isFinite(factor)||factor<=0)throw Error('Invalid matching scale');for(const s of unit.members){transforms.set(s.id,{factor,x:unit.x+unit.width/2,y:unit.y+unit.height/2});owners.set(s.id,unit);}}
 const next={...d,shapes:d.shapes.map(s=>{const v=transforms.get(s.id);if(!v||v.factor===1)return s;const x=v.x+(s.x-v.x)*v.factor,y=v.y+(s.y-v.y)*v.factor,width=s.width*v.factor,height=s.height*v.factor;if(![x,y,width,height,x+width,y+height].every(Number.isFinite)||width<.01||height<.01)throw Error('Invalid matched geometry');return {...s,x,y,width,height};}),connectors:d.connectors.map(w=>{const a=owners.get(w.from.shapeId),b=owners.get(w.to.shapeId),v=transforms.get(w.from.shapeId);return !a||a!==b||!v||v.factor===1||w.bends===undefined?w:{...w,bends:validateBends(w.bends.map(p=>({x:v.x+(p.x-v.x)*v.factor,y:v.y+(p.y-v.y)*v.factor})))};})};assertLockedUnchanged(d,next);return next;
}

/** Place existing independent units in row-major selection order. A cell's
 * maximum column width and row height guarantee the requested clear gap;
 * smaller objects are centered without scaling. Groups move rigidly. */
export function arrangeGrid(d:Drawing,ids:readonly string[],columns:number,gapX:number,gapY:number,geometry=false):Drawing{
 const units=selection(d,ids,2,geometry);
 if(!Number.isSafeInteger(columns)||columns<1||columns>units.length||units.length>256||![gapX,gapY].every(g=>Number.isFinite(g)&&g>=0&&g<=100000))throw Error('Invalid grid columns or spacing (2–256 objects)');
 const rank=new Map(ids.map((id,i)=>[id,i]));
 const order=(u:Unit)=>Math.min(...u.members.map(s=>rank.get(s.id)??Infinity));
 units.sort((a,b)=>order(a)-order(b));
 const rows=Math.ceil(units.length/columns),widths=Array(columns).fill(0),heights=Array(rows).fill(0);
 units.forEach((u,i)=>{const c=i%columns,r=Math.floor(i/columns);widths[c]=Math.max(widths[c],u.width);heights[r]=Math.max(heights[r],u.height);});
 const left=Math.min(...units.map(u=>u.x)),top=Math.min(...units.map(u=>u.y));
 const prefix=(sizes:number[],start:number,gap:number)=>{let position=start;return sizes.map(size=>{const prior=position;position+=size+gap;return prior;});};
 const xs=prefix(widths,left,gapX),ys=prefix(heights,top,gapY),targets=new Map<Unit,{x:number;y:number}>();
 units.forEach((u,i)=>{const c=i%columns,r=Math.floor(i/columns);targets.set(u,{x:xs[c]+(widths[c]-u.width)/2-u.x,y:ys[r]+(heights[r]-u.height)/2-u.y});});
 return translate(d,units,u=>targets.get(u)!);
}


/** Longest path layering of selected groups. Keep vertical order within a stage. */
export function arrangeSignalFlow(d:Drawing,ids:readonly string[],gapX:number,gapY:number,geometry=false):Drawing{
 const units=selection(d,ids,2,geometry),owner=new Map<string,number>();
 if(units.length>256||![gapX,gapY].every(g=>Number.isFinite(g)&&g>=0&&g<=100000))throw Error('最多 256 個物件，間距須為 0–100000');
 units.forEach((u,i)=>u.members.forEach(s=>{
  if(s.hidden||s.locked)throw Error('選取範圍包含鎖定或隱藏物件');
  owner.set(s.id,i);
 }));
 const edges=units.map(()=>new Set<number>()),degree=units.map(()=>0),depth=units.map(()=>0);
 for(const w of d.connectors){
  const a=owner.get(w.from.shapeId),b=owner.get(w.to.shapeId);
  if(a===undefined||b===undefined||a===b||edges[a].has(b))continue;
  edges[a].add(b);degree[b]++;
 }
 if(!degree.some(Boolean))throw Error('請選取有方向連線的物件');
 const queue=units.map((_,i)=>i).filter(i=>!degree[i]);
 for(let k=0;k<queue.length;k++){
  const a=queue[k];
  for(const b of edges[a]){
   depth[b]=Math.max(depth[b],depth[a]+1);
   if(--degree[b]===0)queue.push(b);
  }
 }
 if(queue.length!==units.length)throw Error('連線形成迴路，請改選無迴路的區段');
 const targets=new Map<Unit,{x:number;y:number}>(),top=Math.min(...units.map(u=>u.y));
 let x=Math.min(...units.map(u=>u.x));
 for(let stage=0;stage<=Math.max(...depth);stage++){
  const column=units.filter((_,i)=>depth[i]===stage).sort((a,b)=>a.y-b.y||a.x-b.x);
  let y=top;
  for(const u of column){targets.set(u,{x:x-u.x,y:y-u.y});y+=u.height+gapY;}
  x+=Math.max(...column.map(u=>u.width))+gapX;
 }
 return translate(d,units,u=>targets.get(u)!);
}

type XY={x:number;y:number};
const orientation=(a:XY,b:XY,c:XY)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
/** Count pairs of visible route polylines with a proper crossing or a
 * positive-length collinear overlap. Shared endpoint touches don't count. */
type WireHit=XY & {a:string;b:string;kind:'cross'|'overlap'};
export function locateWireConflicts(d:Drawing){
 const hits:WireHit[]=[];wireConflicts(d,hits);return hits;
}
export function wireConflicts(d:Drawing,hits?:WireHit[]){
 const visible=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
 const wires=d.connectors.filter(w=>visible.has(w.from.shapeId)&&visible.has(w.to.shapeId));
 const paths=wires.map(w=>wirePoints(d,w));
 if(paths.reduce((n,p)=>n+p.length-1,0)>512)throw Error('最多分析 512 段可見線段');
 let count=0;
 for(let i=0;i<paths.length;i++)for(let j=0;j<i;j++){
  const p=paths[i],q=paths[j];
  pair:for(let k=1;k<p.length;k++)for(let l=1;l<q.length;l++){
   const a=p[k-1],b=p[k],c=q[l-1],e=q[l];
   const u=orientation(a,b,c),v=orientation(a,b,e);
   const axis=a.x===b.x?'y':'x';
   if((u*v<0&&orientation(c,e,a)*orientation(c,e,b)<0)||
      (u===0&&v===0&&(a.x!==b.x||a.y!==b.y)&&
       Math.max(Math.min(a[axis],b[axis]),Math.min(c[axis],e[axis]))<
       Math.min(Math.max(a[axis],b[axis]),Math.max(c[axis],e[axis])))){
    if(!hits){count++;break pair;}
    if(hits.length>=2048)throw Error('超過 2048 個位置，請先隱藏部分圖層');
    const common={a:wires[i].id,b:wires[j].id};
    if(u*v<0){
     const f=u/(u-v);
     hits.push({...common,kind:'cross',x:c.x+f*(e.x-c.x),y:c.y+f*(e.y-c.y)});
    }else{
     const start=Math.max(Math.min(a[axis],b[axis]),Math.min(c[axis],e[axis]));
     const end=Math.min(Math.max(a[axis],b[axis]),Math.max(c[axis],e[axis]));
     const f=((start+end)/2-a[axis])/(b[axis]-a[axis]);
     hits.push({...common,kind:'overlap',x:a.x+f*(b.x-a.x),y:a.y+f*(b.y-a.y)});
    }
   }
  }
 }
 return hits?new Set(hits.map(h=>JSON.stringify([h.a,h.b]))).size:count;
}

/** Swap neighbouring rigid units within the same vertical lane. Evaluate
 * the entire visible network after routing, so external wires also count. */
export function reduceWireConflicts(d:Drawing,ids:readonly string[],route:(v:Drawing)=>Drawing){
 const original=selection(d,ids,2);
 if(original.length>64||original.some(u=>u.members.some(s=>s.hidden||s.locked)))throw Error('請選取 2–64 個可移動的可見物件或群組');
 const before=wireConflicts(d);
 let after=before,attempts=0;
 while(after>0&&attempts<96){
  const units=selection(d,ids,2).sort((a,b)=>a.x-b.x||a.y-b.y);
  let improved=false;
  for(let k=1;k<units.length&&attempts<96;k++){
   const a=units[k-1],b=units[k];
   if(a.x!==b.x||a.y+a.height>b.y)continue;
   attempts++;
   const moved=translate(d,[a,b],u=>({x:0,y:u===a?b.y+b.height-a.height-a.y:a.y-b.y}));
   const changed=new Set([...a.members,...b.members].map(s=>s.id));
   const fixed=d.shapes.filter(s=>!s.hidden&&!changed.has(s.id)).map(shapeBounds);
   if(moved.shapes.filter(s=>changed.has(s.id)).map(shapeBounds).some(r=>fixed.some(s=>
    r.x<s.x+s.width&&s.x<r.x+r.width&&r.y<s.y+s.height&&s.y<r.y+r.height)))continue;
   let candidate:Drawing;
   try{candidate=route(moved);}catch{continue;}
   const score=wireConflicts(candidate);
   if(score<after){d=candidate;after=score;improved=true;break;}
  }
  if(!improved)break;
 }
 return {drawing:d,before,after,attempts};
}
