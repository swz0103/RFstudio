import {validatePolarAppearance,type PolarAppearance} from './polar-appearance';
import {validateSmithAppearance,type SmithAppearance} from './smith-appearance';
import type {Marker} from './marker';
import {validateRfRadius} from './rf-radius';
import type {TileLayout} from './plot-view';
import type {TraceStyle} from './trace-style';
import type {TraceExtra} from './trace-extra';
import {isChartFont,validateAppearance} from './appearance';
import type {Appearance,ChartFont} from './appearance';
import {isColor,isDash,isLineWidth} from './line-look';
import type {ProjectionVersion} from './projection-version';
export type Scale='linear'|'log';
export interface Axis {scale:Scale;min?:number;max?:number;
 /** Present while the limits come from zooming or moving the picture: the limits that were typed before, if any. */typed?:{min?:number;max?:number};
 /** Distance between two numbered ticks of a linear axis. */step?:number;
 /** Distance between two ticks without a number. */minorStep?:number;
 /** A value that gets a number; the others are counted from it. Zero when absent. */from?:number;
 /** How the numbers are written; without it they are as short as possible. */format?:TickFormat;
 /** Runs from high to low. */reversed?:boolean;
 /** Part in the middle that is left out. */break?:{from:number;to:number}}
export interface TickFormat {style:'fixed'|'sci';digits:number}
/** The axis without limits of its own: it shows everything again and keeps how it is drawn. */
export function freeAxis({min:_min,max:_max,typed:_typed,...rest}:Axis):Axis{return rest}
/** The axis as it was before zooming: with the limits that were typed, or none. */
export function unzoomed(a:Axis):Axis{return a.typed?{...freeAxis(a),...a.typed}:a}
/** Type one limit, or take it away; the other side of a zoomed axis stays a zoom. */
export function typeLimit(a:Axis,side:'min'|'max',v:number|undefined){for(const o of [a,...(a.typed?[a.typed]:[])])if(v===undefined)delete o[side];else o[side]=v;if(a.typed&&a.min===a.typed.min&&a.max===a.typed.max)delete a.typed}
function validateAxisLook(a:Axis){const z=a.typed as unknown;if(z!==undefined){if(!z||typeof z!=='object'||Array.isArray(z))throw Error('座標範圍錯誤');const {min,max}=z as {min?:number;max?:number};for(const v of [min,max])if(v!==undefined&&(!Number.isFinite(v)||a.scale==='log'&&v<=0))throw Error('座標範圍錯誤');if(min!==undefined&&max!==undefined&&min>=max)throw Error('座標上下限錯誤')}
 if(a.step!==undefined&&!(Number.isFinite(a.step)&&a.step>0&&a.scale==='linear'))throw Error('刻度間距要大於 0');
 if(a.minorStep!==undefined&&!(Number.isFinite(a.minorStep)&&a.minorStep>0&&a.scale==='linear')||a.from!==undefined&&!(Number.isFinite(a.from)&&a.scale==='linear'))throw Error('次刻度間距要大於 0');
 if(a.reversed!==undefined&&typeof a.reversed!=='boolean')throw Error('座標設定錯誤');
 if(a.format!==undefined&&(!a.format||!['fixed','sci'].includes(a.format.style)||!Number.isInteger(a.format.digits)||a.format.digits<0||a.format.digits>8))throw Error('刻度數字格式錯誤');
 if(a.break!==undefined&&(!a.break||!Number.isFinite(a.break.from)||!Number.isFinite(a.break.to)||a.break.from>=a.break.to||a.scale==='log'&&a.break.from<=0))throw Error('斷軸的起點要小於終點');
}
export interface Settings {rfRadius?:number;rfAppearance?:Appearance;smithAppearance?:SmithAppearance;polarAppearance?:PolarAppearance;appearance?:Appearance;x:Axis;left:Axis;right:Axis;legend:'bottom'|'top-left'|'top-right'|'bottom-left'|'bottom-right'|'none';/** Where the user put the legend, as a part of the free room, in a drawing of `width` by `height`. */legendPosition?:{x:number;y:number;width?:number;height?:number};legendStyle?:LegendStyle;axisTitles?:AxisTitles;/** How far the name of an axis was pulled from its usual place, as parts of the width and height of the drawing. */titleShift?:Partial<Record<keyof AxisTitles,{x:number;y:number}>>;
 /** The X axis ends at round values next to the data, and the legend leaves out what all names share. */
 tidy?:boolean;
 /** The legend looks for a place without curves; `legend` is ignored meanwhile. */
 legendAuto?:boolean;
 references:Reference[];notes:Note[];/** Drawn on the chart by hand; absent without any. */drawn?:Drawn[]}
