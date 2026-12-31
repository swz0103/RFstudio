import {packBinary,unpackProject} from '../project/binary';
import {LIMITS} from '../model/source-policy';
import type {WorkspaceSnapshot} from '../model/workspace-state';

const STORE='workspaceSnapshots',CURRENT='current',PREVIOUS='previous';
type Slot=typeof CURRENT|typeof PREVIOUS;
interface StoredWorkspace {id:Slot;schema:1;generation:string;revision:number;archive:ArrayBuffer}
// Earlier versions also kept every imported file in 'rawSources', which nothing ever read; that room is given back.
async function openStorage(){return new Promise<IDBDatabase>((ok,fail)=>{let blocked=false;const r=indexedDB.open('rf-studio-r2',3);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('workspaceSnapshots'))r.result.createObjectStore('workspaceSnapshots',{keyPath:'id'})};r.onsuccess=()=>{if(blocked)r.result.close();else{r.result.onversionchange=()=>r.result.close();if(r.result.objectStoreNames.contains('rawSources'))r.result.transaction('rawSources','readwrite').objectStore('rawSources').clear();ok(r.result)}};r.onerror=()=>fail(r.error);r.onblocked=()=>{blocked=true;fail(Error('資料庫升級被其他視窗阻擋'))}})}
export class WorkspaceConflictError extends Error {
 constructor(){super('本機工作區已由其他視窗或工作階段變更；請先還原本機工作區。');}
}
export class WorkspaceReadbackError extends Error {
 constructor(cause:unknown){super('寫入交易已完成，但讀回驗證失敗；請勿視為已保存，請還原本機工作區或復原上一版。',{cause});}
}
/** Kept as bytes: WebKit sometimes cannot find a stored Blob again. Copies of earlier versions are Blobs. */
async function validateRecord(value:unknown,slot:Slot):Promise<StoredWorkspace>{
 const v=value as Omit<Partial<StoredWorkspace>,'archive'>&{archive?:unknown}|null,kept=v?.archive,size=kept instanceof Blob?kept.size:kept instanceof ArrayBuffer?kept.byteLength:Infinity;
 if(!v||v.id!==slot||v.schema!==1||typeof v.generation!=='string'||!/^[0-9a-f]{32}$/.test(v.generation)||!Number.isSafeInteger(v.revision)||v.revision!<0||size>76+LIMITS.metadataBytes+LIMITS.totalBytes)throw Error('本機工作區紀錄格式錯誤');
 return {...v,archive:kept instanceof Blob?await kept.arrayBuffer():kept} as StoredWorkspace;
}
function generation(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');}
async function readSlots():Promise<{current:unknown;previous:unknown}>{
 const db=await openStorage();
 try{return await new Promise((ok,fail)=>{
  const tx=db.transaction(STORE,'readonly'),st=tx.objectStore(STORE),current=st.get(CURRENT),previous=st.get(PREVIOUS);
  tx.oncomplete=()=>ok({current:current.result,previous:previous.result});
  tx.onabort=()=>fail(tx.error??Error('工作區讀取交易取消'));
  tx.onerror=()=>fail(tx.error??Error('工作區讀取失敗'));
 });}finally{db.close();}
}
function currentToken(value:unknown):string|null{
 if(value===undefined)return null;
 // A corrupt archive can be recovered, but unknown/malformed generation is
 // deliberately not an authorization to overwrite an unrecognized record.
 const token=(value as Partial<StoredWorkspace>|null)?.generation;
 if(typeof token!=='string'||!/^[0-9a-f]{32}$/.test(token))throw Error('本機工作區識別損毀；請先匯出目前專案，不可直接覆寫');
 return token;
}
async function decode(value:unknown,slot:Slot){
 const record=await validateRecord(value,slot);
 // Local checkpoints must be binary, not an arbitrary compatible JSON file.
 const magic=new Uint8Array(record.archive.slice(0,8));
 if(String.fromCharCode(...magic)!=='RFSBIN01')throw Error('本機工作區封裝格式錯誤');
 const project=await unpackProject(new Blob([record.archive]));
 return {record,project};
}
/** Encode and verify before opening the write transaction. Rotate only a verified
 * current checkpoint into previous; both slots change in one transaction. */
export async function saveWorkspace(snapshot:WorkspaceSnapshot,expectedGeneration:string|null):Promise<{generation:string;revision:number}>{
 if(!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0)throw Error('工作區修訂號錯誤');
 const revision=snapshot.revision;
 const observed=await readSlots();
 if(currentToken(observed.current)!==expectedGeneration)throw new WorkspaceConflictError();
 let previous:StoredWorkspace|undefined;
 if(observed.current!==undefined){
  try{previous={...(await decode(observed.current,CURRENT)).record,id:PREVIOUS};}
  catch{ /* Preserve the prior backup instead of rotating a damaged current. */ }
 }
 const archive=await (await packBinary([...snapshot.sources],snapshot.plots,snapshot.view,snapshot.plotView,snapshot.overviewColumns,snapshot.diagram,snapshot.calibration,snapshot.tools,snapshot.program)).arrayBuffer();
 const next:StoredWorkspace={id:CURRENT,schema:1,generation:generation(),revision,archive};
 await decode(next,CURRENT);
 const db=await openStorage();
 try{await new Promise<void>((ok,fail)=>{
  const tx=db.transaction(STORE,'readwrite',{durability:'strict'}),st=tx.objectStore(STORE);
  let cause:unknown;
  tx.oncomplete=()=>ok();
  tx.onabort=()=>fail(cause??tx.error??Error('工作區儲存交易取消'));
  tx.onerror=()=>{ /* onabort reports the transaction failure */ };
  const req=st.get(CURRENT);
  req.onsuccess=()=>{
   try{
    if(currentToken(req.result)!==expectedGeneration)throw new WorkspaceConflictError();
    if(previous)st.put(previous);
    st.put(next);
   }catch(e){cause=e;try{tx.abort()}catch{/* Already aborted. */}}
  };
 });}finally{db.close();}
 try{
  const {current}=await readSlots(),stored=await validateRecord(current,CURRENT);
  if(stored.generation!==next.generation||stored.revision!==revision)throw new WorkspaceConflictError();
  await decode(stored,CURRENT);
 }catch(e){throw new WorkspaceReadbackError(e);}
 return {generation:next.generation,revision};
}
/** Whether a saved workspace exists, without creating or upgrading the database just to look. */
export async function hasWorkspace():Promise<boolean>{
 // Pages without an address have no storage; asking there makes Chromium report a stray page error.
 if(location.protocol==='about:')return false;
 const known=await indexedDB.databases();
 if(!known.some(d=>d.name==='rf-studio-r2'&&(d.version??0)>=3))return false;
 return (await readSlots()).current!==undefined;
}
export async function readWorkspace(){
 const {current}=await readSlots();if(current===undefined)return undefined;
 const {record,project}=await decode(current,CURRENT);
 return {generation:record.generation,revision:record.revision,project};
}
/** Explicit recovery, never an implicit fallback: keep the current CAS token so
 * the next save can repair a damaged current without overwriting a newer writer. */
export async function readPreviousWorkspace(){
 const slots=await readSlots();if(slots.previous===undefined)return undefined;
 const expectedGeneration=currentToken(slots.current);
 const {record,project}=await decode(slots.previous,PREVIOUS);
 return {expectedGeneration,revision:record.revision,project};
}
