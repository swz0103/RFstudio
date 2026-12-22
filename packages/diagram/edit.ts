/** Editing operations on a diagram. They mutate the diagram passed in; callers keep history snapshots. */
import type {Diagram,DiagramShape,DiagramConnector,Rotation} from './model';
import {nextId} from './model';
import {bounds,setBounds,union,type Rect} from './geometry';

export interface Clip{shapes:DiagramShape[];connectors:DiagramConnector[]}
const selected=(d:Diagram,ids:ReadonlySet<string>)=>d.shapes.filter(s=>ids.has(s.id));

export function moveShapes(d:Diagram,ids:ReadonlySet<string>,dx:number,dy:number){
 for(const s of selected(d,ids)){s.x+=dx;s.y+=dy}
}
/** Remove the selected shapes and connectors, plus every connector glued to a removed shape. */
export function deleteItems(d:Diagram,ids:ReadonlySet<string>):number{
 const before=d.shapes.length+d.connectors.length;
 d.shapes=d.shapes.filter(s=>!ids.has(s.id));
 const alive=new Set(d.shapes.map(s=>s.id));
 d.connectors=d.connectors.filter(c=>!ids.has(c.id)&&alive.has(c.from.shape)&&alive.has(c.to.shape));
 return before-d.shapes.length-d.connectors.length;
}
/** Selected shapes and the connectors between them (a connector also counts when it is itself selected and both ends are copied). */
export function copyItems(d:Diagram,ids:ReadonlySet<string>):Clip{
 const shapes=selected(d,ids),inside=new Set(shapes.map(s=>s.id));
 return structuredClone({shapes,connectors:d.connectors.filter(c=>inside.has(c.from.shape)&&inside.has(c.to.shape))});
}
/** Paste with fresh ids, offset by (dx,dy). Returns the ids of everything pasted. */
export function pasteItems(d:Diagram,clip:Clip,dx:number,dy:number):string[]{
 const map=new Map<string,string>(),out:string[]=[];
 for(const s of clip.shapes){const id=nextId(d,'s');map.set(s.id,id);d.shapes.push({...structuredClone(s),id,x:s.x+dx,y:s.y+dy});out.push(id)}
 for(const c of clip.connectors){
  const from=map.get(c.from.shape),to=map.get(c.to.shape);if(!from||!to)continue;
  const id=nextId(d,'c');d.connectors.push({...structuredClone(c),id,from:{shape:from,point:c.from.point},to:{shape:to,point:c.to.point}});out.push(id);
 }
 return out;
}
/** Rotate each shape about its own centre by a multiple of 90° (clockwise for positive). */
export function rotateShapes(d:Diagram,ids:ReadonlySet<string>,deg:number){
 for(const s of selected(d,ids))s.rotation=(((s.rotation+deg)%360+360)%360) as Rotation;
}
export function reorder(d:Diagram,ids:ReadonlySet<string>,where:'front'|'back'){
 const pick=d.shapes.filter(s=>ids.has(s.id)),rest=d.shapes.filter(s=>!ids.has(s.id));
 d.shapes=where==='front'?[...rest,...pick]:[...pick,...rest];
}
export type Align='left'|'center'|'right'|'top'|'middle'|'bottom';
/** Align selected shapes to the edge/centre of their common bounds. */
export function alignShapes(d:Diagram,ids:ReadonlySet<string>,mode:Align){
 const list=selected(d,ids),all=union(list.map(bounds));if(!all||list.length<2)return;
 for(const s of list){
  const b=bounds(s),r:Rect={...b};
  if(mode==='left')r.x=all.x;else if(mode==='right')r.x=all.x+all.w-b.w;else if(mode==='center')r.x=all.x+(all.w-b.w)/2;
  else if(mode==='top')r.y=all.y;else if(mode==='bottom')r.y=all.y+all.h-b.h;else r.y=all.y+(all.h-b.h)/2;
  setBounds(s,r);
 }
}
/** Even spacing between the selected shapes along one axis (needs three or more). */
export function distributeShapes(d:Diagram,ids:ReadonlySet<string>,axis:'x'|'y'){
 const list=selected(d,ids);if(list.length<3)return;
 const items=list.map(s=>({s,b:bounds(s)})).sort((a,b)=>axis==='x'?a.b.x-b.b.x:a.b.y-b.b.y);
 const first=items[0].b,last=items[items.length-1].b;
 const span=axis==='x'?last.x+last.w-first.x:last.y+last.h-first.y,used=items.reduce((t,i)=>t+(axis==='x'?i.b.w:i.b.h),0),gap=(span-used)/(items.length-1);
 let at=axis==='x'?first.x:first.y;
 for(const {s,b} of items){setBounds(s,axis==='x'?{...b,x:at}:{...b,y:at});at+=(axis==='x'?b.w:b.h)+gap}
}
