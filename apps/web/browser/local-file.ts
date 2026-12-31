// Local project files through the File System Access API (Chromium: Chrome, Edge).
// Other browsers fall back to <input type=file> and downloads; callers check `supported`.
export type ProjectHandle = FileSystemFileHandle;
type PickerWindow = Window & {
 showOpenFilePicker?:(o?:unknown)=>Promise<FileSystemFileHandle[]>;
 showSaveFilePicker?:(o?:unknown)=>Promise<FileSystemFileHandle>;
};
type PermissionHandle = FileSystemFileHandle & {
 queryPermission?:(d:{mode:'read'|'readwrite'})=>Promise<PermissionState>;
 requestPermission?:(d:{mode:'read'|'readwrite'})=>Promise<PermissionState>;
};
const types=[{description:'RF Studio 專案',accept:{'application/octet-stream':['.rfproject']}}];
const w=()=>window as PickerWindow;
export function supported(){return typeof w().showSaveFilePicker==='function'&&typeof w().showOpenFilePicker==='function'}
const cancelled=(e:unknown)=>e instanceof DOMException&&e.name==='AbortError';
/** undefined when the user cancels the dialog. */
export async function pickOpen():Promise<ProjectHandle|undefined>{try{const [h]=await w().showOpenFilePicker!({types,multiple:false});return h}catch(e){if(cancelled(e))return undefined;throw e}}
export async function pickSave(suggestedName:string):Promise<ProjectHandle|undefined>{try{return await w().showSaveFilePicker!({types,suggestedName})}catch(e){if(cancelled(e))return undefined;throw e}}
/** Must run inside a user gesture when permission has to be requested again (e.g. after a browser restart). */
export async function ensurePermission(h:ProjectHandle,mode:'read'|'readwrite'):Promise<boolean>{
 const p=h as PermissionHandle;
 if(!p.queryPermission)return true;
 if(await p.queryPermission({mode})==='granted')return true;
 return !!p.requestPermission&&await p.requestPermission({mode})==='granted';
}
export class ProjectWriteError extends Error {
 constructor(readonly stage:'before-close'|'close'|'readback', cause:unknown){
  super(cause instanceof Error?cause.message:String(cause),{cause});
 }
}
/** Both read piece by piece, so that a large project does not have to be in memory twice. */
async function same(a:Blob,b:Blob):Promise<boolean>{
 const step=8*1024*1024;if(a.size!==b.size)return false;
 for(let at=0;at<a.size;at+=step){
  const [x,y]=(await Promise.all([a,b].map(q=>q.slice(at,at+step).arrayBuffer()))).map(q=>new Uint8Array(q));if(x.length!==y.length)return false;
  for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;
 }
 return true;
}
/** Report success only after close() and after every byte was read back. Never promise rollback after closing. */
export async function writeProject(h:ProjectHandle,data:Blob):Promise<void>{
 let out:FileSystemWritableFileStream;
 try{out=await h.createWritable()}catch(e){throw new ProjectWriteError('before-close',e)}
 try{await out.write(data)}catch(e){
  await out.abort().catch(()=>undefined);
  throw new ProjectWriteError('before-close',e);
 }
 try{await out.close()}catch(e){
  await out.abort().catch(()=>undefined);
  throw new ProjectWriteError('close',e);
 }
 try{
  const written=await h.getFile();
  if(!await same(written,data))throw Error(written.size===data.size?'磁碟上的內容和專案不同':`檔案大小不符（${written.size} ≠ ${data.size}）`);
 }catch(e){throw new ProjectWriteError('readback',e)}
}
