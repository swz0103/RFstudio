import { Drawing } from "./drawing";
import { History, apply, snapMove } from "./editor";
export type Point={x:number;y:number};
export type Viewport={x:number;y:number;zoom:number};
export function worldPoint(p:Point,v:Viewport):Point {
 if(![p.x,p.y,v.x,v.y,v.zoom].every(Number.isFinite)||v.zoom<=0) throw new Error("Invalid viewport");
 return {x:(p.x-v.x)/v.zoom,y:(p.y-v.y)/v.zoom};
}
export function zoomAt(v:Viewport,p:Point,zoom:number):Viewport {
 const w=worldPoint(p,v);
 if(!Number.isFinite(zoom)||zoom<.1||zoom>8) throw new Error("Invalid zoom");
 return {x:p.x-w.x*zoom,y:p.y-w.y*zoom,zoom};
}
export function hitShape(d:Drawing,p:Point):string|null {
 for(let i=d.shapes.length-1;i>=0;i--){
  const s=d.shapes[i];
  if(p.x>=s.x&&p.x<=s.x+s.width&&p.y>=s.y&&p.y<=s.y+s.height)return s.id;
 }
 return null;
}
export type Drag={id:string;start:Point;origin:Point;base:Drawing};
export function beginDrag(d:Drawing,p:Point):Drag|null {
 const id=hitShape(d,p);
 if(id===null)return null;
 const s=d.shapes.find(s=>s.id===id)!;
 return {id,start:{...p},origin:{x:s.x,y:s.y},base:d};
}
export function previewDrag(d:Drag,p:Point,grid:number):Drawing {
 return snapMove(d.base,d.id,d.origin.x+p.x-d.start.x,d.origin.y+p.y-d.start.y,grid);
}
export function finishDrag(h:History,d:Drag,p:Point,grid:number):History {
 if(h.present!==d.base)throw new Error("Drawing changed during drag");
 if(p.x===d.start.x&&p.y===d.start.y)return h;
 return apply(h,previewDrag(d,p,grid));
}
