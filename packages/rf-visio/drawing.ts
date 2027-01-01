import {familyStack,isFontFamily,type FontFamily} from "../format/fonts";
/** RF engineering drawing model. No dependency on calibration or DOM. */
import {symbols,spec,type Port,type SymbolKind} from "./symbols";
import {type ArrowHead,type LineType,isLineType,validateHead} from "./line-ends";
import {type PageSetup,validatePageSetup} from "./page-setup";
export {symbols,type Port,type SymbolKind} from "./symbols";
/** The three generic families of earlier drawings, or a named family shared with charts. */
export type DrawingFont="sans-serif"|"serif"|"monospace"|FontFamily;
export const isDrawingFont=(v:unknown):v is DrawingFont=>v==='sans-serif'||v==='serif'||v==='monospace'||isFontFamily(v);
export const drawingFontStack=(v:DrawingFont):string=>isFontFamily(v)?familyStack(v):v;
/** The end of an open line: cut off straight, or with a round tip. */
export const LINE_CAPS=["flat","round"] as const;
export type LineCap=typeof LINE_CAPS[number];
const capOf=(v:unknown):LineCap=>{if(!LINE_CAPS.includes(v as LineCap))throw Error("Invalid line end");return v as LineCap};
export type ShapeStyle={stroke:string;strokeWidth:number;lineType:LineType;fill:string;opacity:number;fontSize:number;textColor:string;fontFamily?:DrawingFont;textAlign?:"left"|"center"|"right";bold?:true;italic?:true;/** Ends of an open line; without `cap` round where it stands free. */startHead?:ArrowHead;endHead?:ArrowHead;cap?:LineCap};
export const defaultStyle:Readonly<ShapeStyle>=Object.freeze({stroke:"#243247",strokeWidth:2,lineType:"solid",fill:"none",opacity:1,fontSize:12,textColor:"#243247",fontFamily:"sans-serif",textAlign:"center"});
export function validateStyle(value:unknown):ShapeStyle{
 if(!value||typeof value!=="object")throw Error("Invalid style");
 const s=value as ShapeStyle;
 const color=(x:unknown)=>typeof x==="string"&&/^#[0-9a-f]{6}$/i.test(x);
 if(!color(s.stroke)||!color(s.textColor)||!(s.fill==="none"||color(s.fill))||!isLineType(s.lineType)||!Number.isFinite(s.strokeWidth)||s.strokeWidth<.25||s.strokeWidth>20||!Number.isFinite(s.opacity)||s.opacity<0||s.opacity>1||!Number.isFinite(s.fontSize)||s.fontSize<6||s.fontSize>96)throw Error("Invalid style");
 if(s.fontFamily!==undefined&&!isDrawingFont(s.fontFamily))throw Error('Invalid font family');
 if(s.textAlign!==undefined&&!['left','center','right'].includes(s.textAlign))throw Error('Invalid text alignment');
 return {stroke:s.stroke,strokeWidth:s.strokeWidth,lineType:s.lineType,fill:s.fill,opacity:s.opacity,fontSize:s.fontSize,textColor:s.textColor,...(s.fontFamily===undefined?{}:{fontFamily:s.fontFamily}),...(s.textAlign===undefined?{}:{textAlign:s.textAlign}),...(s.bold?{bold:true as const}:{}),...(s.italic?{italic:true as const}:{}),...(s.startHead?{startHead:validateHead(s.startHead)}:{}),...(s.endHead?{endHead:validateHead(s.endHead)}:{}),...(s.cap===undefined?{}:{cap:capOf(s.cap)})};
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
 /** Only ports, name and numbers of the part: its lines are separate objects of the same group. */
 bare?:true;
 /** Own letters inside the symbol, a line for each place; without it the symbol says what it is. */
 mark?:string;
 /** Where the name stands; without it the program finds a place. */
 caption?:CaptionPlace;
 /** What the part does to a signal; read by the chain budget and shown under its name. */
 params?:PartParams;
 /** Chart that shows the measurement of this part. */
 plotId?:string;
 /** Picture of an `image` shape, embedded as PNG, JPEG or WebP. */
 image?:string};
