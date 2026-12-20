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
/**
 * The browser writes to a temporary swap file and replaces the target only on close(),
 * so a failure mid-write leaves the previous file intact. The result is read back and
 * its size checked before reporting success.
 */
export async function writeProject(h:ProjectHandle,data:Blob):Promise<void>{
 const out=await h.createWritable();
 try{await out.write(data);await out.close()}catch(e){await out.abort().catch(()=>undefined);throw e}
 const written=await h.getFile();
 if(written.size!==data.size)throw Error(`寫入後檔案大小不符（${written.size} ≠ ${data.size}）`);
}
