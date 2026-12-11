import {Source,sha256,sourceByteLength,copySourceBytes} from '../model/source';
import {checkSourceSizes,validateSourceInfo} from '../model/source-policy';
export {Source,sha256} from '../model/source';
export type SourceInfo=Pick<Source,'id'|'name'>;
async function open(){return new Promise<IDBDatabase>((ok,fail)=>{let blocked=false;const r=indexedDB.open('rf-studio-r2',2);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('rawSources'))r.result.createObjectStore('rawSources',{keyPath:'id'})};r.onsuccess=()=>{if(blocked)r.result.close();else ok(r.result)};r.onerror=()=>fail(r.error);r.onblocked=()=>{blocked=true;fail(Error('資料庫升級被其他視窗阻擋'))}})}
export async function storeSource(s:Source):Promise<void>{return storeSources([s])}
export async function storeSources(sources:readonly Source[]):Promise<void>{
 checkSourceSizes(sources.map(sourceByteLength));for(const s of sources)validateSourceInfo(s);
 const snapshots=sources.map(s=>({id:s.id,name:s.name,bytes:copySourceBytes(s)}));
 for(const s of snapshots)if(await sha256(s.bytes)!==s.id)throw Error('來源雜湊不符');
 if(!snapshots.length)return;
 const db=await open();try{await new Promise<void>((ok,fail)=>{const tx=db.transaction('rawSources','readwrite');const st=tx.objectStore('rawSources');tx.oncomplete=()=>ok();tx.onabort=()=>fail(tx.error??Error('儲存交易取消'));tx.onerror=()=>fail(tx.error);for(const s of snapshots){const req=st.get(s.id);req.onsuccess=()=>{if(!req.result)st.add(s);else if((req.result as Source).name.split('.').at(-1)?.toLowerCase()!==s.name.split('.').at(-1)?.toLowerCase())tx.abort()}}})}finally{db.close()}}
/** Iterate records individually: do not accumulate all raw buffers for a listing. */
export async function listSources():Promise<SourceInfo[]>{const db=await open();try{return await new Promise((ok,fail)=>{const out:SourceInfo[]=[];const tx=db.transaction('rawSources');const r=tx.objectStore('rawSources').openCursor();tx.oncomplete=()=>ok(out);tx.onabort=()=>fail(tx.error??Error('讀取交易取消'));r.onerror=()=>fail(r.error);r.onsuccess=()=>{const cursor=r.result;if(!cursor)return;try{const s=cursor.value;validateSourceInfo(s);out.push({id:s.id,name:s.name});cursor.continue();}catch(e){fail(e);tx.abort();}}})}finally{db.close()}}
export async function readSource(id:string):Promise<Source|undefined>{if(!/^[0-9a-f]{64}$/.test(id))throw Error('來源識別錯誤');const db=await open();try{const s=await new Promise<Source|undefined>((ok,fail)=>{const tx=db.transaction('rawSources');const r=tx.objectStore('rawSources').get(id);tx.oncomplete=()=>ok(r.result);tx.onabort=()=>fail(tx.error??Error('讀取交易取消'));r.onerror=()=>fail(r.error)});if(!s)return undefined;validateSourceInfo(s);if(!(s.bytes instanceof ArrayBuffer))throw Error('來源資料格式錯誤');checkSourceSizes([s.bytes.byteLength]);if(s.id!==id||await sha256(s.bytes)!==id)throw Error('來源完整性錯誤');return s;}finally{db.close()}}
