import type {Source} from './source';
import {validateRecipe} from './recipe';
import {validateTableEdits} from './table-edit';
export const LIMITS = {sources:256, sourceBytes:64*1024*1024, totalBytes:128*1024*1024, metadataBytes:24*1024*1024, legacyBytes:64*1024*1024, parsedBytes:256*1024*1024} as const;
export function validateSourceInfo(s:unknown): asserts s is Pick<Source,'id'|'name'|'alias'|'edits'|'made'> {
 const v=s as Partial<Source>|null;
 if(!v||typeof v.id!=='string'||! /^[0-9a-f]{64}$/.test(v.id)||typeof v.name!=='string'||!v.name.trim()||v.name.length>1024)throw Error('原始檔識別錯誤');
 if(v.alias!==undefined&&(typeof v.alias!=='string'||!v.alias.trim()||v.alias.length>160||/[\u0000-\u001f\u007f]/.test(v.alias)))throw Error('資料顯示名稱格式錯誤');
 if(v.made!==undefined)validateRecipe(v.made);
 if(v.edits!==undefined&&!validateTableEdits(v.edits).length)throw Error('表格修改紀錄格式錯誤');
}
export function checkSourceSizes(sizes:number[]){
 if(sizes.length>LIMITS.sources||sizes.some(n=>!Number.isSafeInteger(n)||n<0||n>LIMITS.sourceBytes)||sizes.reduce((a,b)=>a+b,0)>LIMITS.totalBytes)throw Error('來源檔案超過容量限制');
}
