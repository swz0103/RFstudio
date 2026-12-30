import {type Drawing,type Endpoint,type Shape,portPosition,shapeBounds,shapePorts,vectorNodes,measureVectorBounds,expandGroups,topGroup,assertLockedUnchanged,validateBends,wirePoints} from "./drawing";
import {type Box,captionOf} from "./caption";
import {isLoose} from "./junction";
import {paperOf} from "./page-setup";
import {MM} from "./symbols";
import {WIRE_GAP,portDirection} from "./smart-route";
export type Alignment="left"|"center"|"right"|"top"|"middle"|"bottom";
export type Unit={members:Shape[];x:number;y:number;width:number;height:number};

/** Treat each selected group as one rigid object, including transformed bounds. */
function selection(d:Drawing,ids:readonly string[],min:number,geometry=false):Unit[]{
 const requested=new Set(ids);
 if(d.shapes.filter(s=>requested.has(s.id)).length!==requested.size)throw Error("Invalid selection");
 const set=new Set(expandGroups(d,ids)),groups=new Map<string,Shape[]>();
 for(const s of d.shapes){
  if(!set.has(s.id))continue;
  const key=s.groupId===undefined?"shape:"+s.id:"group:"+topGroup(s);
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
export function translate(d:Drawing,units:Unit[],delta:(u:Unit)=>{x:number;y:number}):Drawing{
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


const STEP=24;
/** Lay out connected parts from left to right in the order of the signal. Each stage is one column, set so that its
 * wires run as straight as they can; parts without a wire to the others stay. The wires between the parts are routed again. */
export function arrangeSignalFlow(d:Drawing,ids:readonly string[],gapX=10*MM,gapY=8*MM):Drawing{
 if(![gapX,gapY].every(g=>Number.isFinite(g)&&g>=0&&g<=100000))throw Error('間距須為 0–100000');
 const all=selection(d,ids,1),home=new Map(all.flatMap((u,i)=>u.members.map(s=>[s.id,i] as const)));
 // A wire drawn from an input back to an output still carries the signal forwards.
 const flow=d.connectors.flatMap(w=>{const back=/^in/.test(w.from.portId)&&/^out/.test(w.to.portId),[from,to]=back?[w.to,w.from]:[w.from,w.to],a=home.get(from.shapeId),b=home.get(to.shapeId);return a===undefined||b===undefined||a===b?[]:[{w,from,to,a,b}]});
 if(!flow.length)throw Error('先用線把元件接起來，再排整齊');
 const used=[...new Set(flow.flatMap(e=>[e.a,e.b]))].sort((a,b)=>a-b),units=used.map(i=>all[i]);
 if(units.length>256)throw Error('一次最多排 256 個元件');
 if(units.some(u=>u.members.some(s=>s.locked)))throw Error('有元件鎖定了；先解除鎖定');
 const depth=new Map(used.map(i=>[i,0])),waiting=new Map(used.map(i=>[i,new Set(flow.filter(e=>e.b===i).map(e=>e.a))])),queue=used.filter(i=>!waiting.get(i)!.size);let done=0;
 for(;done<queue.length;done++){const a=queue[done];for(const b of new Set(flow.filter(e=>e.a===a).map(e=>e.b))){depth.set(b,Math.max(depth.get(b)!,depth.get(a)!+1));waiting.get(b)!.delete(a);if(!waiting.get(b)!.size)queue.push(b)}}
 if(done!==used.length)throw Error('訊號繞成一圈，排不出先後；請改選沒有迴路的部分');
 const down=(e:Endpoint)=>portDirection(d,e).y,ins=(i:number)=>flow.filter(e=>e.b===i),outs=(i:number)=>flow.filter(e=>e.a===i);
 // What only feeds a port at the bottom or top of another part, such as an oscillator, sits there and not in a column.
 const side=used.flatMap(i=>{const o=outs(i);return !ins(i).length&&o.length===1&&down(o[0].to)&&down(o[0].from)!==down(o[0].to)&&ins(o[0].b).length>1?[{i,e:o[0]}]:[]}),aside=new Set(side.map(q=>q.i)),line=used.filter(i=>!aside.has(i));
 // Other beginnings stand right before the part they feed.
 for(const i of line)if(!ins(i).length)depth.set(i,Math.min(...outs(i).map(e=>depth.get(e.b)!))-1);
 const first=Math.min(...line.map(i=>depth.get(i)!)),last=Math.max(...line.map(i=>depth.get(i)!));
 const placed=new Map<number,{x:number;y:number}>(),height=(e:Endpoint)=>portPosition(d,e).y;let x=Math.min(...units.map(u=>u.x));
 for(let stage=first;stage<=last;stage++){
  const column=line.filter(i=>depth.get(i)===stage).sort((a,b)=>all[a].y-all[b].y||all[a].x-all[b].x),width=Math.max(...column.map(i=>all[i].width));if(!column.length)continue;
  let y=all[column[0]].y;for(const i of column){placed.set(i,{x:x+(width-all[i].width)/2-all[i].x,y:y-all[i].y});y+=all[i].height+gapY}
  const off=flow.filter(e=>depth.get(e.b)===stage&&!aside.has(e.a)).map(e=>height(e.from)+placed.get(e.a)!.y-height(e.to)-placed.get(e.b)!.y-down(e.to)*STEP);
  if(off.length){const shift=off.reduce((n,v)=>n+v,0)/off.length;for(const i of column)placed.get(i)!.y+=shift}
  x+=width+gapX;
 }
 for(const {i,e} of side){
  const u=all[i],to=placed.get(e.b)!,p=portPosition(d,e.to),q=portPosition(d,e.from),way=down(e.to),right=portDirection(d,e.from).x;
  const at={x:p.x+to.x-right*STEP-q.x,y:p.y+to.y+way*(right?STEP+u.height/2+gapY/2:gapY)-q.y},box=(k:number,v:{x:number;y:number})=>({l:all[k].x+v.x,r:all[k].x+v.x+all[k].width,t:all[k].y+v.y,b:all[k].y+v.y+all[k].height});
  for(let n=0;n<=placed.size;n++){const a=box(i,at),hit=[...placed].map(([k,v])=>box(k,v)).find(b=>a.l<b.r+10&&b.l<a.r+10&&a.t<b.b+STEP&&b.t<a.b+STEP);if(!hit)break;at.y+=way>0?hit.b+STEP-a.t:hit.t-STEP-a.b}
  placed.set(i,at);
 }
 const between=new Set(flow.map(e=>e.w.id)),still=(n:number)=>Math.abs(n)<1e-6?0:n,moved=translate(d,units,u=>{const v=placed.get(all.indexOf(u))!;return {x:still(v.x),y:still(v.y)}});
 return {...moved,connectors:moved.connectors.map(w=>{if(!between.has(w.id))return w;const {bends,...rest}=w;return w.path?rest:{...rest,autoRouteClearance:WIRE_GAP}})};
}
/** The way from `b` to the nearest place of its size where nothing stands: none when it is free already, else beside it, on the paper if there is room. */
export function freePlace(d:Drawing,b:Box,gap:number):{x:number;y:number}{
 const inside=(o:Box,q:Box)=>q.x>=o.x&&q.y>=o.y&&q.x+q.width<=o.x+o.width&&q.y+q.height<=o.y+o.height,seen=d.shapes.filter(s=>!s.hidden&&!isLoose(s)),solid:{box:Box;frame:boolean}[]=seen.flatMap(s=>{const c=captionOf(d,s);return [{box:shapeBounds(s),frame:!shapePorts(s).length},...(c.lines.length?[{box:c.box,frame:false}]:[])]});
 for(const w of d.connectors){const p=wirePoints(d,w);for(let i=1;i<p.length;i++)solid.push({box:{x:Math.min(p[i].x,p[i-1].x),y:Math.min(p[i].y,p[i-1].y),width:Math.abs(p[i].x-p[i-1].x),height:Math.abs(p[i].y-p[i-1].y)},frame:false})}
 const rim=gap/2,free=(q:Box)=>!solid.some(({box:o,frame})=>q.x<o.x+o.width+rim&&o.x<q.x+q.width+rim&&q.y<o.y+o.height+rim&&o.y<q.y+q.height+rim&&!(frame&&inside(o,q)));
 if(free(b))return {x:0,y:0};const paper={x:0,y:0,...paperOf(d.page)},on=(k:number)=>k*gap,wide=Math.ceil(b.width/gap)*gap+gap,high=Math.ceil(b.height/gap)*gap+gap;let off:{x:number;y:number}|undefined;
 for(let k=0;k<200;k++)for(const by of [{x:wide+on(k),y:0},{x:0,y:high+on(k)},{x:-wide-on(k),y:0},{x:0,y:-high-on(k)}]){const q={...b,x:b.x+by.x,y:b.y+by.y};if(!free(q))continue;if(inside(paper,q))return by;off??=by}
 return off??{x:gap,y:gap};
}
