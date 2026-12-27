import {isColor,isDash,isLineWidth,type LineLook} from './line-look';
/** What a curve can carry besides its line. Every part is optional, so older charts are unchanged. */
export interface TraceError{
 /** `column`: half-width read from another column of the same sheet; `value` and `percent` are fixed. */
 readonly from:'column'|'value'|'percent';readonly column?:number;readonly value?:number;readonly show:'bars'|'band';
 /** Without these: the colour of the curve, a line of 1, caps of 3, a band at a fifth. */
 readonly color?:string;readonly width?:number;readonly cap?:number;readonly opacity?:number}
export const MAP_COLORS=['viridis','blue','diverge','gray','rainbow','own'] as const;export type MapColors=typeof MAP_COLORS[number];
/** How values become colours. Without limits the values themselves set them; `step` is the distance between contours. */
export interface MapLook{readonly colors:MapColors;readonly own?:readonly string[];readonly min?:number;readonly max?:number;readonly step?:number;readonly line?:Partial<LineLook>}
export interface TraceMap extends MapLook{readonly z:number;readonly show:'heat'|'contour'|'both'}
/** Width of a bar, or of a group of bars, as a share of the distance between them; the gap inside a group as a share of one bar. */
export interface BarLook{readonly width?:number;readonly gap?:number;readonly opacity?:number}
export interface TraceExtra{error?:TraceError;
 /** Shade down to zero, or as far as another curve of the chart. */
 fill?:{readonly to:string;readonly color?:string;readonly opacity?:number};
 /** Count the values of the column in this many bins instead of plotting them. */
 bins?:number;
 /** Third column shown as colour over the X and Y columns. */
 map?:TraceMap;bar?:BarLook}
export const EXTRA_KEYS=['error','fill','bins','map','bar'] as const;
export const FILL_ZERO='zero';
const within=(v:unknown,lo:number,hi:number)=>v===undefined||typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi,paint=(v:unknown)=>v===undefined||isColor(v);
const column=(v:unknown)=>Number.isSafeInteger(v)&&(v as number)>=0;
export function validateTraceExtra(t:TraceExtra&{id:string;mode:string;axis?:string;derivation?:unknown},kind:string,ids:ReadonlySet<string>):void{
 const {error:e,fill:f,bins:b,map:m,bar:q}=t,table=t.mode.startsWith('table:')&&!t.derivation;
 if(kind!=='xy'&&(e||f||b!==undefined||m))throw Error('誤差、填色、長條與色圖只能用在直角座標圖');
 if(e!==undefined&&(!e||!['column','value','percent'].includes(e.from)||!['bars','band'].includes(e.show)||(e.from==='column'?!column(e.column)||!table:!Number.isFinite(e.value)||e.value!<0)||!paint(e.color)||!within(e.width,.1,10)||!within(e.cap,0,20)||!within(e.opacity,0,1)))throw Error('誤差設定錯誤');
 if(f!==undefined&&(!f||f.to!==FILL_ZERO&&(f.to===t.id||!ids.has(f.to))||!paint(f.color)||!within(f.opacity,0,1)))throw Error('填色對象不存在');
 if(b!==undefined&&(!table||!Number.isSafeInteger(b)||b<1||b>1000||e||m))throw Error('分組數要是 1 到 1000 的整數');
 if(m!==undefined&&(!m||!table||!column(m.z)||!['heat','contour','both'].includes(m.show)||!MAP_COLORS.includes(m.colors)||(m.colors==='own')!==(m.own!==undefined)||m.own!==undefined&&(!Array.isArray(m.own)||m.own.length<2||m.own.length>9||!m.own.every(isColor))||[m.min,m.max].some(v=>v!==undefined&&!Number.isFinite(v))||m.min!==undefined&&m.max!==undefined&&!(m.min<m.max)||m.step!==undefined&&!(Number.isFinite(m.step)&&m.step>0)||m.line!==undefined&&(!m.line||!paint(m.line.color)||m.line.width!==undefined&&!isLineWidth(m.line.width)||m.line.dash!==undefined&&!isDash(m.line.dash))||e||f||t.axis==='right'))throw Error('色圖設定錯誤');
 if(q!==undefined&&(!q||!within(q.width,.05,1)||!within(q.gap,0,.9)||!within(q.opacity,0,1)))throw Error('長條設定錯誤');
}
export const isBarsTrace=(t:TraceExtra&{display?:string})=>t.display==='bars'||t.bins!==undefined;
export const hasExtra=(t:TraceExtra&{display?:string})=>EXTRA_KEYS.some(k=>t[k]!==undefined)||t.display==='bars';
