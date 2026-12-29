import type {TableEdits} from './table-edit';
import type {Recipe} from './recipe';
/** `made` says how a table was worked out from others; `edits` are the user's changes to a table; `bytes` stay exactly as imported. */
export interface Source {id:string;name:string;alias?:string;edits?:TableEdits;made?:Recipe;bytes:ArrayBuffer}
/** What is kept beside the bytes of a file. */
export const sourceNotes=(s:Pick<Source,'alias'|'edits'|'made'>)=>({...(s.alias===undefined?{}:{alias:s.alias}),...(s.edits===undefined?{}:{edits:s.edits}),...(s.made===undefined?{}:{made:s.made})});

/** Owned raw storage. The backing buffer is never exposed. Public reads return
 * a detached copy; history and metadata variants share the private backing.
 * Plain Source remains the transport/codec input shape. */
const owned=new WeakMap<Source,ArrayBuffer>();
function record(id:string,name:string,alias:string|undefined,edits:TableEdits|undefined,made:Recipe|undefined,buffer:ArrayBuffer):Source {
 const source:Source={id,name,...sourceNotes({...(alias===undefined?{}:{alias}),...(edits===undefined?{}:{edits}),...(made===undefined?{}:{made})}),get bytes(){return buffer.slice(0)}};
 owned.set(source,buffer);
 return Object.freeze(source);
}
export function ownSource(source:Source):Source {
 if(owned.has(source))return source;
 const bytes=source.bytes;
 if(!(bytes instanceof ArrayBuffer))throw Error('來源資料格式錯誤');
 return record(source.id,source.name,source.alias,source.edits,source.made,bytes.slice(0));
}
export function sourceByteLength(source:Source):number{
 const raw=owned.get(source)??source.bytes;
 if(!(raw instanceof ArrayBuffer))throw Error('來源資料格式錯誤');
 return raw.byteLength;
}
export function copySourceBytes(source:Source):ArrayBuffer {
 const raw=owned.get(source)??source.bytes;
 if(!(raw instanceof ArrayBuffer))throw Error('來源資料格式錯誤');
 return raw.slice(0);
}
export function sameSourceBytes(a:Source,b:Source):boolean {
 return (owned.get(a)??a.bytes)===(owned.get(b)??b.bytes);
}
export function withSourceAlias(source:Source,alias:string|undefined):Source {
 const s=ownSource(source);
 return record(s.id,s.name,alias,s.edits,s.made,owned.get(s)!);
}
export function withSourceEdits(source:Source,edits:TableEdits|undefined):Source {
 const s=ownSource(source);
 return record(s.id,s.name,s.alias,edits,s.made,owned.get(s)!);
}
export function withSourceMade(source:Source,made:Recipe|undefined):Source {
 const s=ownSource(source);
 return record(s.id,s.name,s.alias,s.edits,made,owned.get(s)!);
}
export async function sha256(bytes:ArrayBuffer):Promise<string>{const h=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,'0')).join('')}

export function sourceLabel(s:Pick<Source,'name'|'alias'>):string{return s.alias??s.name}

/** Verify an immutable byte snapshot, then construct the Blob from those
 * exact bytes. Owned backing stays private; a plain caller is copied before
 * the first await. No intermediate Blob.arrayBuffer or public getter copy. */
export async function verifiedSourceBlob(s:Source):Promise<Blob>{
 const existing=owned.get(s),raw=existing??s.bytes;
 if(!(raw instanceof ArrayBuffer))throw Error('來源資料格式錯誤');
 const snapshot=existing??raw.slice(0),id=s.id;
 if(await sha256(snapshot)!==id)throw Error('來源完整性錯誤');
 return new Blob([snapshot]);
}
