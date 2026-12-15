import type {Source} from '../model/source';
/** A manifest transfers ONLY settings and original basenames/hashes. The
 * user retains all original Touchstone files locally, beside the manifest.
 * No generated/alias names, absolute paths or network services. */
export function localJobSources(sources:readonly Source[]){
 const used=new Map<string,string>();
 return (id:string,ports:1|2|4)=>{
  const s=sources.find(x=>x.id===id);
  if(!s||!/^[a-f0-9]{64}$/.test(s.id))throw Error('Select an original SHA-256 source');
  const path=s.name;
  if(!path||path.length>240||/[<>:"/\\|?*\x00-\x1f]/.test(path)||/^\s|\s$/.test(path)||/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])\./i.test(path)||!path.toLowerCase().endsWith('.s'+ports+'p'))throw Error('Use an original Windows-compatible .s'+ports+'p filename');
  const key=path.toLowerCase(),previous=used.get(key);
  if(previous&&previous!==id)throw Error('Two different original files have the same filename. Rename and reimport.');
  used.set(key,id);return {path,sha256:id};
 };
}
export function localJobEvidence(s:string,label:string){
 const v=s.trim();if(!v||v.length>500||/[\x00-\x1f]/.test(v))throw Error('Please provide '+label);return v;
}
