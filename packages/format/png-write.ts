import {crc32} from './crc32';
/** A band of the picture, full width, four bytes a pixel. */
export interface Band{readonly rows:number;readonly rgba:Uint8Array|Uint8ClampedArray}
const words=new TextEncoder();
function chunk(name:string,...data:Uint8Array[]):Uint8Array{
 const size=data.reduce((n,d)=>n+d.length,0),out=new Uint8Array(size+12),v=new DataView(out.buffer);v.setUint32(0,size);out.set(words.encode(name),4);let at=8;for(const d of data){out.set(d,at);at+=d.length}v.setUint32(at,crc32(out.subarray(4,at)));return out;
}
/** A PNG written band by band, so that no more than one band has to be held as a picture. Every row is stored as its
 * difference from the row above, which makes drawings with plain areas small. */
export async function writePng(width:number,height:number,dpi:number,bands:AsyncIterable<Band>):Promise<Uint8Array<ArrayBuffer>[]>{
 if(![width,height,dpi].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('圖片尺寸無效');
 const head=new Uint8Array(13),h=new DataView(head.buffer),dots=new Uint8Array(9),d=new DataView(dots.buffer),line=width*4;h.setUint32(0,width);h.setUint32(4,height);head.set([8,6,0,0,0],8);d.setUint32(0,Math.round(dpi/.0254));d.setUint32(4,Math.round(dpi/.0254));dots[8]=1;
 const out=[Uint8Array.of(137,80,78,71,13,10,26,10),chunk('IHDR',head),chunk('pHYs',dots)],pack=new CompressionStream('deflate'),pen=pack.writable.getWriter();
 const read=(async()=>{const r=pack.readable.getReader();let held:Uint8Array[]=[],size=0;for(;;){const {done,value}=await r.read();if(value){held.push(value);size+=value.length}if(size>=1<<20||done&&size){out.push(chunk('IDAT',...held));held=[];size=0}if(done)return}})();
 const write=(async()=>{
  let above=new Uint32Array(width),done=0;
  for await(const b of bands){
   if(b.rgba.length!==b.rows*line)throw Error('圖片資料長度不符');const raw=new Uint8Array(b.rows*(line+1)),dots=b.rgba.byteOffset%4?new Uint32Array(b.rgba.slice().buffer):new Uint32Array(b.rgba.buffer,b.rgba.byteOffset,b.rows*width),over=new Uint8Array(above.buffer,above.byteOffset,line);
   for(let y=0;y<b.rows;y++){const from=y*line,to=y*(line+1);raw[to]=2;
    // Most of a drawing is the same as the row above, which leaves zeros.
    for(let x=0,k=y*width;x<width;x++,k++)if(dots[k]!==(y?dots[k-width]:above[x]))for(let c=x*4;c<x*4+4;c++)raw[to+1+c]=b.rgba[from+c]-(y?b.rgba[from+c-line]:over[c])}
   above=dots.slice((b.rows-1)*width);done+=b.rows;await pen.write(raw);
  }
  if(done!==height)throw Error('圖片資料長度不符');await pen.close();
 })().catch(async e=>{await pen.abort(e).catch(()=>{});throw e});
 await Promise.all([write,read]);out.push(chunk('IEND'));return out as Uint8Array<ArrayBuffer>[];
}
