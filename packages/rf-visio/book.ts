import {Drawing} from "./drawing";
import {parseDrawing} from "./editor";
export type DrawingPage={id:string;name:string;drawing:Drawing};
export type DrawingBook={version:2;activePageId:string;pages:DrawingPage[]};
export const MAX_PAGES=32,MAX_BOOK_BYTES=20_000_000;
export function validatePageName(name:unknown):string{
 if(typeof name!=="string"||!name.trim()||name.length>100||/[\x00-\x1f]/.test(name))throw Error("Invalid page name");
 return name;
}
export function parseDrawingBook(json:string):DrawingBook{
 if(json.length>MAX_BOOK_BYTES)throw Error("Drawing book too large");
 const v=JSON.parse(json);
 if(!v||v.version!==2||!Array.isArray(v.pages)||!v.pages.length||v.pages.length>MAX_PAGES||typeof v.activePageId!=="string")throw Error("Invalid drawing book");
 const ids=new Set<string>();
 const pages:DrawingPage[]=v.pages.map((p:unknown)=>{
  if(!p||typeof p!=="object")throw Error("Invalid drawing page");
  const q=p as Record<string,unknown>,id=q.id;
  if(typeof id!=="string"||!id||id.length>128||ids.has(id))throw Error("Invalid page identifier");
  ids.add(id);
  return {id,name:validatePageName(q.name),drawing:parseDrawing(JSON.stringify(q.drawing))};
 });
 if(!ids.has(v.activePageId))throw Error("Unknown active page");
 return {version:2,activePageId:v.activePageId,pages};
}
export function serializeDrawingBook(book:DrawingBook):string{
 const json=JSON.stringify(book);parseDrawingBook(json);
 if(new TextEncoder().encode(json).length>MAX_BOOK_BYTES)throw Error("Drawing book too large");
 return json;
}
