import type {Plot,TraceInput} from './plot';
import type {Source} from './source';
import type {DrawingBook} from '../rf-visio/book';
import type {CalibrationSetup} from './calibration-setup';
import type {ToolSettings} from './tool-settings';
import {validateProjectionVersion} from './projection-version';
import {validatePlotView,validateOverviewColumns,reconcilePlotView,type PlotView,type OverviewColumns} from './plot-view';

/** Persistable presentation preferences, intentionally outside engineering undo/redo. */
export interface WorkspacePresentation {view:TraceInput|null;plotView?:PlotView;overviewColumns:OverviewColumns}
/** `diagram` holds the block diagrams and `calibration` the settings of the calibration page; neither takes part in undo here.
 * `tools` are the settings of the analysis tools, which do. */
export interface WorkspaceSnapshot extends WorkspacePresentation {
 readonly revision:number;
 readonly sources:readonly Source[];
 readonly plots:Plot[];
 readonly diagram?:DrawingBook|undefined;
 readonly calibration?:CalibrationSetup|undefined;
 readonly tools?:ToolSettings|undefined;
 /** The program that writes the file. */
 readonly program?:string|undefined;
}
export function defaultPresentation():WorkspacePresentation{return {view:null,overviewColumns:1};}
/** Structural/reference validation is shared with the codec; data selection requires
 * parsed data and is checked by the application before accepting a new preview. */
export function validatePreview(raw:unknown,ids:ReadonlySet<string>):TraceInput|null {
 if(raw===null)return null;
 const v=raw as Partial<TraceInput>|undefined;
 if(!v||typeof v.sourceId!=='string'||!ids.has(v.sourceId)||typeof v.param!=='string'||typeof v.mode!=='string')throw Error('曲線圖來源錯誤');
 const projectionVersion=validateProjectionVersion(v.projectionVersion,v.mode);
 return {sourceId:v.sourceId,param:v.param,mode:v.mode,...(projectionVersion===undefined?{}:{projectionVersion})};
}
export function validatePresentation(p:WorkspacePresentation,sources:readonly Pick<Source,'id'>[],plots:readonly Pick<Plot,'id'>[]):WorkspacePresentation{
 const view=validatePreview(p.view,new Set(sources.map(s=>s.id))),plotView=validatePlotView(p.plotView,plots);
 return {view,plotView,overviewColumns:validateOverviewColumns(p.overviewColumns)};
}
/** Membership edits invalidate dangling preferences; undo does not restore old navigation. */
export function reconcilePresentation(p:WorkspacePresentation,sources:readonly Pick<Source,'id'>[],plots:readonly Pick<Plot,'id'>[]):WorkspacePresentation{
 return {view:p.view&&sources.some(s=>s.id===p.view!.sourceId)?p.view:null,plotView:reconcilePlotView(p.plotView,plots),overviewColumns:p.overviewColumns};
}
