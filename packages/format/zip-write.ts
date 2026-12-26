import {crc32} from './crc32';
const utf8=new TextEncoder(),LIMIT=120*1024*1024;
/** A ZIP archive in store mode: UTF-8 names, fixed times, folders written with "/". */
export function writeZip(files:readonly {readonly name:string;readonly bytes:Uint8Array}[]):Uint8Array{
 const names=new Set<string>(),parts:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0,size=0;if(!files.length||files.length>2000)throw Error('檔案太多');
 for(const f of files){
  if(!f.name||/[\\\x00-\x1f]/.test(f.name)||f.name.split('/').some(p=>!p||p==='.'||p==='..')||names.has(f.name))throw Error('ZIP 檔名無效');names.add(f.name);
  const name=utf8.encode(f.name),n=f.bytes.length;if(name.length>255||offset+n>LIMIT)throw Error('檔案太大');
  const crc=crc32(f.bytes),l=new Uint8Array(30+name.length),a=new DataView(l.buffer),c=new Uint8Array(46+name.length),b=new DataView(c.buffer);
  a.setUint32(0,0x04034b50,true);b.setUint32(0,0x02014b50,true);b.setUint16(4,20,true);
  for(const [v,at] of [[a,4],[b,6]] as const){v.setUint16(at,20,true);v.setUint16(at+2,0x800,true);v.setUint16(at+8,33,true);v.setUint32(at+10,crc,true);v.setUint32(at+14,n,true);v.setUint32(at+18,n,true);v.setUint16(at+22,name.length,true)}
  b.setUint32(42,offset,true);l.set(name,30);c.set(name,46);parts.push(l,f.bytes);central.push(c);offset+=l.length+n;size+=c.length;
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.length,true);v.setUint16(10,files.length,true);v.setUint32(12,size,true);v.setUint32(16,offset,true);
 const all=[...parts,...central,end],out=new Uint8Array(all.reduce((t,p)=>t+p.length,0));let at=0;for(const p of all){out.set(p,at);at+=p.length}return out;
}
