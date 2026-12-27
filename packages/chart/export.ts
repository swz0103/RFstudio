/** Binary export helpers. No DOM dependencies. */
const utf8=new TextEncoder();
import {writeZip} from '../format/zip-write';
import {crc32} from '../format/crc32';
export {crc32} from '../format/crc32';
/** More than a sheet of A0 at 600 dpi holds; hardly any program opens a larger one. */
const MOST=700_000_000;
/** The pixels of a picture of this size on paper. The resolution is always the one asked for: what is too large is refused, not made coarser. */
export function pictureSize(widthMm:number,heightMm:number,dpi:number):{width:number;height:number}{
 if(![widthMm,heightMm].every(v=>Number.isFinite(v)&&v>0)||!Number.isInteger(dpi)||dpi<72||dpi>1200)throw Error('圖的大小或解析度無效');const width=Math.max(1,Math.round(widthMm/25.4*dpi)),height=Math.max(1,Math.round(heightMm/25.4*dpi));
 if(width*height>MOST)throw Error(`${Math.round(widthMm)} × ${Math.round(heightMm)} mm 用 ${dpi} dpi 會有 ${(width*height/1e8).toFixed(1)} 億像素，超過 7 億的上限；請選低一點的解析度，或輸出 SVG、PDF`);return {width,height};
}
function join(parts:Uint8Array[]){const n=parts.reduce((s,p)=>s+p.length,0);if(n>128*1024*1024)throw Error('匯出檔案超過 128 MiB');const out=new Uint8Array(n);let at=0;for(const p of parts){out.set(p,at);at+=p.length}return out}
function chunk(name:string,data:Uint8Array){const n=new Uint8Array(12+data.length),v=new DataView(n.buffer);v.setUint32(0,data.length);n.set(utf8.encode(name),4);n.set(data,8);v.setUint32(n.length-4,crc32(n.subarray(4,n.length-4)));return n}
export function setPngDpi(bytes:Uint8Array,dpi:number){if(!Number.isInteger(dpi)||dpi<72||dpi>1200)throw Error('DPI 範圍錯誤');const sig=[137,80,78,71,13,10,26,10];if(!sig.every((b,i)=>bytes[i]===b))throw Error('不是 PNG');const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),parts=[bytes.subarray(0,8)];let off=8,first=true,ended=false;const phys=new Uint8Array(9),pv=new DataView(phys.buffer);pv.setUint32(0,Math.round(dpi/.0254));pv.setUint32(4,Math.round(dpi/.0254));phys[8]=1;while(off+12<=bytes.length){const len=v.getUint32(off),end=off+12+len;if(end>bytes.length)throw Error('PNG 區塊截斷');const type=String.fromCharCode(...bytes.subarray(off+4,off+8));if(v.getUint32(end-4)!==crc32(bytes.subarray(off+4,end-4)))throw Error('PNG CRC 錯誤');if(first&&(type!=='IHDR'||len!==13))throw Error('PNG 缺少 IHDR');if(type!=='pHYs')parts.push(bytes.subarray(off,end));if(first){parts.push(chunk('pHYs',phys));first=false}off=end;if(type==='IEND'){if(len!==0||off!==bytes.length)throw Error('PNG 結尾錯誤');ended=true;break}}if(!ended)throw Error('PNG 缺少 IEND');return join(parts)}
/** ZIP store mode, UTF-8 filenames, deterministic timestamps. */
export function zipFiles(files:{name:string;bytes:Uint8Array}[]){if(!files.length||files.length>100)throw Error('批次匯出限 1–100 張');if(files.some(f=>/[\\/]/.test(f.name)))throw Error('ZIP 檔名無效');return writeZip(files)}
