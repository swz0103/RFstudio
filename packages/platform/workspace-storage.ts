import {packBinary,unpackProject} from '../project/binary';
import {LIMITS} from '../model/source-policy';
import type {WorkspaceSnapshot} from '../model/workspace-state';
import {openStorage} from './storage';

const STORE='workspaceSnapshots',KEY='current';
interface StoredWorkspace {id:typeof KEY;schema:1;generation:string;revision:number;archive:Blob}
export class WorkspaceConflictError extends Error {
 constructor(){super('本機工作區已由其他視窗或工作階段變更；請先還原本機工作區。');}
}
function validateRecord(value:unknown):StoredWorkspace{
 const v=value as Partial<StoredWorkspace>|null;
 if(!v||v.id!==KEY||v.schema!==1||typeof v.generation!=='string'||!/^[0-9a-f]{32}$/.test(v.generation)||!Number.isSafeInteger(v.revision)||v.revision!<0||!(v.archive instanceof Blob)||v.archive.size>76+LIMITS.metadataBytes+LIMITS.totalBytes)throw Error('本機工作區紀錄格式錯誤');
 return v as StoredWorkspace;
}
function generation(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');}
async function readRecord():Promise<StoredWorkspace|undefined>{
 const db=await openStorage();
 try{return await new Promise((ok,fail)=>{
  const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).get(KEY);
  tx.oncomplete=()=>{try{ok(req.result===undefined?undefined:validateRecord(req.result));}catch(e){fail(e)}};
  tx.onabort=()=>fail(tx.error??Error('工作區讀取交易取消'));
  tx.onerror=()=>fail(tx.error??Error('工作區讀取失敗'));
 });}finally{db.close();}
}
/** Encode immutable source bytes + metadata with the existing checked binary codec.
 * A single IDB record is the atomic checkpoint; the separate raw library is not
 * a dependency of restore and is never deleted by a checkpoint replacement. */
export async function saveWorkspace(snapshot:WorkspaceSnapshot,expectedGeneration:string|null):Promise<{generation:string;revision:number}>{
 if(!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0)throw Error('工作區修訂號錯誤');
 const revision=snapshot.revision;
 const archive=await packBinary([...snapshot.sources],snapshot.plots,snapshot.view,snapshot.plotView,snapshot.overviewColumns);
 const next:StoredWorkspace={id:KEY,schema:1,generation:generation(),revision,archive};
 const db=await openStorage();
 try{await new Promise<void>((ok,fail)=>{
  const tx=db.transaction(STORE,'readwrite',{durability:'strict'}),st=tx.objectStore(STORE);
  let cause:unknown;
  tx.oncomplete=()=>ok();
  tx.onabort=()=>fail(cause??tx.error??Error('工作區儲存交易取消'));
  tx.onerror=()=>{ /* onabort reports the transaction failure */ };
  const req=st.get(KEY);
  req.onsuccess=()=>{
   try{
    // CAS check and put must execute within the same readwrite transaction.
    const current=req.result===undefined?null:validateRecord(req.result).generation;
    if(current!==expectedGeneration)throw new WorkspaceConflictError();
    st.put(next);
   }catch(e){cause=e;tx.abort();}
  };
 });}finally{db.close();}
 // A completed transaction is not yet a verified acknowledgement.
 const stored=await readRecord();
 if(!stored||stored.generation!==next.generation||stored.revision!==revision)throw new WorkspaceConflictError();
 await unpackProject(stored.archive);
 return {generation:next.generation,revision};
}
export async function readWorkspace(){
 const stored=await readRecord();if(!stored)return undefined;
 const project=await unpackProject(stored.archive);
 return {generation:stored.generation,revision:stored.revision,project};
}
