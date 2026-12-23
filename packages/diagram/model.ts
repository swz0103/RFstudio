/**
 * Vector diagram document model (向量圖). Pure data, JSON-compatible, saved inside the project
 * manifest as the optional `diagrams` field. Units are page pixels (96 per inch).
 */
import {isFontFamily,type FontFamily} from '../model/fonts';
import {SHAPES,isShapeType,type ShapeType} from './shapes';

export type Rotation=0|90|180|270;
export interface DiagramShape{id:string;type:ShapeType;x:number;y:number;w:number;h:number;rotation:Rotation;text:string;fill:string;stroke:string;strokeWidth:number;fontSize:number;textColor:string;fontFamily?:FontFamily}
export interface ConnectorEnd{shape:string;point:number}
export type ArrowMode='none'|'end'|'both';
export interface DiagramConnector{id:string;from:ConnectorEnd;to:ConnectorEnd;stroke:string;strokeWidth:number;arrow:ArrowMode;dashed:boolean;text:string;fontFamily?:FontFamily}
export interface Diagram{id:string;name:string;width:number;height:number;grid:number;shapes:DiagramShape[];connectors:DiagramConnector[]}

export const DIAGRAM_LIMITS={diagrams:64,shapes:5000,connectors:5000,text:2000,name:80,coordinate:1e6,size:1e5} as const;
/** Page presets in page pixels (96 dpi). */
export const PAGE_SIZES={
 'A4 橫向':[1123,794],'A4 直向':[794,1123],'A3 橫向':[1587,1123],'A3 直向':[1123,1587],'Letter 橫向':[1056,816],'Letter 直向':[816,1056],
} as const;
export const DEFAULT_PAGE=PAGE_SIZES['A4 橫向'];
const ID=/^[-a-zA-Z0-9_]{1,64}$/,COLOR=/^#[0-9a-f]{6}$/i;

export function blankDiagram(id='page-1',name='頁面-1'):Diagram{
 return {id,name,width:DEFAULT_PAGE[0],height:DEFAULT_PAGE[1],grid:10,shapes:[],connectors:[]};
}
/** The untouched default document; projects that only have it save no `diagrams` field at all. */
export function isBlank(list:readonly Diagram[]){return list.length===1&&JSON.stringify(list[0])===JSON.stringify(blankDiagram())}
/** What a project stores: nothing for the untouched default, otherwise a validated deep copy. */
export function persistedDiagrams(list:readonly Diagram[]):Diagram[]{return isBlank(list)?[]:validateDiagrams(list)}

/** Smallest unused `${prefix}${n}` id across every shape and connector in the diagram. */
export function nextId(d:Diagram,prefix:'s'|'c'):string{
 const used=new Set<string>([...d.shapes.map(s=>s.id),...d.connectors.map(c=>c.id)]);
 let i=1;while(used.has(prefix+i))i++;return prefix+i;
}
export function createShape(d:Diagram,type:ShapeType,cx:number,cy:number):DiagramShape{
 const def=SHAPES[type];
 return {id:nextId(d,'s'),type,x:cx-def.w/2,y:cy-def.h/2,w:def.w,h:def.h,rotation:0,text:def.defaultText,fill:def.fill,stroke:def.stroke,strokeWidth:type==='text'?1:1.5,fontSize:type==='text'?14:12,textColor:'#1f2328'};
}
export function createConnector(d:Diagram,from:ConnectorEnd,to:ConnectorEnd):DiagramConnector{
 return {id:nextId(d,'c'),from:{...from},to:{...to},stroke:'#2f3b4c',strokeWidth:1.5,arrow:'end',dashed:false,text:''};
}

