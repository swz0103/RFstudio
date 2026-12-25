export type TraceDisplay='line'|'points'|'both'|'bars';
export const POINT_SYMBOLS=['circle','square','diamond','triangle','down','cross','plus'] as const;
export type PointSymbol=typeof POINT_SYMBOLS[number];
export interface TraceStyle {width?:number;dash?:string;display?:TraceDisplay;symbol?:PointSymbol;hollow?:boolean;pointSize?:number;pointCount?:number}
const LOOK=['width','dash','display','symbol','hollow','pointSize','pointCount'] as const;
/** Curves take the colour and the look of the curve at the same place in another chart; further curves keep theirs. */
export function wearLooks<T extends TraceStyle&{color:string}>(to:readonly T[],from:readonly (TraceStyle&{color:string})[]):T[]{
 return to.map((t,i)=>{const s=from[i];if(!s)return t;const next={...t,color:s.color};for(const k of LOOK)delete next[k];for(const k of LOOK)if(s[k]!==undefined)Object.assign(next,{[k]:s[k]});return next});
}
export function validateTraceStyle(s:TraceStyle):void {
 if(s.pointCount!==undefined&&(!Number.isSafeInteger(s.pointCount)||s.pointCount<1||s.pointCount>10000))throw Error('指定資料點數須為 1–10000 的整數');
 if(s.width!==undefined&&(!Number.isFinite(s.width)||s.width<.2||s.width>10)||s.dash!==undefined&&!['','5 3','1 3','8 3 1 3'].includes(s.dash)||s.display!==undefined&&!['line','points','both','bars'].includes(s.display)||s.symbol!==undefined&&!POINT_SYMBOLS.includes(s.symbol)||s.hollow!==undefined&&typeof s.hollow!=='boolean'||s.pointSize!==undefined&&(!Number.isFinite(s.pointSize)||s.pointSize<1||s.pointSize>8))throw Error('曲線樣式錯誤');
}
