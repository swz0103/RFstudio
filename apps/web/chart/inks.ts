import type {Plot,Settings} from '../../../packages/model/plot';
import {benchPalette,clearPalette,originPalette} from '../../../packages/model/origin-style';
import type {BenchHost} from '../host';
/** Ready-made colours of the curves, and the places of the legend. */
export const LEGEND=[['auto','自動避開'],['top-right','右上'],['top-left','左上'],['bottom-right','右下'],['bottom-left','左下'],['none','不顯示']] as const;
const DASHES=['','5 3','1 3','8 3 1 3'];
export const INKS=[['bench','彩色'],['origin','Origin 色'],['clear','色盲可分辨'],['mono','黑白']] as const;
export type Ink=typeof INKS[number][0]|`my:${string}`;
/** Colours of the user's own, kept in this browser under a name. */
export interface Palette{readonly name:string;readonly colors:readonly string[]}
const MEMORY='rf-studio-palettes',MOST=24;let mine:Palette[]|undefined;
export function palettes():readonly Palette[]{if(!mine){mine=[];try{const v:unknown=JSON.parse(localStorage.getItem(MEMORY)??'[]');if(Array.isArray(v))mine=v.filter((q):q is Palette=>typeof q?.name==='string'&&!!q.name.trim()&&q.name.length<=40&&Array.isArray(q.colors)&&q.colors.length>0&&q.colors.length<=24&&q.colors.every((c:unknown)=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))).slice(0,MOST)}catch{/* none yet */}}return mine}
export function keepPalette(q:Palette){const rest=palettes().filter(o=>o.name.toLowerCase()!==q.name.toLowerCase());if(rest.length>=MOST)throw Error(`配色最多存 ${MOST} 組`);save([...rest,q])}
export function dropPalette(name:string){save(palettes().filter(q=>q.name!==name))}
function save(v:Palette[]){mine=v;try{localStorage.setItem(MEMORY,JSON.stringify(v))}catch{/* lasts until the page closes */}}
/** Every set of colours there is to choose from. */
export const inkList=():[Ink,string][]=>[...INKS.map(([k,n])=>[k,n] as [Ink,string]),...palettes().map(q=>[`my:${q.name}` as Ink,q.name] as [Ink,string])];
const owned=(ink:Ink)=>ink.startsWith('my:')?palettes().find(q=>'my:'+q.name===ink):undefined;
/** A palette of the user's own sets colours only and leaves the dashes as they are. */
export const inkOf=(ink:Ink,i:number):{color:string;dash?:string}=>{const own=owned(ink);return own?{color:own.colors[i%own.colors.length].toLowerCase()}:ink==='mono'?{color:i<4?'#000000':'#808080',dash:DASHES[i%4]}:{color:(c=>c[i%c.length])(ink==='origin'?originPalette:ink==='clear'?clearPalette:benchPalette),dash:''}};
export const inkNow=(p:Plot):Ink|''=>inkList().find(([k])=>p.traces.every((t,i)=>{const c=inkOf(k,i);return t.color.toLowerCase()===c.color&&(c.dash===undefined||(t.dash??'')===c.dash)}))?.[0]??'';
export function setInk(host:BenchHost,p:Plot,v:Ink){const q=structuredClone(p);q.traces.forEach((t,i)=>Object.assign(t,inkOf(v,i)));host.dispatch({type:'replace',plots:host.plots().map(o=>o.id===p.id?q:o)})}
export function setLegend(s:Settings,v:string){s.legendAuto=v==='auto';if(v!=='auto')s.legend=v as Settings['legend'];else if(s.legend==='none'||s.legend==='bottom')s.legend='top-right';delete s.legendPosition}
