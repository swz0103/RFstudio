import {spreadShapes} from '../../../packages/rf-visio/snap';
import {DIAGRAM_FILES,type Sheet} from './output';
import {alignShapes} from '../../../packages/rf-visio/arrange';
import {defaultStyle,defaultWireStyle,drawingFontStack,isDrawingFont,labelWire,renameShape,styleShapes,styleWire,topGroup,type ShapeStyle,type WireStyle} from '../../../packages/rf-visio/drawing';
import {fontOptions} from '../../../packages/format/fonts';
import type {Field,Group,Tool} from '../frame/ribbon';
import type {MenuItem} from '../menu';
import type {DiagramCanvas} from './canvas';
import type {DiagramStore} from './store';
import {shapeText,typingBox} from '../rich-field';
export const LINES=[['solid','實線'],['dash','虛線'],['longdash','長虛線'],['dot','點線'],['dashdot','一點鏈線'],['dashdotdot','兩點鏈線']] as const;
export const ALIGN=[['left','靠左對齊','M4 3v18M8 7h12M8 16h7'],['center','左右置中','M12 3v18M5 7h14M8 16h8'],['right','靠右對齊','M20 3v18M4 7h12M9 16h7'],['top','靠上對齊','M3 4h18M7 8v12M16 8v7'],['middle','上下置中','M3 12h18M7 5v14M16 8v8'],['bottom','靠下對齊','M3 20h18M7 4v12M16 9v7']] as const;
const same=<T,>(v:readonly T[]):T|undefined=>v.length&&v.every(x=>x===v[0])?v[0]:undefined;
let pressed=0;
/** What the page itself does for its tools. */
export interface PageTools{readonly open:ReadonlySet<string>;readonly quick:boolean;readonly finding:boolean;toggle(side:'library'|'style'):void;toggleQuick():void;figures(from:HTMLElement):void;line():void;picture():void;find():void;turn():void;flips(from:HTMLElement):void;group():void;ungroup():void;readonly sheet:Sheet;/** Only what is chosen would be written. */readonly part:boolean;setSheet(change:Partial<Sheet>):void;output():void;preview():void;copy():void;report(t:string):void;changed():void}
/** Write part of a name smaller, below or above: what is marked in an open text field, else the last letter; again takes it back. */
export function raise(store:DiagramStore,sign:'_'|'^'){
 if(typingBox()){shapeText(sign==='_'?'subscript':'superscript');return}
 const t=document.activeElement;if(t instanceof HTMLTextAreaElement&&t.matches('.bd-text')){let a=t.selectionStart,e=t.selectionEnd;if(a===e){e=t.value.length;a=Math.max(0,e-1)}if(a<e){t.setRangeText(`${sign}{${t.value.slice(a,e)}}`,a,e,'end');t.dispatchEvent(new Event('input'))}return}
 const s=store.part,w=store.connector,now=s?.label??w?.label??'';if(!now)return;const tail=/([_^])\{([^{}]*)\}$/.exec(now),bare=tail?now.slice(0,tail.index)+tail[2]!:now,next=tail?.[1]===sign?bare:tail?now.slice(0,tail.index)+`${sign}{${tail[2]}}`:`${now.slice(0,-1)}${sign}{${now.slice(-1)}}`;
 store.edit(d=>s?renameShape(d,s.id,next):labelWire(d,w!.id,next));
}
/** Turn bold or slanted letters on and off for everything chosen. */
export function letters(store:DiagramStore,k:'bold'|'italic'){if(typingBox()){shapeText(k);return}const all=store.drawing.shapes.filter(q=>store.chosen.has(q.id));if(all.length){const on=all.every(q=>q.style?.[k]);store.edit(d=>styleShapes(d,store.ids,{[k]:on?undefined:true} as Partial<ShapeStyle>))}}
export function alignMenu(store:DiagramStore,c:DiagramCanvas):MenuItem[]{
 const n=store.chosen.size,to=(m:typeof ALIGN[number][0])=>()=>store.edit(d=>alignShapes(d,store.ids,m));
 return [{label:'自動對齊與間距',run:()=>c.even()},{label:'收緊間距',run:()=>c.tighten()},'-',...ALIGN.map(([m,label])=>({label,disabled:n<2,run:to(m)})),'-',{label:'左右等距',disabled:n<3,run:()=>store.edit(d=>spreadShapes(d,store.ids,'horizontal'))},{label:'上下等距',disabled:n<3,run:()=>store.edit(d=>spreadShapes(d,store.ids,'vertical'))}];
}
/** The row above the drawing page. */
export function diagramTools(s:DiagramStore,c:DiagramCanvas,p:PageTools):Group[]{
 const shapes=s.drawing.shapes.filter(q=>s.chosen.has(q.id)),ids=s.ids,wires=s.wires,wire=s.connector,none=!shapes.length&&!wires.length&&'先選一個元件或一條線',only=!shapes.length&&'先選一個元件',locked=shapes.length>0&&shapes.every(q=>q.locked)&&'這個物件鎖定了';
 const of=<K extends keyof ShapeStyle>(k:K)=>same(shapes.map(q=>(q.style??defaultStyle)[k]??defaultStyle[k])) as ShapeStyle[K]|undefined,of2=<K extends 'stroke'|'strokeWidth'|'lineType'>(k:K)=>same([...shapes.map(q=>(q.style??defaultStyle)[k]),...wires.map(q=>(q.style??defaultWireStyle)[k])]) as WireStyle[K]|undefined,set=(v:Partial<ShapeStyle>)=>s.edit(d=>styleShapes(d,ids,v)),both=(v:Partial<WireStyle>&Partial<ShapeStyle>)=>s.edit(d=>wires.reduce((n,w)=>styleWire(n,w.id,v),ids.length?styleShapes(d,ids,v):d));
 const number=(t:string,lo:number,hi:number,run:(n:number)=>void)=>{const n=Number(t.trim());if(t.trim()&&n>=lo&&n<=hi)run(n);else p.report(`要在 ${lo} 到 ${hi} 之間`)};
 const font=of('fontFamily'),fill=of('fill'),color=of2('stroke'),thick=of2('strokeWidth'),dash=of2('lineType'),mixed=shapes.length+wires.length>0;
 const text:readonly [readonly Field[],readonly Field[]]=[[
  {kind:'pick',label:'文字字體',options:[...(fontOptions.some(([k])=>k===font)?[]:[[font??'',font||!mixed?'預設':'混合'] as const]),...fontOptions],value:font??'',wide:108,off:only,run:v=>{if(isDrawingFont(v)&&drawingFontStack(v))set({fontFamily:v})}},
  {kind:'number',label:'文字大小',value:of('fontSize')===undefined?'':String(+of('fontSize')!.toFixed(1)),off:only,run:v=>number(v,4,200,n=>set({fontSize:n}))}],[
  {kind:'flag',label:'文字加粗',face:'B',on:!!of('bold'),off:only,run:()=>letters(s,'bold')},{kind:'flag',label:'文字傾斜',face:'I',on:!!of('italic'),off:only,run:()=>letters(s,'italic')},
  {kind:'flag',label:'變下標',face:'x₂',off:!s.part&&!wire&&'先選一個元件',run:()=>raise(s,'_')},{kind:'flag',label:'變上標',face:'x²',off:!s.part&&!wire&&'先選一個元件',run:()=>raise(s,'^')},{kind:'color',label:'文字顏色',icon:'text',value:of('textColor')??'#243247',off:only,run:v=>set({textColor:v})}]];
 const line:readonly [readonly Field[],readonly Field[]]=[[
  {kind:'color',label:'線的顏色',icon:'pen',value:color??'#243247',off:none,run:v=>both({stroke:v})},{kind:'color',label:'填滿顏色',icon:'fill',value:fill&&fill!=='none'?fill:'#ffffff',off:only,run:v=>set({fill:v})},{kind:'flag',label:'不填滿',face:'nofill',on:fill==='none',off:only,run:()=>set({fill:fill==='none'?'#ffffff':'none'})}],[
  {kind:'number',label:'線的粗細',value:thick===undefined?'':String(+thick.toFixed(2)),off:none,run:v=>number(v,.1,40,n=>both({strokeWidth:n}))},{kind:'pick',label:'線的樣式',options:[...(dash?[]:[['',mixed?'混合':'實線'] as const]),...LINES],value:dash??'',wide:76,off:none,run:v=>{if(v)both({lineType:v as ShapeStyle['lineType']})}}]];
 const few=shapes.length<2&&'先選兩個以上的元件',align=(i:number):Field=>{const [m,label,path]=ALIGN[i]!;return {kind:'flag',label,face:path,off:few,run:()=>s.edit(d=>alignShapes(d,ids,m))}},even=(label:string,face:string,way:'horizontal'|'vertical'):Field=>({kind:'flag',label,face,off:shapes.length<3&&'先選三個以上的元件',run:()=>s.edit(d=>spreadShapes(d,ids,way))});
 const grouped=shapes.some(q=>topGroup(q)!==undefined),mode=(icon:string,text:string,m:'text',key:string):Tool=>({icon,text,key,on:c.mode===m,run:()=>c.setMode(c.mode===m?'select':m)});
 return [
  {name:'插入',tools:[{icon:'lib',text:'元件庫',small:true,on:p.open.has('library'),run:()=>p.toggle('library')},{icon:'form',text:'樣式',small:true,on:p.open.has('style'),run:()=>p.toggle('style')},mode('text','文字','text','T、Ctrl 2'),{icon:'shape',text:'圖形',on:c.mode==='figure'&&c.figure!=='line',run:at=>p.figures(at)},{icon:'pen',text:'畫線',key:'Ctrl 3',on:c.mode==='pen'||c.mode==='figure'&&c.figure==='line',run:()=>p.line()},{icon:'image',text:'圖片',run:()=>p.picture()}]},
  {name:'文字',rows:text},{name:'線條與填色',rows:line},{name:'對齊',rows:[[align(0),align(1),align(2),even('左右等距','M4 3v18M20 3v18M9 8h6v8H9z','horizontal')],[align(3),align(4),align(5),even('上下等距','M3 4h18M3 20h18M8 9v6h8V9z','vertical')]]},
  {name:'排列',tools:[{icon:'even',text:'自動排列',key:'對齊並讓間距相等；沒選時排整頁',off:s.drawing.shapes.length<2&&'先放兩個以上的元件',run:()=>c.even()},{icon:'tight',text:'收緊間距',rare:true,key:'拿掉多餘的空白，順序與行列不變；沒選時收整頁',off:s.drawing.shapes.length<2&&'先放兩個以上的元件',run:()=>c.tighten()},{icon:'turn',text:'旋轉',small:true,key:'Ctrl R',off:only||locked,run:()=>p.turn()},{icon:'flip',text:'翻轉',rare:true,key:'Ctrl H、Ctrl J',off:only||locked,run:at=>p.flips(at)},grouped?{icon:'group',text:'解散',small:true,key:'Ctrl Shift G',on:true,run:()=>p.ungroup()}:{icon:'group',text:'群組',small:true,key:'Ctrl G',off:few,run:()=>p.group()}]},
  {name:'工具',tools:[{icon:'paint',text:'格式刷',rare:true,key:'連按兩下可以連續刷',on:c.mode==='paint',off:c.mode!=='paint'&&none,run:()=>{const twice=performance.now()-pressed<450;pressed=performance.now();if(twice)c.paintFrom(true);else if(c.mode==='paint')c.setMode('select');else c.paintFrom(false)}},{icon:'find',text:'尋找',small:true,key:'Ctrl F',on:p.finding,run:()=>p.find()},{icon:'check',text:'檢查漏接',rare:true,key:'把沒接到線的接點圈出來；不會輸出',on:c.checking,off:!c.checking&&!s.drawing.shapes.length&&'先放元件',run:()=>{c.check();p.changed()}},{icon:'ruler',text:'尺標',rare:true,on:c.ruler,run:()=>{c.ruler=!c.ruler;c.paint()}},{icon:'quick',text:'快速區',rare:true,on:p.quick,run:()=>p.toggleQuick()}]},
  {name:'輸出',tools:[{icon:'view',text:'預覽',small:true,run:()=>p.preview()},{icon:'copy',text:'複製圖片',small:true,run:()=>p.copy()},{icon:'exp',text:p.part?'輸出選取':'輸出',key:p.part?'只輸出選到的；點空白處就會輸出整頁':'輸出整頁',main:true,run:()=>p.output()}],rows:[[{kind:'pick',label:'輸出格式',options:DIAGRAM_FILES,value:p.sheet.format,wide:82,run:v=>p.setSheet({format:v as Sheet['format']})}],p.sheet.format==='png'?[{kind:'pick',label:'輸出解析度',options:[['150','150 dpi'],['300','300 dpi'],['600','600 dpi']],value:String(p.sheet.dpi),wide:82,run:v=>p.setSheet({dpi:Number(v)})}]:[]]}];
}
