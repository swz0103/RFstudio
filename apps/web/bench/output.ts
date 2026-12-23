import type {Plot} from '../../../packages/chart/multi';
import {curveCsv} from '../../../packages/chart/operations';
import {exportPlotBatch} from '../../../packages/app/export-plot-batch';
import {fontOptions,type FontFamily} from '../../../packages/model/fonts';
import {download,rasterizeSvg,svgExport} from '../browser-export';
import {act,choice,el,entry,iconAct} from './dom';
import {composeFigure,defaultFigure,INKS,LEGENDS,LIMITS,LOOKS,restoreFigure,USES,type FigureAxes,type FigureStyle} from './figure';
import type {BenchHost} from './host';

const MEMORY='rf-studio-figure';
const remembered=():FigureStyle=>{try{return restoreFigure(JSON.parse(localStorage.getItem(MEMORY)??'null'))}catch{return defaultFigure()}};
const clean=(s:string)=>s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,80)||'chart';
type Tab='image'|'data'|'raw'|'print';
/** Output page: what you see on the left is what is written. */
export function openOutput(host:BenchHost,current:Plot|undefined,close:()=>void):HTMLElement{
 const root=el('section','b-page b-output'),preview=el('div','b-output-preview'),form=el('div','b-output-form');
 let tab:Tab=current?'image':'raw',format:'png'|'svg'='png',dpi=600,all=false,style=remembered(),axes:FigureAxes={};
 const row=(n:string,...v:(Node|false)[])=>el('div','b-row',el('span','',n),el('div','b-cell',...v));
 const run=async(work:()=>Promise<string>|string)=>{try{host.report(await work())}catch(e){host.report('輸出失敗：'+(e instanceof Error?e.message:String(e)))}};
 const width=()=>Math.round(style.widthMm/25.4*dpi);
 const /** `copy` keeps clip areas apart when the same chart is in the page more than once. */
 picture=(p:Plot,s=style,copy='')=>{const f=composeFigure(p,host.curves(p),s,p===current?axes:{}),svg=svgExport({...f.plot,id:f.plot.id+copy},f.curves,f.size,s.widthMm).replace('<svg ','<svg stroke-linejoin="round" ');return s.clear?svg.replace(/(<rect width="\d+" height="\d+" fill=")#[0-9a-f]{6}/i,'$1none'):svg};
 const bytes=(p:Plot)=>rasterizeSvg(picture(p),width(),dpi);
 const set=(change:Partial<FigureStyle>)=>{style={...style,...change};try{localStorage.setItem(MEMORY,JSON.stringify(style))}catch{/* the choice still holds until the page closes */}draw()};
 const image=()=>run(async()=>{
  if(all){const {archive,count}=await exportPlotBatch(host.plots(),format,(p,f)=>f==='png'?bytes(p):new TextEncoder().encode(picture(p)));download(new Blob([archive],{type:'application/zip'}),'圖表.zip');return `已輸出 ${count} 張圖`}
  const p=current!;if(format==='png')download(new Blob([await bytes(p) as BlobPart],{type:'image/png'}),clean(p.title)+'.png');else download(new Blob([picture(p)],{type:'image/svg+xml'}),clean(p.title)+'.svg');return '已輸出 '+p.title;
 });
 const print=()=>{const sheet=el('div','b-print');for(const p of all?host.plots():[current!]){const d=el('div');d.innerHTML=picture(p,style,'-print');sheet.append(d)}document.body.append(sheet);addEventListener('afterprint',()=>sheet.remove(),{once:true});window.print()};
 const draw=()=>{
  preview.replaceChildren();form.replaceChildren(el('div','b-panel-head',el('h1','','輸出'),iconAct('close','關閉輸出',close)));
  const tabs=el('div','b-output-tabs');for(const [k,n] of [['image','圖片'],['data','數據'],['raw','原始檔'],['print','列印']] as const){const b=act(n,()=>{tab=k;draw()},'b-tab');b.setAttribute('aria-pressed',String(tab===k));b.disabled=!current&&k!=='raw';tabs.append(b)}form.append(tabs);
  if(tab==='raw'){
   const s=host.sources();form.append(el('p','b-note','下載你匯入的檔案，內容一個位元都沒有改。'),...s.map(f=>el('div','b-row',el('span','b-file-name',f.alias??f.name),el('div','b-cell',act('下載',()=>host.downloadSource(f.id),'b-link b-blue')))));if(!s.length)form.append(el('p','b-note','還沒有檔案'));return;
  }
  const p=current!,d=el('div','b-paper'+(style.clear?' clear':''));
  try{d.innerHTML=picture(p,style,'-preview')}catch(e){d.append(el('p','b-note',e instanceof Error?e.message:String(e)))}
  d.style.setProperty('--ratio',String(style.widthMm/style.heightMm));preview.append(d);
  if(tab==='data'){
   const curves=host.curves(p);form.append(...curves.map(c=>el('div','b-row',el('span','',c.name),el('div','b-cell',act('CSV',()=>run(()=>{download(new Blob(['\ufeff',curveCsv(c.name,p.kind==='xy'?c.xLabel??'X':'實部',p.kind==='xy'?c.yLabel??'Y':'虛部',c.points)],{type:'text/csv;charset=utf-8'}),clean(c.name)+'.csv');return '已輸出 '+c.name}),'b-link b-blue')))));if(!curves.length)form.append(el('p','b-note','這張圖還沒有曲線'));return;
  }
  const looks=el('div','b-looks');if(p.kind==='xy')for(const [k,n] of LOOKS){const b=act('',()=>set({look:k}),'b-look',n),face=el('span','b-look-face');try{face.innerHTML=picture(p,{...style,look:k,widthMm:40,heightMm:30,pt:8,linePt:.8,legend:'none',title:false,clear:false},'-'+k)}catch{/* the large preview says why */}b.append(face,el('span','',n));b.setAttribute('aria-pressed',String(style.look===k));looks.append(b)}
  const number=(k:keyof typeof LIMITS,label:string)=>entry(label,String(style[k]),v=>{const n=Number(v),[lo,hi]=LIMITS[k];if(!(n>=lo&&n<=hi)){host.report(`${label}要在 ${lo} 到 ${hi} 之間`);draw();return}set({[k]:n})},true);
  const limit=(k:'xMin'|'xMax'|'yMin'|'yMax',label:string)=>{const i=entry(label,axes[k]===undefined?'':String(axes[k]),v=>{const n=v.trim()?Number(v):undefined,next={...axes,[k]:n};if(n!==undefined&&!Number.isFinite(n)||next.xMin!==undefined&&next.xMax!==undefined&&next.xMin>=next.xMax||next.yMin!==undefined&&next.yMax!==undefined&&next.yMin>=next.yMax){host.report('座標範圍要是數字，而且左邊比右邊小');draw();return}axes=next;draw()},true);i.placeholder='自動';return i};
  const name=(k:'x'|'y',label:string)=>{const i=entry(label,axes[k]??'',v=>{axes={...axes,[k]:v.trim()||undefined};draw()});i.placeholder='自動';return i};
  const flag=(text:string,k:'title'|'english'|'clear')=>{const b=act(text,()=>set({[k]:!style[k]}),'b-flag');b.setAttribute('aria-pressed',String(style[k]));return b};
  const use=(Object.keys(USES) as (keyof typeof USES)[]).find(k=>USES[k][1]===style.widthMm&&USES[k][2]===style.heightMm)??'own';
  form.append(...(p.kind==='xy'?[looks]:[]),
   row('用途',choice('用途',[...(Object.keys(USES) as (keyof typeof USES)[]).map(k=>[k,USES[k][0]] as const),['own','自訂'] as const],use,v=>{if(v==='own')return;const [,widthMm,heightMm,pt,linePt]=USES[v];set({widthMm,heightMm,pt,linePt})})),
   row('大小 (mm)',number('widthMm','寬'),el('span','b-dash','×'),number('heightMm','高')),
   row('文字 (pt)',choice('字體',fontOptions,style.font,(v:FontFamily)=>set({font:v})),number('pt','字級')),
   row('曲線 (pt)',choice('曲線顏色',INKS,style.ink,v=>set({ink:v})),number('linePt','線寬')),
   row('圖例',choice('圖例位置',LEGENDS,style.legend,v=>set({legend:v}))));
  if(p.kind==='xy')form.append(row('X 軸',name('x','X 軸標題'),limit('xMin','X 軸最小'),el('span','b-dash','–'),limit('xMax','X 軸最大')),row('Y 軸',name('y','Y 軸標題'),limit('yMin','Y 軸最小'),el('span','b-dash','–'),limit('yMax','Y 軸最大')));
  form.append(row('其他',flag('圖名','title'),p.kind==='xy'&&flag('英文軸名','english'),flag('透明底','clear')));
  if(tab==='image')form.append(row('檔案',choice('格式',[['png','PNG'],['svg','SVG 向量']] as const,format,v=>{format=v;draw()}),...(format==='png'?[choice('解析度',[150,300,600,1200].map(v=>[String(v),v+' dpi'] as const),String(dpi),v=>{dpi=Number(v);draw()})]:[])));
  if(host.plots().length>1)form.append(row('範圍',choice('輸出範圍',[['0','目前這張'],['1',`全部 ${host.plots().length} 張`]] as const,all?'1':'0',v=>{all=v==='1'})));
  form.append(el('div','b-actions',tab==='print'?act('列印或存成 PDF',print,'b-primary'):act('輸出',()=>void image(),'b-primary'),tab==='image'?el('span','b-note',format==='png'?`${width()} 像素寬`:''):null));
 };
 draw();root.append(preview,form);return root;
}
