import {familyStack,isFontFamily,type FontFamily} from "../model/fonts";
/** RF engineering drawing model. No dependency on calibration or DOM. */
import {symbols,spec,type Port,type SymbolKind} from "./symbols";
export {symbols,type Port,type SymbolKind} from "./symbols";
/** The three generic families of earlier drawings, or a named family shared with charts. */
export type DrawingFont="sans-serif"|"serif"|"monospace"|FontFamily;
export const isDrawingFont=(v:unknown):v is DrawingFont=>v==='sans-serif'||v==='serif'||v==='monospace'||isFontFamily(v);
export const drawingFontStack=(v:DrawingFont):string=>isFontFamily(v)?familyStack(v):v;
export type ShapeStyle={stroke:string;strokeWidth:number;lineType:"solid"|"dash"|"dot";fill:string;opacity:number;fontSize:number;textColor:string;fontFamily?:DrawingFont;textAlign?:"left"|"center"|"right"};
export const defaultStyle:Readonly<ShapeStyle>=Object.freeze({stroke:"#243247",strokeWidth:2,lineType:"solid",fill:"none",opacity:1,fontSize:12,textColor:"#243247",fontFamily:"sans-serif",textAlign:"center"});
export function validateStyle(value:unknown):ShapeStyle{
 if(!value||typeof value!=="object")throw Error("Invalid style");
 const s=value as ShapeStyle;
 const color=(x:unknown)=>typeof x==="string"&&/^#[0-9a-f]{6}$/i.test(x);
 if(!color(s.stroke)||!color(s.textColor)||!(s.fill==="none"||color(s.fill))||!["solid","dash","dot"].includes(s.lineType)||!Number.isFinite(s.strokeWidth)||s.strokeWidth<.25||s.strokeWidth>20||!Number.isFinite(s.opacity)||s.opacity<0||s.opacity>1||!Number.isFinite(s.fontSize)||s.fontSize<6||s.fontSize>96)throw Error("Invalid style");
 if(s.fontFamily!==undefined&&!isDrawingFont(s.fontFamily))throw Error('Invalid font family');
 if(s.textAlign!==undefined&&!['left','center','right'].includes(s.textAlign))throw Error('Invalid text alignment');
 return {stroke:s.stroke,strokeWidth:s.strokeWidth,lineType:s.lineType,fill:s.fill,opacity:s.opacity,fontSize:s.fontSize,textColor:s.textColor,...(s.fontFamily===undefined?{}:{fontFamily:s.fontFamily}),...(s.textAlign===undefined?{}:{textAlign:s.textAlign})};
}
export type GlyphStyle=Pick<ShapeStyle,"stroke"|"strokeWidth"|"lineType"|"fill"|"opacity">;
export function validateGlyphStyle(value:unknown):GlyphStyle{
 if(!value||typeof value!=="object")throw Error("Invalid glyph style");
 const a=value as GlyphStyle;
 const checked=validateStyle({...defaultStyle,stroke:a.stroke,strokeWidth:a.strokeWidth,lineType:a.lineType,fill:a.fill,opacity:a.opacity});
 return {stroke:checked.stroke,strokeWidth:checked.strokeWidth,lineType:checked.lineType,fill:checked.fill,opacity:checked.opacity};
}
export type GlyphPrimitive=({kind:"line";x1:number;y1:number;x2:number;y2:number}|{kind:"cubic";x1:number;y1:number;cx1:number;cy1:number;cx2:number;cy2:number;x2:number;y2:number}|{kind:"rect"|"ellipse";x:number;y:number;width:number;height:number})&{style?:GlyphStyle};
type VectorPoint={x:number;y:number};
export type Shape = {id:string; kind:SymbolKind; x:number; y:number; width:number; height:number; label:string;style?:ShapeStyle;rotation?:number;flipX?:boolean;flipY?:boolean;groupId?:string;hidden?:boolean;locked?:boolean;layer?:string;ports?:Port[];glyph?:GlyphPrimitive[];rings?:VectorPoint[][];
 /** What the part does to a signal; read by the chain budget and shown under its name. */
 params?:PartParams;
 /** Chart that shows the measurement of this part. */
 plotId?:string;
 /** Picture of an `image` shape, embedded as PNG, JPEG or WebP. */
 image?:string};
