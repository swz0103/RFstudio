/** Projects used lately, kept in this browser only. A separate database: nothing here can touch the
 * saved workspace, and losing it loses no saved work. */
export interface RecentProject {id:string;name:string;at:number;picture:string;archive:Blob}
export const RECENT_LIMIT=5,RECENT_BYTES=40*1024*1024;
/** Kept as bytes: WebKit sometimes cannot find a stored Blob again. Lists of earlier versions hold Blobs. */
type Kept=Omit<RecentProject,'archive'>&{archive:ArrayBuffer|Blob};
const valid=(v:unknown):v is Kept=>{const r=v as Partial<Kept>|null;return !!r&&typeof r.id==='string'&&typeof r.name==='string'&&typeof r.at==='number'&&Number.isFinite(r.at)&&typeof r.picture==='string'&&(r.archive instanceof ArrayBuffer||r.archive instanceof Blob)};
/** Newest first; those past the limit are the ones to forget. */
export function rankRecent<T extends {at:number}>(all:readonly T[]):{keep:T[];drop:T[]}{const s=[...all].sort((a,b)=>b.at-a.at);return {keep:s.slice(0,RECENT_LIMIT),drop:s.slice(RECENT_LIMIT)}}
async function run<T>(mode:IDBTransactionMode,work:(st:IDBObjectStore)=>IDBRequest<T>|void):Promise<T|undefined>{
 // Pages without an address have no storage.
 if(location.protocol==='about:')return undefined;
 const db=await new Promise<IDBDatabase>((ok,fail)=>{const r=indexedDB.open('rf-studio-recent',1);r.onupgradeneeded=()=>{r.result.createObjectStore('projects',{keyPath:'id'})};r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);r.onblocked=()=>fail(Error('最近專案清單暫時無法使用'))});
 try{return await new Promise((ok,fail)=>{const tx=db.transaction('projects',mode),req=work(tx.objectStore('projects'));tx.oncomplete=()=>ok(req?req.result:undefined);tx.onabort=()=>fail(tx.error??Error('最近專案清單寫入取消'))})}finally{db.close()}
}
export async function listRecent():Promise<RecentProject[]>{return rankRecent((await run<unknown[]>('readonly',st=>st.getAll())??[]).filter(valid)).keep.map(r=>({...r,archive:new Blob([r.archive])}))}
export async function rememberProject(p:RecentProject):Promise<void>{
 if(p.archive.size>RECENT_BYTES)return;
 const kept:Kept={...p,archive:await p.archive.arrayBuffer()};
 await run('readwrite',st=>{st.put(kept);const all=st.getAll();all.onsuccess=()=>{for(const old of rankRecent((all.result as unknown[]).filter(valid)).drop)st.delete(old.id)}});
}
export async function forgetProject(id:string):Promise<void>{await run('readwrite',st=>{st.delete(id)})}