/** How far the box of a legend can be made smaller and larger. */
export const LEGEND_SIZE=[.6,4] as const;
export interface LegendStyle{background:string;opacity:number;border:boolean;columns:number;/** Size of the box as a multiple of the size its names ask for. */wide?:number;high?:number;borderColor?:string;borderWidth?:number}
/** A line across the plot at one value, with words of its own at its end. */
export interface Reference{axis:'x'|'left'|'right';value:number;color?:string;width?:number;dash?:string;text?:string}
export const REFERENCE_LINE={color:'#9b7866',width:1,dash:'5 4'} as const;
/** Text on the chart, in data coordinates; `to` is where its arrow points. */
export interface Note{x:number;y:number;text:string;font?:ChartFont;size?:number;color?:string;to?:{x:number;y:number}}
/** A figure on the chart, from one corner or end to the other in data coordinates of the left axis. */
export interface Drawn{kind:DrawnKind;x1:number;y1:number;x2:number;y2:number;color?:string;width?:number;dash?:string;fill?:string;/** Of the fill. */opacity?:number}
export type DrawnKind='box'|'round'|'line'|'arrow';
export const DRAWN_LINE={color:'#171c21',width:1.3,dash:''} as const;
export const DRAWN_MOST=100;
function validateDrawn(all:unknown){if(all===undefined)return;if(!Array.isArray(all)||all.length>DRAWN_MOST)throw Error('圖形設定錯誤');for(const d of all as Drawn[])if(!d||!['box','round','line','arrow'].includes(d.kind)||![d.x1,d.y1,d.x2,d.y2].every(Number.isFinite)||d.color!==undefined&&!isColor(d.color)||d.fill!==undefined&&!isColor(d.fill)||d.width!==undefined&&!isLineWidth(d.width)||d.dash!==undefined&&!isDash(d.dash)||d.opacity!==undefined&&!(Number.isFinite(d.opacity)&&d.opacity>=0&&d.opacity<=1))throw Error('圖形設定錯誤')}
function validateShift(t:unknown){if(t===undefined)return;if(!t||typeof t!=='object'||Array.isArray(t))throw Error('座標軸標題設定錯誤');for(const [k,v] of Object.entries(t) as [string,{x:number;y:number}|undefined][])if(!['x','left','right'].includes(k)||!v||![v.x,v.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=1))throw Error('座標軸標題設定錯誤')}

/** Optional per-plot axis title overrides; empty/absent keys keep the automatic title. */
export interface AxisTitles {x?:string;left?:string;right?:string}
export function validateAxisTitles(t:unknown){if(t===undefined)return;if(!t||typeof t!=='object'||Array.isArray(t))throw Error('座標軸標題設定錯誤');for(const [k,v] of Object.entries(t))if(!['x','left','right'].includes(k)||typeof v!=='string'||v.length>120||/[\u0000-\u001f\u007f]/.test(v))throw Error('座標軸標題設定錯誤')}
export type Kind='xy'|'smith'|'polar';
export interface TraceInput {sourceId:string;param:string;mode:string;projectionVersion?:ProjectionVersion}
export interface Derivation {version:1;op:'add'|'sub'|'mul'|'div';a:TraceInput;b:TraceInput}
export interface PlotInset {traceIds?:string[];left?:{min:number;max:number};right?:{min:number;max:number};min:number;max:number;position:'top-left'|'top-right'|'bottom-left'|'bottom-right';
 /** Place and size of its own, as parts of the plot area; `position` then says which corner is nearest. */box?:{x:number;y:number;w:number;h:number}}
/** Several charts on one sheet. `space` is the distance between them in mm (3 when not set); `spans` are charts that take
 * more than one place, as [plot, columns, rows]. */
