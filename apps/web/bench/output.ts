import {renderPlot,type Plot} from '../../../packages/chart/multi';
import {curveCsv} from '../../../packages/chart/operations';
import type {DisplaySize} from '../../../packages/model/plot-geometry';
import {exportPlotBatch} from '../../../packages/app/export-plot-batch';
import {download,pngBytes,svgExport} from '../browser-export';
import {act,choice,el,entry,iconAct} from './dom';
import type {BenchHost} from './host';

export interface PageSize {widthMm:number;heightMm:number;pt:number}
const USES={single:['論文單欄',85,51,8],double:['論文雙欄',170,95,9],slide:['簡報',254,143,14],screen:['和螢幕一樣',238,137,10]} as const;
/** Drawing size that makes the chart's own font come out at `pt` on a page `widthMm` wide. */
export function drawingSize(p:Pick<Plot,'kind'|'settings'>,page:PageSize):DisplaySize{
 const font=(p.kind==='xy'?p.settings?.appearance:p.settings?.rfAppearance)?.fontSize??12,k=font/(page.pt*96/72),px=(mm:number)=>mm/25.4*96*k;
 return {width:Math.round(px(page.widthMm)),height:Math.round(px(page.heightMm))};
}
const clean=(s:string)=>s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,80)||'chart';
type Tab='image'|'data'|'raw'|'print';
/** Output page: what you see on the left is what is written. */
export function openOutput(host:BenchHost,current:Plot|undefined,close:()=>void):HTMLElement{
 const root=el('section','b-page b-output'),preview=el('div','b-output-preview'),form=el('div','b-output-form');
 let tab:Tab=current?'image':'raw',format:'png'|'svg'='png',use:keyof typeof USES='single',dpi=600,all=false,page:PageSize={widthMm:85,heightMm:51,pt:8};
 const row=(n:string,...v:Node[])=>el('div','b-row',el('span','',n),el('div','b-cell',...v));
 const size=(p:Plot)=>p.aspectRatio===undefined?drawingSize(p,p.kind==='xy'?page:{...page,heightMm:Math.max(page.heightMm,page.widthMm*.8)}):undefined;
 const run=async(work:()=>Promise<string>|string)=>{try{host.report(await work())}catch(e){host.report('輸出失敗：'+(e instanceof Error?e.message:String(e)))}};
 const width=()=>Math.round(page.widthMm/25.4*dpi);
 const image=()=>run(async()=>{
  if(all){const {archive,count}=await exportPlotBatch(host.plots(),format,(p,f)=>f==='png'?pngBytes(p,host.curves(p),width(),dpi,size(p)):new TextEncoder().encode(svgExport(p,host.curves(p),size(p),page.widthMm)));download(new Blob([archive],{type:'application/zip'}),'圖表.zip');return `已輸出 ${count} 張圖`}
  const p=current!;if(format==='png')download(new Blob([await pngBytes(p,host.curves(p),width(),dpi,size(p)) as BlobPart],{type:'image/png'}),clean(p.title)+'.png');else download(new Blob([svgExport(p,host.curves(p),size(p),page.widthMm)],{type:'image/svg+xml'}),clean(p.title)+'.svg');return '已輸出 '+p.title;
 });
 const print=()=>{const sheet=el('div','b-print');for(const p of all?host.plots():[current!]){const d=el('div');d.innerHTML=svgExport(p,host.curves(p),size(p),page.widthMm);sheet.append(d)}document.body.append(sheet);addEventListener('afterprint',()=>sheet.remove(),{once:true});window.print()};
 const draw=()=>{
  preview.replaceChildren();form.replaceChildren(el('div','b-panel-head',el('h1','','輸出'),iconAct('close','關閉輸出',close)));
  const tabs=el('div','b-output-tabs');for(const [k,n] of [['image','圖片'],['data','數據'],['raw','原始檔'],['print','列印']] as const){const b=act(n,()=>{tab=k;draw()},'b-tab');b.setAttribute('aria-pressed',String(tab===k));b.disabled=!current&&k!=='raw';tabs.append(b)}form.append(tabs);
  if(tab==='raw'){
   const s=host.sources();form.append(el('p','b-note','下載你匯入的檔案，內容一個位元都沒有改。'),...s.map(f=>el('div','b-row',el('span','b-file-name',f.alias??f.name),el('div','b-cell',act('下載',()=>host.downloadSource(f.id),'b-link b-blue')))));if(!s.length)form.append(el('p','b-note','還沒有檔案'));return;
  }
  const p=current!,d=el('div','b-paper');d.innerHTML=renderPlot(p,host.curves(p),false,size(p)??false);d.style.setProperty('--ratio',String(page.widthMm/page.heightMm));preview.append(d);
  if(tab==='data'){
   const curves=host.curves(p);form.append(...curves.map(c=>el('div','b-row',el('span','',c.name),el('div','b-cell',act('CSV',()=>run(()=>{download(new Blob(['\ufeff',curveCsv(c.name,p.kind==='xy'?c.xLabel??'X':'實部',p.kind==='xy'?c.yLabel??'Y':'虛部',c.points)],{type:'text/csv;charset=utf-8'}),clean(c.name)+'.csv');return '已輸出 '+c.name}),'b-link b-blue')))));if(!curves.length)form.append(el('p','b-note','這張圖還沒有曲線'));return;
  }
  const custom=(k:keyof PageSize,label:string,lo:number,hi:number)=>entry(label,String(page[k]),v=>{const n=Number(v);if(!(n>=lo&&n<=hi)){host.report(`${label}要在 ${lo} 到 ${hi} 之間`);draw();return}page={...page,[k]:n};draw()},true);
  if(tab==='image')form.append(row('格式',choice('格式',[['png','PNG 圖片'],['svg','SVG 向量圖']] as const,format,v=>{format=v;draw()})));
  form.append(row('用途',choice('用途',(Object.keys(USES) as (keyof typeof USES)[]).map(k=>[k,USES[k][0]] as const),use,v=>{use=v;const [,widthMm,heightMm,pt]=USES[v];page={widthMm,heightMm,pt};draw()})),
   row('尺寸 (mm)',custom('widthMm','寬',30,400),el('span','b-dash','×'),custom('heightMm','高',30,400)),row('字級 (pt)',custom('pt','字級',5,24)));
  if(tab==='image'&&format==='png')form.append(row('解析度',choice('解析度',[150,300,600].map(v=>[String(v),v+' dpi'] as const),String(dpi),v=>{dpi=Number(v);draw()})),row('像素',el('span','',`${width()} 像素寬`)));
  if(host.plots().length>1)form.append(row('圖表',choice('圖表',[['0','目前這張'],['1',`全部 ${host.plots().length} 張`]] as const,all?'1':'0',v=>{all=v==='1'})));
  form.append(el('div','b-actions',tab==='print'?act('列印或存成 PDF',print,'b-primary'):act('輸出',()=>void image(),'b-primary')));
 };
 draw();root.append(preview,form);return root;
}
