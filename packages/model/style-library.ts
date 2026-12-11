import {appearanceTemplate,type Appearance} from './appearance';
import {smithAppearanceTemplate,type SmithAppearance} from './smith-appearance';
import {polarAppearanceTemplate,type PolarAppearance} from './polar-appearance';
import {defaults,validateSettings,type Plot,type Kind,type Settings} from './plot';

/** Session library contains only visual configuration, never data or viewport state. */
export interface StyleEntry {name:string;kind:Kind;common?:Appearance;smith?:SmithAppearance;polar?:PolarAppearance}
export const STYLE_LIMIT=32,STYLE_BYTES=128*1024;
export function styleEntry(raw:unknown):StyleEntry{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('樣式資料錯誤');
 const v=raw as Record<string,unknown>;
 if(typeof v.name!=='string'||!v.name.trim()||v.name.trim().length>64||/[\u0000-\u001f\u007f]/.test(v.name))throw Error('樣式名稱須為 1–64 字元');
 if(v.kind!=='xy'&&v.kind!=='smith'&&v.kind!=='polar')throw Error('樣式圖型錯誤');
 if((v.smith!==undefined&&v.kind!=='smith')||(v.polar!==undefined&&v.kind!=='polar'))throw Error('樣式與圖型不相容');
 const result:StyleEntry={name:v.name.trim(),kind:v.kind};
 if(v.common!==undefined)result.common=appearanceTemplate(v.common);
 if(v.smith!==undefined)result.smith=smithAppearanceTemplate(v.smith);
 if(v.polar!==undefined)result.polar=polarAppearanceTemplate(v.polar);
 return result;
}
function identity(v:StyleEntry){return `${v.kind}:${v.name.toLowerCase()}`}
function checked(raw:unknown):StyleEntry[]{
 if(!Array.isArray(raw)||raw.length>STYLE_LIMIT)throw Error('樣式庫最多 32 筆');
 const entries=raw.map(styleEntry);if(new Set(entries.map(identity)).size!==entries.length)throw Error('同圖型樣式名稱重複');return entries;
}
export function captureStyle(plot:Plot,name:string):StyleEntry{
 const s=plot.settings;return styleEntry({name,kind:plot.kind,common:plot.kind==='xy'?s?.appearance:s?.rfAppearance,smith:plot.kind==='smith'?s?.smithAppearance:undefined,polar:plot.kind==='polar'?s?.polarAppearance:undefined});
}
export function applyStyle(plot:Plot,raw:StyleEntry):Settings{
 const entry=styleEntry(raw);if(entry.kind!==plot.kind)throw Error('不可跨圖型套用樣式');
 const next=structuredClone(plot.settings??defaults());
 const key=plot.kind==='xy'?'appearance':'rfAppearance';
 if(entry.common===undefined)delete next[key];else next[key]=entry.common;
 if(plot.kind==='smith'){if(entry.smith===undefined)delete next.smithAppearance;else next.smithAppearance=entry.smith}
 if(plot.kind==='polar'){if(entry.polar===undefined)delete next.polarAppearance;else next.polarAppearance=entry.polar}
 validateSettings(next);return next;
}
export class StyleLibrary{
 private values:StyleEntry[]=[];
 get entries():StyleEntry[]{return structuredClone(this.values)}
 add(raw:StyleEntry):void{this.values=checked([...this.values,raw])}
 remove(kind:Kind,name:string):void{this.values=this.values.filter(v=>identity(v)!==identity({kind,name}))}
 encode():string{return JSON.stringify({format:'RF Studio Style Library',version:1,entries:this.values},null,2)}
 replace(text:string):void{
  if(new TextEncoder().encode(text).byteLength>STYLE_BYTES)throw Error('樣式庫檔案超過容量限制');
  const raw=JSON.parse(text);if(raw?.format!=='RF Studio Style Library'||raw.version!==1)throw Error('樣式庫格式錯誤');
  this.values=checked(raw.entries);
 }
}