export type PartParams={gainDb?:number;nfDb?:number;oip3Dbm?:number;freqGHz?:number;powerDbm?:number;value?:string;/** Keep the numbers but do not print them on the drawing. */hidden?:true};
const PARAM_LIMITS:Record<Exclude<keyof PartParams,"value"|"hidden">,readonly [number,number]>={gainDb:[-200,200],nfDb:[0,200],oip3Dbm:[-200,200],freqGHz:[0,1e6],powerDbm:[-250,150]};
export function validateParams(value:unknown):PartParams|undefined{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("元件參數格式錯誤");
 const v=value as Record<string,unknown>,out:Record<string,unknown>={};
 for(const k of Object.keys(v)){
  if(v[k]===undefined)continue;
  if(k==="value"){if(typeof v[k]!=="string"||(v[k] as string).length>80||/[\x00-\x1f]/.test(v[k] as string))throw Error("元件數值要在 80 字以內");if((v[k] as string).trim())out[k]=v[k];continue;}
  if(k==="hidden"){if(v[k]!==true)throw Error("元件參數格式錯誤");out[k]=true;continue;}
  const limit=Object.hasOwn(PARAM_LIMITS,k)?PARAM_LIMITS[k as keyof typeof PARAM_LIMITS]:undefined,n=v[k];
  if(!limit||typeof n!=="number"||!Number.isFinite(n)||n<limit[0]||n>limit[1])throw Error("元件參數超出範圍");
  out[k]=n;
 }
 return Object.keys(out).some(k=>k!=="hidden")?out as PartParams:undefined;
}
export const MAX_IMAGE_CHARS=3_000_000;
export function validateImage(value:unknown):string{
 if(typeof value!=="string"||value.length>MAX_IMAGE_CHARS||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error("圖片格式錯誤或太大");
 return value;
}
function validatePlotId(value:unknown):string{if(typeof value!=="string"||!value||value.length>200||/[\x00-\x1f]/.test(value))throw Error("圖表連結格式錯誤");return value;}
/** Change what is recorded about parts. Clearing every number removes the record. */
export function setParams(d:Drawing,ids:readonly string[],patch:Partial<PartParams>):Drawing{
 const set=new Set(ids);if(!set.size||ids.some(id=>!d.shapes.some(s=>s.id===id)))throw Error("Invalid selection");
 return {...d,shapes:d.shapes.map(s=>{if(!set.has(s.id))return s;const next=validateParams({...s.params,...patch}),n={...s};if(next)n.params=next;else delete n.params;return n;})};
}
export function linkPlot(d:Drawing,ids:readonly string[],plotId:string|undefined):Drawing{
 const set=new Set(ids),to=plotId===undefined?undefined:validatePlotId(plotId);
 return {...d,shapes:d.shapes.map(s=>{if(!set.has(s.id))return s;const n={...s};if(to===undefined)delete n.plotId;else n.plotId=to;return n;})};
}
export type Endpoint = {shapeId:string; portId:string};
export type WireStyle={stroke:string;strokeWidth:number;lineType:"solid"|"dash"|"dot";opacity:number;startArrow:boolean;endArrow:boolean;cornerRadius?:number};
export const defaultWireStyle:Readonly<WireStyle>=Object.freeze({stroke:"#243247",strokeWidth:2,lineType:"solid",opacity:1,startArrow:false,endArrow:false});
export function validateWireStyle(s:WireStyle):WireStyle{
 if(!s||typeof s.stroke!=="string"||!/^#[0-9a-f]{6}$/i.test(s.stroke)||!Number.isFinite(s.strokeWidth)||s.strokeWidth<.25||s.strokeWidth>20||!["solid","dash","dot"].includes(s.lineType)||!Number.isFinite(s.opacity)||s.opacity<0||s.opacity>1||typeof s.startArrow!=="boolean"||typeof s.endArrow!=="boolean")throw Error("Invalid wire style");
 if(s.cornerRadius!==undefined&&(!Number.isFinite(s.cornerRadius)||s.cornerRadius<0||s.cornerRadius>1000))throw Error('Invalid wire corner radius');
 return {stroke:s.stroke,strokeWidth:s.strokeWidth,lineType:s.lineType,opacity:s.opacity,startArrow:s.startArrow,endArrow:s.endArrow,...(s.cornerRadius?{cornerRadius:s.cornerRadius}:{})};
}
export type Connector = {id:string; from:Endpoint; to:Endpoint;style?:WireStyle; autoRouteClearance?:number; autoRouteAvoidWires?:true; bends?:{x:number;y:number}[];/** Text written along the line, such as a frequency or a power. */label?:string};
export function validateWireLabel(value:unknown):string{if(typeof value!=="string"||value.length>200||/[\x00-\x1f]/.test(value))throw Error("線上的文字要在 200 字以內");return value;}
export function labelWire(d:Drawing,id:string,label:string):Drawing{
 if(!d.connectors.some(c=>c.id===id))throw Error("Unknown wire");const text=validateWireLabel(label).trim();
 return {...d,connectors:d.connectors.map(c=>{if(c.id!==id)return c;const n={...c};if(text)n.label=text;else delete n.label;return n;})};
}
export function styleWire(d:Drawing,id:string,patch:Partial<WireStyle>):Drawing{
 if(!d.connectors.some(c=>c.id===id))throw Error("Unknown wire");
 return {...d,connectors:d.connectors.map(c=>c.id===id?{...c,style:validateWireStyle({...defaultWireStyle,...c.style,...patch})}:c)};
}
/** Apply only explicitly supplied fields to visible wires selected by their
 * endpoint objects (expanded groups). No mutation, no geometry edits here;
 * caller commits once with dynamic-route refresh for updated clearances. */
export function styleSelectedWires(d:Drawing,ids:readonly string[],scope:'internal'|'incident',patch:Partial<WireStyle>){
 const visible=new Set(d.shapes.filter(s=>!s.hidden).map(s=>s.id));
 if(!ids.length||ids.some(id=>!visible.has(id))||!['internal','incident'].includes(scope))throw Error('Select visible objects and valid wire scope');
 const fields=Object.keys(patch);if(!fields.length||fields.some(k=>!['stroke','strokeWidth','lineType','opacity','startArrow','endArrow','cornerRadius'].includes(k)))throw Error('Specify valid wire style fields');
 const selection=new Set(expandGroups(d,ids).filter(id=>visible.has(id)));
 const targets=d.connectors.filter(w=>visible.has(w.from.shapeId)&&visible.has(w.to.shapeId)&&(scope==='internal'?selection.has(w.from.shapeId)&&selection.has(w.to.shapeId):selection.has(w.from.shapeId)||selection.has(w.to.shapeId)));
 if(!targets.length||targets.length>512)throw Error('Select 1–512 visible connected wires');
 const styles=new Map(targets.map(w=>[w.id,validateWireStyle({...defaultWireStyle,...w.style,...patch})]));
 const connectors=d.connectors.map(w=>{const style=styles.get(w.id);return style?{...w,style}:w;});
 return {drawing:{...d,connectors},count:targets.length};
}
/** Reverse directed connectivity, not the attached physical ports.
 * Manual waypoints are reversed in-place order; dynamic routing intent is
 * preserved for the caller's atomic refresh. Optional physical arrow preservation. */
export function reverseSelectedWires(d:Drawing,ids:readonly string[],scope:'internal'|'incident',preserveArrows=false){
 const visible=new Map(d.shapes.filter(s=>!s.hidden).map(s=>[s.id,s]));
 if(!ids.length||ids.some(id=>!visible.has(id))||!['internal','incident'].includes(scope)||typeof preserveArrows!=='boolean')throw Error('Select visible objects and valid reversal scope');
 const selected=new Set(expandGroups(d,ids).filter(id=>visible.has(id)));
 const targets=d.connectors.filter(w=>visible.has(w.from.shapeId)&&visible.has(w.to.shapeId)&&(scope==='internal'?selected.has(w.from.shapeId)&&selected.has(w.to.shapeId):selected.has(w.from.shapeId)||selected.has(w.to.shapeId)));
 if(!targets.length||targets.length>512)throw Error('Select 1–512 visible connected wires');
 if(targets.some(w=>visible.get(w.from.shapeId)!.locked||visible.get(w.to.shapeId)!.locked))throw Error('Locked port: unlock endpoints before reversing');
 const idsToReverse=new Set(targets.map(w=>w.id));
 const connectors=d.connectors.map(w=>{
  if(!idsToReverse.has(w.id))return w;
  const style=preserveArrows&&w.style?validateWireStyle({...w.style,startArrow:w.style.endArrow,endArrow:w.style.startArrow}):w.style;
  return {...w,from:{...w.to},to:{...w.from},...(w.bends===undefined?{}:{bends:[...w.bends].reverse()}),...(style===undefined?{}:{style})};
 });
 return {drawing:{...d,connectors},count:targets.length};
}
export type Drawing = {version:1; shapes:Shape[]; connectors:Connector[]; declaredLayers?:string[]};
export function emptyDrawing(): Drawing {return {version:1,shapes:[],connectors:[]};}
export function validateGlyph(value:unknown):GlyphPrimitive[]{
 if(!Array.isArray(value)||value.length<1||value.length>128)throw Error("Custom glyph requires 1–128 primitives");
 const coordinate=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=100;
 return value.map(p=>{
  if(!p||typeof p!=="object")throw Error("Invalid glyph primitive");
  const style=p.style===undefined?{}:{style:validateGlyphStyle(p.style)};
  if(p.kind==="line"&&[p.x1,p.y1,p.x2,p.y2].every(coordinate)&&(p.x1!==p.x2||p.y1!==p.y2))return {kind:"line",x1:p.x1,y1:p.y1,x2:p.x2,y2:p.y2,...style};
  if(p.kind==="cubic"&&[p.x1,p.y1,p.cx1,p.cy1,p.cx2,p.cy2,p.x2,p.y2].every(coordinate)&&([p.cx1,p.cx2,p.x2].some(x=>x!==p.x1)||[p.cy1,p.cy2,p.y2].some(y=>y!==p.y1)))return {kind:"cubic",x1:p.x1,y1:p.y1,cx1:p.cx1,cy1:p.cy1,cx2:p.cx2,cy2:p.cy2,x2:p.x2,y2:p.y2,...style};
  if((p.kind==="rect"||p.kind==="ellipse")&&[p.x,p.y,p.width,p.height].every(coordinate)&&p.width>0&&p.height>0&&p.x+p.width<=100&&p.y+p.height<=100)return {kind:p.kind,x:p.x,y:p.y,width:p.width,height:p.height,...style};
  throw Error("Invalid glyph geometry: use bounded numeric lines, rectangles or ellipses");
 });
}
export function setCustomGlyph(d:Drawing,id:string,glyph:unknown):Drawing{
 const s=d.shapes.find(s=>s.id===id);
 if(!s||s.kind!=="block"||s.locked||s.rings)throw Error("Select an unlocked ordinary RF block");
 const next=glyph===undefined?undefined:validateGlyph(glyph);
 return {...d,shapes:d.shapes.map(s=>{if(s.id!==id)return s;const copy={...s};if(next===undefined)delete copy.glyph;else copy.glyph=next;return copy;})};
}
/** Draw in world coordinates, then convert to the rotated/flipped block's
 * bounded local symbol coordinates. The first primitive replaces the default
 * glyph; subsequent primitives append without touching ports or wiring. */
export function appendGlyphFromDrag(d:Drawing,id:string,kind:GlyphPrimitive["kind"],start:{x:number;y:number},end:{x:number;y:number}):Drawing{
 const s=d.shapes.find(s=>s.id===id);
 if(!s||s.kind!=="block"||s.locked||s.hidden||![start.x,start.y,end.x,end.y].every(Number.isFinite))throw Error("Unavailable RF block");
 const normalize=(p:{x:number;y:number})=>{const q=transformPoint(s,p.x,p.y,true);return {x:Math.round(Math.max(0,Math.min(100,q.x/s.width*100))*1000)/1000,y:Math.round(Math.max(0,Math.min(100,q.y/s.height*100))*1000)/1000};};
 const a=normalize(start),b=normalize(end);
 let primitive:GlyphPrimitive;
 if(kind==="line")primitive={kind,x1:a.x,y1:a.y,x2:b.x,y2:b.y};
 else if(kind==="rect"||kind==="ellipse"){const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);primitive={kind,x,y,width:Math.max(a.x,b.x)-x,height:Math.max(a.y,b.y)-y};}
 else throw Error("Unknown glyph tool");
 return setCustomGlyph(d,id,[...(s.glyph??[]),primitive]);
}
function editableGlyph(d:Drawing,id:string,index:number):{shape:Shape;glyph:GlyphPrimitive[];primitive:GlyphPrimitive}{
 const shape=d.shapes.find(s=>s.id===id);
 if(!shape||shape.kind!=="block"||shape.locked||shape.hidden||!shape.glyph||!Number.isInteger(index)||index<0||index>=shape.glyph.length)throw Error("Select an editable glyph primitive");
 return {shape,glyph:shape.glyph,primitive:shape.glyph[index]};
}
/** Translate a single primitive in the block's local coordinates, clamping
 * the complete primitive to the symbol bounds rather than deforming it. */
export function moveGlyphPrimitive(d:Drawing,id:string,index:number,start:{x:number;y:number},end:{x:number;y:number}):Drawing{
 const {shape:s,glyph,primitive:p}=editableGlyph(d,id,index);
 if(![start.x,start.y,end.x,end.y].every(Number.isFinite))throw Error("Invalid glyph movement");
 const a=transformPoint(s,start.x,start.y,true),b=transformPoint(s,end.x,end.y,true);
 const dx=Math.round((b.x-a.x)/s.width*100000)/1000,dy=Math.round((b.y-a.y)/s.height*100000)/1000;
 const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
 let next:GlyphPrimitive;
 if(p.kind==="line"){
  const tx=clamp(dx,-Math.min(p.x1,p.x2),100-Math.max(p.x1,p.x2)),ty=clamp(dy,-Math.min(p.y1,p.y2),100-Math.max(p.y1,p.y2));
  if(!tx&&!ty)return d;
  next={...p,x1:p.x1+tx,y1:p.y1+ty,x2:p.x2+tx,y2:p.y2+ty};
 }else if(p.kind==="cubic"){
  const tx=clamp(dx,-Math.min(p.x1,p.cx1,p.cx2,p.x2),100-Math.max(p.x1,p.cx1,p.cx2,p.x2)),ty=clamp(dy,-Math.min(p.y1,p.cy1,p.cy2,p.y2),100-Math.max(p.y1,p.cy1,p.cy2,p.y2));if(!tx&&!ty)return d;
  next={...p,x1:p.x1+tx,y1:p.y1+ty,cx1:p.cx1+tx,cy1:p.cy1+ty,cx2:p.cx2+tx,cy2:p.cy2+ty,x2:p.x2+tx,y2:p.y2+ty};
 }else{
  const x=clamp(p.x+dx,0,100-p.width),y=clamp(p.y+dy,0,100-p.height);
  if(x===p.x&&y===p.y)return d;
  next={...p,x,y};
 }
 return setCustomGlyph(d,id,glyph.map((q,i)=>i===index?next:q));
}
/** Resize the selected primitive from its local endpoint/corner; keep
 * the opposite endpoint fixed and never alter the parent or RF ports. */
export function resizeGlyphPrimitive(d:Drawing,id:string,index:number,side:"start"|"end",start:{x:number;y:number},end:{x:number;y:number}):Drawing{
 const {shape:s,glyph,primitive:p}=editableGlyph(d,id,index);
 if((side!=="start"&&side!=="end")||![start.x,start.y,end.x,end.y].every(Number.isFinite))throw Error("Invalid glyph resize");
 const a=transformPoint(s,start.x,start.y,true),b=transformPoint(s,end.x,end.y,true);
 const dx=(b.x-a.x)/s.width*100,dy=(b.y-a.y)/s.height*100;
 const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
 const round=(n:number)=>Math.round(n*1000)/1000;
 let next:GlyphPrimitive;
 if(p.kind==="line"){
  const x=round(clamp((side==="start"?p.x1:p.x2)+dx,0,100)),y=round(clamp((side==="start"?p.y1:p.y2)+dy,0,100));
  next=side==="start"?{...p,x1:x,y1:y}:{...p,x2:x,y2:y};
  if(next.x1===next.x2&&next.y1===next.y2)return d;
 }else if(p.kind==="cubic"){
  const x=round(clamp((side==="start"?p.x1:p.x2)+dx,0,100)),y=round(clamp((side==="start"?p.y1:p.y2)+dy,0,100));
  next=side==="start"?{...p,x1:x,y1:y}:{...p,x2:x,y2:y};
 }else{
  const right=p.x+p.width,bottom=p.y+p.height;
  const x=side==="start"?round(clamp(p.x+dx,0,Math.max(0,right-.001))):p.x;
  const y=side==="start"?round(clamp(p.y+dy,0,Math.max(0,bottom-.001))):p.y;
  const x2=side==="end"?round(clamp(right+dx,Math.min(100,p.x+.001),100)):right;
  const y2=side==="end"?round(clamp(bottom+dy,Math.min(100,p.y+.001),100)):bottom;
  if(x2<=x||y2<=y)return d;
  next={...p,x,y,width:x2-x,height:y2-y};
 }
 if(JSON.stringify(next)===JSON.stringify(p))return d;
 return setCustomGlyph(d,id,glyph.map((q,i)=>i===index?next:q));
}
export function styleGlyphPrimitive(d:Drawing,id:string,index:number,style:unknown):Drawing{
 const {glyph,primitive}=editableGlyph(d,id,index);
 const next={...primitive};if(style===undefined)delete next.style;else next.style=validateGlyphStyle(style);
 if(JSON.stringify(next)===JSON.stringify(primitive))return d;
 return setCustomGlyph(d,id,glyph.map((p,i)=>i===index?next:p));
}
export function removeGlyphPrimitive(d:Drawing,id:string,index:number):Drawing{
 const {glyph}=editableGlyph(d,id,index);
 const next=glyph.filter((_,i)=>i!==index);
 return setCustomGlyph(d,id,next.length?next:undefined);
}
export function reorderGlyphPrimitive(d:Drawing,id:string,index:number,direction:-1|1):Drawing{
 const {glyph}=editableGlyph(d,id,index);
 if(direction!==-1&&direction!==1)throw Error("Invalid glyph order");
 const to=index+direction;if(to<0||to>=glyph.length)return d;
 const next=glyph.slice();[next[index],next[to]]=[next[to],next[index]];
 return setCustomGlyph(d,id,next);
}
export function validateCustomPorts(value:unknown):Port[]{
 if(!Array.isArray(value)||value.length>32)throw Error("Invalid custom ports");
 const ids=new Set<string>();return value.map(p=>{if(!p||typeof p.id!=="string"||! /^[A-Za-z0-9_-]{1,32}$/.test(p.id)||ids.has(p.id)||![p.x,p.y].every(n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1)||!(p.x===0||p.x===1||p.y===0||p.y===1))throw Error("Custom ports must have unique IDs and lie on the object perimeter");ids.add(p.id);return {id:p.id,x:p.x,y:p.y};});
}
export function shapePorts(s:Shape):readonly Port[]{return s.ports??symbols[s.kind];}
export function setCustomPorts(d:Drawing,id:string,ports:unknown):Drawing{
 const s=d.shapes.find(s=>s.id===id);if(!s||s.kind!=="block"||s.locked||s.rings)throw Error("Select an unlocked ordinary RF block");
 const next=validateCustomPorts(ports),ids=new Set(next.map(p=>p.id));
 if(d.connectors.some(c=>[c.from,c.to].some(e=>e.shapeId===id&&!ids.has(e.portId))))throw Error("Cannot remove a connected port");
 return {...d,shapes:d.shapes.map(s=>s.id===id?{...s,ports:next}:s)};
}
/** Project a world-space pointer onto the closest point of the transformed
 * block perimeter, preserving the existing port identity and connections. */
export function moveCustomPort(d:Drawing,id:string,portId:string,point:{x:number;y:number}):Drawing{
 const s=d.shapes.find(s=>s.id===id);
 if(!s||s.kind!=="block"||s.locked||s.hidden||![point.x,point.y].every(Number.isFinite))throw Error("Unavailable RF block");
 const ports=shapePorts(s);if(!ports.some(p=>p.id===portId))throw Error("Unknown port");
 const local=transformPoint(s,point.x,point.y,true);
 const clamp=(n:number,max:number)=>Math.max(0,Math.min(max,n));
 const x=clamp(local.x,s.width),y=clamp(local.y,s.height);
 const candidates=[{x:0,y},{x:s.width,y},{x,y:0},{x,y:s.height}];
 const nearest=candidates.reduce((a,b)=>Math.hypot(b.x-local.x,b.y-local.y)<Math.hypot(a.x-local.x,a.y-local.y)?b:a);
 const normalized={x:Math.round(nearest.x/s.width*10000)/10000,y:Math.round(nearest.y/s.height*10000)/10000};
 const old=ports.find(p=>p.id===portId)!;
 if(old.x===normalized.x&&old.y===normalized.y)return d;
 return setCustomPorts(d,id,ports.map(p=>p.id===portId?{id:p.id,...normalized}:p));
}
export function portPosition(d:Drawing,e:Endpoint): {x:number;y:number} {
 const s=d.shapes.find(s=>s.id===e.shapeId);
 if(!s) throw new Error("Unknown shape");
 const p=shapePorts(s).find(p=>p.id===e.portId);
 if(!p) throw new Error("Unknown port");
 return transformPoint(s,p.x*s.width,p.y*s.height);
}
export const DEFAULT_LAYER="Default";
export function validateLayerName(value:unknown):string{
 if(typeof value!=="string"||!value.trim()||value!==value.trim()||value.length>80||/[\x00-\x1f]/.test(value))throw Error("Invalid layer name");
 return value;
}
export function shapeLayer(s:Shape):string{return s.layer??DEFAULT_LAYER;}
export function layerSummary(d:Drawing):{name:string;count:number;visible:number;locked:number}[]{
 const groups=new Map<string,{name:string;count:number;visible:number;locked:number}>([[DEFAULT_LAYER,{name:DEFAULT_LAYER,count:0,visible:0,locked:0}]]);
 for(const name of d.declaredLayers??[])if(!groups.has(name))groups.set(name,{name,count:0,visible:0,locked:0});
 for(const s of d.shapes){
  const name=shapeLayer(s);let row=groups.get(name);
  if(!row){row={name,count:0,visible:0,locked:0};groups.set(name,row);}
  row.count++;if(!s.hidden)row.visible++;if(s.locked)row.locked++;
 }
 return [...groups.values()];
}
export function layerNames(d:Drawing):string[]{return layerSummary(d).map(s=>s.name);}
export function layerShapeIds(d:Drawing,name:string):string[]{
 validateLayerName(name);return d.shapes.filter(s=>shapeLayer(s)===name).map(s=>s.id);
}
/** Declared empty layers persist in old-compatible optional document metadata. */
export function validateDeclaredLayers(value:unknown):string[]{
 if(!Array.isArray(value)||value.length>128)throw Error("Invalid declared layers");
 const names=value.map(validateLayerName);
 if(names.includes(DEFAULT_LAYER)||new Set(names).size!==names.length)throw Error("Duplicate or reserved layer");
 return names;
}
export function createLayer(d:Drawing,name:string):Drawing{
 validateLayerName(name);
 if(layerNames(d).includes(name))throw Error("Duplicate layer name");
 return {...d,declaredLayers:validateDeclaredLayers([...(d.declaredLayers??[]),name])};
}
export function removeEmptyLayer(d:Drawing,name:string):Drawing{
 validateLayerName(name);
 if(name===DEFAULT_LAYER||!d.declaredLayers?.includes(name)||layerShapeIds(d,name).length)throw Error("Only declared empty non-default layers can be removed");
 const next=d.declaredLayers.filter(n=>n!==name);
 return {...d,declaredLayers:next};
}
/** Layer assignment is independent of stacking order; groups move together. */
export function assignLayer(d:Drawing,ids:readonly string[],name:string):Drawing{
 validateLayerName(name);
 if(!ids.length||ids.some(id=>!d.shapes.some(s=>s.id===id)))throw Error("Invalid layer selection");
 const set=new Set(expandGroups(d,ids));
 if(d.shapes.some(s=>set.has(s.id)&&s.locked&&shapeLayer(s)!==name))throw Error("Locked object cannot change layer");
 return {...d,shapes:d.shapes.map(s=>set.has(s.id)&&shapeLayer(s)!==name?{...s,layer:name}:s)};
}
/** Bulk visibility acts on layer members only. It must not silently affect
 * other layers; refuse if a group crosses the chosen layer boundary. */
export function setLayerVisibility(d:Drawing,name:string,visible:boolean):Drawing{
 const ids=layerShapeIds(d,name),set=new Set(ids);
 if(!ids.length||typeof visible!=="boolean")throw Error("Invalid layer visibility");
 if(expandGroups(d,ids).some(id=>!set.has(id)))throw Error("Group spans layers; assign the whole group to one layer first");
 return setVisibility(d,ids,visible);
}
/** A layer lock changes only member locks, with no silent cross-layer edits. */
export function setLayerLocked(d:Drawing,name:string,locked:boolean):Drawing{
 const ids=layerShapeIds(d,name),set=new Set(ids);
 if(!ids.length||typeof locked!=="boolean")throw Error("Invalid layer lock");
 if(expandGroups(d,ids).some(id=>!set.has(id)))throw Error("Group spans layers; assign the whole group to one layer first");
 return setLocked(d,ids,locked);
}
/** Rename a populated layer; refuse implicit merges and locked edits. */
export function renameLayer(d:Drawing,oldName:string,newName:string):Drawing{
 validateLayerName(oldName);validateLayerName(newName);
 if(oldName===newName)return d;
 if(oldName===DEFAULT_LAYER)throw Error("Default layer cannot be renamed");
 const ids=layerShapeIds(d,oldName);
 if(!layerNames(d).includes(oldName)||layerNames(d).includes(newName))throw Error("Unknown layer or duplicate layer name");
 const set=new Set(ids);
 if(d.shapes.some(s=>set.has(s.id)&&s.locked))throw Error("Unlock layer members before renaming");
 if(expandGroups(d,ids).some(id=>!set.has(id)))throw Error("Group spans layers; assign the whole group to one layer first");
 return {...d,...(d.declaredLayers===undefined?{}:{declaredLayers:d.declaredLayers.map(n=>n===oldName?newName:n)}),shapes:d.shapes.map(s=>set.has(s.id)?{...s,layer:newName}:s)};
}
export function addShape(d:Drawing,s:Shape):Drawing {
 if(s.layer!==undefined)validateLayerName(s.layer);
 if(s.ports!==undefined&&s.kind!=="block")throw Error("Custom ports require RF block");
 const ports=s.ports===undefined?undefined:validateCustomPorts(s.ports);
 if(s.glyph!==undefined&&s.kind!=="block")throw Error("Custom glyph requires RF block");
 const glyph=s.glyph===undefined?undefined:validateGlyph(s.glyph);
 if(s.rings!==undefined&&(s.kind!=='block'||ports?.length!==0||glyph!==undefined))throw Error('Compound polygons cannot have glyphs or ports');
 const rings=s.rings===undefined?undefined:validateRings(s.rings);
 const params=s.params===undefined?undefined:validateParams(s.params),plotId=s.plotId===undefined?undefined:validatePlotId(s.plotId);
 if(s.kind!=='image'&&s.image!==undefined)throw Error('只有圖片物件可以帶圖片');
 if(s.image!==undefined)validateImage(s.image);
 if(s.locked!==undefined&&typeof s.locked!=='boolean')throw Error('Invalid lock');
 if(s.hidden!==undefined&&typeof s.hidden!=='boolean')throw Error('Invalid visibility');
 if(s.groupId!==undefined&&(typeof s.groupId!=='string'||!s.groupId||s.groupId.length>128))throw Error('Invalid group');
 if((s.rotation!==undefined&&!Number.isFinite(s.rotation))||(s.flipX!==undefined&&typeof s.flipX!=='boolean')||(s.flipY!==undefined&&typeof s.flipY!=='boolean'))throw Error('Invalid transform');
 if(!s.id || d.shapes.some(x=>x.id===s.id)||!Object.prototype.hasOwnProperty.call(symbols,s.kind)||![s.x,s.y,s.width,s.height].every(Number.isFinite)||s.width<=0||s.height<=0) throw new Error("Invalid shape");
 return {...d,shapes:[...d.shapes,{...s,...(ports===undefined?{}:{ports}),...(glyph===undefined?{}:{glyph}),...(rings===undefined?{}:{rings}),...(params===undefined?{}:{params}),...(plotId===undefined?{}:{plotId}),...(s.style===undefined?{}:{style:validateStyle(s.style)})}]};
}
export function connect(d:Drawing,c:Connector):Drawing {
 if(!c.id||d.connectors.some(x=>x.id===c.id)|| (c.from.shapeId===c.to.shapeId&&c.from.portId===c.to.portId)) throw new Error("Invalid connector");
 if(c.autoRouteAvoidWires!==undefined&&(c.autoRouteAvoidWires!==true||c.autoRouteClearance===undefined))throw Error('Invalid dynamic wire clearance intent');
 if(c.autoRouteClearance!==undefined&&(!Number.isFinite(c.autoRouteClearance)||c.autoRouteClearance<0||c.autoRouteClearance>1000))throw Error('Invalid dynamic route clearance');
 portPosition(d,c.from);portPosition(d,c.to);
 return {...d,connectors:[...d.connectors,{...c,from:{...c.from},to:{...c.to},...(c.style===undefined?{}:{style:validateWireStyle(c.style)}),...(c.bends===undefined?{}:{bends:validateBends(c.bends)}),...(c.label===undefined?{}:{label:validateWireLabel(c.label)})}]};
}
/** Replace a standard RF symbol by identity. All connected old ports must
 * have a one-to-one destination; no wire may be silently dropped or shorted.
 * Custom block glyphs/ports and non-RF drawing primitives are not overwritten. */
export function replaceRfSymbol(d:Drawing,id:string,kind:SymbolKind,portMap:Readonly<Record<string,string>>={}):Drawing{
 const old=d.shapes.find(s=>s.id===id);
 if(!old||old.locked||old.hidden||old.ports||old.glyph||!symbols[old.kind].length||!Object.prototype.hasOwnProperty.call(symbols,kind)||!symbols[kind].length||old.kind===kind)throw Error('Choose a different standard RF symbol on an unlocked ordinary component');
 const target=new Set(symbols[kind].map(p=>p.id)),oldPorts=new Set(shapePorts(old).map(p=>p.id));
 const used=new Set(d.connectors.flatMap(w=>[w.from,w.to].filter(e=>e.shapeId===id).map(e=>e.portId)));
 if(Object.keys(portMap).some(p=>!used.has(p)||!oldPorts.has(p)))throw Error('Unknown connected port mapping');
 const resolved=new Map<string,string>();for(const port of used){const dest=Object.prototype.hasOwnProperty.call(portMap,port)?portMap[port]:port;if(!target.has(dest)||[...resolved.values()].includes(dest))throw Error('Assign a distinct valid destination for every connected port: '+port);resolved.set(port,dest);}
 const endpoint=(e:Endpoint):Endpoint=>e.shapeId===id?{...e,portId:resolved.get(e.portId)!}:e;
 const next={...d,shapes:d.shapes.map(s=>s.id===id?{...s,kind,label:s.label===s.kind?kind:s.label===spec(s.kind).name?spec(kind).name:s.label}:s),connectors:d.connectors.map(w=>w.from.shapeId===id||w.to.shapeId===id?{...w,from:endpoint(w.from),to:endpoint(w.to)}:w)};
 for(const w of next.connectors)if(w.from.shapeId===id||w.to.shapeId===id){portPosition(next,w.from);portPosition(next,w.to);if(w.from.shapeId===w.to.shapeId&&w.from.portId===w.to.portId)throw Error('Replacement creates a self-short');}
 assertLockedUnchanged(d,next);return next;
}
export function moveShape(d:Drawing,id:string,x:number,y:number):Drawing {
 if(!Number.isFinite(x)||!Number.isFinite(y)||!d.shapes.some(s=>s.id===id)) throw new Error("Invalid move");
 return {...d,shapes:d.shapes.map(s=>s.id===id?{...s,x,y}:s)};
}
export function removeShape(d:Drawing,id:string):Drawing {
 return {...d,shapes:d.shapes.filter(s=>s.id!==id),connectors:d.connectors.filter(c=>c.from.shapeId!==id&&c.to.shapeId!==id)};
}

export function styleShapes(d:Drawing,ids:readonly string[],patch:Partial<ShapeStyle>):Drawing{
 const set=new Set(ids);
 if(!set.size||[...set].some(id=>!d.shapes.some(s=>s.id===id)))throw Error("Invalid selection");
 return {...d,shapes:d.shapes.map(s=>set.has(s.id)?{...s,style:validateStyle({...defaultStyle,...s.style,...patch})}:s)};
}

export function setGeometry(d:Drawing,id:string,patch:Partial<Pick<Shape,"x"|"y"|"width"|"height">>,lockAspect=false):Drawing{
 const s=d.shapes.find(s=>s.id===id);if(!s)throw Error("Unknown shape");
 const n={...s,x:patch.x??s.x,y:patch.y??s.y,width:patch.width??s.width,height:patch.height??s.height};
 if(lockAspect){if(patch.width!==undefined)n.height=s.height*n.width/s.width;else if(patch.height!==undefined)n.width=s.width*n.height/s.height;}
 if(![n.x,n.y,n.width,n.height,n.x+n.width,n.y+n.height].every(Number.isFinite)||n.width<=0||n.height<=0)throw Error("Invalid geometry");
 return {...d,shapes:d.shapes.map(s=>s.id===id?n:s)};
}

export function transformPoint(s:Shape,x:number,y:number,inverse=false):{x:number;y:number}{
 const a=(s.rotation??0)*Math.PI/180,c=Math.cos(a),q=Math.sin(a),fx=s.flipX?-1:1,fy=s.flipY?-1:1;
 if(inverse){const u=x-s.x-s.width/2,v=y-s.y-s.height/2;return {x:(c*u+q*v)*fx+s.width/2,y:(-q*u+c*v)*fy+s.height/2};}
 const u=(x-s.width/2)*fx,v=(y-s.height/2)*fy;
 return {x:s.x+s.width/2+c*u-q*v,y:s.y+s.height/2+q*u+c*v};
}
export function orientShapes(d:Drawing,ids:readonly string[],action:"rotate"|"flipX"|"flipY",angle=90):Drawing{
 const set=new Set(ids);if(!set.size||[...set].some(id=>!d.shapes.some(s=>s.id===id))||!Number.isFinite(angle))throw Error("Invalid orientation");
 return {...d,shapes:d.shapes.map(s=>!set.has(s.id)?s:action==="rotate"?{...s,rotation:((s.rotation??0)+angle)%360}:action==="flipX"?{...s,flipX:!s.flipX}:{...s,flipY:!s.flipY})};
}

export function shapeBounds(s:Shape):{x:number;y:number;width:number;height:number}{
 const a=(s.rotation??0)%360*Math.PI/180,c=Math.abs(Math.cos(a)),q=Math.abs(Math.sin(a));
 const width=c*s.width+q*s.height,height=q*s.width+c*s.height;
 return {x:s.x+(s.width-width)/2,y:s.y+(s.height-height)/2,width,height};
}

export function expandGroups(d:Drawing,ids:readonly string[]):string[]{
 const set=new Set(ids),groups=new Set(d.shapes.filter(s=>set.has(s.id)&&s.groupId).map(s=>s.groupId));
 return d.shapes.filter(s=>set.has(s.id)||(s.groupId!==undefined&&groups.has(s.groupId))).map(s=>s.id);
}
export function groupShapes(d:Drawing,ids:readonly string[],groupId:string):Drawing{
 const set=new Set(expandGroups(d,ids));
 if(set.size<2||!groupId||groupId.length>128||d.shapes.some(s=>s.groupId===groupId))throw Error("Invalid group");
 return {...d,shapes:d.shapes.map(s=>set.has(s.id)?{...s,groupId}:s)};
}
export function ungroupShapes(d:Drawing,ids:readonly string[]):Drawing{
 const set=new Set(expandGroups(d,ids));
 return {...d,shapes:d.shapes.map(s=>{if(!set.has(s.id)||s.groupId===undefined)return s;const n={...s};delete n.groupId;return n;})};
}
/** Rotate a rigid assembly about its current center or an explicit document
 * pivot. Internal manually routed bends follow; external bends stay fixed. */
export function rotateSelection(d:Drawing,ids:readonly string[],angle:number,pivot?:{x:number;y:number}):Drawing{
 if(!ids.length||ids.some(id=>!d.shapes.some(s=>s.id===id))||!Number.isFinite(angle))throw Error("Invalid rotation");
 const b=selectionBounds(d,ids),center=pivot??{x:b.x+b.width/2,y:b.y+b.height/2};
 if(![center.x,center.y].every(Number.isFinite))throw Error("Invalid rotation pivot");
 if(angle%360===0)return d;
 const set=new Set(expandGroups(d,ids)),a=angle%360*Math.PI/180,c=Math.cos(a),q=Math.sin(a);
 const turn=(p:{x:number;y:number})=>{const dx=p.x-center.x,dy=p.y-center.y,x=center.x+c*dx-q*dy,y=center.y+q*dx+c*dy;if(![x,y].every(Number.isFinite))throw Error("Invalid rotated geometry");return {x,y};};
 const next={...d,shapes:d.shapes.map(s=>{if(!set.has(s.id))return s;const p=turn({x:s.x+s.width/2,y:s.y+s.height/2}),x=p.x-s.width/2,y=p.y-s.height/2;if(![x,y,x+s.width,y+s.height].every(Number.isFinite))throw Error("Invalid rotated geometry");return {...s,x,y,rotation:((s.rotation??0)+angle%360)%360};}),
 connectors:d.connectors.map(w=>set.has(w.from.shapeId)&&set.has(w.to.shapeId)&&w.bends!==undefined?{...w,bends:validateBends(w.bends.map(turn))}:w)};
 assertLockedUnchanged(d,next);return next;
}

export function selectionBounds(d:Drawing,ids:readonly string[]){
 const set=new Set(expandGroups(d,ids)),bs=d.shapes.filter(s=>set.has(s.id)).map(shapeBounds);
 if(!bs.length)throw Error("Empty selection");
 const x=Math.min(...bs.map(b=>b.x)),y=Math.min(...bs.map(b=>b.y));
 return {x,y,width:Math.max(...bs.map(b=>b.x+b.width))-x,height:Math.max(...bs.map(b=>b.y+b.height))-y};
}
export type SelectionAnchor='top-left'|'top-center'|'top-right'|'middle-left'|'center'|'middle-right'|'bottom-left'|'bottom-center'|'bottom-right';
const anchors:Record<SelectionAnchor,readonly [number,number]>={'top-left':[0,0],'top-center':[.5,0],'top-right':[1,0],'middle-left':[0,.5],center:[.5,.5],'middle-right':[1,.5],'bottom-left':[0,1],'bottom-center':[.5,1],'bottom-right':[1,1]};
export function selectionAnchor(d:Drawing,ids:readonly string[],anchor:SelectionAnchor){
 if(!Object.prototype.hasOwnProperty.call(anchors,anchor)||!ids.length||ids.some(id=>!d.shapes.some(s=>s.id===id)))throw Error('Invalid selection anchor');
 const b=selectionBounds(d,ids),a=anchors[anchor];return {x:b.x+a[0]*b.width,y:b.y+a[1]*b.height};
}
/** Absolute positioning of a rigid selection uses the transformed bounding
 * rectangle. Internal manual wire bends move with the assembly; bends on
 * external wires remain fixed in document coordinates. */
export function placeSelection(d:Drawing,ids:readonly string[],anchor:SelectionAnchor,target:{x:number;y:number}):Drawing{
 if(![target.x,target.y].every(Number.isFinite))throw Error('Invalid target position');
 const from=selectionAnchor(d,ids,anchor),dx=target.x-from.x,dy=target.y-from.y;
 if(![dx,dy].every(Number.isFinite))throw Error('Invalid translation');
 if(dx===0&&dy===0)return d;
 const set=new Set(expandGroups(d,ids)),next={...d,shapes:d.shapes.map(s=>{
  if(!set.has(s.id))return s;const x=s.x+dx,y=s.y+dy;
  if(![x,y,x+s.width,y+s.height].every(Number.isFinite))throw Error('Invalid positioned geometry');return {...s,x,y};
 }),connectors:d.connectors.map(w=>set.has(w.from.shapeId)&&set.has(w.to.shapeId)&&w.bends!==undefined?{...w,bends:validateBends(w.bends.map(p=>({x:p.x+dx,y:p.y+dy})))}:w)};
 assertLockedUnchanged(d,next);return next;
}
/** Uniform resize about a fixed document pivot. Scale internal manual wire
 * routes with port geometry, but retain external routes and visual styles. */
export function scaleSelection(d:Drawing,ids:readonly string[],scale:number,anchor:{x:number;y:number}=selectionBounds(d,ids)):Drawing{
 if(!ids.length||ids.some(id=>!d.shapes.some(s=>s.id===id))||!Number.isFinite(scale)||scale<=0||![anchor.x,anchor.y].every(Number.isFinite))throw Error("Invalid scale");
 if(scale===1)return d;
 const set=new Set(expandGroups(d,ids)),point=(p:{x:number;y:number})=>({x:anchor.x+(p.x-anchor.x)*scale,y:anchor.y+(p.y-anchor.y)*scale});
 const next={...d,shapes:d.shapes.map(s=>{if(!set.has(s.id))return s;const {x,y}=point(s),width=s.width*scale,height=s.height*scale;if(![x,y,width,height,x+width,y+height].every(Number.isFinite)||width<.01||height<.01)throw Error("Invalid scaled geometry");return {...s,x,y,width,height};}),
 connectors:d.connectors.map(w=>set.has(w.from.shapeId)&&set.has(w.to.shapeId)&&w.bends!==undefined?{...w,bends:validateBends(w.bends.map(point))}:w)};
 assertLockedUnchanged(d,next);return next;
}
/** Mirror around an explicit vertical (x) or horizontal (y) document axis.
 * A reflected port and its internal bends use the same global transformation. */
export function mirrorSelection(d:Drawing,ids:readonly string[],axis:"x"|"y",coordinate?:number):Drawing{
 if(!['x','y'].includes(axis)||!ids.length||ids.some(id=>!d.shapes.some(s=>s.id===id)))throw Error("Invalid mirror selection");
 const set=new Set(expandGroups(d,ids)),b=selectionBounds(d,ids),v=coordinate??(axis==='x'?b.x+b.width/2:b.y+b.height/2);
 if(!Number.isFinite(v))throw Error("Invalid mirror axis");
 const point=(p:{x:number;y:number})=>axis==='x'?{x:2*v-p.x,y:p.y}:{x:p.x,y:2*v-p.y};
 const next={...d,shapes:d.shapes.map(s=>{if(!set.has(s.id))return s;const p=point({x:s.x+s.width/2,y:s.y+s.height/2}),x=p.x-s.width/2,y=p.y-s.height/2;if(![x,y,x+s.width,y+s.height].every(Number.isFinite))throw Error("Invalid mirrored geometry");return {...s,x,y,rotation:-(s.rotation??0),...(axis==='x'?{flipX:!s.flipX}:{flipY:!s.flipY})};}),
 connectors:d.connectors.map(w=>set.has(w.from.shapeId)&&set.has(w.to.shapeId)&&w.bends!==undefined?{...w,bends:validateBends(w.bends.map(point))}:w)};
 assertLockedUnchanged(d,next);return next;
}

export function reorderShapes(d:Drawing,ids:readonly string[],mode:"front"|"back"|"forward"|"backward"):Drawing{
 const set=new Set(expandGroups(d,ids)),shapes=[...d.shapes];
 if(!set.size)throw Error("Empty selection");
 if(mode==="front"||mode==="back"){const a=shapes.filter(s=>set.has(s.id)),b=shapes.filter(s=>!set.has(s.id));return {...d,shapes:mode==="front"?[...b,...a]:[...a,...b]};}
 if(mode==="forward"){for(let i=shapes.length-2;i>=0;i--)if(set.has(shapes[i].id)&&!set.has(shapes[i+1].id))[shapes[i],shapes[i+1]]=[shapes[i+1],shapes[i]];}
 else{for(let i=1;i<shapes.length;i++)if(set.has(shapes[i].id)&&!set.has(shapes[i-1].id))[shapes[i],shapes[i-1]]=[shapes[i-1],shapes[i]];}
 return {...d,shapes};
}
export function resizeSelectionCorner(d:Drawing,ids:readonly string[],corner:"nw"|"ne"|"sw"|"se",delta:{x:number;y:number}):Drawing{
 const b=selectionBounds(d,ids),hx=corner.includes("w")?-1:1,hy=corner.includes("n")?-1:1;
 const vx=hx*b.width,vy=hy*b.height;
 const scale=1+(delta.x*vx+delta.y*vy)/(vx*vx+vy*vy);
 return scaleSelection(d,ids,scale,{x:b.x+(hx<0?b.width:0),y:b.y+(hy<0?b.height:0)});
}

export function copySelection(d:Drawing,ids:readonly string[]):Drawing{
 const set=new Set(expandGroups(d,ids));return {...emptyDrawing(),shapes:d.shapes.filter(s=>set.has(s.id)),connectors:d.connectors.filter(c=>set.has(c.from.shapeId)&&set.has(c.to.shapeId))};
}
export function pasteSelection(d:Drawing,clip:Drawing,newId:()=>string,dx=20,dy=20):{drawing:Drawing;ids:string[]}{
 if(![dx,dy].every(Number.isFinite)||d.shapes.length+clip.shapes.length>2000||d.connectors.length+clip.connectors.length>4000)throw Error("Paste exceeds document limits");
 const used=new Set([...d.shapes.map(s=>s.id),...d.connectors.map(c=>c.id),...d.shapes.flatMap(s=>s.groupId?[s.groupId]:[])]);
 const fresh=()=>{const id=newId();if(!id||used.has(id))throw Error("Duplicate generated ID");used.add(id);return id;};
 const ids=new Map<string,string>(),groups=new Map<string,string>();let next=d;
 for(const s of clip.shapes){const id=fresh();ids.set(s.id,id);let groupId:string|undefined;if(s.groupId){if(!groups.has(s.groupId))groups.set(s.groupId,fresh());groupId=groups.get(s.groupId);}
 next=addShape(next,{...s,id,x:s.x+dx,y:s.y+dy,...(groupId?{groupId}:{})});}
 for(const c of clip.connectors){const from=ids.get(c.from.shapeId),to=ids.get(c.to.shapeId);if(!from||!to)throw Error("Invalid clipboard endpoint");next=connect(next,{...c,...(c.bends===undefined?{}:{bends:c.bends.map(p=>({x:p.x+dx,y:p.y+dy}))}),id:fresh(),from:{...c.from,shapeId:from},to:{...c.to,shapeId:to}});}
 return {drawing:next,ids:[...ids.values()]};
}

/** Rectangular reproduction of a selected assembly. Rows/columns include the
 * original. The gap refers to rotated selection bounds, not individual shapes.
 * Internal wires, bends, groups and styles are remapped by the clipboard path.
 * Build a candidate document; never mutate the source on capacity/geometry failure. */
export function duplicateSelectionArray(d:Drawing,ids:readonly string[],newId:()=>string,rows:number,columns:number,gapX:number,gapY:number):{drawing:Drawing;ids:string[]}{
 if(!Number.isInteger(rows)||!Number.isInteger(columns)||rows<1||columns<1||rows*columns<2||rows*columns>100||![gapX,gapY].every(v=>Number.isFinite(v)&&v>=0&&v<=1e6))throw Error("Invalid array dimensions or gap");
 if(!ids.length||ids.some(id=>!d.shapes.some(s=>s.id===id)))throw Error("Invalid selection");
 const clip=copySelection(d,ids),b=selectionBounds(d,ids),copies=rows*columns-1;
 if(d.shapes.length+copies*clip.shapes.length>2000||d.connectors.length+copies*clip.connectors.length>4000)throw Error("Array exceeds document limits");
 let next=d;const created:string[]=[];
 for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
  if(!row&&!col)continue;
  const q=pasteSelection(next,clip,newId,col*(b.width+gapX),row*(b.height+gapY));
  next=q.drawing;created.push(...q.ids);
 }
 return {drawing:next,ids:created};
}

