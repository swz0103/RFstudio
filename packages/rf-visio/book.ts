import {Drawing,copySelection,pasteSelection,selectionAnchor,expandGroups,assertLockedUnchanged,type SelectionAnchor} from "./drawing";
import {parseDrawing} from "./editor";
import {refreshSmart} from "./smart-route";
export type DrawingPage={id:string;name:string;drawing:Drawing};
/** Version 3 holds parts, numbers, links, pictures or wire text that a program made before them would lose. */
export type DrawingBook={version:2|3;activePageId:string;pages:DrawingPage[]};
export const MAX_PAGES=32,MAX_BOOK_BYTES=20_000_000;
export function validatePageName(name:unknown):string{
 if(typeof name!=="string"||!name.trim()||name.length>100||/[\x00-\x1f]/.test(name))throw Error("Invalid page name");
 return name;
}
export function parseDrawingBook(json:string):DrawingBook{
 if(json.length>MAX_BOOK_BYTES||new TextEncoder().encode(json).length>MAX_BOOK_BYTES)throw Error("Drawing book too large");
 const v=JSON.parse(json);
 if(!v||v.version!==2&&v.version!==3||!Array.isArray(v.pages)||!v.pages.length||v.pages.length>MAX_PAGES||typeof v.activePageId!=="string")throw Error("Invalid drawing book");
 const ids=new Set<string>();
 const pages:DrawingPage[]=v.pages.map((p:unknown)=>{
  if(!p||typeof p!=="object")throw Error("Invalid drawing page");
  const q=p as Record<string,unknown>,id=q.id;
  if(typeof id!=="string"||!id||id.length>128||ids.has(id))throw Error("Invalid page identifier");
  ids.add(id);
  const drawing=JSON.stringify(q.drawing);
  if(typeof drawing!=="string"||new TextEncoder().encode(drawing).length>5_000_000)throw Error("Drawing page too large");
  return {id,name:validatePageName(q.name),drawing:parseDrawing(drawing)};
 });
 if(!ids.has(v.activePageId))throw Error("Unknown active page");
 return {version:v.version,activePageId:v.activePageId,pages};
}
const FIRST_PARTS=new Set(["amplifier","attenuator","filter","coupler","splitter","mixer","switch","vna","source","load","block","rectangle","ellipse","annotation"]);
const usesNewParts=(d:Drawing)=>d.shapes.some(s=>!FIRST_PARTS.has(s.kind)||s.params!==undefined||s.plotId!==undefined||s.image!==undefined||s.caption!==undefined||s.bare||s.style?.startHead||s.style?.endHead||s.style?.bold||s.style?.italic||/\//.test(s.groupId??''))||d.page!==undefined||d.connectors.some(w=>w.label!==undefined||w.style?.startHead||w.style?.endHead);
/** The lowest version that says everything in these pages. */
export const bookOf=(pages:readonly DrawingPage[],activePageId:string):DrawingBook=>({version:pages.some(p=>usesNewParts(p.drawing))?3:2,activePageId,pages:pages.map(({id,name,drawing})=>({id,name,drawing}))});




/** Transfer an entire selected subnetwork to another page as an independent
 * candidate. All physical endpoint IDs within the copy are remapped; edges
 * outside the source selection are deliberately omitted. Source immutable. */
export function copyNetworkToPage(source:Drawing,destination:Drawing,ids:readonly string[],anchor:SelectionAnchor,target:{x:number;y:number},newId:()=>string){
 if(source===destination||!ids.length||ids.some(id=>!source.shapes.some(s=>s.id===id&&!s.hidden))||![target.x,target.y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6))throw Error('Select visible source objects, another page and valid coordinates');
 const expanded=expandGroups(source,ids),set=new Set(expanded);
 if(source.shapes.some(s=>set.has(s.id)&&s.hidden))throw Error('Show all selected group members before copying');
 const clip=copySelection(source,expanded),from=selectionAnchor(source,expanded,anchor);
 const originIds=new Set([...source.shapes.map(s=>s.id),...source.connectors.map(w=>w.id),...source.shapes.flatMap(s=>s.groupId?.split("/")??[])]);
 const fresh=()=>{const id=newId();if(originIds.has(id))throw Error('Generated ID collides with source network');return id;};
 const q=pasteSelection(destination,clip,fresh,target.x-from.x,target.y-from.y);
 // Existing manual wires remain unchanged. Dynamic intents reroute in
 // destination geometry, atomically refusing an impossible routing solution.
 const drawing=refreshSmart(undefined,q.drawing);assertLockedUnchanged(destination,drawing);
 parseDrawing(JSON.stringify(drawing));
 const externalCount=source.connectors.filter(w=>set.has(w.from.shapeId)!==set.has(w.to.shapeId)).length;
 return {drawing,ids:q.ids,copiedWires:clip.connectors.length,omittedExternalWires:externalCount};
}
