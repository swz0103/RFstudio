import {renderPlot} from '../chart/multi';
import type {ParsedView} from '../model/dataset';
import type {Plot,TraceInput} from '../model/plot';
import type {Source} from '../model/source';
import {resolveCurves,validateMarkers,validateSelection} from './resolve-plot';

interface PlotLoad {
 sources:readonly Source[];
 plots:readonly Plot[];
 view?:TraceInput|null;
}

/** Validate every plot before the caller replaces the live workspace. */
export async function preparePlotLoad(project:PlotLoad,parse:(source:Source)=>Promise<ParsedView>):Promise<void>{
 const parsed=new Map<string,ParsedView>();
 for(const source of project.sources)parsed.set(source.id,await parse(source));
 if(project.view){
  const data=parsed.get(project.view.sourceId);
  if(!data)throw Error('曲線圖來源錯誤');
  validateSelection(project.view,data,'xy');
 }
 for(const plot of project.plots){
  const curves=resolveCurves(plot,id=>parsed.get(id));
  validateMarkers(plot,curves);
  renderPlot(plot,curves);
 }
}