export function renameShape(d:Drawing,id:string,label:string):Drawing{
 if(typeof label!=="string"||label.length>2000||!d.shapes.some(s=>s.id===id))throw Error("Invalid label");
 return {...d,shapes:d.shapes.map(s=>s.id===id?{...s,label}:s)};
}

export function setVisibility(d:Drawing,ids:readonly string[],visible:boolean):Drawing{
 const set=new Set(expandGroups(d,ids));if(!set.size||typeof visible!=="boolean")throw Error("Invalid visibility");
 return {...d,shapes:d.shapes.map(s=>set.has(s.id)?{...s,hidden:!visible}:s)};
}

export function setLocked(d:Drawing,ids:readonly string[],locked:boolean):Drawing{
 const set=new Set(expandGroups(d,ids));if(!set.size||typeof locked!=="boolean")throw Error("Invalid lock");
 return {...d,shapes:d.shapes.map(s=>set.has(s.id)?{...s,locked}:s)};
}
export function assertLockedUnchanged(before:Drawing,after:Drawing):void{
 const next=new Map(after.shapes.map(s=>[s.id,s]));
 for(const s of before.shapes){if(!s.locked)continue;const n=next.get(s.id);
 if(!n||JSON.stringify({...s,locked:false,hidden:false})!==JSON.stringify({...n,locked:false,hidden:false}))throw Error("Locked object cannot be edited");
 }
}

