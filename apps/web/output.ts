import type {Plot} from '../../packages/chart/multi';
import {figureCells,type FigureLayout} from '../../packages/model/plot';
import {curveCsv} from '../../packages/chart/operations';
import {zipFiles} from '../../packages/chart/export';
import {exportPlotBatch} from '../../packages/app/export-plot-batch';
import {emfOf,officeFonts} from './browser/emf';
import {download,picture,svgExport,telling} from './browser/export';
import {el} from './dom';
import {arrange,defaultPage,pageSize,restorePage,type Page} from './figure';
import type {BenchHost} from './host';

const MEMORY='rf-studio-page';
const clean=(s:string)=>s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,80)||'chart';
/** Kinds of files a chart can become. The choice stands beside every output button. */
export const FIGURE_FILES=[['png','PNG'],['svg','SVG'],['emf','EMF'],['pdf','PDF']] as const;
export const MIME={png:'image/png',svg:'image/svg+xml',emf:'image/emf'} as const;
/** What is said about a written file; a metafile is there for programs that do not know SVG. */
export const written=(name:string)=>'已輸出 '+name+(name.endsWith('.emf')?'；舊版 PowerPoint、Word 也能插入':'');
/** Writes charts exactly as the chart page shows them. There is no second set of choices. */
export class FigureOutput {
 page:Page=defaultPage();
 constructor(private readonly host:BenchHost){try{this.page=restorePage(JSON.parse(localStorage.getItem(MEMORY)??'null'))}catch{/* defaults */}}
 set(change:Partial<Page>){this.page={...this.page,...change};try{localStorage.setItem(MEMORY,JSON.stringify(this.page))}catch{/* holds until the page closes */}}
 svg(p:Plot,copy='',box:Pick<Page,'widthMm'|'heightMm'>=this.page):string{
  const curves=this.host.curves(p),size=p.aspectRatio===undefined?arrange(p,curves,pageSize(p,{...this.page,...box})):undefined,svg=svgExport({...p,id:p.id+copy},curves,size,box.widthMm).replace('<svg ','<svg stroke-linejoin="round" ');
  return this.page.clear?svg.replace(/(<rect width="\d+" height="\d+" fill=")#[0-9a-f]{6}/i,'$1none'):svg;
 }
 /** The box of the legend on paper: its size in millimetres, and what each side would be at the size of its names. */
 legend(p:Plot):{wide:number;high:number;mm:number;usual:readonly [number,number]}|undefined{
  const m=/viewBox="0 0 ([\d.]+)[\s\S]*?data-lw="([\d.]+)" data-lh="([\d.]+)" (?: data-usual="([\d.]+) ([\d.]+)")?/.exec(this.svg(p));if(!m)return undefined;const mm=this.page.widthMm/Number(m[1]);return {wide:Number(m[2])*mm,high:Number(m[3])*mm,mm,usual:[m[4]?Number(m[4]):Number(m[2])-10,m[5]?Number(m[5]):Number(m[3])-10]};
 }
 /** What the window before the output shows: the letters as the file will have them. */
 shown(p:Plot,copy:string){const svg=this.svg(p,copy);return this.page.format==='emf'?officeFonts(svg):svg}
 /** Several charts on one sheet as wide as the page; every panel keeps the page's proportions and text size. */
 combined(plots:readonly Plot[],f:FigureLayout,copy='-set'):string{
  const {widthMm:w,heightMm:h}=this.page,{cells,rows}=figureCells(f),cols=Math.max(...cells.map(c=>c.x+c.w)),gap=f.space??3,pw=(w-gap*(cols-1))/cols,ph=pw*h/w,head=plots.length>1?this.page.pt*25.4/72*1.5:0,H=rows*(ph+head)+gap*(rows-1);if(pw<10)throw Error('圖太小了；請減少欄數或間隔');let face='';
  const body=plots.map((p,i)=>{const c=cells[i],x=c.x*(pw+gap),y=c.y*(ph+head+gap),bw=c.w*pw+(c.w-1)*gap,bh=c.h*(ph+head)+(c.h-1)*gap-head,inner=this.svg(p,copy+i,{widthMm:bw,heightMm:bh}).replace(/<style>[\s\S]*?<\/style>/,m=>{face=m;return ''}).replace(/ width="[\d.]+mm" height="[\d.]+mm"/,'').replace('<svg ',`<svg x="${x.toFixed(3)}" y="${(y+head).toFixed(3)}" width="${bw.toFixed(3)}" height="${bh.toFixed(3)}" `);
   return (head?`<text x="${(x+.5).toFixed(3)}" y="${(y+head*.75).toFixed(3)}" font-family="Inter,Arial,sans-serif" font-weight="600" font-size="${(this.page.pt*25.4/72).toFixed(3)}" fill="#000">(${String.fromCharCode(97+i)})</text>`:'')+inner}).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H.toFixed(3)}" width="${w}mm" height="${H.toFixed(3)}mm">${face}${this.page.clear?'':`<rect width="${w}" height="${H.toFixed(3)}" fill="#fff"/>`}${body}</svg>`;
 }
 figure(plots:readonly Plot[],layout:FigureLayout,title:string){return this.run(async()=>{
  const f=this.page.format,svg=this.combined(plots,layout),name=clean(title)+' 組圖.'+f,high=Number(/height="([\d.]+)mm"/.exec(svg)![1]);if(f==='pdf')return this.sheets([svg],this.page.widthMm,high,clean(title)+' 組圖');const made=f==='png'?await picture(svg,this.page.widthMm,high,this.page.dpi):new Blob([f==='emf'?await emfOf(svg,this.page.widthMm,high):svg],{type:MIME[f]});
  download(made,name);return written(name)})}
 private async bytes(p:Plot,format:string){const svg=this.svg(p);if(format==='emf')return emfOf(svg,this.page.widthMm,this.page.heightMm);if(format!=='png')return new TextEncoder().encode(svg);return new Uint8Array(await (await picture(svg,this.page.widthMm,this.page.heightMm,this.page.dpi)).arrayBuffer())}
 private async run(work:()=>Promise<string>|string){return telling(t=>this.host.report(t),work)}
 image(p:Plot){const f=this.page.format;if(f==='pdf')return this.run(()=>this.print([p]));return this.run(async()=>{const name=clean(p.title)+'.'+f;download(new Blob([await this.bytes(p,f) as BlobPart],{type:MIME[f]}),name);return written(name)})}
 all(){const f=this.page.format;if(f==='pdf')return this.run(()=>this.print(this.host.plots()));return this.run(async()=>{const {archive,count}=await exportPlotBatch(this.host.plots(),f,(p,f)=>this.bytes(p,f));download(new Blob([archive],{type:'application/zip'}),'圖表.zip');return `已輸出 ${count} 張圖`})}
 copy(p:Plot){return this.run(async()=>{const blob=this.bytes(p,'png').then(v=>new Blob([v as BlobPart],{type:'image/png'}));try{await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);return '已複製圖片'}catch{return '瀏覽器不允許複製圖片；請改用輸出'}})}
 csv(p:Plot){return this.run(()=>{
  const files=this.host.curves(p).map(c=>({name:clean(c.name)+'.csv',bytes:new TextEncoder().encode('\ufeff'+curveCsv(c.name,p.kind==='xy'?c.xLabel??'X':'實部',p.kind==='xy'?c.yLabel??'Y':'虛部',c.points))}));
  if(!files.length)return '這張圖還沒有曲線';
  if(files.length===1)download(new Blob([files[0].bytes as BlobPart],{type:'text/csv;charset=utf-8'}),files[0].name);else{const seen=new Set<string>();for(const f of files){let n=f.name,k=2;while(seen.has(n))n=f.name.replace(/\.csv$/,` ${k++}.csv`);seen.add(n);f.name=n}download(new Blob([zipFiles(files) as BlobPart],{type:'application/zip'}),clean(p.title)+' CSV.zip')}
  return `已輸出 ${files.length} 條曲線的數據`;
 })}
 /** The browser writes the PDF: one page per chart, exactly as large as the figure, with real fonts and vector lines. */
 print(plots:readonly Plot[]):string{return this.sheets(plots.map((p,i)=>this.svg(p,'-print'+i)),this.page.widthMm,this.page.heightMm,plots.length===1?clean(plots[0].title):'圖表')}
 private sheets(svgs:readonly string[],w:number,h:number,title:string):string{
  const sheet=el('div','b-print'),rule=el('style');rule.textContent=`@page{size:${w}mm ${h}mm;margin:0}.b-print>div{width:${w}mm;height:calc(${h}mm - .4mm);overflow:hidden;break-after:page}.b-print>div:last-child{break-after:auto}.b-print svg{display:block;width:${w}mm;height:${h}mm}`;
  const name=document.title;sheet.append(rule,...svgs.map(s=>{const d=el('div');d.innerHTML=s;return d}));document.body.append(sheet);document.title=title;
  addEventListener('afterprint',()=>{sheet.remove();document.title=name},{once:true});window.print();return '在列印視窗選「另存為 PDF」，紙張就是圖的大小';
 }
}