export interface FigureLayout {plotIds:string[];columns:number;gap:number;space?:number;spans?:(readonly [string,number,number])[]}
/** Where each chart stands: the first free place, row by row, that is wide enough. */
export function figureCells(f:Pick<FigureLayout,'plotIds'|'columns'|'spans'>):{cells:{x:number;y:number;w:number;h:number}[];rows:number}{
 const cols=Math.max(1,Math.min(f.columns,f.plotIds.length+(f.spans?.length?f.columns:0))),used=new Set<string>();let rows=0;
 const cells=f.plotIds.map(id=>{const s=f.spans?.find(q=>q[0]===id),w=Math.min(cols,s?.[1]??1),h=s?.[2]??1;for(let y=0;;y++)for(let x=0;x+w<=cols;x++){const all=Array.from({length:w*h},(_,i)=>`${x+i%w},${y+Math.floor(i/w)}`);if(all.some(k=>used.has(k)))continue;for(const k of all)used.add(k);rows=Math.max(rows,y+h);return {x,y,w,h}}});
 return {cells,rows};
}
export interface Plot {figure?:FigureLayout;inset?:PlotInset;insets?:PlotInset[];xLink?:string;id:string;title:string;kind:Kind;grid:'z'|'y'|'zy';traces:(TraceStyle & TraceExtra & TraceInput & {id:string;derivation?:Derivation;name:string;color:string;axis?:'left'|'right';hidden?:boolean})[];settings?:Settings;tile?:TileLayout;aspectRatio?:number;markers:Marker[]}

export function defaults():Settings{return {x:{scale:'linear'},left:{scale:'linear'},right:{scale:'linear'},legend:'bottom',references:[],notes:[]}}
export function validateSettings(s:Settings){if([s.tidy,s.legendAuto].some(v=>v!==undefined&&typeof v!=='boolean'))throw Error('曲線圖設定錯誤');validateAxisTitles(s.axisTitles);validateShift(s.titleShift);validateDrawn(s.drawn);validateRfRadius(s.rfRadius);if(s.polarAppearance!==undefined)validatePolarAppearance(s.polarAppearance);if(s.appearance!==undefined)validateAppearance(s.appearance);if(s.rfAppearance!==undefined)validateAppearance(s.rfAppearance);if(s.smithAppearance!==undefined)validateSmithAppearance(s.smithAppearance);for(const a of [s.x,s.left,s.right]){if(!a||!['linear','log'].includes(a.scale))throw Error('座標設定錯誤');for(const v of [a.min,a.max])if(v!==undefined&&(!Number.isFinite(v)||(a.scale==='log'&&v<=0)))throw Error('座標範圍錯誤');if(a.min!==undefined&&a.max!==undefined&&a.min>=a.max)throw Error('座標上下限錯誤');validateAxisLook(a)}if(!['bottom','top-left','top-right','bottom-left','bottom-right','none'].includes(s.legend)||!Array.isArray(s.references)||!Array.isArray(s.notes))throw Error('曲線圖設定錯誤');if(s.legendPosition&&(![s.legendPosition.x,s.legendPosition.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||[s.legendPosition.width,s.legendPosition.height].some(v=>v!==undefined&&!(Number.isFinite(v)&&v>=1&&v<=1e5))))throw Error('圖例位置錯誤');if(s.legendStyle!==undefined){const l=s.legendStyle;if(!l||!/^#[0-9a-f]{6}$/i.test(l.background)||!Number.isFinite(l.opacity)||l.opacity<0||l.opacity>1||typeof l.border!=='boolean'||!Number.isSafeInteger(l.columns)||l.columns<0||l.columns>5||l.borderColor!==undefined&&!isColor(l.borderColor)||l.borderWidth!==undefined&&!isLineWidth(l.borderWidth))throw Error('圖例樣式錯誤');if([l.wide,l.high].some(v=>v!==undefined&&!(Number.isFinite(v)&&v>=LEGEND_SIZE[0]&&v<=LEGEND_SIZE[1])))throw Error('圖例大小錯誤')}for(const r of s.references)if(!['x','left','right'].includes(r.axis)||!Number.isFinite(r.value)||r.color!==undefined&&!isColor(r.color)||r.width!==undefined&&!isLineWidth(r.width)||r.dash!==undefined&&!isDash(r.dash)||r.text!==undefined&&(typeof r.text!=='string'||r.text.length>120||/[\u0000-\u001f\u007f]/.test(r.text)))throw Error('參考線設定錯誤');for(const n of s.notes)if(!Number.isFinite(n.x)||!Number.isFinite(n.y)||typeof n.text!=='string'||n.font!==undefined&&!isChartFont(n.font)||n.size!==undefined&&(!Number.isFinite(n.size)||n.size<6||n.size>72)||n.color!==undefined&&!/^#[0-9a-f]{6}$/i.test(n.color)||n.to!==undefined&&(!n.to||!Number.isFinite(n.to.x)||!Number.isFinite(n.to.y)))throw Error('註解設定錯誤')}