export function wirePoints(d:Drawing,w:Connector):{x:number;y:number}[]{
 return routePoints(portPosition(d,w.from),portPosition(d,w.to),w.bends);
}
export function wirePath(points:ReturnType<typeof wirePoints>):string{
 return points.map((p,i)=>{if(!i)return `M${p.x} ${p.y}`;const q=points[i-1];return p.y===q.y?`H${p.x}`:p.x===q.x?`V${p.y}`:`L${p.x} ${p.y}`;}).join(' ');
}
export function removeWire(d:Drawing,id:string):Drawing{
 if(!d.connectors.some(w=>w.id===id))throw Error("Unknown wire");
 return {...d,connectors:d.connectors.filter(w=>w.id!==id)};
}

/** Replace one endpoint without changing wire identity, style or stacking order. */
export function reconnectWire(d:Drawing,id:string,side:"from"|"to",endpoint:Endpoint):Drawing{
 const w=d.connectors.find(c=>c.id===id);
 if(!w||(side!=="from"&&side!=="to"))throw Error("Invalid wire endpoint");
 const target=d.shapes.find(s=>s.id===endpoint.shapeId);
 if(!target||target.hidden||target.locked)throw Error("Unavailable port");
 const old=d.shapes.find(s=>s.id===w[side].shapeId);
 if(old?.locked)throw Error("Locked port");
 const next={...w,[side]:{...endpoint}};
 const validated=connect({...d,connectors:[]},next).connectors[0];
 return {...d,connectors:d.connectors.map(c=>c.id===id?validated:c)};
}

export function validateBends(value:unknown):{x:number;y:number}[]{
 if(!Array.isArray(value)||value.length>64)throw Error("Invalid wire bends");
 return value.map(p=>{if(!p||typeof p!=="object"||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>1e6||Math.abs(p.y)>1e6)throw Error("Invalid bend coordinate");return {x:p.x,y:p.y};});
}
export function routePoints(a:{x:number;y:number},b:{x:number;y:number},bends?:Connector["bends"]):{x:number;y:number}[]{
 const mid=(a.x+b.x)/2;return bends===undefined?[a,{x:mid,y:a.y},{x:mid,y:b.y},b]:[a,...bends,b];
}
export function setWireBends(d:Drawing,id:string,bends:Connector["bends"]):Drawing{
 if(!d.connectors.some(w=>w.id===id))throw Error("Unknown wire");
 return {...d,connectors:d.connectors.map(w=>{if(w.id!==id)return w;const next={...w};delete next.autoRouteClearance;delete next.autoRouteAvoidWires;if(bends===undefined)delete next.bends;else next.bends=validateBends(bends);return next;})};
}

/** Move a persisted waypoint; explicit manual edits may be nonorthogonal. */
export function moveWireBend(d:Drawing,id:string,index:number,p:{x:number;y:number}):Drawing{
 const w=d.connectors.find(c=>c.id===id);
 if(!w?.bends||!Number.isInteger(index)||index<0||index>=w.bends.length)throw Error("Unknown wire waypoint");
 const bends=w.bends.map((q,i)=>i===index?{x:p.x,y:p.y}:q);
 return setWireBends(d,id,bends);
}

/** Insert a waypoint at the nearest projected point on the visible route.
 * Materialize the current route first, so editing does not discard other bends. */
export function insertWireNode(d:Drawing,id:string,point:{x:number;y:number},tolerance:number):Drawing{
 const w=d.connectors.find(q=>q.id===id);
 if(!w||![point.x,point.y,tolerance].every(Number.isFinite)||tolerance<0)throw Error('Invalid wire node');
 const points=wirePoints(d,w);let best=tolerance,segment=-1,position:{x:number;y:number}|undefined;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;if(!len)continue;
  const t=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/len));if(t<=1e-8||t>=1-1e-8)continue;
  const q={x:a.x+t*dx,y:a.y+t*dy},distance=Math.hypot(point.x-q.x,point.y-q.y);
  if(distance<=best){best=distance;segment=i;position=q;}
 }
 if(segment<0||!position)throw Error('Select the interior of a wire segment');
 const bends=points.slice(1,-1);bends.splice(segment-1,0,position);return setWireBends(d,id,bends);
}
export function removeWireNode(d:Drawing,id:string,index:number):Drawing{
 const w=d.connectors.find(q=>q.id===id);
 if(!w?.bends||!Number.isInteger(index)||index<0||index>=w.bends.length)throw Error('Invalid wire node index');
 return setWireBends(d,id,w.bends.filter((_,i)=>i!==index));
}

type WirePoint={x:number;y:number};
function roundedCorner(a:WirePoint,b:WirePoint,c:WirePoint,r:number){
 const u=Math.hypot(a.x-b.x,a.y-b.y),v=Math.hypot(c.x-b.x,c.y-b.y),cross=(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);
 if(!r||!u||!v||Math.abs(cross)<=1e-10*u*v)return null;
 const t=Math.min(r,u/2,v/2);
 return {from:{x:b.x+(a.x-b.x)*t/u,y:b.y+(a.y-b.y)*t/u},control:b,to:{x:b.x+(c.x-b.x)*t/v,y:b.y+(c.y-b.y)*t/v}};
}
function roundedWirePoints(d:Drawing,w:Connector){
 const points=wirePoints(d,w);return points.filter((q,i)=>!i||q.x!==points[i-1].x||q.y!==points[i-1].y);
}
/** Bounding boxes of the actual quadratic control hulls. The curve is
 * contained within each hull, so routing may conservatively refuse a path
 * rather than promise an unverified gap. Dynamic wires render sharp. */
