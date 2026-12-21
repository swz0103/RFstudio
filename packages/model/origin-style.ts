import {appearancePreset,scientificAxes} from './appearance';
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
/** Colour for the next curve of a plot: Origin order for publication-style XY plots, classic otherwise. */
export function nextTraceColor(p:Pick<Plot,'kind'|'settings'|'traces'>):string{
 if(!(p.kind==='xy'&&scientificAxes(p.settings?.appearance)))return classicPalette[p.traces.length%classicPalette.length];
 const list=originPalette,used=new Set(p.traces.map(t=>t.color.toLowerCase()));
 return list.find(c=>!used.has(c))??list[p.traces.length%list.length];
}
