/** Presentation preference only: absent means the overview of every plot. */
export type PlotView = string | undefined;
type Identified = {id:string};
export function validatePlotView(value:unknown,plots:readonly Identified[]):PlotView {
  if(value===undefined)return undefined;
  if(typeof value!=='string'||!plots.some(p=>p.id===value))throw Error('圖表分頁不存在');
  return value;
}
export function reconcilePlotView(value:PlotView,plots:readonly Identified[]):PlotView {
  return plots.some(p=>p.id===value)?value:undefined;
}
export function visiblePlots<T extends Identified>(plots:readonly T[],value:PlotView):readonly T[]{
  const active=reconcilePlotView(value,plots);
  return active===undefined?plots:plots.filter(p=>p.id===active);
}
export function movePlot<T extends Identified>(plots:readonly T[],id:string,direction:-1|1):T[]{
  const index=plots.findIndex(p=>p.id===id),target=index+direction;
  if(index<0||target<0||target>=plots.length)return plots.slice();
  const result=plots.slice();[result[index],result[target]]=[result[target],result[index]];return result;
}

/** Layout preferences affect the workbench, never the numerical SVG or export. */
export type OverviewColumns = 1|2|3;
export interface TileLayout {span:OverviewColumns;minHeight:number}
export function validateOverviewColumns(value:unknown):OverviewColumns {
  if(value===undefined)return 1;
  if(value!==1&&value!==2&&value!==3)throw Error('總覽欄數須為 1、2 或 3');
  return value;
}
export function validateTileLayout(value:unknown):void {
  if(value===undefined)return;
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('圖表配置錯誤');
  const {span,minHeight}=value as TileLayout;
  if(![1,2,3].includes(span)||!Number.isSafeInteger(minHeight)||minHeight<0||minHeight>2000)throw Error('圖表跨度或最小高度錯誤');
}

/** Width / height of the entire exported chart. Undefined preserves the legacy automatic layout. */
export function validateAspectRatio(value:unknown):void {
  if(value===undefined)return;
  if(typeof value!=='number'||!Number.isFinite(value)||value<0.8||value>2.5)throw Error('圖表長寬比須介於 0.8 至 2.5（0 為自動）');
}