export function wireCornerEnvelopes(d:Drawing,w:Connector){
 const r=w.autoRouteClearance===undefined?(w.style?.cornerRadius??0):0;if(!r)return [];
 const p=roundedWirePoints(d,w),boxes:{left:number;right:number;top:number;bottom:number}[]=[];
 for(let i=1;i<p.length-1;i++){const corner=roundedCorner(p[i-1],p[i],p[i+1],r);if(!corner)continue;const q=[corner.from,corner.control,corner.to];boxes.push({left:Math.min(...q.map(v=>v.x)),right:Math.max(...q.map(v=>v.x)),top:Math.min(...q.map(v=>v.y)),bottom:Math.max(...q.map(v=>v.y))});}
 return boxes;
}
/** Rounded manual corners use quadratic Bézier segments and never overshoot
 * half of either neighbouring segment. Dynamic obstacle routes stay sharp. */
export function connectorPath(d:Drawing,w:Connector):string{
 const points=wirePoints(d,w),r=w.autoRouteClearance===undefined?(w.style?.cornerRadius??0):0;
 if(!r)return wirePath(points);
 const p=roundedWirePoints(d,w);
 if(p.length<3)return wirePath(p);
 let path='M'+p[0].x+' '+p[0].y;
 for(let i=1;i<p.length-1;i++){
  const b=p[i],corner=roundedCorner(p[i-1],b,p[i+1],r);
  if(!corner){path+=' L'+b.x+' '+b.y;continue;}
  path+=' L'+corner.from.x+' '+corner.from.y+' Q'+b.x+' '+b.y+' '+corner.to.x+' '+corner.to.y;
 }
 const last=p[p.length-1];return path+' L'+last.x+' '+last.y;
}

/** A standalone editable vector object, using existing normalized glyph geometry. */
export function addPolyline(d:Drawing,id:string,points:readonly {x:number;y:number}[],closed=false):Drawing{
 if(points.length<2||points.length>128||points.some(p=>![p.x,p.y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6)))throw Error('Invalid polyline points');
 const all=points.filter((p,i)=>!i||p.x!==points[i-1].x||p.y!==points[i-1].y);
 if(all.length<(closed?3:2))throw Error('Insufficient distinct polyline vertices');
 const x=Math.min(...all.map(p=>p.x)),y=Math.min(...all.map(p=>p.y)),width=Math.max(1,Math.max(...all.map(p=>p.x))-x),height=Math.max(1,Math.max(...all.map(p=>p.y))-y);
 const local=all.map(p=>({x:(p.x-x)/width*100,y:(p.y-y)/height*100}));
 if(closed&&(local[0].x!==local[local.length-1].x||local[0].y!==local[local.length-1].y))local.push(local[0]);
 const glyph=local.slice(1).map((b,i)=>({kind:'line' as const,x1:local[i].x,y1:local[i].y,x2:b.x,y2:b.y}));
 return addShape(d,{id,kind:'block',x,y,width,height,label:'',ports:[],glyph});
}

/** Return contiguous standalone path vertices, including closure as a flag. */
export function polylineNodes(s:Shape):{points:{x:number;y:number}[];closed:boolean}|undefined{
 if(s.kind!=='block'||s.ports?.length!==0||!s.glyph?.length)return;
 const points:{x:number;y:number}[]=[];
 for(const p of s.glyph){if(p.kind!=='line')return;if(!points.length)points.push({x:p.x1,y:p.y1});const a=points[points.length-1];if(a.x!==p.x1||a.y!==p.y1)return;points.push({x:p.x2,y:p.y2});}
 const last=points[points.length-1],closed=points.length>3&&last.x===points[0].x&&last.y===points[0].y;
 if(closed)points.pop();return {points,closed};
}
/** Change both adjacent segments together, including the closing edge. */
export function editPolylineNode(d:Drawing,id:string,index:number,p:{x:number;y:number}):Drawing{
 const s=d.shapes.find(q=>q.id===id),path=s&&polylineNodes(s);
 if(!s||s.locked||s.hidden||!path||!Number.isInteger(index)||index<0||index>=path.points.length||![p.x,p.y].every(v=>Number.isFinite(v)&&v>=0&&v<=100))throw Error('Invalid vector node');
 const points=path.points.map((q,i)=>i===index?{...p}:q);if(path.closed)points.push(points[0]);
 const glyph=points.slice(1).map((b,i)=>({...s.glyph![i],kind:'line' as const,x1:points[i].x,y1:points[i].y,x2:b.x,y2:b.y}));
 return setCustomGlyph(d,id,glyph);
}

/** Split a selected outgoing segment at its midpoint, preserving edge appearance. */
export function insertPolylineVertex(d:Drawing,id:string,index:number):Drawing{
 const s=d.shapes.find(q=>q.id===id),path=s&&polylineNodes(s);
 if(s?.rings)return changeRingNode(d,s,index,undefined,'insert');
 if(!s||s.locked||s.hidden||!path||!Number.isInteger(index)||index<0||index>=s.glyph!.length||s.glyph!.length>=128)throw Error('Select a segment; path limit 128 edges');
 const edge=s.glyph![index];if(edge.kind!=='line')throw Error('Invalid vector segment');
 const x=(edge.x1+edge.x2)/2,y=(edge.y1+edge.y2)/2;
 return setCustomGlyph(d,id,[...s.glyph!.slice(0,index),{...edge,x2:x,y2:y},{...edge,x1:x,y1:y},...s.glyph!.slice(index+1)]);
}
/** Remove a vertex, joining adjacent edges only if their styles match. */
export function deletePolylineVertex(d:Drawing,id:string,index:number):Drawing{
 const s=d.shapes.find(q=>q.id===id),path=s&&polylineNodes(s);
 if(s?.rings)return changeRingNode(d,s,index,undefined,'delete');
 if(!s||s.locked||s.hidden||!path||!Number.isInteger(index)||index<0||index>=path.points.length||path.points.length<=(path.closed?3:2))throw Error('Cannot remove this vertex');
 const edges=s.glyph!;
 if(!path.closed&&index===0)return setCustomGlyph(d,id,edges.slice(1));
 if(!path.closed&&index===path.points.length-1)return setCustomGlyph(d,id,edges.slice(0,-1));
 const prev=(index+edges.length-1)%edges.length,a=edges[prev],b=edges[index];
 if(a.kind!=='line'||b.kind!=='line'||JSON.stringify(a.style??null)!==JSON.stringify(b.style??null))throw Error('Adjacent segment styles differ; unify them before deleting the vertex');
 const joined={...a,x2:b.x2,y2:b.y2};
 if(index===0)return setCustomGlyph(d,id,[...edges.slice(1,-1),joined]);
 return setCustomGlyph(d,id,[...edges.slice(0,prev),joined,...edges.slice(index+1)]);
}

/** True independent cubic Bézier object; all four controls are preserved
 * in normalized glyph coordinates, including coincident endpoints. */
export function addCubicPath(d:Drawing,id:string,points:readonly {x:number;y:number}[],closed=false):Drawing{
 if(points.length<4||points.length>385||(points.length-1)%3!==0||points.some(p=>![p.x,p.y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6)))throw Error('Cubic path requires 1 + 3n finite controls, at most 128 segments');
 if(closed){const a=points[0],b=points[points.length-1];if(a.x!==b.x||a.y!==b.y){if(points.length+3>385)throw Error('Closed path exceeds 128 segments');points=[...points,{x:b.x+(a.x-b.x)/3,y:b.y+(a.y-b.y)/3},{x:b.x+2*(a.x-b.x)/3,y:b.y+2*(a.y-b.y)/3},a];}}
 const x=Math.min(...points.map(p=>p.x)),y=Math.min(...points.map(p=>p.y)),width=Math.max(1,Math.max(...points.map(p=>p.x))-x),height=Math.max(1,Math.max(...points.map(p=>p.y))-y);
 const local=points.map(p=>({x:(p.x-x)/width*100,y:(p.y-y)/height*100})),glyph:GlyphPrimitive[]=[];
 for(let i=0;i<local.length-1;i+=3){const [a,b,c,e]=local.slice(i,i+4);glyph.push({kind:'cubic',x1:a.x,y1:a.y,cx1:b.x,cy1:b.y,cx2:c.x,cy2:c.y,x2:e.x,y2:e.y});}
 return addShape(d,{id,kind:'block',x,y,width,height,label:'',ports:[],glyph});
}
/** Local normalized coordinates. Ring 0 is the exterior; all other rings
 * are disjoint, strictly interior holes. Reject edits that change topology. */
