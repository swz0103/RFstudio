/** Portable reusable assemblies made from validated native drawing objects. */
import {Drawing,copySelection,pasteSelection} from "./drawing";
import {parseDrawing} from "./editor";
export type Assembly={version:1;name:string;drawing:Drawing};
export const MAX_ASSEMBLY_BYTES=2_000_000;
function nameOf(name:unknown):string{
 if(typeof name!=="string"||!name.trim()||name.trim()!==name||name.length>80||/[\x00-\x1f]/.test(name))throw Error("Invalid assembly name");
 return name;
}
export function parseAssembly(json:string):Assembly{
 if(json.length>MAX_ASSEMBLY_BYTES||new TextEncoder().encode(json).length>MAX_ASSEMBLY_BYTES)throw Error("Assembly too large");
 const v=JSON.parse(json);
 if(!v||v.version!==1||!v.drawing||Object.keys(v).sort().join(",")!=="drawing,name,version")throw Error("Invalid assembly");
 const drawing=parseDrawing(JSON.stringify(v.drawing));
 if(!drawing.shapes.length||drawing.shapes.length>200||drawing.connectors.length>400)throw Error("Assembly exceeds 200 shapes or 400 wires");
 return {version:1,name:nameOf(v.name),drawing};
}
export function serializeAssembly(a:Assembly):string{
 const json=JSON.stringify(a);parseAssembly(json);return json;
}
export function captureAssembly(d:Drawing,ids:readonly string[],name:string):Assembly{
 if(!ids.length||ids.some(id=>!d.shapes.some(s=>s.id===id)))throw Error("Invalid assembly selection");
 const drawing=copySelection(d,ids);
 return parseAssembly(serializeAssembly({version:1,name,drawing}));
}
export function insertAssembly(d:Drawing,a:Assembly,newId:()=>string,x=40,y=40){
 if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("Invalid assembly placement");
 const valid=parseAssembly(serializeAssembly(a));
 const source=valid.drawing;
 // Preserve styles, groups, layer names and internal wires. Instances are
 // independently editable even if the captured source was locked/hidden.
 const drawing={...source,shapes:source.shapes.map(s=>({...s,...(s.hidden?{hidden:false}:{}),...(s.locked?{locked:false}:{})}))};
 const minX=Math.min(...drawing.shapes.map(s=>s.x)),minY=Math.min(...drawing.shapes.map(s=>s.y));
 return pasteSelection(d,drawing,newId,x-minX,y-minY);
}

export const MAX_LIBRARY_BYTES=4_000_000,MAX_ASSEMBLIES=64;
export type AssemblyLibrary={version:1;assemblies:Assembly[]};
/** Validate all templates before replacing the live library. */
export function parseAssemblyLibrary(json:string):AssemblyLibrary{
 if(json.length>MAX_LIBRARY_BYTES||new TextEncoder().encode(json).length>MAX_LIBRARY_BYTES)throw Error("Assembly library too large");
 const v=JSON.parse(json);
 if(!v||v.version!==1||Object.keys(v).sort().join(",")!=="assemblies,version"||!Array.isArray(v.assemblies)||v.assemblies.length>MAX_ASSEMBLIES)throw Error("Invalid assembly library");
 const assemblies:Assembly[]=v.assemblies.map((a:unknown)=>parseAssembly(JSON.stringify(a)));
 if(new Set(assemblies.map(a=>a.name)).size!==assemblies.length)throw Error("Duplicate assembly name");
 return {version:1,assemblies};
}
export function serializeAssemblyLibrary(assemblies:readonly Assembly[]):string{
 const json=JSON.stringify({version:1,assemblies});parseAssemblyLibrary(json);return json;
}

/** Merge all-or-nothing, refusing silent replacements or duplicate names. */
export function mergeAssemblyLibraries(current:readonly Assembly[],incoming:readonly Assembly[]):AssemblyLibrary{
 return parseAssemblyLibrary(serializeAssemblyLibrary([...current,...incoming]));
}
