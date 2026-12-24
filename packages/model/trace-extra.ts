/** What a curve can carry besides its line. Every part is optional, so older charts are unchanged. */
export interface TraceError{
 /** `column`: half-width read from another column of the same sheet; `value` and `percent` are fixed. */
 readonly from:'column'|'value'|'percent';readonly column?:number;readonly value?:number;readonly show:'bars'|'band'}
export type MapColors='blue'|'viridis'|'diverge';
export interface TraceMap{readonly z:number;readonly show:'heat'|'contour'|'both';readonly colors:MapColors}
export interface TraceExtra{error?:TraceError;
 /** Shade down to zero, or as far as another curve of the chart. */
 fill?:{readonly to:string};
 /** Count the values of the column in this many bins instead of plotting them. */
 bins?:number;
 /** Third column shown as colour over the X and Y columns. */
 map?:TraceMap}
export const EXTRA_KEYS=['error','fill','bins','map'] as const;
export const FILL_ZERO='zero';
const column=(v:unknown)=>Number.isSafeInteger(v)&&(v as number)>=0;
export function validateTraceExtra(t:TraceExtra&{id:string;mode:string;axis?:string;derivation?:unknown},kind:string,ids:ReadonlySet<string>):void{
 const {error:e,fill:f,bins:b,map:m}=t,table=t.mode.startsWith('table:')&&!t.derivation;
 if(kind!=='xy'&&(e||f||b!==undefined||m))throw Error('誤差、填色、長條與色圖只能用在直角座標圖');
 if(e!==undefined&&(!e||!['column','value','percent'].includes(e.from)||!['bars','band'].includes(e.show)||(e.from==='column'?!column(e.column)||!table:!Number.isFinite(e.value)||e.value!<0)))throw Error('誤差設定錯誤');
 if(f!==undefined&&(!f||f.to!==FILL_ZERO&&(f.to===t.id||!ids.has(f.to))))throw Error('填色對象不存在');
 if(b!==undefined&&(!table||!Number.isSafeInteger(b)||b<1||b>1000||e||m))throw Error('分組數要是 1 到 1000 的整數');
 if(m!==undefined&&(!m||!table||!column(m.z)||!['heat','contour','both'].includes(m.show)||!['blue','viridis','diverge'].includes(m.colors)||e||f||t.axis==='right'))throw Error('色圖設定錯誤');
}
export const hasExtra=(t:TraceExtra&{display?:string})=>EXTRA_KEYS.some(k=>t[k]!==undefined)||t.display==='bars';