const ringArea=(p:readonly VectorPoint[])=>p.reduce((sum,a,i)=>{
 const b=p[(i+1)%p.length],o=p[0];return sum+(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
},0)/2;
function insideRing(p:VectorPoint,r:readonly VectorPoint[]):boolean{
 let inside=false;
 for(let i=0,j=r.length-1;i<r.length;j=i++){
  const a=r[i],b=r[j];
  if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
 }
 return inside;
}
function validateRings(value:unknown):VectorPoint[][]{
 if(!Array.isArray(value)||value.length<2||value.length>42)throw Error('Expected an exterior and one or more holes');
 let count=0;
 const rings=value.map((ring:unknown)=>{
  if(!Array.isArray(ring)||ring.length<3||(count+=ring.length)>128)throw Error('Compound polygon limit: 128 nodes');
  return ring.map((p:VectorPoint)=>{
   if(!p||![p.x,p.y].every(n=>Number.isFinite(n)&&n>=0&&n<=100))throw Error('Invalid ring coordinate');
   return {x:p.x,y:p.y};
  });
 });
 const eps=1e-8;
 const cross=(a:VectorPoint,b:VectorPoint,c:VectorPoint)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const on=(a:VectorPoint,b:VectorPoint,p:VectorPoint)=>Math.abs(cross(a,b,p))<=eps&&
  p.x>=Math.min(a.x,b.x)-eps&&p.x<=Math.max(a.x,b.x)+eps&&p.y>=Math.min(a.y,b.y)-eps&&p.y<=Math.max(a.y,b.y)+eps;
 for(const r of rings)triangulateSimplePolygon(r);
 for(let i=1;i<rings.length;i++){
  const a=rings[i];
  if(!insideRing(a[0],rings[0]))throw Error('Hole must remain inside the exterior');
  for(let j=0;j<i;j++){
   const b=rings[j];
   if(j>0&&(insideRing(a[0],b)||insideRing(b[0],a)))throw Error('Holes cannot overlap or nest');
   for(let k=0;k<a.length;k++)for(let m=0;m<b.length;m++){
    const u=a[k],v=a[(k+1)%a.length],w=b[m],z=b[(m+1)%b.length];
    if(on(u,v,w)||on(u,v,z)||on(w,z,u)||on(w,z,v)||
     cross(u,v,w)*cross(u,v,z)<0&&cross(w,z,u)*cross(w,z,v)<0)throw Error('Polygon rings cannot intersect or touch');
   }
  }
 }
 return rings;
}
function changeRingNode(d:Drawing,s:Shape,index:number,p?:VectorPoint,mode:'move'|'insert'|'delete'='move'):Drawing{
 if(s.locked||s.hidden||!Number.isInteger(index)||index<0||!s.rings)throw Error('Invalid compound polygon node');
 let offset=index;
 const rings=s.rings.map(r=>r.slice());
 const ring=rings.find(r=>{if(offset<r.length)return true;offset-=r.length;return false;});
 if(!ring)throw Error('Invalid compound polygon node');
 if(mode==='delete')ring.splice(offset,1);
 else if(mode==='insert'){
  const a=ring[offset],b=ring[(offset+1)%ring.length];
  ring.splice(offset+1,0,{x:(a.x+b.x)/2,y:(a.y+b.y)/2});
 }else ring[offset]=p!;
 const checked=validateRings(rings);
 return {...d,shapes:d.shapes.map(q=>q.id===s.id?{...s,rings:checked}:q)};
}
export function vectorNodes(s:Shape):{points:{x:number;y:number}[];closed:boolean;cubic:boolean;ringSizes?:number[]}|undefined{
 if(s.rings)return {points:s.rings.flat(),ringSizes:s.rings.map(r=>r.length),closed:true,cubic:false};
 if(s.kind==='block'&&s.ports?.length===0&&s.glyph?.length&&s.glyph.every(p=>p.kind==='cubic')){
  const points:{x:number;y:number}[]=[];
  for(const p of s.glyph){if(p.kind!=='cubic')return;const a={x:p.x1,y:p.y1};if(!points.length)points.push(a);else if(points[points.length-1].x!==a.x||points[points.length-1].y!==a.y)return;points.push({x:p.cx1,y:p.cy1},{x:p.cx2,y:p.cy2},{x:p.x2,y:p.y2});}
  const last=points[points.length-1],first=points[0];return {points,closed:last.x===first.x&&last.y===first.y,cubic:true};
 }
 const q=polylineNodes(s);return q?{...q,cubic:false}:undefined;
}
export function editVectorNode(d:Drawing,id:string,index:number,p:{x:number;y:number},smooth=false):Drawing{
 const s=d.shapes.find(q=>q.id===id),v=s&&vectorNodes(s);if(!s||!v||s.locked||s.hidden||!Number.isInteger(index)||index<0||index>=v.points.length||![p.x,p.y].every(n=>Number.isFinite(n)&&n>=0&&n<=100))throw Error('Invalid vector node');
 if(s.rings)return changeRingNode(d,s,index,p);
 if(!v.cubic)return editPolylineNode(d,id,index,p);
 const last=v.points.length-1;if(v.closed&&index===last)index=0;
 const points=v.points.map((q,i)=>i===index?{...p}:{...q});
 if(v.closed&&index===0)points[last]={...p};
 if(smooth){
  // Move interior anchors and both attached handles together; when a handle
  // is edited, align its opposite handle without changing its length unless
  // the existing normalized bounds require shortening.
  const inside=(n:number)=>Math.max(0,Math.min(100,n));
  if(index%3===0&&(v.closed||index>0&&index<last)){
   const dx=p.x-v.points[index].x,dy=p.y-v.points[index].y;
   const prev=index===0?last-1:index-1,next=index+1,old=[v.points[prev],v.points[index],v.points[next]];
   const tx=Math.max(-Math.min(...old.map(q=>q.x)),Math.min(100-Math.max(...old.map(q=>q.x)),dx)),ty=Math.max(-Math.min(...old.map(q=>q.y)),Math.min(100-Math.max(...old.map(q=>q.y)),dy));
   for(const i of [prev,index,next])points[i]={x:inside(v.points[i].x+tx),y:inside(v.points[i].y+ty)};if(v.closed&&index===0)points[last]={...points[0]};
  }else if(index%3!==0){
   const anchor=index%3===1?index-1:index+1;let opposite=2*anchor-index;if(v.closed&&anchor===0)opposite=last-1;else if(v.closed&&anchor===last)opposite=1;
   if(opposite>=0&&opposite<points.length){
    const a=points[anchor],dx=a.x-p.x,dy=a.y-p.y,n=Math.hypot(dx,dy),old=v.points[opposite],length=Math.hypot(old.x-a.x,old.y-a.y);
    if(n===0)throw Error('Smooth control cannot coincide with its anchor');
    const ux=dx/n,uy=dy/n,limit=(a:number,u:number)=>u>0?(100-a)/u:u<0?-a/u:Infinity,l=Math.min(length,limit(a.x,ux),limit(a.y,uy));
    points[opposite]={x:inside(a.x+l*ux),y:inside(a.y+l*uy)};
   }
  }
 }
 const glyph=s.glyph!.map((old,i)=>{if(old.kind!=='cubic')throw Error('Invalid cubic path');const [a,b,c,e]=points.slice(3*i,3*i+4);return {...old,x1:a.x,y1:a.y,cx1:b.x,cy1:b.y,cx2:c.x,cy2:c.y,x2:e.x,y2:e.y};});
 return setCustomGlyph(d,id,glyph);
}

/** Move a node to a place on the page, letting the frame of the path grow when it leaves it. */
export function dragVectorNode(d:Drawing,id:string,index:number,to:{x:number;y:number},smooth=false):Drawing{
 const s=d.shapes.find(q=>q.id===id);if(!s||!vectorNodes(s)||s.locked)throw Error('Invalid vector node');
 const t=transformPoint(s,to.x,to.y,true),lo={x:Math.min(0,t.x),y:Math.min(0,t.y)},w=Math.max(s.width,t.x)-lo.x,h=Math.max(s.height,t.y)-lo.y;
 const X=(v:number)=>Math.max(0,Math.min(100,(v*s.width/100-lo.x)/w*100)),Y=(v:number)=>Math.max(0,Math.min(100,(v*s.height/100-lo.y)/h*100)),at=transformPoint(s,lo.x,lo.y),n:Shape={...s,width:w,height:h};
 if(s.rings)n.rings=s.rings.map(r=>r.map(p=>({x:X(p.x),y:Y(p.y)})));
 else n.glyph=s.glyph!.map(g=>g.kind==='line'?{...g,x1:X(g.x1),y1:Y(g.y1),x2:X(g.x2),y2:Y(g.y2)}:g.kind==='cubic'?{...g,x1:X(g.x1),y1:Y(g.y1),cx1:X(g.cx1),cy1:Y(g.cy1),cx2:X(g.cx2),cy2:Y(g.cy2),x2:X(g.x2),y2:Y(g.y2)}:g);
 const now=transformPoint(n,0,0);n.x+=at.x-now.x;n.y+=at.y-now.y;
 return editVectorNode({...d,shapes:d.shapes.map(q=>q.id===id?n:q)},id,index,{x:Math.max(0,Math.min(100,(t.x-lo.x)/w*100)),y:Math.max(0,Math.min(100,(t.y-lo.y)/h*100))},smooth);
}

/** Subdivide the outgoing cubic at t=1/2 without changing its curve. */
export function insertCubicAnchor(d:Drawing,id:string,index:number):Drawing{
 const s=d.shapes.find(q=>q.id===id),path=s&&vectorNodes(s);
 if(!s||s.locked||s.hidden||!path?.cubic||!Number.isInteger(index)||index<0||index%3!==0||index+3>=path.points.length||s.glyph!.length>=128)throw Error('Select an outgoing cubic anchor; path limit 128 segments');
 const segment=index/3,edge=s.glyph![segment];
 if(edge.kind!=='cubic')throw Error('Invalid cubic segment');
 const [p0,p1,p2,p3]=path.points.slice(index,index+4);
 const mid=(p:typeof p0,q:typeof p0)=>({x:(p.x+q.x)/2,y:(p.y+q.y)/2});
 const a=mid(p0,p1),b=mid(p1,p2),c=mid(p2,p3),v=mid(a,b),w=mid(b,c),m=mid(v,w);
 return setCustomGlyph(d,id,[...s.glyph!.slice(0,segment),
  {...edge,cx1:a.x,cy1:a.y,cx2:v.x,cy2:v.y,x2:m.x,y2:m.y},
  {...edge,x1:m.x,y1:m.y,cx1:w.x,cy1:w.y,cx2:c.x,cy2:c.y},
  ...s.glyph!.slice(segment+1)]);
}

/** Inverse of midpoint subdivision. Refuse arbitrary destructive merges:
 * reconstruct the parent, subdivide again, compare all child controls. */
export function mergeCubicAnchor(d:Drawing,id:string,index:number):Drawing{
 const s=d.shapes.find(q=>q.id===id),v=s&&vectorNodes(s);
 if(!s||s.locked||s.hidden||!v?.cubic||!Number.isInteger(index)||index%3!==0||index<3||index+3>=v.points.length)throw Error('Select an interior cubic anchor');
 const i=index/3,left=s.glyph![i-1],right=s.glyph![i];
 if(left.kind!=='cubic'||right.kind!=='cubic'||JSON.stringify(left.style??null)!==JSON.stringify(right.style??null))throw Error('Adjacent cubic styles differ');
 const [p0,l1,l2,m,r1,r2,p3]=v.points.slice(index-3,index+4);
 const p1={x:2*l1.x-p0.x,y:2*l1.y-p0.y},p2={x:2*r2.x-p3.x,y:2*r2.y-p3.y};
 const mid=(a:typeof p0,b:typeof p0)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
 const a=mid(p0,p1),b=mid(p1,p2),c=mid(p2,p3),u=mid(a,b),w=mid(b,c),center=mid(u,w);
 const same=(a:typeof p0,b:typeof p0)=>Math.hypot(a.x-b.x,a.y-b.y)<=1e-9;
 if(![p1,p2].every(q=>q.x>=0&&q.x<=100&&q.y>=0&&q.y<=100)||!same(a,l1)||!same(u,l2)||!same(center,m)||!same(w,r1)||!same(c,r2))throw Error('Cannot merge without changing curve geometry; undo subdivision or retain the anchor');
 return setCustomGlyph(d,id,[...s.glyph!.slice(0,i-1),{...left,cx1:p1.x,cy1:p1.y,cx2:p2.x,cy2:p2.y,x2:p3.x,y2:p3.y},...s.glyph!.slice(i+1)]);
}

/** Join two standalone open paths of the same kind at their closest ends.
 * Preserve all original world-space controls and per-segment stroke styles.
 * A noncoincident seam receives one explicit straight segment; no arbitrary
 * Boolean union or shape approximation. */
export function joinOpenVectors(d:Drawing,ids:readonly string[],newId:string):Drawing{
 if(ids.length!==2||ids[0]===ids[1]||d.shapes.some(s=>s.id===newId))throw Error('Select exactly two different open vector paths');
 const shapes=ids.map(id=>d.shapes.find(s=>s.id===id));
 const a=shapes[0],b=shapes[1],pa=a&&vectorNodes(a),pb=b&&vectorNodes(b);
 if(!a||!b||!pa||!pb||pa.closed||pb.closed||pa.cubic!==pb.cubic||[a,b].some(s=>s.locked||s.hidden||s.groupId||s.label||d.connectors.some(w=>w.from.shapeId===s.id||w.to.shapeId===s.id)))throw Error('Only visible, ungrouped, unlabeled, unconnected open paths of the same kind can be joined');
 const style=validateStyle(a.style??defaultStyle);
 if(shapeLayer(a)!==shapeLayer(b)||JSON.stringify(style)!==JSON.stringify(validateStyle(b.style??defaultStyle)))throw Error('Paths must share layer and object style');
 const world=(s:Shape,p:typeof pa)=>p.points.map(q=>transformPoint(s,q.x*s.width/100,q.y*s.height/100));
 const av=world(a,pa),bv=world(b,pb),distance=(p:typeof av[number],q:typeof av[number])=>Math.hypot(p.x-q.x,p.y-q.y);
 let choice={ra:false,rb:false,gap:Infinity};
 for(const ra of [false,true])for(const rb of [false,true]){const gap=distance(av[ra?0:av.length-1],bv[rb?bv.length-1:0]);if(gap<choice.gap)choice={ra,rb,gap};}
 const first=choice.ra?av.slice().reverse():av,second=choice.rb?bv.slice().reverse():bv;
 const ast=choice.ra?a.glyph!.slice().reverse():a.glyph!,bst=choice.rb?b.glyph!.slice().reverse():b.glyph!;
 const end=first[first.length-1],start=second[0],bridge=choice.gap>0;
 const controls=pa.cubic&&bridge?[{x:end.x+(start.x-end.x)/3,y:end.y+(start.y-end.y)/3},{x:end.x+2*(start.x-end.x)/3,y:end.y+2*(start.y-end.y)/3}]:[];
 const points=[...first,...controls,...(bridge?second:second.slice(1))];
 const base={...d,shapes:d.shapes.filter(s=>s.id!==a.id&&s.id!==b.id)};
 const created=pa.cubic?addCubicPath(base,newId,points):addPolyline(base,newId,points);
 const joined=created.shapes[created.shapes.length-1],styles=[...ast.map(g=>g.style),...(bridge?[undefined]:[]),...bst.map(g=>g.style)];
 if(joined.glyph!.length!==styles.length)throw Error('Path contains degenerate or unrepresentable segment');
 const glyph=joined.glyph!.map((g,i)=>styles[i]===undefined?g:{...g,style:styles[i]});
 const result={...joined,style,...(a.layer===undefined?{}:{layer:a.layer}),glyph:validateGlyph(glyph)};
 const at=Math.min(d.shapes.indexOf(a),d.shapes.indexOf(b)),remaining=base.shapes.slice();remaining.splice(at,0,result);
 return {...d,shapes:remaining};
}

/** Split at an existing interior anchor, without changing either segment's
 * local coordinates, transform, appearance or world-space geometry.
 * Both new objects retain the original coordinate frame. */
export function splitOpenVector(d:Drawing,id:string,index:number,newId:string):Drawing{
 const s=d.shapes.find(q=>q.id===id),v=s&&vectorNodes(s);
 if(!s||!v||v.closed||s.locked||s.hidden||s.groupId||s.label||d.connectors.some(w=>w.from.shapeId===id||w.to.shapeId===id)||!newId||d.shapes.some(q=>q.id===newId))throw Error('Select an unlocked standalone open path');
 if(!Number.isInteger(index)||index<=0||index>=v.points.length-1||v.cubic&&index%3!==0)throw Error('Select an interior anchor');
 const segment=v.cubic?index/3:index;
 const a={...s,glyph:validateGlyph(s.glyph!.slice(0,segment))},b={...s,id:newId,glyph:validateGlyph(s.glyph!.slice(segment))};
 const shapes=d.shapes.flatMap(q=>q.id===id?[a,b]:[q]);
 return {...d,shapes};
}

/** Tighten a standalone path's local control-point envelope while preserving
 * world coordinates under rotation/mirror, stroke styles and path topology.
 * This is a control envelope, not the analytical extrema of a cubic. */
export function fitVectorFrame(d:Drawing,id:string):Drawing{
 const s=d.shapes.find(q=>q.id===id),v=s&&vectorNodes(s);
 if(!s||!v||s.locked||s.hidden||s.groupId||s.label||d.connectors.some(w=>w.from.shapeId===id||w.to.shapeId===id))throw Error('Select a standalone unlocked vector path');
 const p=v.points.map(q=>({x:q.x*s.width/100,y:q.y*s.height/100}));
 const xmin=Math.min(...p.map(q=>q.x)),xmax=Math.max(...p.map(q=>q.x)),ymin=Math.min(...p.map(q=>q.y)),ymax=Math.max(...p.map(q=>q.y));
 const width=Math.max(1,xmax-xmin),height=Math.max(1,ymax-ymin),left=(xmin+xmax-width)/2,top=(ymin+ymax-height)/2;
 const center=transformPoint(s,left+width/2,top+height/2);
 const clamp=(v:number)=>Math.max(0,Math.min(100,v));
 const x=(q:number)=>clamp((q*s.width/100-left)/width*100),y=(q:number)=>clamp((q*s.height/100-top)/height*100);
 if(s.rings){const rings=validateRings(s.rings.map(r=>r.map(p=>({x:x(p.x),y:y(p.y)}))));const next={...s,x:center.x-width/2,y:center.y-height/2,width,height,rings};return {...d,shapes:d.shapes.map(q=>q.id===id?next:q)};}
 const glyph=s.glyph!.map(g=>{if(g.kind==='line')return {...g,x1:x(g.x1),y1:y(g.y1),x2:x(g.x2),y2:y(g.y2)};
 if(g.kind==='cubic')return {...g,x1:x(g.x1),y1:y(g.y1),cx1:x(g.cx1),cy1:y(g.cy1),cx2:x(g.cx2),cy2:y(g.cy2),x2:x(g.x2),y2:y(g.y2)};throw Error('Unsupported path segment');});
 const next={...s,x:center.x-width/2,y:center.y-height/2,width,height,glyph:validateGlyph(glyph)};
 return {...d,shapes:d.shapes.map(q=>q.id===id?next:q)};
}

/** Convex polygon intersection (Sutherland–Hodgman clipping).
 * Reject curved, concave, self-intersecting or degenerate inputs rather than
 * approximate them. Keep original objects, add the overlap as a new shape. */
export function intersectConvexVectors(d:Drawing,ids:readonly string[],newId:string,difference=false,union=false):Drawing{
 if(ids.length!==2||ids[0]===ids[1]||d.shapes.length>=2000||!newId||d.shapes.some(s=>s.id===newId))throw Error('Select exactly two different closed polygons');
 const a=d.shapes.find(s=>s.id===ids[0]),b=d.shapes.find(s=>s.id===ids[1]);
 if(!a||!b||[a,b].some(s=>s.hidden||s.locked||s.groupId||s.label)||shapeLayer(a)!==shapeLayer(b))throw Error('Choose unlocked standalone polygons on the same layer');
 type P={x:number;y:number};
 const world=(s:Shape):P[]=>{const p=polylineNodes(s);if(!p?.closed)throw Error('Only closed straight-sided convex polygons are supported');return p.points.map(v=>transformPoint(s,v.x*s.width/100,v.y*s.height/100));};
 const aa=world(a),bb=world(b),all=[...aa,...bb];
 if(all.some(p=>![p.x,p.y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6)))throw Error('Coordinates exceed drawing limits');
 const origin=all[0],scale=Math.max(1,...all.map(p=>Math.max(Math.abs(p.x-origin.x),Math.abs(p.y-origin.y))));
 const normalized=(ps:P[])=>ps.map(p=>({x:(p.x-origin.x)/scale,y:(p.y-origin.y)/scale}));
 const cross=(a:P,b:P,c:P)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const eps=1e-12,dist=(a:P,b:P)=>Math.hypot(a.x-b.x,a.y-b.y);
 const area=(ps:P[])=>ps.reduce((s,p,i)=>{const q=ps[(i+1)%ps.length];return s+p.x*q.y-p.y*q.x;},0)/2;
 const convex=(ps:P[])=>{const ar=area(ps);if(Math.abs(ar)<=eps)throw Error('Degenerate polygon');const oriented=ar>0?ps:ps.slice().reverse();
 for(let i=0;i<oriented.length;i++){const u=oriented[i],v=oriented[(i+1)%oriented.length];if(dist(u,v)<=eps||oriented.some((p,j)=>j!==i&&j!==(i+1)%oriented.length&&cross(u,v,p)<=eps))throw Error('Polygon must be strictly convex with no repeated or collinear vertices');}return oriented;};
 let out=convex(normalized(aa));const clip=convex(normalized(bb)),pieces:P[][]=union?[clip]:[];
 const clean=(ps:P[])=>{const q=ps.filter((p,i)=>!i||dist(p,ps[i-1])>eps);if(q.length>1&&dist(q[0],q[q.length-1])<=eps)q.pop();let changed=true;while(changed&&q.length>3){changed=false;for(let i=0;i<q.length;i++){const a=q[(i+q.length-1)%q.length],b=q[i],c=q[(i+1)%q.length];if(Math.abs(cross(a,b,c))<=eps&&(b.x-a.x)*(b.x-c.x)+(b.y-a.y)*(b.y-c.y)<=0){q.splice(i,1);changed=true;break;}}}return q;};
 // The outside portion for each successive clip edge is disjoint in
 // interior from earlier pieces. Their union is A minus B, including
 // a contained B (represented as separate convex pieces, not a hole path).
 const half=(input:P[],u:P,v:P,inside:boolean)=>{const part:P[]=[];for(let j=0;j<input.length;j++){const p=input[j],q=input[(j+1)%input.length],dp=cross(u,v,p),dq=cross(u,v,q),pin=inside?dp>=0:dp<=0,qin=inside?dq>=0:dq<=0;if(pin!==qin){const t=dp/(dp-dq);part.push({x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y)});}if(qin)part.push(q);}return clean(part);};
 for(let i=0;i<clip.length&&out.length;i++){const u=clip[i],v=clip[(i+1)%clip.length];if(difference||union){const part=half(out,u,v,false);if(part.length>=3&&Math.abs(area(part))>eps)pieces.push(part);}out=half(out,u,v,true);}
 if(!difference&&!union&&out.length>=3&&Math.abs(area(out))>eps)pieces.push(out);
 if(!pieces.length)throw Error(difference?'No positive-area polygon difference':'No positive-area polygon intersection');
 if(d.shapes.length+pieces.length>2000||pieces.some(p=>p.length>128))throw Error('Result exceeds vector limits');
 let next=d;const style=validateStyle(a.style??defaultStyle);
 for(const [i,piece] of pieces.entries()){const id=i===0?newId:newId+'-'+i;if(next.shapes.some(s=>s.id===id))throw Error('Result ID collision');const points=piece.map(p=>({x:origin.x+p.x*scale,y:origin.y+p.y*scale}));next=addPolyline(next,id,points,true);next={...next,shapes:next.shapes.map(s=>s.id===id?{...s,style,...(a.layer===undefined?{}:{layer:a.layer})}:s)};}
 return next;
}

