import type {Plot} from '../../../packages/chart/multi';
import {curveCsv} from '../../../packages/chart/operations';
import {zipFiles} from '../../../packages/chart/export';
import {exportPlotBatch} from '../../../packages/app/export-plot-batch';
import {download,rasterizeSvg,svgExport} from '../browser-export';
import {el} from './dom';
import {arrange,defaultPage,pageSize,restorePage,type Page} from './figure';
import type {BenchHost} from './host';

const MEMORY='rf-studio-page';
const clean=(s:string)=>s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,80)||'chart';
/** Writes charts exactly as the chart page shows them. There is no second set of choices. */
export class FigureOutput {
 page:Page=defaultPage();
 constructor(private readonly host:BenchHost){try{this.page=restorePage(JSON.parse(localStorage.getItem(MEMORY)??'null'))}catch{/* defaults */}}
 set(change:Partial<Page>){this.page={...this.page,...change};try{localStorage.setItem(MEMORY,JSON.stringify(this.page))}catch{/* holds until the page closes */}}
 get pixels(){return Math.round(this.page.widthMm/25.4*this.page.dpi)}
 svg(p:Plot,copy=''):string{
  const curves=this.host.curves(p),size=p.aspectRatio===undefined?arrange(p,curves,pageSize(p,this.page)):undefined,svg=svgExport({...p,id:p.id+copy},curves,size,this.page.widthMm).replace('<svg ','<svg stroke-linejoin="round" ');
  return this.page.clear?svg.replace(/(<rect width="\d+" height="\d+" fill=")#[0-9a-f]{6}/i,'$1none'):svg;
 }
 private bytes(p:Plot,format:string){return format==='png'?rasterizeSvg(this.svg(p),this.pixels,this.page.dpi):Promise.resolve(new TextEncoder().encode(this.svg(p)))}
 private async run(work:()=>Promise<string>|string){try{this.host.report(await work())}catch(e){this.host.report('輸出失敗：'+(e instanceof Error?e.message:String(e)))}}
 image(p:Plot){const f=this.page.format;return this.run(async()=>{const name=clean(p.title)+'.'+f;download(new Blob([await this.bytes(p,f) as BlobPart],{type:f==='png'?'image/png':'image/svg+xml'}),name);return '已輸出 '+name})}
 all(){return this.run(async()=>{const {archive,count}=await exportPlotBatch(this.host.plots(),this.page.format,(p,f)=>this.bytes(p,f));download(new Blob([archive],{type:'application/zip'}),'圖表.zip');return `已輸出 ${count} 張圖`})}
 copy(p:Plot){return this.run(async()=>{const blob=rasterizeSvg(this.svg(p),this.pixels,this.page.dpi).then(v=>new Blob([v as BlobPart],{type:'image/png'}));try{await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);return '已複製圖片'}catch{return '瀏覽器不允許複製圖片；請改用輸出'}})}
 csv(p:Plot){return this.run(()=>{
  const files=this.host.curves(p).map(c=>({name:clean(c.name)+'.csv',bytes:new TextEncoder().encode('\ufeff'+curveCsv(c.name,p.kind==='xy'?c.xLabel??'X':'實部',p.kind==='xy'?c.yLabel??'Y':'虛部',c.points))}));
  if(!files.length)return '這張圖還沒有曲線';
  if(files.length===1)download(new Blob([files[0].bytes as BlobPart],{type:'text/csv;charset=utf-8'}),files[0].name);else{const seen=new Set<string>();for(const f of files){let n=f.name,k=2;while(seen.has(n))n=f.name.replace(/\.csv$/,` ${k++}.csv`);seen.add(n);f.name=n}download(new Blob([zipFiles(files) as BlobPart],{type:'application/zip'}),clean(p.title)+' CSV.zip')}
  return `已輸出 ${files.length} 條曲線的數據`;
 })}
 print(p:Plot){const sheet=el('div','b-print'),d=el('div');d.innerHTML=this.svg(p,'-print');sheet.append(d);document.body.append(sheet);addEventListener('afterprint',()=>sheet.remove(),{once:true});window.print()}
}
