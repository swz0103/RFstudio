import {Source,sha256,ownSource,sourceByteLength} from '../model/source';
import {checkSourceSizes,LIMITS,validateSourceInfo} from '../model/source-policy';
export interface ImportFile {name:string;size:number;arrayBuffer():Promise<ArrayBuffer>}
/** Stage all inputs before publishing anything. The caller owns the returned sources.
 * Parsing may populate a provisional cache; caller prunes it on failure. */
export async function stageSources(current:readonly Source[],files:readonly ImportFile[],parse:(s:Source)=>Promise<unknown>):Promise<{sources:Source[];active:Source|undefined;added:Source[];selected:Source[]}> {
 if(files.length>LIMITS.sources)throw Error('匯入檔案數量超過限制');
 checkSourceSizes(files.map(f=>f.size));
 checkSourceSizes(current.map(sourceByteLength));
 const sources=current.map(ownSource),added:Source[]=[];const byId=new Map(sources.map(s=>[s.id,s]));let active:Source|undefined;const selected=new Map<string,Source>();
 for(const f of files){
  const raw=await f.arrayBuffer();if(raw.byteLength!==f.size)throw Error('檔案長度不一致');
  const bytes=raw.slice(0),id=await sha256(bytes);const existing=byId.get(id);
  if(existing&&existing.name.split('.').at(-1)?.toLowerCase()!==f.name.split('.').at(-1)?.toLowerCase())throw Error('相同位元組已使用不同副檔名匯入；請使用獨立專案');
  const s=existing??ownSource({id,name:f.name,bytes});validateSourceInfo(s);
  if(!existing){checkSourceSizes([...sources.map(sourceByteLength),bytes.byteLength]);await parse(s);sources.push(s);added.push(s);byId.set(id,s)}else await parse(s);
  active=s;selected.set(s.id,s);
 }
 return {sources,active,added,selected:[...selected.values()]};
}
