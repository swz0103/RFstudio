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
/** Report success only after close() and a size check. Never promise rollback after closing. */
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
  if(written.size!==data.size)throw Error(`檔案大小不符（${written.size} ≠ ${data.size}）`);
 }catch(e){throw new ProjectWriteError('readback',e)}
}
