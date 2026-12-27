import {choice,el,entry} from '../dom';
import type {BenchHost} from '../host';
import {openPreview} from '../preview';
import {flag,row} from '../style-buttons';
import {DIAGRAM_FILES,type DiagramOutput} from './output';
/** Choices about the file a diagram becomes; the panel and the preview show the same ones. */
export function outputRows(host:BenchHost,o:DiagramOutput,pages:number,again:()=>void,format=false):HTMLElement[]{
 const q=o.sheet,set=(v:Parameters<DiagramOutput['set']>[0])=>{o.set(v);again()},scope=o.scope,part=o.chosen>0&&q.format!=='vsdx';
 const width=entry('圖寬',q.widthMm?String(q.widthMm):'',v=>{const n=Number(v.trim()||0);if(n!==0&&!(n>=10&&n<=2000)){host.report('圖寬要在 10 到 2000 之間');again();return}set({widthMm:n})},true);width.placeholder='原大小';
 return [...(format?[row('格式',choice('預覽檔案格式',DIAGRAM_FILES,q.format,f=>set({format:f})))]:[]),...(part||pages>1?[row('範圍',choice('範圍',[...(part?[['chosen',`選取的 ${o.chosen} 個圖案`] as const]:[]),['now','這一頁'],...(pages>1?[['all','全部頁面'] as const]:[])],scope,v=>{o.setScope(v);again()}))]:[]),
  ...(q.format==='vsdx'?[]:[row('圖寬',width,el('span','b-dash','mm'))]),...(q.format==='png'?[row('解析度',choice('解析度',[['150','150 dpi'],['300','300 dpi'],['600','600 dpi']],String(q.dpi),v=>set({dpi:Number(v)})))]:[]),...(q.format==='png'||q.format==='svg'||q.format==='emf'?[row('背景',flag('透明',q.clear,()=>set({clear:!q.clear})))]:[])];
}
/** The pages as their files will be. */
export function previewDiagram(host:BenchHost,o:DiagramOutput,pages:number,changed:()=>void){
 openPreview({sheets:()=>o.sheets(),settings:again=>outputRows(host,o,pages,()=>{changed();again()},true),dpi:()=>o.sheet.format==='png'?o.sheet.dpi:undefined,clear:()=>o.sheet.clear&&o.sheet.format!=='pdf'&&o.sheet.format!=='vsdx',write:()=>o.write(),copy:()=>o.copy()});
}
