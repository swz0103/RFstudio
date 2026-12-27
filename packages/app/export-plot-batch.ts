import {zipFiles} from '../chart/export';
import type {Plot} from '../model/plot';

type Format='svg'|'png'|'emf';
type ExportPlot=(plot:Plot,format:Format)=>Uint8Array|Promise<Uint8Array>;
const maxBatchBytes=120*1024*1024;

/** Freeze plot order and settings before the first asynchronous render. */
export async function exportPlotBatch(plots:readonly Plot[],format:string,render:ExportPlot){
 if(plots.length<1||plots.length>100)throw Error('請建立 1–100 張圖表');
 if(format!=='svg'&&format!=='png'&&format!=='emf')throw Error('不支援的批次匯出格式');
 const snapshot=structuredClone(plots);
 const files:{name:string;bytes:Uint8Array}[]=[];
 let total=0;
 for(const [i,plot] of snapshot.entries()){
  const bytes=await render(plot,format);
  total+=bytes.length;
  if(total>maxBatchBytes)throw Error('批次輸出超過容量限制');
  files.push({name:`chart-${String(i+1).padStart(3,'0')}.${format}`,bytes});
 }
 return {archive:zipFiles(files),count:files.length};
}