/** Union of two convex regions, represented by B and disjoint interiors
 * partitioning A minus B. Internal seams remain editable; not a merged outline. */
export function unionConvexVectors(d:Drawing,ids:readonly string[],newId:string):Drawing{return intersectConvexVectors(d,ids,newId,true,true);}

/** Ear clipping of a simple polygon in world coordinates. Rejects
 * self intersections and degenerate input before producing triangles.
 * Foundation for concave polygon boolean partitioning. */
export function triangulateSimplePolygon(points:readonly {x:number;y:number}[]){
 type P={x:number;y:number};const n=points.length;if(n<3||n>128||points.some(p=>![p.x,p.y].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e6)))throw Error('Invalid polygon');
 const o=points[0],scale=Math.max(1,...points.map(p=>Math.max(Math.abs(p.x-o.x),Math.abs(p.y-o.y)))),p=points.map(v=>({x:(v.x-o.x)/scale,y:(v.y-o.y)/scale})),eps=1e-12;
 const cross=(a:P,b:P,c:P)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const on=(a:P,b:P,c:P)=>Math.abs(cross(a,b,c))<=eps&&c.x>=Math.min(a.x,b.x)-eps&&c.x<=Math.max(a.x,b.x)+eps&&c.y>=Math.min(a.y,b.y)-eps&&c.y<=Math.max(a.y,b.y)+eps;
 for(let i=0;i<n;i++){const a=p[i],b=p[(i+1)%n];if(Math.hypot(a.x-b.x,a.y-b.y)<=eps)throw Error('Repeated vertex');for(let j=i+1;j<n;j++){if(j===i+1||i===0&&j===n-1)continue;const c=p[j],d=p[(j+1)%n];if(on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b)||cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)throw Error('Self-intersecting polygon');}}
 const area=p.reduce((s,v,i)=>s+v.x*p[(i+1)%n].y-v.y*p[(i+1)%n].x,0);if(Math.abs(area)<=eps)throw Error('Degenerate polygon');
 const ids=Array.from({length:n},(_,i)=>area>0?i:n-1-i),out:P[][]=[];
 while(ids.length>3){let found=false;for(let i=0;i<ids.length;i++){const a=ids[(i+ids.length-1)%ids.length],b=ids[i],c=ids[(i+1)%ids.length];if(cross(p[a],p[b],p[c])<=eps)continue;if(ids.some(k=>k!==a&&k!==b&&k!==c&&cross(p[a],p[b],p[k])>=-eps&&cross(p[b],p[c],p[k])>=-eps&&cross(p[c],p[a],p[k])>=-eps))continue;out.push([points[a],points[b],points[c]].map(v=>({...v})));ids.splice(i,1);found=true;break;}if(!found)throw Error('Polygon cannot be triangulated');}
 if(cross(p[ids[0]],p[ids[1]],p[ids[2]])<=eps)throw Error('Degenerate final triangle');out.push(ids.map(i=>({...points[i]})));return out;
}

/** Cancel shared partition edges, splitting at every T-junction first.
 * Use the same normalized tolerance and bound potentially quadratic work. */
function traceBooleanOutlines(pieces:VectorPoint[][],eps:number):VectorPoint[][][]|undefined{
 const count=pieces.reduce((n,p)=>n+p.length,0);
 if(count*count>200000)return;
 const vertices:VectorPoint[]=[];
 const dist=(a:VectorPoint,b:VectorPoint)=>Math.hypot(a.x-b.x,a.y-b.y);
 const key=(p:VectorPoint)=>{
  const i=vertices.findIndex(v=>dist(v,p)<=eps);
  if(i>=0)return i;
  vertices.push(p);return vertices.length-1;
 };
 const ids=pieces.map(p=>p.map(key));
 const edges=new Map<string,[number,number]>();
 for(const poly of ids)for(let i=0;i<poly.length;i++){
  const u=poly[i],v=poly[(i+1)%poly.length];
  if(u===v)continue;
  const a=vertices[u],b=vertices[v],dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy;
  const hits=vertices.map((p,k)=>({k,t:((p.x-a.x)*dx+(p.y-a.y)*dy)/l})).filter(({k,t})=>
   k!==u&&k!==v&&t>0&&t<1&&dist(vertices[k],{x:a.x+t*dx,y:a.y+t*dy})<=eps
  ).sort((a,b)=>a.t-b.t);
  const part=[u,...hits.map(h=>h.k),v];
  for(let j=0;j+1<part.length;j++){
   const a=part[j],b=part[j+1],forward=a+':'+b,reverse=b+':'+a;
   if(edges.has(reverse))edges.delete(reverse);
   else if(edges.has(forward))return;
   else edges.set(forward,[a,b]);
  }
 }
 const outgoing=new Map<number,number[]>();
 for(const [a,b] of edges.values())outgoing.set(a,[...(outgoing.get(a)??[]),b]);
 const todo=new Set(edges.keys()),rings:VectorPoint[][]=[];
 const angle=(a:number,b:number)=>Math.atan2(vertices[b].y-vertices[a].y,vertices[b].x-vertices[a].x);
 while(todo.size){
  const [first,second]=edges.get(todo.values().next().value!)!,ring:VectorPoint[]=[],seen=new Set<number>();
  let a=first,b=second;
  do{
   if(seen.has(a)||!todo.delete(a+':'+b))return;
   seen.add(a);ring.push(vertices[a]);
   const reverse=angle(b,a),options=outgoing.get(b);
   if(!options?.length)return;
   // Follow the filled face on the left. At a point contact, turn around
   // that face instead of splicing both contours into a self-touching ring.
   const clockwise=(k:number)=>(reverse-angle(b,k)+2*Math.PI)%(2*Math.PI);
   const next=options.reduce((best,k)=>clockwise(k)<clockwise(best)?k:best);
   a=b;b=next;
  }while(a!==first||b!==second);
  let changed=true;
  while(changed&&ring.length>3){
   changed=false;
   for(let i=0;i<ring.length;i++){
    const a=ring[(i+ring.length-1)%ring.length],b=ring[i],c=ring[(i+1)%ring.length];
    if(Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))<=eps&&
     (b.x-a.x)*(b.x-c.x)+(b.y-a.y)*(b.y-c.y)<=0){ring.splice(i,1);changed=true;break;}
   }
  }
  if(ring.length<3||Math.abs(ringArea(ring))<=eps)return;
  rings.push(ring);
 }
 if(!rings.length||Math.abs(rings.reduce((s,p)=>s+ringArea(p),0)-pieces.reduce((s,p)=>s+ringArea(p),0))>eps*Math.max(10,pieces.length))return;
 const outer=rings.filter(r=>ringArea(r)>0).map(r=>[r]);
 for(const hole of rings.filter(r=>ringArea(r)<0)){
  const owner=outer.filter(([p])=>insideRing(hole[0],p)).sort(([a],[b])=>ringArea(a)-ringArea(b))[0];
  if(!owner)return;
  owner.push(hole);
 }
 return outer;
}

/** Intersection of arbitrary simple straight-sided polygons via disjoint
 * triangle pairs. Result is a partition, not a merged compound outline. */
export function intersectSimpleVectors(d:Drawing,ids:readonly string[],newId:string,mode:'intersection'|'difference'|'union'|'xor'='intersection'):Drawing{
 if(ids.length!==2||ids[0]===ids[1]||!newId||d.shapes.some(s=>s.id===newId))throw Error('Select exactly two polygons');
 const a=d.shapes.find(s=>s.id===ids[0]),b=d.shapes.find(s=>s.id===ids[1]);
 if(!a||!b||[a,b].some(s=>s.hidden||s.locked||s.groupId||s.label)||shapeLayer(a)!==shapeLayer(b))throw Error('Choose unlocked standalone polygons on the same layer');
 type P={x:number;y:number};
 const world=(s:Shape):P[][]=>{const rings=s.rings?validateRings(s.rings):undefined,p=rings?undefined:polylineNodes(s);if(!rings&&!p?.closed)throw Error('Only closed straight-sided polygons');return (rings??[p!.points]).map(r=>r.map(v=>transformPoint(s,v.x*s.width/100,v.y*s.height/100)));};
 const aa=world(a),bb=world(b),o=aa[0][0],scale=Math.max(1,...[...aa.flat(),...bb.flat()].map(p=>Math.max(Math.abs(p.x-o.x),Math.abs(p.y-o.y))));
 const norm=(p:P)=>({x:(p.x-o.x)/scale,y:(p.y-o.y)/scale}),eps=1e-12;
 const cross=(a:P,b:P,c:P)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const area=(p:P[])=>p.reduce((s,v,i)=>s+v.x*p[(i+1)%p.length].y-v.y*p[(i+1)%p.length].x,0)/2;
 const dist=(a:P,b:P)=>Math.hypot(a.x-b.x,a.y-b.y);
 const pieces:P[][]=[];
 const limit=2000-d.shapes.length,valid=(p:P[])=>p.length>=3&&area(p)>eps;
 const half=(p:P[],u:P,v:P,inside:boolean)=>{const q:P[]=[];for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],da=cross(u,v,a),db=cross(u,v,b),ain=inside?da>=0:da<=0,bin=inside?db>=0:db<=0;if(ain!==bin){const t=da/(da-db);q.push({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)});}if(bin)q.push(b);}const clean=q.filter((v,i)=>!i||dist(v,q[i-1])>eps);if(clean.length>1&&dist(clean[0],clean[clean.length-1])<=eps)clean.pop();return clean;};
 const put=(p:P[])=>{if(valid(p)){pieces.push(p);if(pieces.length>limit)throw Error('Result exceeds drawing capacity');}};
 // A compound region is the exterior's disjoint convex pieces minus all
 // hole triangles. Clip against every edge (pieces may have >3 vertices).
 let operations=0;
 const subtract=(from:P[][],clips:P[][]):P[][]=>{let remaining=from;for(const y of clips){const next:P[][]=[];for(const x of remaining){if(++operations>200000)throw Error('Boolean operation exceeds computation capacity');let p=x;for(let j=0;j<y.length&&valid(p);j++){const u=y[j],v=y[(j+1)%y.length],outside=half(p,u,v,false);if(valid(outside))next.push(outside);p=half(p,u,v,true);if(next.length>2000)throw Error('Result exceeds drawing capacity');}}remaining=next;if(!remaining.length)break;}return remaining;};
 const partition=(rings:P[][])=>{let out=triangulateSimplePolygon(rings[0]).map(t=>t.map(norm));for(const hole of rings.slice(1))out=subtract(out,triangulateSimplePolygon(hole).map(t=>t.map(norm)));return out;};
 const ta=partition(aa),tb=partition(bb);
 if(mode==='intersection'){for(const x of ta)for(const y of tb){if(++operations>200000)throw Error('Boolean operation exceeds computation capacity');let p=x.slice();for(let j=0;j<y.length&&p.length;j++)p=half(p,y[j],y[(j+1)%y.length],true);put(p);}}
 else {if(mode==='union')for(const y of tb)put(y);for(const p of subtract(ta,tb))put(p);if(mode==='xor')for(const p of subtract(tb,ta))put(p);}
 if(!pieces.length)throw Error('No positive-area polygon result');
 const style=validateStyle(a.style??defaultStyle);
 const worldPoint=(p:P)=>({x:o.x+p.x*scale,y:o.y+p.y*scale});
 const outlines=traceBooleanOutlines(pieces,eps);
 if(outlines){
  try{
   let next=d;
   for(const [i,rings] of outlines.entries()){
    const id=i===0?newId:newId+'-'+i;
    const world=rings.map(r=>r.map(worldPoint));
    const source=addPolyline(emptyDrawing(),id,world[0],true).shapes[0];
    const appearance={style,...(a.layer===undefined?{}:{layer:a.layer})};
    if(rings.length===1){
     triangulateSimplePolygon(world[0]);
     next=addShape(next,{...source,...appearance});
    }else{
     const {glyph,...frame}=source;
     const local=(n:number)=>Math.min(100,Math.max(0,n));
     next=addShape(next,{...frame,...appearance,rings:world.map(r=>r.map(p=>({
      x:local((p.x-frame.x)/frame.width*100),y:local((p.y-frame.y)/frame.height*100)
     })))});
    }
   }
   return next;
  }catch{/* Preserve the disjoint pieces if a touching or ill-conditioned ring cannot be represented. */}
 }
 // Merge pieces sharing a complete opposite edge. Validate the candidate
 // as a simple polygon and retain partitions where a hole or T-junction
 // cannot be represented by this native shape model.
 let work=0,changed=true;const near=(a:P,b:P)=>dist(a,b)<=eps;
 const splitAt=(poly:P[],other:P[])=>{const out:P[]=[];for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;out.push(a);if(len<=eps*eps)continue;const hits=other.map(v=>({v,t:((v.x-a.x)*dx+(v.y-a.y)*dy)/len})).filter(({v,t})=>t>eps&&t<1-eps&&dist(v,{x:a.x+t*dx,y:a.y+t*dy})<=eps).sort((a,b)=>a.t-b.t);for(const h of hits)if(!near(out[out.length-1],h.v)&&!near(b,h.v))out.push(h.v);}return out;};
 while(changed&&work<200000){changed=false;outer:for(let i=0;i<pieces.length;i++)for(let j=i+1;j<pieces.length;j++){if(++work>200000)break outer;const originalA=pieces[i],originalB=pieces[j];if((work+=originalA.length*originalB.length)>200000)break outer;const a=splitAt(originalA,originalB),b=splitAt(originalB,originalA);
 // Cancel all reversed shared subedges, not just one. Multiple adjacent
 // subedges are common when triangles or T-junctions partition a boundary.
 const vertices:P[]=[],key=(p:P)=>{const i=vertices.findIndex(v=>near(v,p));if(i>=0)return i;vertices.push(p);return vertices.length-1;};
 const edges=new Map<string,[number,number]>();let shared=0,ambiguous=false;
 for(const poly of [a,b])for(let k=0;k<poly.length;k++){const u=key(poly[k]),v=key(poly[(k+1)%poly.length]);if(u===v)continue;const forward=u+':'+v,reverse=v+':'+u;if(edges.has(reverse)){edges.delete(reverse);shared++;}else if(edges.has(forward)){ambiguous=true;}else edges.set(forward,[u,v]);}
 if(!shared||ambiguous||edges.size<3)continue;
 const outgoing=new Map<number,number>(),incoming=new Set<number>();for(const [u,v] of edges.values()){if(outgoing.has(u)||incoming.has(v)){ambiguous=true;break;}outgoing.set(u,v);incoming.add(v);}
 if(ambiguous)continue;
 const first=edges.values().next().value![0],p:P[]=[];let current=first;const seen=new Set<number>();
 while(!seen.has(current)&&outgoing.has(current)){seen.add(current);p.push(vertices[current]);current=outgoing.get(current)!;}
 // Require one closed simple ring; preserve partitions for holes or touching components.
 if(current!==first||seen.size!==edges.size)continue;
 let removed=true;while(removed&&p.length>3){removed=false;for(let m=0;m<p.length;m++){const u=p[(m+p.length-1)%p.length],v=p[m],w=p[(m+1)%p.length];if(Math.abs(cross(u,v,w))<=eps&&(v.x-u.x)*(v.x-w.x)+(v.y-u.y)*(v.y-w.y)<=0){p.splice(m,1);removed=true;break;}}}
 if(p.length>128||Math.abs(area(p)-area(originalA)-area(originalB))>eps*10)continue;
 try{triangulateSimplePolygon(p.map(v=>({x:o.x+v.x*scale,y:o.y+v.y*scale})));}catch{continue;}
 pieces[i]=p;pieces.splice(j,1);changed=true;break outer;
 }}
 let next=d;
 for(const [i,piece] of pieces.entries()){const id=i===0?newId:newId+'-'+i;if(next.shapes.some(s=>s.id===id))throw Error('Result ID collision');next=addPolyline(next,id,piece.map(p=>({x:o.x+p.x*scale,y:o.y+p.y*scale})),true);next={...next,shapes:next.shapes.map(s=>s.id===id?{...s,style,...(a.layer===undefined?{}:{layer:a.layer})}:s)};}return next;
}

