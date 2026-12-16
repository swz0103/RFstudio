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
 if(json.length>MAX_BOOK_BYTES||new TextEncoder().encode(json).length>MAX_BOOK_BYTES)throw Error("Drawing book too large");
 const v=JSON.parse(json);
 if(!v||v.version!==2||!Array.isArray(v.pages)||!v.pages.length||v.pages.length>MAX_PAGES||typeof v.activePageId!=="string")throw Error("Invalid drawing book");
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
 return {version:2,activePageId:v.activePageId,pages};
}
export function serializeDrawingBook(book:DrawingBook):string{
 const json=JSON.stringify(book);parseDrawingBook(json);
 return json;
}

/** Reorder page records without changing their drawing or undo history. */
export function movePage<T extends {id:string}>(pages:readonly T[],id:string,delta:-1|1):T[]{
 const i=pages.findIndex(p=>p.id===id);
 if(i<0||delta!==-1&&delta!==1)throw Error("Invalid page reorder");
 const j=i+delta;
 if(j<0||j>=pages.length)return [...pages];
 const result=[...pages];[result[i],result[j]]=[result[j],result[i]];return result;
}
export function removePage<T extends {id:string}>(pages:readonly T[],id:string):{pages:T[];activePageId:string}{
 const i=pages.findIndex(p=>p.id===id);
 if(i<0||pages.length<=1)throw Error("Cannot remove the last or unknown page");
 const remaining=pages.filter(p=>p.id!==id);
 return {pages:remaining,activePageId:remaining[Math.min(i,remaining.length-1)].id};
}

/** Stable, unique, portable names regardless of page names or IDs. */
export function pageExportName(index:number,name:string,extension:"svg"|"png"):string{
 if(!Number.isInteger(index)||index<0||index>=MAX_PAGES||!["svg","png"].includes(extension))throw Error("Invalid page export");
 const clean=validatePageName(name).replace(/[<>:"/\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,"_").replace(/[. ]+$/g,"").trim();
 // Limit by Unicode code points; 48 four-byte characters fit ZIP's name limit.
 const stem=Array.from(clean).slice(0,48).join("").replace(/[. ]+$/g,"")||"page";
 return String(index+1).padStart(2,"0")+"-"+stem+"."+extension;
}
