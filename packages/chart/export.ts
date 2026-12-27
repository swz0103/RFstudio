/** Binary export helpers. No DOM dependencies. */
const utf8=new TextEncoder();
import {writeZip} from '../format/zip-write';
import {crc32} from '../format/crc32';
export {crc32} from '../format/crc32';
/** The largest picture every desktop browser can still make. */
export const MOST={side:16_384,pixels:100_000_000} as const;
/** The finest resolution, up to the one asked for, at which a picture of this size on paper can be made. `share` asks for less than that. */
export function fitDpi(widthMm:number,heightMm:number,dpi:number,share=1):number{
 const w=widthMm/25.4,h=heightMm/25.4,most=Math.min(dpi,(MOST.side-1)/Math.max(w,h),Math.sqrt(MOST.pixels*.999/(w*h)))*Math.sqrt(share);return Math.max(1,most>=dpi?dpi:Math.floor(most));
}
export function exportSize(w:number,h:number,width:number,dpi:number){if(![w,h,width,dpi].every(Number.isFinite)||w<=0||h<=0||!Number.isInteger(width)||width<64||width>MOST.side||!Number.isInteger(dpi)||dpi<72||dpi>1200)throw Error('寬度需為 64–16384 px，DPI 需為 72–1200');const height=Math.round(width*h/w);if(height<1||height>MOST.side||width*height>MOST.pixels)throw Error('圖片尺寸超出 1 億像素上限');return {width,height,dpi}}
function join(parts:Uint8Array[]){const n=parts.reduce((s,p)=>s+p.length,0);if(n>128*1024*1024)throw Error('匯出檔案超過 128 MiB');const out=new Uint8Array(n);let at=0;for(const p of parts){out.set(p,at);at+=p.length}return out}
function chunk(name:string,data:Uint8Array){const n=new Uint8Array(12+data.length),v=new DataView(n.buffer);v.setUint32(0,data.length);n.set(utf8.encode(name),4);n.set(data,8);v.setUint32(n.length-4,crc32(n.subarray(4,n.length-4)));return n}
export function setPngDpi(bytes:Uint8Array,dpi:number){if(!Number.isInteger(dpi)||dpi<72||dpi>1200)throw Error('DPI 範圍錯誤');const sig=[137,80,78,71,13,10,26,10];if(!sig.every((b,i)=>bytes[i]===b))throw Error('不是 PNG');const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),parts=[bytes.subarray(0,8)];let off=8,first=true,ended=false;const phys=new Uint8Array(9),pv=new DataView(phys.buffer);pv.setUint32(0,Math.round(dpi/.0254));pv.setUint32(4,Math.round(dpi/.0254));phys[8]=1;while(off+12<=bytes.length){const len=v.getUint32(off),end=off+12+len;if(end>bytes.length)throw Error('PNG 區塊截斷');const type=String.fromCharCode(...bytes.subarray(off+4,off+8));if(v.getUint32(end-4)!==crc32(bytes.subarray(off+4,end-4)))throw Error('PNG CRC 錯誤');if(first&&(type!=='IHDR'||len!==13))throw Error('PNG 缺少 IHDR');if(type!=='pHYs')parts.push(bytes.subarray(off,end));if(first){parts.push(chunk('pHYs',phys));first=false}off=end;if(type==='IEND'){if(len!==0||off!==bytes.length)throw Error('PNG 結尾錯誤');ended=true;break}}if(!ended)throw Error('PNG 缺少 IEND');return join(parts)}
/** ZIP store mode, UTF-8 filenames, deterministic timestamps. */
export function zipFiles(files:{name:string;bytes:Uint8Array}[]){if(!files.length||files.length>100)throw Error('批次匯出限 1–100 張');if(files.some(f=>/[\\/]/.test(f.name)))throw Error('ZIP 檔名無效');return writeZip(files)}
