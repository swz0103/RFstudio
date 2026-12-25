import {crc32} from './crc32';
const LIMIT=40_000_000;
async function inflate(bytes:Uint8Array,expected:number):Promise<Uint8Array>{
 const reader=new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),chunks:Uint8Array[]=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>expected||total>LIMIT)throw Error('ZIP 解壓大小不符');chunks.push(value)}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 const out=new Uint8Array(total);let at=0;for(const c of chunks){out.set(c,at);at+=c.length}return out;
}
/** The wanted entries of a ZIP container such as XLSX or VSDX. Sizes and checksums are verified before anything is used. */
export async function readZip(buf:ArrayBuffer,wanted:(name:string)=>boolean):Promise<Map<string,Uint8Array>>{
 const a=new Uint8Array(buf),v=new DataView(buf),dec=new TextDecoder('utf-8',{fatal:true}),out=new Map<string,Uint8Array>();
 let end=-1;for(let i=a.length-22;i>=Math.max(0,a.length-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===a.length){end=i;break}
 if(end<0||v.getUint16(end+4,true)!==0||v.getUint16(end+6,true)!==0)throw Error('檔案損壞，或不是這種格式（ZIP 結構不對）');
 let p=v.getUint32(end+16,true),total=0;const n=v.getUint16(end+10,true);if(n>4096)throw Error('ZIP 項目過多');
 for(let i=0;i<n;i++){
  if(p+46>end||v.getUint32(p,true)!==0x02014b50)throw Error('ZIP 目錄錯誤');
  const flag=v.getUint16(p+8,true),method=v.getUint16(p+10,true),crc=v.getUint32(p+16,true),sz=v.getUint32(p+20,true),raw=v.getUint32(p+24,true),nl=v.getUint16(p+28,true),el=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),off=v.getUint32(p+42,true);
  if(p+46+nl+el+cl>end)throw Error('ZIP 目錄長度錯誤');const name=dec.decode(a.subarray(p+46,p+46+nl));p+=46+nl+el+cl;if(!wanted(name))continue;
  if(flag&1||raw>LIMIT||(total+=raw)>LIMIT||out.has(name)||off+30>end||v.getUint32(off,true)!==0x04034b50)throw Error('不支援或過大的 ZIP 項目');
  const start=off+30+v.getUint16(off+26,true)+v.getUint16(off+28,true);if(start+sz>end)throw Error('ZIP 資料越界');
  let part:Uint8Array=a.slice(start,start+sz);if(method===8)part=await inflate(part,raw);else if(method!==0)throw Error('不支援的 ZIP 壓縮');
  if(part.length!==raw)throw Error('ZIP 長度不符');if(crc32(part)!==crc)throw Error('ZIP CRC 完整性錯誤');out.set(name,part);
 }
 return out;
}
