import {pictureSize,setPngDpi} from '../../../packages/chart/export';
import {writePng} from '../../../packages/format/png-write';
import {renderPlot,Plot,Curve} from '../../../packages/chart/multi';
import {viewport} from '../../../packages/chart/viewport';
import type {DisplaySize} from '../../../packages/model/plot-geometry';
let latestDownloadUrl:string|undefined;
// Chrome silently drops the eleventh download within a second, so a later one waits its turn. Holds when each was sent.
const sent:number[]=[];
/** Automatic download plus explicit user-activated fallback when a browser
 * blocks repeated programmatic downloads. */
export function download(data:Blob,name:string){
 const now=performance.now(),at=Math.max(now,sent.at(-1)??0,sent.length<10?0:sent[0]+1100),wait=at-now;sent.push(at);if(sent.length>10)sent.shift();
 const url=URL.createObjectURL(data),old=latestDownloadUrl;latestDownloadUrl=url;
 const panel=document.getElementById('downloadFallback'),link=document.getElementById('downloadFallbackLink') as HTMLAnchorElement|null,close=document.getElementById('downloadFallbackClose');
 if(panel&&link&&close){panel.hidden=false;link.href=url;link.download=name;link.textContent=name;
  close.onclick=()=>{panel.hidden=true;link.removeAttribute('href');if(latestDownloadUrl){URL.revokeObjectURL(latestDownloadUrl);latestDownloadUrl=undefined;}};
  // It is of use right after the press only.
  setTimeout(()=>{if(latestDownloadUrl===url)panel.hidden=true},wait+20000);
 }else setTimeout(()=>{if(latestDownloadUrl===url)latestDownloadUrl=undefined;URL.revokeObjectURL(url);},wait+10000);
 if(old)setTimeout(()=>URL.revokeObjectURL(old),wait+10000);
 const send=()=>{const a=document.createElement('a');a.href=url;a.download=name;a.style.display='none';document.body.append(a);try{a.click();}finally{setTimeout(()=>a.remove(),0);}};
 if(wait>0)setTimeout(send,wait);else send();
}
/** Lines have no pixels: a file of lines is as fine as the finest picture. */
const FINEST=1200;
/** `size` redraws the chart for that box instead of the published 900-wide shape; `widthMm` sets the
 * physical width and `dpi` how finely a long curve is drawn. An embedded font travels with the file, so it looks the same on another computer. */
export function svgExport(p:Plot,curves:Curve[],size?:DisplaySize,widthMm?:number,dpi=FINEST){
 const wide=size?.width??(p.kind==='xy'?viewport(p,curves).layout.width:900);let svg=renderPlot(p,curves,false,size??false,widthMm?widthMm/25.4*dpi/wide:1);
 const face=svg.includes('font-family="Inter')?document.getElementById('interFace')?.textContent:undefined;
 if(face)svg=svg.replace(/<svg [^>]*>/,open=>`${open}<style>${face}</style>`);
 return svg.replace(/viewBox="0 0 (\d+) (\d+)"/,(_,w,h)=>`viewBox="0 0 ${w} ${h}" `+(widthMm?`width="${widthMm}mm" height="${+(widthMm*h/w).toFixed(3)}mm"`:`width="${w}" height="${h}"`));
}
/** Says how an output went, and that it is under way when it takes a while. */
export async function telling(say:(text:string)=>void,work:()=>Promise<string>|string){
 const slow=setTimeout(()=>say('圖很大，正在輸出…'),700);try{const said=await work();clearTimeout(slow);say(said)}catch(e){clearTimeout(slow);say('輸出失敗：'+(e instanceof Error?e.message:String(e)))}
}
/** The largest canvas every desktop browser can make; Safari refuses more than 67 million pixels. */
const CANVAS={side:16_384,pixels:60_000_000} as const,TILE=4096;
/** A picture of a drawing at its size on paper, always at the resolution asked for. What does not fit one canvas is drawn in parts and written as one file. */
export async function picture(source:string,widthMm:number,heightMm:number,dpi:number):Promise<Blob>{
 const {width,height}=pictureSize(widthMm,heightMm,dpi),svg=new DOMParser().parseFromString(source,'image/svg+xml').documentElement,box=svg.getAttribute('viewBox')?.split(/\s+/).map(Number);if(!box||box.length!==4||!box.every(Number.isFinite))throw Error('SVG 尺寸無效');
 const canvas=document.createElement('canvas');svg.setAttribute('preserveAspectRatio','none');
 const part=async(x:number,y:number,w:number,h:number,read:boolean)=>{
  svg.setAttribute('viewBox',[box[0]+x/width*box[2],box[1]+y/height*box[3],w/width*box[2],h/height*box[3]].join(' '));svg.setAttribute('width',String(w));svg.setAttribute('height',String(h));
  const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml;charset=utf-8'}));
  try{const image=new Image();image.src=url;await image.decode();canvas.width=w;canvas.height=h;const pen=canvas.getContext('2d',{willReadFrequently:read});if(!pen)throw Error('無法建立圖片');pen.drawImage(image,0,0,w,h);return pen}finally{URL.revokeObjectURL(url)}
 };
 if(Math.max(width,height)<=CANVAS.side&&width*height<=CANVAS.pixels)try{
  await part(0,0,width,height,false);const made=await new Promise<Blob>((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('PNG 轉換失敗')),'image/png'));return new Blob([setPngDpi(new Uint8Array(await made.arrayBuffer()),dpi) as BlobPart],{type:'image/png'});
 }catch{canvas.width=canvas.height=1}
 async function* bands(){
  const high=Math.max(64,Math.min(2048,Math.floor(40_000_000/width)));
  for(let y=0;y<height;y+=high){const rows=Math.min(high,height-y),rgba=new Uint8Array(rows*width*4);
   for(let x=0;x<width;x+=TILE){const w=Math.min(TILE,width-x),tile=(await part(x,y,w,rows,true)).getImageData(0,0,w,rows).data;for(let r=0;r<rows;r++)rgba.set(tile.subarray(r*w*4,(r+1)*w*4),(r*width+x)*4)}
   yield {rows,rgba}}
 }
 return new Blob(await writePng(width,height,dpi,bands()),{type:'image/png'});
}
