import {Source,sha256} from '../model/source';
import {checkSourceSizes,validateSourceInfo} from '../model/source-policy';
export {Source,sha256} from '../model/source';
export type SourceInfo=Pick<Source,'id'|'name'>;
async function open(){return new Promise<IDBDatabase>((ok,fail)=>{let blocked=false;const r=indexedDB.open('rf-studio-r2',3);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('rawSources'))r.result.createObjectStore('rawSources',{keyPath:'id'});if(!r.result.objectStoreNames.contains('workspace'))r.result.createObjectStore('workspace',{keyPath:'id'})};r.onsuccess=()=>{if(blocked)r.result.close();else ok(r.result)};r.onerror=()=>fail(r.error);r.onblocked=()=>{blocked=true;fail(Error('資料庫升級被其他視窗阻擋'))}})}
export async function storeSource(s:Source):Promise<void>{return storeSources([s])}
export async function storeSources(sources:readonly Source[]):Promise<void>{
 checkSourceSizes(sources.map(s=>s.bytes.byteLength));for(const s of sources)validateSourceInfo(s);
 const snapshots=sources.map(s=>({id:s.id,name:s.name,bytes:s.bytes.slice(0)}));
 for(const s of snapshots)if(await sha256(s.bytes)!==s.id)throw Error('來源雜湊不符');
 if(!snapshots.length)return;
 const db=await open();try{await new Promise<void>((ok,fail)=>{const tx=db.transaction('rawSources','readwrite');const st=tx.objectStore('rawSources');tx.oncomplete=()=>ok();tx.onabort=()=>fail(tx.error??Error('儲存交易取消'));tx.onerror=()=>fail(tx.error);for(const s of snapshots){const req=st.get(s.id);req.onsuccess=()=>{if(!req.result)st.add(s);else if((req.result as Source).name.split('.').at(-1)?.toLowerCase()!==s.name.split('.').at(-1)?.toLowerCase())tx.abort()}}})}finally{db.close()}}
/** Iterate records individually: do not accumulate all raw buffers for a listing. */
export async function listSources():Promise<SourceInfo[]>{const db=await open();try{return await new Promise((ok,fail)=>{const out:SourceInfo[]=[];const tx=db.transaction('rawSources');const r=tx.objectStore('rawSources').openCursor();tx.oncomplete=()=>ok(out);tx.onabort=()=>fail(tx.error??Error('讀取交易取消'));r.onerror=()=>fail(r.error);r.onsuccess=()=>{const cursor=r.result;if(!cursor)return;try{const s=cursor.value;validateSourceInfo(s);out.push({id:s.id,name:s.name});cursor.continue();}catch(e){fail(e);tx.abort();}}})}finally{db.close()}}
export async function readSource(id:string):Promise<Source|undefined>{if(!/^[0-9a-f]{64}$/.test(id))throw Error('來源識別錯誤');const db=await open();try{const s=await new Promise<Source|undefined>((ok,fail)=>{const tx=db.transaction('rawSources');const r=tx.objectStore('rawSources').get(id);tx.oncomplete=()=>ok(r.result);tx.onabort=()=>fail(tx.error??Error('讀取交易取消'));r.onerror=()=>fail(r.error)});if(!s)return undefined;validateSourceInfo(s);if(!(s.bytes instanceof ArrayBuffer))throw Error('來源資料格式錯誤');checkSourceSizes([s.bytes.byteLength]);if(s.id!==id||await sha256(s.bytes)!==id)throw Error('來源完整性錯誤');return s;}finally{db.close()}}

/** Close the connection when another tab upgrades the schema, instead of blocking it. */
function done<T>(tx:IDBTransaction,value:()=>T,label:string){return new Promise<T>((ok,fail)=>{tx.oncomplete=()=>ok(value());tx.onabort=()=>fail(tx.error??Error(label));tx.onerror=()=>fail(tx.error)})}
/** Local project file linked to the snapshot (File System Access handle, structured-cloneable) and whether the workspace differs from it. */
export interface LinkedFile {handle?:FileSystemFileHandle;name?:string;dirty:boolean}
export interface StoredWorkspace {manifest:unknown;savedAt:string;bytes:Map<string,ArrayBuffer>;file:LinkedFile}
/**
 * Persist the workspace manifest together with any raw source it references that is not
 * yet stored, in one readwrite transaction over both stores: either the new snapshot and its
 * sources commit, or the previous snapshot stays intact.
 */
export async function saveWorkspaceSnapshot(sources:readonly Source[],manifest:unknown,savedAt=new Date().toISOString(),file:LinkedFile={dirty:false}):Promise<void>{
 checkSourceSizes(sources.map(s=>s.bytes.byteLength));for(const s of sources)validateSourceInfo(s);
 const db=await open();try{
  const keyTx=db.transaction('rawSources'),keys=keyTx.objectStore('rawSources').getAllKeys();
  const stored=new Set(await done(keyTx,()=>keys.result as string[],'讀取交易取消'));
  // Hash only sources that will be written; existing records were verified when stored and are re-verified on restore.
  const missing=sources.filter(s=>!stored.has(s.id)).map(s=>({id:s.id,name:s.name,bytes:s.bytes.slice(0)}));
  for(const s of missing)if(await sha256(s.bytes)!==s.id)throw Error('來源雜湊不符');
  const tx=db.transaction(['rawSources','workspace'],'readwrite'),raw=tx.objectStore('rawSources');
  for(const s of missing){const req=raw.get(s.id);req.onsuccess=()=>{if(!req.result)raw.add(s)}}
  tx.objectStore('workspace').put({id:'current',savedAt,manifest:structuredClone(manifest),dirty:file.dirty,...(file.name===undefined?{}:{fileName:file.name}),...(file.handle===undefined?{}:{fileHandle:file.handle})});
  await done(tx,()=>undefined,'工作區儲存交易取消');
 }finally{db.close()}
}
/** Read the snapshot and every source it references in one readonly transaction. Integrity is checked by the caller's restore step. */
export async function readWorkspaceSnapshot():Promise<StoredWorkspace|undefined>{
 const db=await open();try{
  const tx=db.transaction(['rawSources','workspace']),raw=tx.objectStore('rawSources'),bytes=new Map<string,ArrayBuffer>();let rec:any;
  const r=tx.objectStore('workspace').get('current');
  r.onsuccess=()=>{rec=r.result;const list=rec?.manifest?.sources;if(!Array.isArray(list))return;for(const e of list.slice(0,256)){if(typeof e?.id!=='string'||!/^[0-9a-f]{64}$/.test(e.id))continue;const g=raw.get(e.id);g.onsuccess=()=>{const v=g.result;if(v&&v.id===e.id&&v.bytes instanceof ArrayBuffer)bytes.set(e.id,v.bytes)}}};
  await done(tx,()=>undefined,'讀取交易取消');
  if(!rec)return undefined;
  if(typeof rec.savedAt!=='string')throw Error('工作區快照格式錯誤');
  const handle=typeof FileSystemFileHandle!=='undefined'&&rec.fileHandle instanceof FileSystemFileHandle?rec.fileHandle:undefined;
  return {manifest:rec.manifest,savedAt:rec.savedAt,bytes,file:{dirty:rec.dirty===true,...(typeof rec.fileName==='string'?{name:rec.fileName}:{}),...(handle?{handle}:{})}};
 }finally{db.close()}
}
export async function clearWorkspaceSnapshot():Promise<void>{const db=await open();try{const tx=db.transaction('workspace','readwrite');tx.objectStore('workspace').delete('current');await done(tx,()=>undefined,'刪除交易取消')}finally{db.close()}}