// ---- Strict validation (project files are untrusted input) ----
const fail=(msg:string):never=>{throw Error('向量圖格式錯誤：'+msg)};
const isObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function exactKeys(v:unknown,keys:readonly string[],what:string,optional:readonly string[]=[]):Record<string,unknown>{
 if(!isObject(v))return fail(what+'不是物件');
 const own=Object.keys(v);
 for(const k of own)if(!keys.includes(k)&&!optional.includes(k))fail(`${what}含有未知欄位「${k}」`);
 for(const k of keys)if(!(k in v))fail(`${what}缺少欄位「${k}」`);
 return v;
}
const num=(v:unknown,min:number,max:number,what:string)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail(`${what}數值無效`);return v as number};
const color=(v:unknown,what:string,allowNone=false)=>{if(typeof v!=='string'||!(COLOR.test(v)||allowNone&&v==='none'))fail(`${what}顏色無效`);return v as string};
const text=(v:unknown,max:number,what:string,multiline=true)=>{
 if(typeof v!=='string'||v.length>max||(multiline?/[\u0000-\u0009\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(v))fail(`${what}文字無效`);
 return v as string;
};
const font=(v:Record<string,unknown>)=>{if('fontFamily' in v&&!isFontFamily(v.fontFamily))fail('字型無效')};
const SHAPE_KEYS=['id','type','x','y','w','h','rotation','text','fill','stroke','strokeWidth','fontSize','textColor'] as const;
const CONNECTOR_KEYS=['id','from','to','stroke','strokeWidth','arrow','dashed','text'] as const;
const DIAGRAM_KEYS=['id','name','width','height','grid','shapes','connectors'] as const;

export function validateDiagram(raw:unknown):Diagram{
 const d=exactKeys(raw,DIAGRAM_KEYS,'向量圖頁面');
 if(typeof d.id!=='string'||!ID.test(d.id))fail('頁面識別碼無效');
 const name=text(d.name,DIAGRAM_LIMITS.name,'頁面名稱',false);if(!name.trim())fail('頁面名稱不可空白');
 num(d.width,50,20000,'頁面寬度');num(d.height,50,20000,'頁面高度');num(d.grid,1,200,'格線間距');
 if(!Array.isArray(d.shapes)||d.shapes.length>DIAGRAM_LIMITS.shapes)fail('圖形清單無效');
 if(!Array.isArray(d.connectors)||d.connectors.length>DIAGRAM_LIMITS.connectors)fail('連接線清單無效');
 const ids=new Set<string>(),types=new Map<string,ShapeType>();
 const claim=(id:unknown,what:string)=>{if(typeof id!=='string'||!ID.test(id))fail(what+'識別碼無效');if(ids.has(id as string))fail(`識別碼重複「${id}」`);ids.add(id as string)};
 for(const raw of d.shapes as unknown[]){
  const s=exactKeys(raw,SHAPE_KEYS,'圖形',['fontFamily']);font(s);claim(s.id,'圖形');
  if(!isShapeType(s.type))fail(`不支援的圖形類型「${String(s.type)}」`);
  const C=DIAGRAM_LIMITS.coordinate,S=DIAGRAM_LIMITS.size;
  num(s.x,-C,C,'圖形 X 座標');num(s.y,-C,C,'圖形 Y 座標');num(s.w,1,S,'圖形寬度');num(s.h,1,S,'圖形高度');
  if(![0,90,180,270].includes(s.rotation as number))fail('圖形旋轉角度無效');
  text(s.text,DIAGRAM_LIMITS.text,'圖形');color(s.fill,'填滿',true);color(s.stroke,'線條',true);color(s.textColor,'文字');
  num(s.strokeWidth,0,50,'線條寬度');num(s.fontSize,4,200,'字型大小');
  types.set(s.id as string,s.type as ShapeType);
 }
 for(const raw of d.connectors as unknown[]){
  const c=exactKeys(raw,CONNECTOR_KEYS,'連接線',['fontFamily']);font(c);claim(c.id,'連接線');
  for(const key of ['from','to'] as const){
   const e=exactKeys(c[key],['shape','point'],'連接線端點');
   const type=typeof e.shape==='string'?types.get(e.shape):undefined;
   if(!type)fail(`連接線 ${String(c.id)} 連到不存在的圖形`);
   if(!Number.isSafeInteger(e.point)||(e.point as number)<0||(e.point as number)>=SHAPES[type!].points.length)fail(`連接線 ${String(c.id)} 的連接點無效`);
  }
  color(c.stroke,'連接線');num(c.strokeWidth,.25,50,'連接線寬度');
  if(!['none','end','both'].includes(c.arrow as string))fail('箭頭設定無效');
  if(typeof c.dashed!=='boolean')fail('虛線設定無效');
  text(c.text,DIAGRAM_LIMITS.text,'連接線');
 }
 return structuredClone(d) as unknown as Diagram;
}
export function validateDiagrams(raw:unknown):Diagram[]{
 if(!Array.isArray(raw)||raw.length>DIAGRAM_LIMITS.diagrams)fail('頁面清單無效');
 const ids=new Set<string>(),out:Diagram[]=[];
 for(const d of raw as unknown[]){const v=validateDiagram(d);if(ids.has(v.id))fail(`頁面識別碼重複「${v.id}」`);ids.add(v.id);out.push(v)}
 return out;
}
/** Optional project field: absent stays absent (old projects load unchanged); present is validated strictly. */
export function readDiagramsField(project:unknown):{diagrams?:Diagram[]}{
 if(!isObject(project)||!('diagrams' in project)||project.diagrams===undefined)return {};
 return {diagrams:validateDiagrams(project.diagrams)};
}
/** Manifest fragment: omitted when there is nothing worth saving, so old manifests stay byte-identical. */
export function diagramsField(list:readonly Diagram[]|undefined):{diagrams?:Diagram[]}{
 if(!list)return {};const v=persistedDiagrams(list);return v.length?{diagrams:v}:{};
}
