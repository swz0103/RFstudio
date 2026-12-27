/** Visual settings are separate from data domains and curve transforms.
 * The optional scientific-axis fields (frame/tickDirection/minorTicks/titleBold) switch an XY plot to
 * publication axes (nice 1-2-5 ticks, minor ticks, tick marks). Absent fields keep the classic renderer,
 * so appearances saved before these fields existed render exactly as before. */
import {isFontFamily,familyStack,type FontFamily} from '../format/fonts';
export interface Appearance {
 background:string;textColor:string;gridColor:string;axisColor:string;
 font:ChartFont;fontSize:number;grid:boolean;title:boolean;
 /** Font for text the user writes: title, axis titles, notes and legend names. Absent = same as `font`. */
 textFont?:ChartFont;
 frame?:boolean;tickDirection?:TickDirection;minorTicks?:number;titleBold?:boolean;
 /** Open layout: left and bottom axes with a horizontal grid, axis titles at the corners, legend in a row above the plot. */
 open?:boolean;
 /** Thickness of the axis lines. */
 axisWidth?:number;
 /** What was chosen for one axis; anything absent follows the fields above. */
 axes?:Partial<Record<AxisKey,AxisStyle>>;
}
export type AxisKey='x'|'left'|'right';
export type MarkKind='none'|'in'|'out'|'both';
export interface GridLine{on:boolean;color:string;width:number;dash:string}
/** Tick marks at and between the numbers, and the lines across the plot that belong to them. */
export interface AxisStyle{major?:MarkKind;minor?:MarkKind;grid?:GridLine;minorGrid?:GridLine}
export const lineDashes=['','5 3','1 3','8 3 1 3'] as const;
export type ChartFont='sans'|'serif'|'mono'|FontFamily;
const GENERIC:Record<string,string>={sans:'Arial,sans-serif',serif:'Georgia,serif',mono:'monospace'};
export const isChartFont=(v:unknown):v is ChartFont=>typeof v==='string'&&(Object.hasOwn(GENERIC,v)||isFontFamily(v));
export const chartFontStack=(f:ChartFont):string=>isFontFamily(f)?familyStack(f):GENERIC[f];
export type TickDirection='in'|'out'|'both';
export const tickDirections=['in','out','both'] as const;
export const presetNames=['standard','paper','presentation','origin','bench'] as const;
export type AppearancePreset=typeof presetNames[number];
const presets:Record<AppearancePreset,Appearance>={
 standard:{background:'#ffffff',textColor:'#43586e',gridColor:'#d4dde5',axisColor:'#72879b',font:'sans',fontSize:12,grid:true,title:true},
 paper:{background:'#ffffff',textColor:'#222222',gridColor:'#dddddd',axisColor:'#444444',font:'serif',fontSize:12,grid:true,title:true},
 presentation:{background:'#f7fafc',textColor:'#24384c',gridColor:'#c7d5e0',axisColor:'#315d89',font:'sans',fontSize:15,grid:true,title:true},
 origin:{background:'#ffffff',textColor:'#000000',gridColor:'#d9d9d9',axisColor:'#000000',font:'sans',fontSize:14,grid:false,title:true,frame:true,tickDirection:'in',minorTicks:1,titleBold:true},
 bench:{background:'#ffffff',textColor:'#4d5862',gridColor:'#e6eaed',axisColor:'#59636d',font:'inter',fontSize:13,grid:true,title:false,open:true},
};
/** True when the appearance asks for publication (scientific) axes rather than the classic renderer. */
export function scientificAxes(a:Appearance|undefined):boolean{return !!a&&(a.frame!==undefined||a.tickDirection!==undefined||a.minorTicks!==undefined||a.titleBold!==undefined||a.open!==undefined||a.axisWidth!==undefined||a.axes!==undefined)}
/** Resolved scientific-axis options; unset fields fall back to the Origin-style defaults. */
export function axisDecoration(a:Appearance){return {frame:a.open?false:a.frame??true,tickDirection:a.tickDirection??'in',minorTicks:a.open?0:a.minorTicks??1,titleBold:a.titleBold??!a.open,open:a.open??false}}
/** Tick marks of one axis. */
export const markOf=(a:Appearance,k:AxisKey,level:'major'|'minor'):MarkKind=>a.axes?.[k]?.[level]??(a.open?level==='major'?'out':'none':a.tickDirection??'in');
/** Lines across the plot at the numbers of one axis, or between them. */
export function gridOf(a:Appearance,k:AxisKey,level:'major'|'minor'):GridLine{
 return a.axes?.[k]?.[level==='major'?'grid':'minorGrid']??(level==='major'?{on:a.grid&&(k==='left'||k==='x'&&!a.open),color:a.gridColor,width:.7,dash:''}:{on:false,color:a.gridColor,width:.5,dash:''});
}
/** Parts between two numbers when no distance was given: at least two once something is to be drawn there. */
export function minorsOf(a:Appearance,k:AxisKey):number{const n=axisDecoration(a).minorTicks,own=a.axes?.[k];return own&&(own.minorGrid?.on||own.minor&&own.minor!=='none')?Math.max(1,n):n}
/** True when the marks of an axis stand outside, where the numbers are. */
export const marksOutside=(a:Appearance,k:AxisKey)=>!a.open&&(['major','minor'] as const).some(l=>['out','both'].includes(markOf(a,k,l)));
function validateAxes(v:unknown){
 const bad=()=>Error('座標軸樣式設定錯誤'),marks=['none','in','out','both'];if(!v||typeof v!=='object'||Array.isArray(v))throw bad();
 for(const [k,s] of Object.entries(v as Record<string,AxisStyle>)){
  if(!['x','left','right'].includes(k)||!s||typeof s!=='object')throw bad();if([s.major,s.minor].some(m=>m!==undefined&&!marks.includes(m)))throw bad();
  for(const g of [s.grid,s.minorGrid])if(g!==undefined&&(!g||typeof g.on!=='boolean'||typeof g.color!=='string'||!/^#[0-9a-f]{6}$/i.test(g.color)||!Number.isFinite(g.width)||g.width<.1||g.width>10||!(lineDashes as readonly string[]).includes(g.dash)))throw bad();
 }
}
const copyAxes=(v:NonNullable<Appearance['axes']>):NonNullable<Appearance['axes']>=>{const line=({on,color,width,dash}:GridLine)=>({on,color,width,dash});return Object.fromEntries((['x','left','right'] as const).flatMap(k=>{const s=v[k];return s?[[k,{...(s.major?{major:s.major}:{}),...(s.minor?{minor:s.minor}:{}),...(s.grid?{grid:line(s.grid)}:{}),...(s.minorGrid?{minorGrid:line(s.minorGrid)}:{})}]]:[]}))};
export function appearancePreset(name:AppearancePreset):Appearance{if(!presetNames.includes(name))throw Error('圖表模板錯誤');return {...presets[name]};}
export function validateAppearance(raw:unknown):asserts raw is Appearance{
 const a=raw as Partial<Appearance>|null;
 if(!a||![a.background,a.textColor,a.gridColor,a.axisColor].every(v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v))||!isChartFont(a.font)||a.textFont!==undefined&&!isChartFont(a.textFont)||!Number.isInteger(a.fontSize)||a.fontSize!<10||a.fontSize!>16||typeof a.grid!=='boolean'||typeof a.title!=='boolean')throw Error('圖表外觀設定錯誤');
 if(a.open!==undefined&&typeof a.open!=='boolean'||a.frame!==undefined&&typeof a.frame!=='boolean'||a.titleBold!==undefined&&typeof a.titleBold!=='boolean'||a.tickDirection!==undefined&&!tickDirections.includes(a.tickDirection)||a.minorTicks!==undefined&&(!Number.isInteger(a.minorTicks)||a.minorTicks<0||a.minorTicks>9)||a.axisWidth!==undefined&&!(Number.isFinite(a.axisWidth)&&a.axisWidth>=.1&&a.axisWidth<=10))throw Error('座標軸刻度設定錯誤');
 if(a.axes!==undefined)validateAxes(a.axes);
}
/** Portable user template: explicitly pick supported fields, never preserve unknown properties. */
export function appearanceTemplate(raw:unknown):Appearance {
 validateAppearance(raw);
 const {background,textColor,gridColor,axisColor,font,fontSize,grid,title,frame,tickDirection,minorTicks,titleBold,textFont,open,axisWidth,axes}=raw;
 return {background,textColor,gridColor,axisColor,font,fontSize,grid,title,...(frame===undefined?{}:{frame}),...(tickDirection===undefined?{}:{tickDirection}),...(minorTicks===undefined?{}:{minorTicks}),...(titleBold===undefined?{}:{titleBold}),...(textFont===undefined?{}:{textFont}),...(open===undefined?{}:{open}),...(axisWidth===undefined?{}:{axisWidth}),...(axes===undefined?{}:{axes:copyAxes(axes)})};
}

/** V0.49 style files expose many more visual fields than R2 currently supports.
 * Convert only recognized, validated fields; callers must label the conversion partial. */
export function legacyAppearance(raw:unknown):Appearance {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('舊外觀設定錯誤');
 const s=raw as Record<string,unknown>,a=appearancePreset('standard');
 for(const [old,key] of [['bg','background'],['textColor','textColor'],['gridColor','gridColor'],['axisColor','axisColor']] as const){if(s[old]!==undefined){const v=s[old];if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))throw Error('舊外觀顏色錯誤');a[key]=v;}}
 const fonts:Record<string,Appearance['font']>={Arial:'sans','Times New Roman':'serif',Calibri:'sans','Segoe UI':'sans','Microsoft JhengHei':'sans',monospace:'mono'};
 if(s.fontFamily!==undefined){if(typeof s.fontFamily!=='string'||!Object.hasOwn(fonts,s.fontFamily))throw Error('舊外觀字型不支援');a.font=fonts[s.fontFamily]}
 if(s.font!==undefined){if(typeof s.font!=='number'||!Number.isInteger(s.font)||s.font<10||s.font>16)throw Error('舊外觀字級不在 10–16 支援範圍');a.fontSize=s.font}
 if(s.grid!==undefined){if(typeof s.grid!=='boolean')throw Error('舊格線開關錯誤');a.grid=s.grid}
 if(s.showTitle!==undefined){if(typeof s.showTitle!=='boolean')throw Error('舊標題開關錯誤');a.title=s.showTitle}
 validateAppearance(a);return a;
}
