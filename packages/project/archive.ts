import {sha256,Source,sourceByteLength,copySourceBytes} from '../model/source';
import type {TraceInput} from '../model/plot';
export interface Archive {format:'RF Studio Project';version:1;sources:{id:string;name:string;alias?:string;edits?:Source['edits'];bytes:number[]}[];view:TraceInput|null;operations:{sourceId:string;algorithm:string;version:number;parameters:Record<string,string>}[]}
import {LIMITS,validateSourceInfo,checkSourceSizes} from '../model/source-policy';
import {validatePreview} from '../model/workspace-state';
export {LIMITS,validateSourceInfo,checkSourceSizes} from '../model/source-policy';
export type Metadata = Pick<Archive,'view'|'operations'>;
export class JsonProjectSizeError extends Error {}
export function validateMetadata(raw:unknown,ids:Set<string>):Metadata {
 const a=raw as Partial<Metadata>|null;
 if(!a||!Array.isArray(a.operations)||a.operations.length>100000)throw Error('運算紀錄格式錯誤');
 const view=validatePreview(a.view,ids);
 for(const op of a.operations){if(!op||!ids.has(op.sourceId)||typeof op.algorithm!=='string'||!Number.isSafeInteger(op.version)||op.version<1||!op.parameters||typeof op.parameters!=='object'||Array.isArray(op.parameters)||!Object.values(op.parameters).every(v=>typeof v==='string'))throw Error('運算來源或參數錯誤');}
 return {view,operations:a.operations};
}
export async function pack(sources:Source[],view:Archive['view']):Promise<Archive>{
 if(view?.projectionVersion!==undefined)throw Error('RF 數值投影需要專案格式 V4');
 checkSourceSizes(sources.map(s=>sourceByteLength(s)));
 // Legacy JSON has a much higher peak allocation than binary; keep the bound conservative.
 if(sources.reduce((a,s)=>a+sourceByteLength(s),0)>LIMITS.legacyBytes/4)throw new JsonProjectSizeError('JSON 專案超過 16 MiB 原始資料，請使用「下載二進位專案」');
 const items=[];const ids=new Set<string>();for(const s of sources){validateSourceInfo(s);if(ids.has(s.id))throw Error('重複來源');const bytes=copySourceBytes(s);if(await sha256(bytes)!==s.id)throw Error('來源完整性錯誤');ids.add(s.id);items.push({id:s.id,name:s.name,...(s.alias===undefined?{}:{alias:s.alias}),...(s.edits===undefined?{}:{edits:s.edits}),bytes:Array.from(new Uint8Array(bytes))});}
 const metadata=validateMetadata({view,operations:view?[{sourceId:view.sourceId,algorithm:'plot-view',version:1,parameters:{param:view.param,mode:view.mode}}]:[]},ids);
 return {format:'RF Studio Project',version:1,sources:items,...metadata};
}
export async function unpack(raw:unknown):Promise<{sources:Source[];view:Archive['view']}>{
 const a=raw as Archive;if(a?.format!=='RF Studio Project'||a.version!==1||!Array.isArray(a.sources)||a.sources.length>LIMITS.sources)throw Error('不支援的專案格式');
 const sizes=a.sources.map(s=>{validateSourceInfo(s);if(!Array.isArray(s.bytes))throw Error('原始檔格式錯誤');return s.bytes.length;});checkSourceSizes(sizes);
 if(sizes.reduce((a,b)=>a+b,0)>LIMITS.legacyBytes/4)throw Error('舊版 JSON 封裝超過容量限制');
 const sources:Source[]=[];const ids=new Set<string>();for(const s of a.sources){if(ids.has(s.id))throw Error('重複來源');for(let i=0;i<s.bytes.length;i++){const b=s.bytes[i];if(!Number.isInteger(b)||b<0||b>255)throw Error('原始檔格式錯誤');}const bytes=Uint8Array.from(s.bytes).buffer;if(await sha256(bytes)!==s.id)throw Error('原始檔雜湊不符');ids.add(s.id);sources.push({id:s.id,name:s.name,...(s.alias===undefined?{}:{alias:s.alias}),...(s.edits===undefined?{}:{edits:s.edits}),bytes});}
 const {view}=validateMetadata(a,ids);if(view?.projectionVersion!==undefined)throw Error('RF 數值投影需要專案格式 V4');return {sources,view};
}
export function inspectLegacy(raw:unknown):{name:string;columns:string[];rows:(number|null)[][]}[]{const a=raw as any;const single=a?.format==='RF Studio Plot'&&a.version===1;const multi=a?.format==='RF Studio Multi Plot'&&a.version===2&&Array.isArray(a.pages)&&a.pages.length>0&&a.pages.every((p:any)=>typeof p?.name==='string'&&p.snapshot?.format==='RF Studio Plot'&&p.snapshot.version===1);if(!(single||multi)||!Array.isArray(a.data))throw Error('不是 V0.49 工作區');const out=[];for(const f of a.data){if(typeof f?.name!=='string'||!Array.isArray(f.sheets))throw Error('舊資料錯誤');for(const s of f.sheets){if(!Array.isArray(s.cols)||!s.cols.every((c:unknown)=>typeof c==='string')||!Array.isArray(s.rows)||!s.rows.every((r:any)=>Array.isArray(r)&&r.length===s.cols.length&&r.every((v:unknown)=>v===null||Number.isFinite(v))))throw Error('舊資料表錯誤');out.push({name:f.name,columns:s.cols,rows:s.rows})}}return out}
