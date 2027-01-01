import {act,choice,el,entry} from '../dom';
import {DPI,LIMITS,USES,type Page} from '../figure';
import type {BenchHost} from '../host';
import {FIGURE_FILES,type FigureOutput} from '../output';
import {openPreview} from '../preview';
import type {Plot} from '../../../packages/model/plot';
import {amount,flag,row} from '../style-buttons';
type Use=keyof typeof USES;
/** The page a chart is made for. What a use means is written on it: a size on paper and a letter size, nothing else. */
export function figureRows(host:BenchHost,out:FigureOutput,again:()=>void,letters=false):(HTMLElement|null)[]{
 const {page}=out,set=(change:Partial<Page>)=>{out.set(change);host.redraw();again()},refuse=(why:string)=>{host.report(why);again()},use=(Object.keys(USES) as Use[]).find(k=>USES[k][1]===page.widthMm&&USES[k][2]===page.heightMm&&USES[k][3]===page.pt)??'own';
 const size=(k:'widthMm'|'heightMm',label:string)=>entry(label,String(page[k]),v=>{const n=Number(v),[lo,hi]=LIMITS[k];if(!v.trim()||!(n>=lo&&n<=hi)){refuse(`${label}要在 ${lo} 到 ${hi} 之間`);return}set({[k]:n})},true),wide=size('widthMm','寬');
 const one=(name:string,what:string,on:boolean,run:()=>void)=>{const b=act('',run,'b-use');b.append(el('b','',name),el('span','',what));b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',name);return b};
 const uses=el('div','b-uses',...(Object.keys(USES) as Use[]).map(k=>{const [name,widthMm,heightMm,pt]=USES[k];return one(name,`${widthMm} × ${heightMm}，${pt} pt`,use===k,()=>set({widthMm,heightMm,pt}))}),one('自訂','自己填大小',use==='own',()=>{const i=uses.parentElement?.querySelector<HTMLInputElement>('[aria-label="寬"]');i?.focus();i?.select()}));uses.setAttribute('role','group');uses.setAttribute('aria-label','用途');
 return [uses,row('大小',wide,el('span','b-dash','×'),size('heightMm','高'),el('span','b-dash','mm')),letters?row('字級',amount('字級',page.pt,LIMITS.pt[0],LIMITS.pt[1],pt=>set({pt}),refuse,'pt')):null,
  letters?row('格式',choice('預覽檔案格式',FIGURE_FILES,page.format,format=>set({format}))):null,
  page.format==='png'?row('解析度',choice('解析度',DPI.map(v=>[String(v),v+' dpi'] as const),String(page.dpi),v=>set({dpi:Number(v)}))):null,row('底色',flag('透明',page.clear,()=>set({clear:!page.clear})))];
}
/** The chart as its file will be. */
export function previewChart(host:BenchHost,out:FigureOutput,id:string){
 const now=():Plot=>{const p=host.plots().find(q=>q.id===id);if(!p)throw Error('曲線圖已不存在');return p};
 openPreview({sheets:()=>[{name:now().title,svg:out.shown(now(),'-preview'),widthMm:out.page.widthMm,heightMm:out.page.heightMm}],settings:again=>figureRows(host,out,again,true),dpi:()=>out.page.format==='png'?out.page.dpi:undefined,clear:()=>out.page.clear,write:()=>out.image(now()),copy:()=>out.copy(now())});
}