export const CAPTION_SIDES=["below","above","left","right","inside"] as const;
export interface CaptionPlace{readonly side?:typeof CAPTION_SIDES[number];readonly dx?:number;readonly dy?:number;/** Lines are broken where the thing ends. */readonly wrap?:true}
export function validateCaption(value:unknown):CaptionPlace|undefined{
 const v=value as CaptionPlace,near=(n:unknown)=>n===undefined||typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=1e5;
 if(!v||typeof v!=="object"||v.side!==undefined&&!CAPTION_SIDES.includes(v.side)||!near(v.dx)||!near(v.dy)||v.wrap!==undefined&&v.wrap!==true)throw Error("名稱的位置不正確");
 return v.side||v.dx||v.dy||v.wrap?{...(v.side?{side:v.side}:{}),...(v.dx?{dx:v.dx}:{}),...(v.dy?{dy:v.dy}:{}),...(v.wrap?{wrap:true as const}:{})}:undefined;
}
export function placeCaption(d:Drawing,ids:readonly string[],to:CaptionPlace|undefined):Drawing{
 const set=new Set(ids),at=to&&validateCaption(to);return {...d,shapes:d.shapes.map(s=>{if(!set.has(s.id))return s;const n={...s};if(at)n.caption=at;else delete n.caption;return n;})};
}
export type PartParams={gainDb?:number;nfDb?:number;oip3Dbm?:number;freqGHz?:number;powerDbm?:number;/** The gain was read from this measured file, at this frequency. */fileId?:string;atGHz?:number;value?:string;/** Keep the numbers but do not print them on the drawing. */hidden?:true};
const PARAM_LIMITS:Record<Exclude<keyof PartParams,"value"|"hidden"|"fileId">,readonly [number,number]>={gainDb:[-200,200],nfDb:[0,200],oip3Dbm:[-200,200],freqGHz:[0,1e6],atGHz:[0,1e6],powerDbm:[-250,150]};
export function validateParams(value:unknown):PartParams|undefined{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("元件參數格式錯誤");
 const v=value as Record<string,unknown>,out:Record<string,unknown>={};
 for(const k of Object.keys(v)){
  if(v[k]===undefined)continue;
  if(k==="value"){if(typeof v[k]!=="string"||(v[k] as string).length>80||/[\x00-\x1f]/.test(v[k] as string))throw Error("元件數值要在 80 字以內");if((v[k] as string).trim())out[k]=v[k];continue;}
  if(k==="fileId"){if(typeof v[k]!=="string"||!v[k]||(v[k] as string).length>200||/[\x00-\x1f]/.test(v[k] as string))throw Error("元件參數格式錯誤");out[k]=v[k];continue;}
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
function validatePlotId(value:unknown):string{if(typeof value!=="string"||!value||value.length>200||/[\x00-\x1f]/.test(value))throw Error("曲線圖連結格式錯誤");return value;}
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
export type WireStyle={stroke:string;strokeWidth:number;lineType:LineType;opacity:number;startArrow:boolean;endArrow:boolean;cornerRadius?:number;/** Other than the plain triangle. */startHead?:ArrowHead;endHead?:ArrowHead;/** Without it the ends are cut off straight. */cap?:LineCap};
export const defaultWireStyle:Readonly<WireStyle>=Object.freeze({stroke:"#243247",strokeWidth:2,lineType:"solid",opacity:1,startArrow:false,endArrow:false});
export function validateWireStyle(s:WireStyle):WireStyle{
 if(!s||typeof s.stroke!=="string"||!/^#[0-9a-f]{6}$/i.test(s.stroke)||!Number.isFinite(s.strokeWidth)||s.strokeWidth<.25||s.strokeWidth>20||!isLineType(s.lineType)||!Number.isFinite(s.opacity)||s.opacity<0||s.opacity>1||typeof s.startArrow!=="boolean"||typeof s.endArrow!=="boolean")throw Error("Invalid wire style");
 if(s.cornerRadius!==undefined&&(!Number.isFinite(s.cornerRadius)||s.cornerRadius<0||s.cornerRadius>1000))throw Error('Invalid wire corner radius');
 return {stroke:s.stroke,strokeWidth:s.strokeWidth,lineType:s.lineType,opacity:s.opacity,startArrow:s.startArrow,endArrow:s.endArrow,...(s.cornerRadius?{cornerRadius:s.cornerRadius}:{}),...(s.startHead?{startHead:validateHead(s.startHead)}:{}),...(s.endHead?{endHead:validateHead(s.endHead)}:{}),...(s.cap===undefined||capOf(s.cap)==="flat"?{}:{cap:s.cap})};
}
export const WIRE_PATHS=["straight","curved"] as const;
export type WirePath=typeof WIRE_PATHS[number];
/** What a connector is besides a line: a coaxial cable or a power lead, drawn as such. */
export const CABLES=["coax","power"] as const;
export type CableKind=typeof CABLES[number];
export type Connector = {id:string; from:Endpoint; to:Endpoint;style?:WireStyle; autoRouteClearance?:number; autoRouteAvoidWires?:true; bends?:{x:number;y:number}[];/** Without it the wire turns at right angles. The two `bends` of a curve are its control points. */path?:WirePath;cable?:CableKind;/** Text written along the line, such as a frequency or a power. */label?:string};
export function validateWireLabel(value:unknown):string{if(typeof value!=="string"||value.length>200||/[\x00-\x1f]/.test(value))throw Error("線上的文字要在 200 字以內");return value;}
export function labelWire(d:Drawing,id:string,label:string):Drawing{
 if(!d.connectors.some(c=>c.id===id))throw Error("Unknown wire");const text=validateWireLabel(label).trim();
 return {...d,connectors:d.connectors.map(c=>{if(c.id!==id)return c;const n={...c};if(text)n.label=text;else delete n.label;return n;})};
}
export function styleWire(d:Drawing,id:string,patch:Partial<WireStyle>):Drawing{
 if(!d.connectors.some(c=>c.id===id))throw Error("Unknown wire");
 return {...d,connectors:d.connectors.map(c=>c.id===id?{...c,style:validateWireStyle({...defaultWireStyle,...c.style,...patch})}:c)};
}
export type Drawing = {version:1; shapes:Shape[]; connectors:Connector[]; declaredLayers?:string[]; page?:PageSetup};
export function setPage(d:Drawing,patch:{readonly [K in keyof PageSetup]?:PageSetup[K]|undefined}):Drawing{const page=validatePageSetup({...d.page,...patch}),n={...d};if(page)n.page=page;else delete n.page;return n;}
export function emptyDrawing(): Drawing {return {version:1,shapes:[],connectors:[]};}
export const MAX_GLYPH=1024;
export function validateGlyph(value:unknown):GlyphPrimitive[]{
 if(!Array.isArray(value)||value.length<1||value.length>MAX_GLYPH)throw Error("Custom glyph requires 1–"+MAX_GLYPH+" primitives");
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
export function validateCustomPorts(value:unknown):Port[]{
 if(!Array.isArray(value)||value.length>32)throw Error("Invalid custom ports");
 const ids=new Set<string>();return value.map(p=>{if(!p||typeof p.id!=="string"||! /^[A-Za-z0-9_-]{1,32}$/.test(p.id)||ids.has(p.id)||![p.x,p.y].every(n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1)||!(p.x===0||p.x===1||p.y===0||p.y===1))throw Error("Custom ports must have unique IDs and lie on the object perimeter");ids.add(p.id);return {id:p.id,x:p.x,y:p.y};});
}
/** Places on the box of a drawn shape, which has no ports of its own. */
export const SIDE_PORTS:readonly Port[]=[{id:'side-w',x:0,y:.5},{id:'side-e',x:1,y:.5},{id:'side-n',x:.5,y:0},{id:'side-s',x:.5,y:1},{id:'side-nw',x:0,y:0},{id:'side-ne',x:1,y:0},{id:'side-sw',x:0,y:1},{id:'side-se',x:1,y:1}];
const findPort=(s:Shape,id:string):Port|undefined=>shapePorts(s).find(p=>p.id===id)??(id.startsWith('side-')?SIDE_PORTS.find(p=>p.id===id):undefined);
export function shapePorts(s:Shape):readonly Port[]{return s.ports??symbols[s.kind];}
export function setCustomPorts(d:Drawing,id:string,ports:unknown):Drawing{
 const s=d.shapes.find(s=>s.id===id);if(!s||s.kind!=="block"&&!s.bare||s.locked||s.rings)throw Error("Select an unlocked ordinary RF block");
 const next=validateCustomPorts(ports),ids=new Set([...next,...SIDE_PORTS].map(p=>p.id));
 if(d.connectors.some(c=>[c.from,c.to].some(e=>e.shapeId===id&&!ids.has(e.portId))))throw Error("Cannot remove a connected port");
 return {...d,shapes:d.shapes.map(s=>s.id===id?{...s,ports:next}:s)};
}
export function portPosition(d:Drawing,e:Endpoint): {x:number;y:number} {
 const s=d.shapes.find(s=>s.id===e.shapeId);
 if(!s) throw new Error("Unknown shape");
 const p=findPort(s,e.portId);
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
/** Names of things in a file are written into the page and into SVG, so only plain characters are taken, as for charts. */
const PLAIN_ID=/^[-A-Za-z0-9_.:]{1,200}$/;
export const isPlainId=(v:unknown):v is string=>typeof v==="string"&&PLAIN_ID.test(v);
export function addShape(d:Drawing,s:Shape):Drawing {
 if(s.id&&!isPlainId(s.id))throw Error("圖檔裡的物件代號有不允許的字元");
 if(s.layer!==undefined)validateLayerName(s.layer);
 if(s.bare!==undefined&&s.bare!==true||s.mark!==undefined&&(typeof s.mark!=="string"||s.mark.length>200))throw Error("Invalid shape");
 if(s.ports!==undefined&&s.kind!=="block"&&!s.bare)throw Error("Custom ports require RF block");
 const ports=s.ports===undefined?undefined:validateCustomPorts(s.ports);
 if(s.glyph!==undefined&&s.kind!=="block")throw Error("Custom glyph requires RF block");
 const glyph=s.glyph===undefined?undefined:validateGlyph(s.glyph);
 if(s.rings!==undefined&&(s.kind!=='block'||ports?.length!==0||glyph!==undefined))throw Error('Compound polygons cannot have glyphs or ports');
 const rings=s.rings===undefined?undefined:validateRings(s.rings);
 const place=s.caption===undefined?undefined:validateCaption(s.caption);
 const params=s.params===undefined?undefined:validateParams(s.params),plotId=s.plotId===undefined?undefined:validatePlotId(s.plotId);
 if(s.kind!=='image'&&s.image!==undefined)throw Error('只有圖片物件可以帶圖片');
 if(s.image!==undefined)validateImage(s.image);
 if(s.locked!==undefined&&typeof s.locked!=='boolean')throw Error('Invalid lock');
 if(s.hidden!==undefined&&typeof s.hidden!=='boolean')throw Error('Invalid visibility');
 if(s.groupId!==undefined&&(typeof s.groupId!=='string'||!s.groupId||s.groupId.length>600||!s.groupId.split("/").every(isPlainId)))throw Error('Invalid group');
 if((s.rotation!==undefined&&!Number.isFinite(s.rotation))||(s.flipX!==undefined&&typeof s.flipX!=='boolean')||(s.flipY!==undefined&&typeof s.flipY!=='boolean'))throw Error('Invalid transform');
 if(!s.id || d.shapes.some(x=>x.id===s.id)||!Object.prototype.hasOwnProperty.call(symbols,s.kind)||![s.x,s.y,s.width,s.height].every(Number.isFinite)||s.width<=0||s.height<=0) throw new Error("Invalid shape");
 const {caption:_old,...plain}=s;return {...d,shapes:[...d.shapes,{...plain,...(place?{caption:place}:{}),...(ports===undefined?{}:{ports}),...(glyph===undefined?{}:{glyph}),...(rings===undefined?{}:{rings}),...(params===undefined?{}:{params}),...(plotId===undefined?{}:{plotId}),...(s.style===undefined?{}:{style:validateStyle(s.style)})}]};
}
export function connect(d:Drawing,c:Connector):Drawing {
 if(c.id&&!isPlainId(c.id))throw Error("圖檔裡的連線代號有不允許的字元");
 if(!c.id||d.connectors.some(x=>x.id===c.id)|| (c.from.shapeId===c.to.shapeId&&c.from.portId===c.to.portId)) throw new Error("Invalid connector");
 if(c.autoRouteAvoidWires!==undefined&&(c.autoRouteAvoidWires!==true||c.autoRouteClearance===undefined))throw Error('Invalid dynamic wire clearance intent');
 if(c.autoRouteClearance!==undefined&&(!Number.isFinite(c.autoRouteClearance)||c.autoRouteClearance<0||c.autoRouteClearance>1000))throw Error('Invalid dynamic route clearance');
 if(c.path!==undefined&&(!WIRE_PATHS.includes(c.path)||c.autoRouteClearance!==undefined||c.bends!==undefined&&(c.path==="straight"||c.bends.length!==2)))throw Error("線的走法不正確");
 if(c.cable!==undefined&&!CABLES.includes(c.cable))throw Error("Unknown cable");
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
 const {mark:_own,...bare}=old,next={...d,shapes:d.shapes.map(s=>s.id===id?{...bare,kind,label:s.label===s.kind?kind:s.label===spec(s.kind).name?spec(kind).name:s.label}:s),connectors:d.connectors.map(w=>w.from.shapeId===id||w.to.shapeId===id?{...w,from:endpoint(w.from),to:endpoint(w.to)}:w)};
 for(const w of next.connectors)if(w.from.shapeId===id||w.to.shapeId===id){portPosition(next,w.from);portPosition(next,w.to);if(w.from.shapeId===w.to.shapeId&&w.from.portId===w.to.portId)throw Error('Replacement creates a self-short');}
 assertLockedUnchanged(d,next);return next;
}

/** Where each wired port of a part goes on another part: the same name first, then the nearest free port on the same side. */
export function portsAfterSwap(d:Drawing,id:string,kind:SymbolKind):Record<string,string>|null{
 const old=d.shapes.find(s=>s.id===id);if(!old)return null;const from=shapePorts(old),to=symbols[kind],free=new Set(to.map(p=>p.id)),out:Record<string,string>={};
 const used=from.filter(p=>d.connectors.some(w=>[w.from,w.to].some(e=>e.shapeId===id&&e.portId===p.id))),side=(p:{x:number;y:number})=>p.x===0?'l':p.x===1?'r':p.y===0?'t':'b';
 for(const p of used)if(to.some(q=>q.id===p.id&&side(q)===side(p))){out[p.id]=p.id;free.delete(p.id)}
 for(const p of used)if(!out[p.id]){const near=to.filter(q=>free.has(q.id)&&side(q)===side(p)).sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];if(!near)return null;out[p.id]=near.id;free.delete(near.id)}
 return out;
}
/** Another part in the same place, at the same scale and with its wires. Numbers that mean something else for it are dropped. */
export function swapPart(d:Drawing,id:string,kind:SymbolKind):Drawing{
 const old=d.shapes.find(s=>s.id===id),ports=portsAfterSwap(d,id,kind);if(!old||!ports)throw Error('這個元件沒有足夠的接點給現有的線');
 const a=spec(old.kind),b=spec(kind),next=replaceRfSymbol(d,id,kind,ports),width=b.width*old.width/a.width,height=b.height*old.height/a.height;
 return {...next,shapes:next.shapes.map(s=>{
  if(s.id!==id)return s;const q={...s,width,height,x:s.x+(s.width-width)/2,y:s.y+(s.height-height)/2};
  if(q.params&&!!a.passive!==!!b.passive){const {gainDb:_g,nfDb:_n,oip3Dbm:_o,fileId:_f,atGHz:_a,...rest}=q.params;if(Object.keys(rest).length)q.params=rest;else delete q.params}return q;
 })};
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

/** One side made longer or shorter while the middle of the shape stays where it is. */
export function resizeAround(d:Drawing,id:string,size:{width?:number;height?:number}):Drawing{
 const s=d.shapes.find(s=>s.id===id);if(!s)throw Error("Unknown shape");const width=size.width??s.width,height=size.height??s.height;
 const next=setGeometry(d,id,{x:s.x+(s.width-width)/2,y:s.y+(s.height-height)/2,width,height});assertLockedUnchanged(d,next);return next;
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

/** Groups can hold groups: `a/b` is group b inside group a. What moves together is the outermost one. */
export const topGroup=(s:Pick<Shape,"groupId">)=>s.groupId?.split("/",1)[0];
export function expandGroups(d:Drawing,ids:readonly string[]):string[]{
 const set=new Set(ids),groups=new Set(d.shapes.filter(s=>set.has(s.id)&&s.groupId).map(topGroup));
 return d.shapes.filter(s=>set.has(s.id)||(s.groupId!==undefined&&groups.has(topGroup(s)))).map(s=>s.id);
}
export function groupShapes(d:Drawing,ids:readonly string[],groupId:string):Drawing{
 const set=new Set(expandGroups(d,ids));
 if(set.size<2||!isPlainId(groupId)||groupId.length>128||d.shapes.some(s=>s.groupId?.split("/").includes(groupId)))throw Error("Invalid group");
 return {...d,shapes:d.shapes.map(s=>set.has(s.id)?{...s,groupId:s.groupId?groupId+"/"+s.groupId:groupId}:s)};
}
/** Opens the outermost group; groups inside it stay together. */
export function ungroupShapes(d:Drawing,ids:readonly string[]):Drawing{
 const set=new Set(expandGroups(d,ids));
 return {...d,shapes:d.shapes.map(s=>{if(!set.has(s.id)||s.groupId===undefined)return s;const n={...s},rest=s.groupId.split("/").slice(1).join("/");if(rest)n.groupId=rest;else delete n.groupId;return n;})};
}
/** The page as it looks from inside a group: what the group holds stands on its own. `closeGroup` puts it back, with anything new. */
export const inGroup=(s:Pick<Shape,"groupId">,path:string)=>s.groupId===path||!!s.groupId?.startsWith(path+"/");
export function openGroup(d:Drawing,path:string):Drawing{
 return {...d,shapes:d.shapes.map(s=>{if(!inGroup(s,path))return s;const n={...s},rest=s.groupId!.slice(path.length+1);if(rest)n.groupId=rest;else delete n.groupId;return n;})};
}
export function closeGroup(before:Drawing,opened:Drawing,path:string):Drawing{
 const old=new Map(before.shapes.map(s=>[s.id,s])),out=(s:Shape)=>{const o=old.get(s.id);return !!o&&!inGroup(o,path)};
 return {...opened,shapes:opened.shapes.map(s=>out(s)?s:{...s,groupId:s.groupId?path+"/"+s.groupId:path})};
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
/** Width and height of everything chosen, each by its own factor, around a fixed point. Wires in between follow, letters keep their size. */
export function stretchSelection(d:Drawing,ids:readonly string[],kx:number,ky:number,at:{x:number;y:number}):Drawing{
 if(!ids.length||ids.some(id=>!d.shapes.some(s=>s.id===id))||![kx,ky,at.x,at.y].every(Number.isFinite)||kx<=0||ky<=0)throw Error("Invalid scale");if(kx===1&&ky===1)return d;
 const set=new Set(expandGroups(d,ids)),point=(p:{x:number;y:number})=>({x:at.x+(p.x-at.x)*kx,y:at.y+(p.y-at.y)*ky});
 const next={...d,shapes:d.shapes.map(s=>{if(!set.has(s.id))return s;const c=point({x:s.x+s.width/2,y:s.y+s.height/2}),r=(s.rotation??0)*Math.PI/180,cos=Math.cos(r),sin=Math.sin(r),dot=s.kind==='node',width=dot?s.width:s.width*Math.hypot(kx*cos,ky*sin),height=dot?s.height:s.height*Math.hypot(kx*sin,ky*cos),turn=!dot&&s.rotation&&s.rotation%90&&kx!==ky?+(Math.atan2(ky*sin,kx*cos)*180/Math.PI).toFixed(6):s.rotation;
  if(![c.x,c.y,width,height].every(Number.isFinite)||width<.01||height<.01)throw Error("Invalid scaled geometry");return {...s,x:c.x-width/2,y:c.y-height/2,width,height,...(turn===undefined?{}:{rotation:turn})}}),
 connectors:d.connectors.map(w=>set.has(w.from.shapeId)&&set.has(w.to.shapeId)&&w.bends!==undefined?{...w,bends:validateBends(w.bends.map(point))}:w)};
 assertLockedUnchanged(d,next);return next;
}
export function copySelection(d:Drawing,ids:readonly string[]):Drawing{
 const set=new Set(expandGroups(d,ids));return {...emptyDrawing(),shapes:d.shapes.filter(s=>set.has(s.id)),connectors:d.connectors.filter(c=>set.has(c.from.shapeId)&&set.has(c.to.shapeId))};
}
export function pasteSelection(d:Drawing,clip:Drawing,newId:()=>string,dx=20,dy=20):{drawing:Drawing;ids:string[]}{
 if(![dx,dy].every(Number.isFinite)||d.shapes.length+clip.shapes.length>2000||d.connectors.length+clip.connectors.length>4000)throw Error("Paste exceeds document limits");
 const used=new Set([...d.shapes.map(s=>s.id),...d.connectors.map(c=>c.id),...d.shapes.flatMap(s=>s.groupId?.split("/")??[])]);
 const fresh=()=>{const id=newId();if(!id||used.has(id))throw Error("Duplicate generated ID");used.add(id);return id;};
 const ids=new Map<string,string>(),groups=new Map<string,string>();let next=d;
 for(const s of clip.shapes){const id=fresh();ids.set(s.id,id);let groupId:string|undefined;if(s.groupId)groupId=s.groupId.split("/").map(g=>{if(!groups.has(g))groups.set(g,fresh());return groups.get(g)!;}).join("/");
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

/** Change the letters inside a symbol; its own ones need nothing stored. */
export function markShape(d:Drawing,id:string,mark:string):Drawing{
 const own=(spec(d.shapes.find(s=>s.id===id)?.kind??"block").marks??[]).map(m=>m.text).join("\n");if(!own||mark.length>200)throw Error("Invalid label");
 return {...d,shapes:d.shapes.map(s=>{if(s.id!==id)return s;const {mark:_old,...rest}=s;return mark===own?rest:{...rest,mark}})};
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
 if(w.path==="straight")return [portPosition(d,w.from),portPosition(d,w.to)];
 if(w.path==="curved"){const {a,b,c}=wireCurve(d,w),n=24;return Array.from({length:n+1},(_,i)=>{const t=i/n,u=1-t,f=(k:"x"|"y")=>u*u*u*a[k]+3*u*u*t*c[0][k]+3*u*t*t*c[1][k]+t*t*t*b[k];return i===0?a:i===n?b:{x:f("x"),y:f("y")}})}
 return level(routePoints(portPosition(d,w.from),portPosition(d,w.to),w.bends));
}
/** Two ports at the same height can differ in the last digit; a line between them is level all the same. */
function level(p:readonly {x:number;y:number}[]):{x:number;y:number}[]{
 const out:{x:number;y:number}[]=[];for(const q of p){const o=out[out.length-1],near=(k:'x'|'y')=>o&&Math.abs(o[k]-q[k])<1e-6?o[k]:q[k];out.push({x:near('x'),y:near('y')})}return out;
}
/** Direction a wire leaves a port in: away from the part, as one of the four axis directions. */
export function portDirection(d:Drawing,e:Endpoint):{x:number;y:number}{
 const s=d.shapes.find(s=>s.id===e.shapeId),p=s&&findPort(s,e.portId);if(!s||!p)throw Error("Unknown port");
 const local=p.x===0?{x:-1,y:0}:p.x===1?{x:1,y:0}:p.y===0?{x:0,y:-1}:{x:0,y:1},c=transformPoint(s,s.width/2,s.height/2),q=transformPoint(s,s.width/2+local.x,s.height/2+local.y),x=q.x-c.x,y=q.y-c.y;
 return Math.abs(x)>=Math.abs(y)?{x:Math.sign(x),y:0}:{x:0,y:Math.sign(y)};
}
/** The wires between these parts. */
export const wiresAmong=(d:Drawing,ids:readonly string[]):string[]=>{const own=new Set(ids);return d.connectors.filter(w=>own.has(w.from.shapeId)&&own.has(w.to.shapeId)).map(w=>w.id)};
/** A curved wire: it leaves both ports straight outwards, unless its control points were moved. */
export function wireCurve(d:Drawing,w:Pick<Connector,"from"|"to"|"bends">):{a:{x:number;y:number};b:{x:number;y:number};c:readonly [{x:number;y:number},{x:number;y:number}]}{
 const a=portPosition(d,w.from),b=portPosition(d,w.to);if(w.bends?.length===2)return {a,b,c:[w.bends[0],w.bends[1]]};
 const k=Math.max(24,Math.min(160,Math.hypot(b.x-a.x,b.y-a.y)*.42)),u=portDirection(d,w.from),v=portDirection(d,w.to);
 return {a,b,c:[{x:a.x+u.x*k,y:a.y+u.y*k},{x:b.x+v.x*k,y:b.y+v.y*k}]};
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





/** Tight world-space geometry bounds; cubic extrema are evaluated analytically.
 * Does not include stroke width, labels or connector decorations. */
export function measureVectorBounds(d:Drawing,id:string){const s=d.shapes.find(q=>q.id===id),v=s&&vectorNodes(s);if(!s||!v)throw Error('Select a vector');const p=v.points.map(q=>transformPoint(s,q.x*s.width/100,q.y*s.height/100));let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;const put=(q:{x:number;y:number})=>{left=Math.min(left,q.x);right=Math.max(right,q.x);top=Math.min(top,q.y);bottom=Math.max(bottom,q.y);};if(!v.cubic)p.forEach(put);else for(let i=0;i+3<p.length;i+=3){const [a,b,c,e]=p.slice(i,i+4);put(a);put(e);const roots=(k:'x'|'y')=>{const u=b[k]-a[k],w=c[k]-b[k],z=e[k]-c[k],A=u-2*w+z,B=2*(w-u),C=u,scale=Math.max(Math.abs(A),Math.abs(B),Math.abs(C));if(!scale)return [];const aa=A/scale,bb=B/scale,cc=C/scale;if(Math.abs(aa)<1e-14)return Math.abs(bb)<1e-14?[]:[-cc/bb];const disc=bb*bb-4*aa*cc;if(disc<0)return [];const q=-.5*(bb+(bb>=0?1:-1)*Math.sqrt(disc));return q===0?[-bb/(2*aa)]:[q/aa,cc/q];};for(const t of [...roots('x'),...roots('y')])if(t>0&&t<1){const u=1-t;put({x:u**3*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t**3*e.x,y:u**3*a.y+3*u*u*t*b.y+3*u*t*t*c.y+t**3*e.y});}}if(![left,right,top,bottom].every(Number.isFinite))throw Error('Invalid vector bounds');return {left,right,top,bottom,width:right-left,height:bottom-top};}



