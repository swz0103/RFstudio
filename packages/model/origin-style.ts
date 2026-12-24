import {appearancePreset,scientificAxes,type Appearance} from './appearance';
import {defaults,type Plot,type Settings} from './plot';
/** Origin-like default colour order: black, red, blue, green, magenta, olive, navy, violet, wine, teal. */
export const originPalette=['#000000','#e00000','#0033cc','#008a00','#cc00cc','#808000','#000080','#7a00cc','#800000','#008080'] as const;
/** Classic RF Studio order, kept for plots that use the classic appearance. */
export const classicPalette=['#315d89','#b46d60','#548b78','#8568a6','#b18a3d','#287c9b'] as const;
/** Settings for a NEW XY plot: publication template, framed legend at the top right inside the axes.
 * Only used when a plot is created; saved plots keep whatever settings they carry. */
export function originPlotSettings():Settings{
 return {...defaults(),legend:'top-right',legendStyle:{background:'#ffffff',opacity:1,border:true,columns:0},appearance:appearancePreset('origin')};
}
/** Workbench colours in fixed order; checked for colour-vision separation and contrast on white. */
export const benchPalette=['#1c6fe0','#e2622a','#0f9d78','#8a55d0','#b8860b','#d6458b'] as const;
/** Looks of a workbench chart. The chart on screen and the exported figure share them. */
export const LOOKS=[['paper','論文'],['grid','加格線'],['half','半框'],['open','簡潔']] as const;
export type Look=typeof LOOKS[number][0];
export function lookAppearance(look:Look,keep?:Appearance):Appearance{
 const a:Appearance=look==='open'?{...appearancePreset('bench'),textColor:'#222222',gridColor:'#dfe3e7',axisColor:'#444444'}:{...appearancePreset('origin'),gridColor:'#dcdcdc',titleBold:false,frame:look!=='half',tickDirection:look==='half'?'out':'in',grid:look==='grid'};
 return {...a,font:keep?.font??'inter',fontSize:14,title:keep?.title??false,...(keep?.textFont?{textFont:keep.textFont}:{})};
}
export const lookOf=(a:Appearance|undefined):Look=>a?.open?'open':a?.frame===false?'half':a?.grid?'grid':'paper';
/** Settings for a new workbench plot: a figure ready for a paper, with a legend that keeps off the curves. */
export function benchPlotSettings():Settings{
 return {...defaults(),tidy:true,legendAuto:true,legend:'top-right',legendStyle:{background:'#ffffff',opacity:.9,border:false,columns:0},appearance:lookAppearance('paper'),rfAppearance:{...lookAppearance('paper'),grid:true},smithAppearance:{density:'basic',labels:true,labelSize:11,labelColor:'#444444',gridColor:'#c4c9ce',zColor:'#b4bac0',yColor:'#c9ced3',lineWidth:.8}};
}
/** Colour for the next curve of a plot: Origin order for publication-style XY plots, classic otherwise. */
export function nextTraceColor(p:Pick<Plot,'kind'|'settings'|'traces'>):string{
 const appearance=p.settings?.appearance;
 if(appearance?.open||p.settings?.tidy){const used=new Set(p.traces.map(t=>t.color.toLowerCase()));return benchPalette.find(c=>!used.has(c))??benchPalette[p.traces.length%benchPalette.length]}
 if(!(p.kind==='xy'&&scientificAxes(p.settings?.appearance)))return classicPalette[p.traces.length%classicPalette.length];
 const list=originPalette,used=new Set(p.traces.map(t=>t.color.toLowerCase()));
 return list.find(c=>!used.has(c))??list[p.traces.length%list.length];
}
