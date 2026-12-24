import { type Drawing, type Shape, type Connector, emptyDrawing, addShape, connect, moveShape, validateDeclaredLayers } from "./drawing";
export function parseDrawing(json:string):Drawing {
 if(json.length>5_000_000) throw new Error("Drawing too large");
 const v=JSON.parse(json);
 if(!v||v.version!==1||!Array.isArray(v.shapes)||!Array.isArray(v.connectors)||v.shapes.length>2000||v.connectors.length>4000) throw new Error("Invalid drawing");
 let d=emptyDrawing();
 if(v.declaredLayers!==undefined)d={...d,declaredLayers:validateDeclaredLayers(v.declaredLayers)};
 for(const s of v.shapes){
  if(!s||typeof s.id!=="string"||typeof s.label!=="string"||typeof s.kind!=="string"||s.label.length>2000) throw new Error("Invalid shape");
  const shape:Shape={id:s.id,kind:s.kind,x:s.x,y:s.y,width:s.width,height:s.height,label:s.label,...(s.locked===undefined?{}:{locked:s.locked}),...(s.hidden===undefined?{}:{hidden:s.hidden}),...(s.groupId===undefined?{}:{groupId:s.groupId}),...(s.layer===undefined?{}:{layer:s.layer}),...(s.ports===undefined?{}:{ports:s.ports}),...(s.glyph===undefined?{}:{glyph:s.glyph}),...(s.rings===undefined?{}:{rings:s.rings}),...(s.rotation===undefined?{}:{rotation:s.rotation}),...(s.flipX===undefined?{}:{flipX:s.flipX}),...(s.flipY===undefined?{}:{flipY:s.flipY}),...(s.style===undefined?{}:{style:s.style}),...(s.params===undefined?{}:{params:s.params}),...(s.plotId===undefined?{}:{plotId:s.plotId}),...(s.image===undefined?{}:{image:s.image})};
  d=addShape(d,shape);
 }
 for(const c of v.connectors){
  if(!c||typeof c.id!=="string"||!c.from||!c.to||![c.from.shapeId,c.from.portId,c.to.shapeId,c.to.portId].every(x=>typeof x==="string")) throw new Error("Invalid connector");
  const wire:Connector={id:c.id,from:{shapeId:c.from.shapeId,portId:c.from.portId},to:{shapeId:c.to.shapeId,portId:c.to.portId},...(c.style===undefined?{}:{style:c.style}),...(c.bends===undefined?{}:{bends:c.bends}),...(c.autoRouteClearance===undefined?{}:{autoRouteClearance:c.autoRouteClearance}),...(c.autoRouteAvoidWires===undefined?{}:{autoRouteAvoidWires:c.autoRouteAvoidWires}),...(c.label===undefined?{}:{label:c.label})};
  d=connect(d,wire);
 }
 return d;
}
export function snapMove(d:Drawing,id:string,x:number,y:number,grid:number):Drawing {
 if(!Number.isFinite(grid)||grid<0) throw new Error("Invalid grid");
 return moveShape(d,id,grid?Math.round(x/grid)*grid:x,grid?Math.round(y/grid)*grid:y);
}
export type History={past:Drawing[]; present:Drawing; future:Drawing[]};
export function history(d:Drawing=emptyDrawing()):History{return {past:[],present:d,future:[]};}
export function apply(h:History,d:Drawing):History {
 if(d===h.present||JSON.stringify(d)===JSON.stringify(h.present)) return h;
 return {past:[...h.past,h.present].slice(-100),present:d,future:[]};
}
export function undo(h:History):History {
 if(!h.past.length)return h;
 return {past:h.past.slice(0,-1),present:h.past[h.past.length-1],future:[h.present,...h.future]};
}
export function redo(h:History):History {
 if(!h.future.length)return h;
 return {past:[...h.past,h.present],present:h.future[0],future:h.future.slice(1)};
}

