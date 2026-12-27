import type {Plot,Settings} from '../../../packages/model/plot';
import {benchPalette,originPalette} from '../../../packages/model/origin-style';
import type {BenchHost} from '../host';
/** Ready-made colours of the curves, and the places of the legend. */
export const LEGEND=[['auto','自動避開曲線'],['top-right','右上'],['top-left','左上'],['bottom-right','右下'],['bottom-left','左下'],['none','不顯示']] as const;
const DASHES=['','5 3','1 3','8 3 1 3'];
export const INKS=[['bench','彩色'],['origin','Origin 色'],['mono','黑白']] as const;
export type Ink=typeof INKS[number][0];
export const inkOf=(ink:Ink,i:number)=>ink==='mono'?{color:i<4?'#000000':'#808080',dash:DASHES[i%4]}:{color:ink==='origin'?originPalette[i%originPalette.length]:benchPalette[i%benchPalette.length],dash:''};
export const inkNow=(p:Plot):Ink|''=>INKS.find(([k])=>p.traces.every((t,i)=>{const c=inkOf(k,i);return t.color.toLowerCase()===c.color&&(t.dash??'')===c.dash}))?.[0]??'';
export function setInk(host:BenchHost,p:Plot,v:Ink){const q=structuredClone(p);q.traces.forEach((t,i)=>Object.assign(t,inkOf(v,i)));host.dispatch({type:'replace',plots:host.plots().map(o=>o.id===p.id?q:o)})}
export function setLegend(s:Settings,v:string){s.legendAuto=v==='auto';if(v!=='auto')s.legend=v as Settings['legend'];else if(s.legend==='none'||s.legend==='bottom')s.legend='top-right';delete s.legendPosition}
