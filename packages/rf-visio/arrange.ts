import {Drawing,Shape,shapeBounds,vectorNodes,measureVectorBounds,expandGroups,assertLockedUnchanged} from "./drawing";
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
 const offsets=new Map<string,{x:number;y:number}>();
 for(const u of units){const v=delta(u);for(const s of u.members)offsets.set(s.id,v);}
 const next={...d,shapes:d.shapes.map(s=>{
  const v=offsets.get(s.id);if(!v||v.x===0&&v.y===0)return s;
  const x=s.x+v.x,y=s.y+v.y;
  if(![x,y,x+s.width,y+s.height].every(Number.isFinite))throw Error("Invalid arranged geometry");
  return {...s,x,y};
 })};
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
export function distributeShapes(d:Drawing,ids:readonly string[],axis:"horizontal"|"vertical",spacing?:number,geometry=false,mode:'edge'|'center'='edge'):Drawing{
 if(axis!=="horizontal"&&axis!=="vertical")throw Error("Invalid distribution axis");
 const units=selection(d,ids,3,geometry),pos=axis==="horizontal"?"x":"y",size=axis==="horizontal"?"width":"height";
 if(mode!=='edge'&&mode!=='center')throw Error("Invalid distribution mode");
 if(mode==='center'){
  const center=(u:Unit)=>u[pos]+u[size]/2;units.sort((a,b)=>center(a)-center(b));
  const first=center(units[0]),last=center(units[units.length-1]),pitch=spacing??(last-first)/(units.length-1);
  if(!Number.isFinite(pitch)||pitch<0)throw Error("Invalid center spacing");
  const positions=new Map(units.map((u,i)=>[u,first+i*pitch]));return translate(d,units,u=>{const offset=positions.get(u)!-center(u);return {x:axis==='horizontal'?offset:0,y:axis==='vertical'?offset:0};});
 }
 units.sort((a,b)=>a[pos]-b[pos]);
 const start=units[0][pos],end=Math.max(...units.map(x=>x[pos]+x[size]));
 if(spacing!==undefined&&(!Number.isFinite(spacing)||spacing<0))throw Error("Invalid spacing");
 const gap=spacing??(end-start-units.reduce((n,x)=>n+x[size],0))/(units.length-1);
 if(gap<0)throw Error("Insufficient space for non-overlapping distribution");
 let cursor=start;
 const positions=new Map<Unit,number>();
 for(const u of units){positions.set(u,cursor);cursor+=u[size]+gap;}
 return translate(d,units,u=>({x:axis==="horizontal"?positions.get(u)!-u.x:0,y:axis==="vertical"?positions.get(u)!-u.y:0}));
}

/** Match each group's or individual object's width or height to a selected reference.
 * Uniform scaling maintains rotation, aspect ratio, relative ports and group geometry.
 * The chosen bounding-box center remains fixed; stroke and text styling are unchanged. */
export function matchShapeSize(d:Drawing,ids:readonly string[],referenceId:string,axis:'width'|'height',geometry=false):Drawing{
 if(axis!=='width'&&axis!=='height')throw Error('Invalid size dimension');const units=selection(d,ids,2,geometry),ref=units.find(u=>u.members.some(s=>s.id===referenceId));if(!ref)throw Error('Reference object must be selected');if(!Number.isFinite(ref[axis])||ref[axis]<=1e-9)throw Error('Reference size is zero');
 const transforms=new Map<string,{factor:number;x:number;y:number}>();for(const unit of units){if(unit===ref)continue;if(unit[axis]<=1e-9)throw Error('Cannot scale zero geometry extent');const factor=ref[axis]/unit[axis];if(!Number.isFinite(factor)||factor<=0)throw Error('Invalid matching scale');for(const s of unit.members)transforms.set(s.id,{factor,x:unit.x+unit.width/2,y:unit.y+unit.height/2});}
 const next={...d,shapes:d.shapes.map(s=>{const v=transforms.get(s.id);if(!v||v.factor===1)return s;const x=v.x+(s.x-v.x)*v.factor,y=v.y+(s.y-v.y)*v.factor,width=s.width*v.factor,height=s.height*v.factor;if(![x,y,width,height,x+width,y+height].every(Number.isFinite)||width<.01||height<.01)throw Error('Invalid matched geometry');return {...s,x,y,width,height};})};assertLockedUnchanged(d,next);return next;
}
