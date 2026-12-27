import {backdropOf,type DrawingPage,sheetsOf} from '../../../packages/rf-visio/book';
import {paperOf} from '../../../packages/rf-visio/page-setup';
import {writeVsdx} from '../../../packages/rf-visio/vsdx-write';
import {drawingBox,exportSvg} from '../../../packages/rf-visio/svg';
import {copySelection,type Drawing} from '../../../packages/rf-visio/drawing';
import {zipFiles} from '../../../packages/chart/export';
import {emfOf,officeFonts} from '../browser/emf';
import {download,picture,telling} from '../browser/export';
import {el} from '../dom';
import {MIME,written} from '../output';
import type {BenchHost} from '../host';
export interface Sheet{format:'png'|'svg'|'emf'|'pdf'|'vsdx';/** Millimetres; 0 keeps the size of the drawing. */widthMm:number;dpi:number;clear:boolean;all:boolean}
/** Kinds of files a diagram can become. */
export const DIAGRAM_FILES=[['png','PNG'],['svg','SVG'],['emf','EMF'],['pdf','PDF'],['vsdx','Visio']] as const;
const MEMORY='rf-diagram-page',MARGIN=16,MM=25.4/96;
const clean=(s:string)=>s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,80)||'方塊圖';
async function asPng(data:string):Promise<string>{const i=new Image();i.src=data;await i.decode();const c=el('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const g=c.getContext('2d');if(!g)throw Error('無法建立圖片');g.drawImage(i,0,0);return c.toDataURL('image/png')}
/** Writes the drawing itself, without grid or handles, with the choices of the side panel. */
export class DiagramOutput{
 /** The pages exactly as they will be written, for the window that shows them first. */
 sheets(){return this.list.map(p=>{const s=this.size(p);if(!s)throw Error('這一頁還是空的');return {name:p.name,svg:this.sheet.format==='emf'?officeFonts(this.svg(p)):this.svg(p),widthMm:s.widthMm,heightMm:s.heightMm}})}
 /** Write the whole page although something is chosen; holds until the choice changes. */private whole='';
 sheet:Sheet={format:'png',widthMm:0,dpi:300,clear:false,all:false};
 constructor(private readonly host:BenchHost,private readonly pages:()=>{all:readonly DrawingPage[];now:DrawingPage;/** Shapes chosen on this page. */chosen:readonly string[]}){
  try{const v=JSON.parse(localStorage.getItem(MEMORY)??'null') as Partial<Sheet>|null;if(v)this.sheet={format:v.format==='svg'||v.format==='emf'||v.format==='pdf'||v.format==='vsdx'?v.format:'png',widthMm:typeof v.widthMm==='number'&&v.widthMm>=10&&v.widthMm<=2000?v.widthMm:0,dpi:[150,300,600].includes(Number(v.dpi))?Number(v.dpi):300,clear:v.clear===true,all:v.all===true}}catch{/* defaults */}
 }
 set(change:Partial<Sheet>){this.sheet={...this.sheet,...change};try{localStorage.setItem(MEMORY,JSON.stringify(this.sheet))}catch{/* holds until the page closes */}}
 /** What is written: the chosen shapes, as in Visio, or this page, or all pages. */
 get scope():'chosen'|'now'|'all'{const {chosen}=this.pages();return this.sheet.format==='vsdx'?this.sheet.all?'all':'now':chosen.length&&this.whole!==chosen.join()?'chosen':this.sheet.all?'all':'now'}
 /** How many shapes are chosen on this page. */get chosen(){return this.pages().chosen.length}
 setScope(v:'chosen'|'now'|'all'){this.whole=v==='chosen'?'':this.pages().chosen.join();if(v!=='chosen')this.set({all:v==='all'})}
 /** The pages to be written; of a choice only its shapes, without the page behind them. */
 get list():DrawingPage[]{const {all,now,chosen}=this.pages(),v=this.scope;if(v==='chosen'){const {background:_,...p}=now;return [{...p,drawing:{...copySelection(now.drawing,chosen),page:now.drawing.page} as Drawing}]}return v==='all'?sheetsOf(all).filter(p=>p.drawing.shapes.length||p.background):[now]}
 private behind(p:DrawingPage){return backdropOf(this.pages().all,p)}
 /** A page with a background is written as the whole sheet, and wider where something stands outside it. */
 private paper(p:DrawingPage,behind:Drawing){const boxes=[{x:0,y:0,...paperOf(behind.page)},drawingBox(behind),drawingBox(p.drawing)].filter(b=>!!b),x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));return {x,y,width:Math.max(...boxes.map(b=>b.x+b.width))-x,height:Math.max(...boxes.map(b=>b.y+b.height))-y}}
 size(p:DrawingPage){const behind=this.behind(p),b=behind?this.paper(p,behind):drawingBox(p.drawing,MARGIN);if(!b)return undefined;const w=this.sheet.widthMm||Math.round(b.width*MM);return {box:b,widthMm:w,heightMm:+(w*b.height/b.width).toFixed(2)}}
 svg(p:DrawingPage):string{
  const s=this.size(p);if(!s)throw Error('這一頁還是空的');const face=document.getElementById('interFace')?.textContent;
  const svg=exportSvg(p.drawing,s.box,this.sheet.clear?undefined:p.drawing.page?.color??'#ffffff',s.widthMm,this.behind(p));return face?svg.replace(/<svg [^>]*>/,open=>`${open}<style>${face}</style>`):svg;
 }
 private png(p:DrawingPage){const svg=this.svg(p),s=this.size(p)!;return picture(svg,s.widthMm,s.heightMm,this.sheet.dpi)}
 private run(work:()=>Promise<string>|string){return telling(t=>this.host.report(t),work)}
 write(){return this.run(async()=>{
  if(this.sheet.format==='vsdx')return this.visio();
  const list=this.list,f=this.sheet.format,part=this.scope==='chosen';if(!list.length||!this.size(list[0]))throw Error('這一頁還是空的');
  if(f==='pdf')return this.print(list);const bytes=async(p:DrawingPage)=>{if(f==='emf'){const s=this.size(p)!;return emfOf(this.svg(p),s.widthMm,s.heightMm)}if(f!=='png')return new TextEncoder().encode(this.svg(p));return new Uint8Array(await (await this.png(p)).arrayBuffer())};
  if(list.length===1){const name=`${clean(list[0].name)}.${f}`;download(new Blob([await bytes(list[0]) as BlobPart],{type:MIME[f]}),name);return part?written(name).replace('已輸出 ','已輸出選取的圖案 '):written(name)}
  const files=[];for(const [i,p] of list.entries())files.push({name:`${String(i+1).padStart(2,'0')} ${clean(p.name)}.${f}`,bytes:await bytes(p)});download(new Blob([zipFiles(files) as BlobPart],{type:'application/zip'}),'方塊圖.zip');return `已輸出 ${files.length} 頁`;
 })}
 copy(p=this.list[0]){return this.run(async()=>{const blob=this.png(p);try{await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);return '已複製圖片'}catch{if(!this.size(p))throw Error('這一頁還是空的');return '瀏覽器不允許複製圖片；請改用輸出'}})}
 /** Shapes, text and glued connectors for Visio. It does not know WebP, so such pictures become PNG first. */
 private async visio():Promise<string>{
  const {all,now}=this.pages(),pages=[];if(!sheetsOf(all).some(p=>p.drawing.shapes.length||p.background))throw Error('還沒有圖可以輸出');
  for(const p of all){const shapes=[];for(const s of p.drawing.shapes)shapes.push(s.image?.startsWith('data:image/webp')?{...s,image:await asPng(s.image)}:s);pages.push({...p,drawing:{...p.drawing,shapes}})}
  const only=this.sheet.all||all.length<2?undefined:now.id,r=writeVsdx(pages,only),name=clean(only===undefined&&sheetsOf(all).length>1?'方塊圖':now.name)+'.vsdx';download(new Blob([r.bytes as BlobPart],{type:'application/vnd.ms-visio.drawing'}),name);return `已輸出 ${name}`+(r.notes.length?`；${r.notes.join('，')}`:'');
 }
 /** The browser writes the PDF: every page exactly as large as its drawing, with real text and lines. */
 private print(list:readonly DrawingPage[]):string{
  const sheet=el('div','b-print'),rule=el('style');rule.textContent=list.map((p,i)=>{const s=this.size(p)!;return `@page d${i}{size:${s.widthMm}mm ${s.heightMm}mm;margin:0}.b-print>.d${i}{page:d${i};width:${s.widthMm}mm;height:calc(${s.heightMm}mm - .4mm);overflow:hidden;break-after:page}.b-print>.d${i} svg{display:block;width:${s.widthMm}mm;height:${s.heightMm}mm}`}).join('')+'.b-print>div:last-child{break-after:auto}';
  const name=document.title;sheet.append(rule,...list.map((p,i)=>{const d=el('div','d'+i);d.innerHTML=this.svg(p);return d}));document.body.append(sheet);document.title=list.length===1?clean(list[0].name):'方塊圖';
  addEventListener('afterprint',()=>{sheet.remove();document.title=name},{once:true});window.print();return '在列印視窗選「另存為 PDF」，紙張就是圖的大小';
 }
}
