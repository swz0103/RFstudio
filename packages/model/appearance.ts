/** Visual settings are separate from data domains and curve transforms.
 * The optional scientific-axis fields (frame/tickDirection/minorTicks/titleBold) switch an XY plot to
 * publication axes (nice 1-2-5 ticks, minor ticks, tick marks). Absent fields keep the classic renderer,
 * so appearances saved before these fields existed render exactly as before. */
import {isFontFamily,familyStack,type FontFamily} from './fonts';
export interface Appearance {
 background:string;textColor:string;gridColor:string;axisColor:string;
 font:ChartFont;fontSize:number;grid:boolean;title:boolean;
 /** Font for text the user writes: title, axis titles, notes and legend names. Absent = same as `font`. */
 textFont?:ChartFont;
 frame?:boolean;tickDirection?:TickDirection;minorTicks?:number;titleBold?:boolean;
 /** Open layout: left and bottom axes with a horizontal grid, axis titles at the corners, legend in a row above the plot. */
 open?:boolean;
}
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
export function scientificAxes(a:Appearance|undefined):boolean{return !!a&&(a.frame!==undefined||a.tickDirection!==undefined||a.minorTicks!==undefined||a.titleBold!==undefined||a.open!==undefined)}
/** Resolved scientific-axis options; unset fields fall back to the Origin-style defaults. */
export function axisDecoration(a:Appearance){return {frame:a.open?false:a.frame??true,tickDirection:a.tickDirection??'in',minorTicks:a.open?0:a.minorTicks??1,titleBold:a.titleBold??!a.open,open:a.open??false}}
export function appearancePreset(name:AppearancePreset):Appearance{if(!presetNames.includes(name))throw Error('圖表模板錯誤');return {...presets[name]};}
export function validateAppearance(raw:unknown):asserts raw is Appearance{
 const a=raw as Partial<Appearance>|null;
 if(!a||![a.background,a.textColor,a.gridColor,a.axisColor].every(v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v))||!isChartFont(a.font)||a.textFont!==undefined&&!isChartFont(a.textFont)||!Number.isInteger(a.fontSize)||a.fontSize!<10||a.fontSize!>16||typeof a.grid!=='boolean'||typeof a.title!=='boolean')throw Error('圖表外觀設定錯誤');
 if(a.open!==undefined&&typeof a.open!=='boolean'||a.frame!==undefined&&typeof a.frame!=='boolean'||a.titleBold!==undefined&&typeof a.titleBold!=='boolean'||a.tickDirection!==undefined&&!tickDirections.includes(a.tickDirection)||a.minorTicks!==undefined&&(!Number.isInteger(a.minorTicks)||a.minorTicks<0||a.minorTicks>9))throw Error('座標軸刻度設定錯誤');
}
/** Portable user template: explicitly pick supported fields, never preserve unknown properties. */
export function appearanceTemplate(raw:unknown):Appearance {
 validateAppearance(raw);
 const {background,textColor,gridColor,axisColor,font,fontSize,grid,title,frame,tickDirection,minorTicks,titleBold,textFont,open}=raw;
 return {background,textColor,gridColor,axisColor,font,fontSize,grid,title,...(frame===undefined?{}:{frame}),...(tickDirection===undefined?{}:{tickDirection}),...(minorTicks===undefined?{}:{minorTicks}),...(titleBold===undefined?{}:{titleBold}),...(textFont===undefined?{}:{textFont}),...(open===undefined?{}:{open})};
}
export function encodeAppearanceTemplate(raw:Appearance):string {
 return JSON.stringify({format:'RF Studio Appearance',version:1,appearance:appearanceTemplate(raw)},null,2);
}
export function decodeAppearanceTemplate(text:string):Appearance {
 if(text.length>16384)throw Error('外觀模板超過容量限制');
 const value=JSON.parse(text);
 if(value?.format!=='RF Studio Appearance'||value.version!==1)throw Error('外觀模板格式錯誤');
 return appearanceTemplate(value.appearance);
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
export function decodeLegacyAppearanceTemplate(text:string):Appearance{
 if(text.length>16384)throw Error('外觀模板超過容量限制');const v=JSON.parse(text);
 if(v?.format!=='RF Studio Style')throw Error('舊外觀模板格式錯誤');
 const s=v.settings;if(!s||!['bg','textColor','gridColor','axisColor','fontFamily','font','grid','showTitle'].every(k=>Object.hasOwn(s,k)))throw Error('舊外觀模板缺少必要欄位');return legacyAppearance(s);
}
