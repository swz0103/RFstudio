import {exportSize,fitDpi,setPngDpi} from '../../../packages/chart/export';
import {renderPlot,Plot,Curve} from '../../../packages/chart/multi';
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
 }else setTimeout(()=>{if(latestDownloadUrl===url)latestDownloadUrl=undefined;URL.revokeObjectURL(url);},wait+10000);
 if(old)setTimeout(()=>URL.revokeObjectURL(old),wait+10000);
 const send=()=>{const a=document.createElement('a');a.href=url;a.download=name;a.style.display='none';document.body.append(a);try{a.click();}finally{setTimeout(()=>a.remove(),0);}};
 if(wait>0)setTimeout(send,wait);else send();
}
/** `size` redraws the chart for that box instead of the published 900-wide shape; `widthMm` sets the
 * physical width. An embedded font travels with the file, so it looks the same on another computer. */
export function svgExport(p:Plot,curves:Curve[],size?:DisplaySize,widthMm?:number){
 let svg=renderPlot(p,curves,false,size??false);
 const face=svg.includes('font-family="Inter')?document.getElementById('interFace')?.textContent:undefined;
 if(face)svg=svg.replace(/<svg [^>]*>/,open=>`${open}<style>${face}</style>`);
 return svg.replace(/viewBox="0 0 (\d+) (\d+)"/,(_,w,h)=>`viewBox="0 0 ${w} ${h}" `+(widthMm?`width="${widthMm}mm" height="${+(widthMm*h/w).toFixed(3)}mm"`:`width="${w}" height="${h}"`));
}
/** Rasterize internally generated SVG only, preserving aspect ratio and DPI. */
export async function rasterizeSvg(source:string,width?:number,dpi=96,background:"transparent"|"white"="transparent"){
 if(background!=="transparent"&&background!=="white")throw Error("Invalid PNG background");
 const doc=new DOMParser().parseFromString(source,'image/svg+xml');const svg=doc.documentElement;const bounds=svg.getAttribute('viewBox')?.split(/\s+/).map(Number);if(!bounds||bounds.length!==4||!bounds.every(Number.isFinite))throw Error('SVG 尺寸無效');const size=exportSize(bounds[2],bounds[3],width??Math.round(bounds[2]*2),dpi);svg.setAttribute('width',String(size.width));svg.setAttribute('height',String(size.height));const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml;charset=utf-8'}));try{const image=new Image();image.src=url;await image.decode();const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;const ctx=canvas.getContext('2d');if(!ctx)throw Error('無法建立圖片');if(background==='white'){ctx.fillStyle='#ffffff';ctx.fillRect(0,0,size.width,size.height);}ctx.drawImage(image,0,0,size.width,size.height);const out=await new Promise<Blob>((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('PNG 轉換失敗')),'image/png'));return setPngDpi(new Uint8Array(await out.arrayBuffer()),dpi)}finally{URL.revokeObjectURL(url)}}

/** A picture of a drawing at its size on paper. One too large for the browser is made a little coarser instead of failing; `dpi` says what it became. */
export async function picture(svg:string,widthMm:number,heightMm:number,dpi:number):Promise<{bytes:Uint8Array;dpi:number}>{
 let share=1,fault:unknown;for(let i=0;i<4;i++,share/=2.5){const now=fitDpi(widthMm,heightMm,dpi,share);try{return {bytes:await rasterizeSvg(svg,Math.max(64,Math.round(widthMm/25.4*now)),Math.max(72,now)),dpi:now}}catch(e){fault=e}}throw fault;
}
/** What to add to a message when a picture had to be made coarser. */
export const coarser=(asked:number,got:number)=>got<asked?`；圖太大，解析度改成 ${got} dpi`:'';