/** Optional destructive boolean edit is atomic, undoable by the editor and
 * rejects connected operands rather than deleting existing RF wiring. */
export function booleanVectors(d:Drawing,ids:readonly string[],newId:string,mode:'intersection'|'difference'|'union'|'xor',replaceOperands=false):Drawing{
 if(replaceOperands&&d.connectors.some(c=>ids.includes(c.from.shapeId)||ids.includes(c.to.shapeId)))throw Error('Connected operands cannot be replaced');
 const next=intersectSimpleVectors(d,ids,newId,mode);if(!replaceOperands)return next;const source=new Set(ids);return {...next,shapes:next.shapes.filter(s=>!source.has(s.id))};
}

/** Reverse a standalone vector while preserving every segment's world geometry and style. */
export function reverseVector(d:Drawing,id:string):Drawing{
 const s=d.shapes.find(q=>q.id===id),v=s&&vectorNodes(s);if(!s||!v||s.locked||s.hidden||s.groupId||s.label||d.connectors.some(w=>w.from.shapeId===id||w.to.shapeId===id))throw Error('Select an unlocked standalone vector');
 if(s.rings){const rings=validateRings(s.rings.map(r=>r.slice().reverse()));return {...d,shapes:d.shapes.map(q=>q.id===id?{...s,rings}:q)};}
 const glyph=s.glyph!.slice().reverse().map(g=>{if(g.kind==='line')return {...g,x1:g.x2,y1:g.y2,x2:g.x1,y2:g.y1};if(g.kind==='cubic')return {...g,x1:g.x2,y1:g.y2,cx1:g.cx2,cy1:g.cy2,cx2:g.cx1,cy2:g.cy1,x2:g.x1,y2:g.y1};throw Error('Unsupported path segment');});return {...d,shapes:d.shapes.map(q=>q.id===id?{...s,glyph:validateGlyph(glyph)}:q)};
}

/** Close an existing open path with an explicit straight closing segment,
 * or open a closed path by removing the selected outgoing segment. */
export function changeVectorClosure(d:Drawing,id:string,close:boolean,edgeIndex=0):Drawing{
 const s=d.shapes.find(q=>q.id===id),v=s&&vectorNodes(s);if(s?.rings)throw Error('This operation requires a single contour');if(!s||!v||s.locked||s.hidden||s.groupId||s.label||d.connectors.some(w=>w.from.shapeId===id||w.to.shapeId===id))throw Error('Select an unlocked standalone vector');if(v.closed===close)return d;
 const edges=s.glyph!,first=v.points[0],last=v.points[v.points.length-1];let glyph:GlyphPrimitive[];
 if(close){if(edges.length>=128||!v.cubic&&v.points.length<3||first.x===last.x&&first.y===last.y)throw Error('Cannot close this path');const base={x1:last.x,y1:last.y,x2:first.x,y2:first.y};glyph=[...edges,v.cubic?{kind:'cubic',...base,cx1:last.x+(first.x-last.x)/3,cy1:last.y+(first.y-last.y)/3,cx2:last.x+2*(first.x-last.x)/3,cy2:last.y+2*(first.y-last.y)/3}:{kind:'line',...base}];}
 else {if(!Number.isInteger(edgeIndex)||edgeIndex<0||edgeIndex>=edges.length||edges.length<2)throw Error('Select an outgoing edge to remove');glyph=[...edges.slice(edgeIndex+1),...edges.slice(0,edgeIndex)];}
 return {...d,shapes:d.shapes.map(q=>q.id===id?{...s,glyph:validateGlyph(glyph)}:q)};
}

/** Measure path in drawing coordinates; cubic length is bounded by the
 * chord and control polygon, refined by midpoint subdivision. */
export function measureVector(d:Drawing,id:string,tolerance=.01){
 const s=d.shapes.find(q=>q.id===id),v=s&&vectorNodes(s);if(!s||!v||!Number.isFinite(tolerance)||tolerance<=0)throw Error('Select a vector and positive tolerance');
 if(s.rings){
  let length=0,segments=0;
  for(const r of s.rings)for(let i=0;i<r.length;i++){
   const a=r[i],b=r[(i+1)%r.length];
   length+=Math.hypot((b.x-a.x)*s.width/100,(b.y-a.y)*s.height/100);segments++;
  }
  if(!Number.isFinite(length))throw Error('Length overflow');
  return {length,lower:length,upper:length,errorBound:0,closed:true,segments};
 }
 const p=v.points.map(q=>transformPoint(s,q.x*s.width/100,q.y*s.height/100));type P=typeof p[number];const dist=(a:P,b:P)=>Math.hypot(a.x-b.x,a.y-b.y),mid=(a:P,b:P)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});let lower=0,upper=0,work=0;const segment=(a:P,b:P,c:P,e:P,tol:number,depth:number)=>{const lo=dist(a,e),hi=dist(a,b)+dist(b,c)+dist(c,e);if(++work>100000)throw Error('Path measurement capacity exceeded');if(hi-lo<=tol||depth>=20){lower+=lo;upper+=hi;return;}const x=mid(a,b),y=mid(b,c),z=mid(c,e),u=mid(x,y),w=mid(y,z),m=mid(u,w);segment(a,x,u,m,tol/2,depth+1);segment(m,w,z,e,tol/2,depth+1);};if(v.cubic){for(let i=0;i+3<p.length;i+=3)segment(p[i],p[i+1],p[i+2],p[i+3],tolerance/((p.length-1)/3),0);}else{for(let i=1;i<p.length;i++)lower+=dist(p[i-1],p[i]);if(v.closed)lower+=dist(p[p.length-1],p[0]);upper=lower;}return {length:(lower+upper)/2,lower,upper,errorBound:(upper-lower)/2,closed:v.closed,segments:s.glyph!.length};
}

/** Exact enclosed area of a simple polygon, or signed algebraic area of a
 * closed cubic path (Green's theorem). Cubic self-intersection is not certified. */
export function measureVectorArea(d:Drawing,id:string){const s=d.shapes.find(q=>q.id===id),v=s&&vectorNodes(s);if(!s||!v?.closed)throw Error('Select a closed vector');
 if(s.rings){
  const [outer,...holes]=s.rings.map(ringArea);
  const area=(Math.abs(outer)-holes.reduce((sum,h)=>sum+Math.abs(h),0))*(s.width/100)*(s.height/100);
  if(!Number.isFinite(area))throw Error('Area overflow');
  return {area,signedArea:area*Math.sign(outer)*(!!s.flipX===!!s.flipY?1:-1),kind:'compound-polygon'};
 }
 const p=v.points.map(q=>transformPoint(s,q.x*s.width/100,q.y*s.height/100)),origin=p[0],local=p.map(q=>({x:q.x-origin.x,y:q.y-origin.y}));let signed=0;if(!v.cubic){triangulateSimplePolygon(p);for(let i=0;i<local.length;i++){const a=local[i],b=local[(i+1)%local.length];signed+=(a.x*b.y-a.y*b.x)/2;}}else{for(let i=0;i+3<local.length;i+=3){const a=local.slice(i,i+4),coef=(k:'x'|'y')=>[a[0][k],3*(a[1][k]-a[0][k]),3*(a[2][k]-2*a[1][k]+a[0][k]),a[3][k]-3*a[2][k]+3*a[1][k]-a[0][k]],x=coef('x'),y=coef('y');for(let j=0;j<4;j++)for(let k=1;k<4;k++)signed+=(x[j]*k*y[k]-y[j]*k*x[k])/(2*(j+k));}}if(!Number.isFinite(signed))throw Error('Area overflow');return {area:Math.abs(signed),signedArea:signed,kind:v.cubic?'algebraic':'simple-polygon'};}

/** Tight world-space geometry bounds; cubic extrema are evaluated analytically.
 * Does not include stroke width, labels or connector decorations. */
export function measureVectorBounds(d:Drawing,id:string){const s=d.shapes.find(q=>q.id===id),v=s&&vectorNodes(s);if(!s||!v)throw Error('Select a vector');const p=v.points.map(q=>transformPoint(s,q.x*s.width/100,q.y*s.height/100));let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;const put=(q:{x:number;y:number})=>{left=Math.min(left,q.x);right=Math.max(right,q.x);top=Math.min(top,q.y);bottom=Math.max(bottom,q.y);};if(!v.cubic)p.forEach(put);else for(let i=0;i+3<p.length;i+=3){const [a,b,c,e]=p.slice(i,i+4);put(a);put(e);const roots=(k:'x'|'y')=>{const u=b[k]-a[k],w=c[k]-b[k],z=e[k]-c[k],A=u-2*w+z,B=2*(w-u),C=u,scale=Math.max(Math.abs(A),Math.abs(B),Math.abs(C));if(!scale)return [];const aa=A/scale,bb=B/scale,cc=C/scale;if(Math.abs(aa)<1e-14)return Math.abs(bb)<1e-14?[]:[-cc/bb];const disc=bb*bb-4*aa*cc;if(disc<0)return [];const q=-.5*(bb+(bb>=0?1:-1)*Math.sqrt(disc));return q===0?[-bb/(2*aa)]:[q/aa,cc/q];};for(const t of [...roots('x'),...roots('y')])if(t>0&&t<1){const u=1-t;put({x:u**3*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t**3*e.x,y:u**3*a.y+3*u*u*t*b.y+3*u*t*t*c.y+t**3*e.y});}}if(![left,right,top,bottom].every(Number.isFinite))throw Error('Invalid vector bounds');return {left,right,top,bottom,width:right-left,height:bottom-top};}

/** Remove one selected hole, optionally leaving its original world outline
 * as a new independent closed vector. Other contours and object identity
 * are unchanged; a final hole turns the exterior into a simple polygon. */
export function editCompoundHole(d:Drawing,id:string,ringIndex:number,extractId?:string):Drawing{
 const s=d.shapes.find(q=>q.id===id);
 if(!s?.rings||s.hidden||s.locked||s.groupId||s.label||d.connectors.some(w=>w.from.shapeId===id||w.to.shapeId===id))throw Error('Select an unlocked standalone compound polygon');
 if(!Number.isInteger(ringIndex)||ringIndex<1||ringIndex>=s.rings.length)throw Error('Select a hole contour');
 if(extractId!==undefined&&(!extractId||d.shapes.some(q=>q.id===extractId)||d.shapes.length>=2000))throw Error('Invalid extracted contour ID or capacity');
 const source=validateRings(s.rings),hole=source[ringIndex],remaining=source.filter((_,i)=>i!==ringIndex);
 let updated:Shape;
 if(remaining.length>1)updated={...s,rings:validateRings(remaining)};
 else{
  const {rings:unused,...frame}=s;void unused;
  const glyph:GlyphPrimitive[]=remaining[0].map((a,i)=>{const b=remaining[0][(i+1)%remaining[0].length];return {kind:'line',x1:a.x,y1:a.y,x2:b.x,y2:b.y};});
  updated={...frame,glyph:validateGlyph(glyph)};
 }
 let next={...d,shapes:d.shapes.map(q=>q.id===id?updated:q)};
 if(extractId){const world=hole.map(p=>transformPoint(s,p.x*s.width/100,p.y*s.height/100));next=addPolyline(next,extractId,world,true);next={...next,shapes:next.shapes.map(q=>q.id===extractId?{...q,...(s.style?{style:s.style}:{}),...(s.layer?{layer:s.layer}:{})}:q)};}
 return next;
}


