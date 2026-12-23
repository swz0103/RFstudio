import {type Source,ownSource,sourceByteLength,verifiedSourceBlob,sha256} from '../model/source';

/** RFSJOB01: 76-byte header, hashed UTF-8 manifest and exact original
 * uncompressed SnP blobs. No filesystem paths beyond original basenames. */
const MAX_BYTES=256*1024*1024,MAX_FILE=32*1024*1024,MAX_META=256*1024,MAX_SOURCES=100;
export async function packLocalJob(job:unknown,available:readonly Source[]):Promise<Blob>{
 const encoded=new TextEncoder(),jobText=JSON.stringify(job);
 if(!jobText||encoded.encode(jobText).length>128*1024)throw Error('Local job manifest too large');
 // Snapshot settings before asynchronous hashing.
 const snapshot:unknown=JSON.parse(jobText),selected=new Map<string,Source>(),byName=new Map<string,string>();
 function visit(v:unknown,depth=0){
  if(depth>32)throw Error('Local job nesting exceeds limit');
  if(Array.isArray(v)){for(const x of v)visit(x,depth+1);return;}
  if(!v||typeof v!=='object')return;
  const o=v as Record<string,unknown>;
  if('path' in o&&'sha256' in o){
   const {path,sha256:id}=o;
   if(Object.keys(o).length!==2||typeof path!=='string'||path.length>240||path!==path.trim()||/[<>:"/\\|?*\x00-\x1f]/.test(path)||/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])\./i.test(path)||! /\.s[124]p$/i.test(path)||typeof id!=='string'||! /^[a-f0-9]{64}$/.test(id))throw Error('Invalid original source descriptor');
   const source=available.find(s=>s.id===id&&s.name===path);if(!source)throw Error('Missing original source '+path);
   const name=path.toLowerCase(),prior=byName.get(name);if(prior&&prior!==path+'\n'+id)throw Error('Conflicting source filenames');
   byName.set(name,path+'\n'+id);selected.set(name,ownSource(source));return;
  }
  for(const x of Object.values(o))visit(x,depth+1);
 }
 visit(snapshot);
 const sources=[...selected.values()];
 if(!sources.length||sources.length>MAX_SOURCES)throw Error('Invalid local job source count');
 const sizes=sources.map(sourceByteLength);if(sizes.some(n=>n<=0||n>MAX_FILE)||sizes.reduce((a,b)=>a+b,0)>MAX_BYTES)throw Error('Local job source size budget exceeded');
 const entries=sources.map((s,i)=>({path:s.name,sha256:s.id,length:sizes[i]}));
 const metadata=encoded.encode(JSON.stringify({version:1,job:snapshot,sources:entries}));
 if(metadata.length>MAX_META)throw Error('Local job package metadata too large');
 const parts:Blob[]=[];for(const s of sources)parts.push(await verifiedSourceBlob(s));
 const header=new Uint8Array(76);header.set(encoded.encode('RFSJOB01'));new DataView(header.buffer).setUint32(8,metadata.length,true);header.set(encoded.encode(await sha256(metadata.buffer)),12);
 return new Blob([header,metadata,...parts],{type:'application/octet-stream'});
}
