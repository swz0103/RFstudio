import {validatePlotView,validateOverviewColumns,type OverviewColumns,type PlotView} from '../model/plot-view';
import type {Plot} from '../model/plot';
import type {Source} from '../model/source';
import {hasExtra} from '../model/trace-extra';
import {validatePlots} from '../model/plot-validation';
import {delayInNanoseconds} from '../model/delay-unit';
export {validatePlots} from '../model/plot-validation';
import {bookOf,parseDrawingBook,type DrawingBook} from '../rf-visio/book';
import {linesFromFiles,parseCalibration,storedCalibration,usesAgain,usesCutoff,usesGroundedPads,usesInstrument,usesInstrumentSwitch,usesJoins,usesLineLoad,usesLoadOfEachPort,usesLoadOhms,usesMatchedThru,usesPadBridge,usesReflectMatch,usesSwitchState,usesTangent,type CalibrationSetup} from '../model/calibration-setup';
import {parseTools,storedTools,usesOffsetLine,usesPortLoss,usesUncertainty,type ToolSettings} from '../model/tool-settings';
import {JsonProjectSizeError,LIMITS,pack,unpack,validateMetadata,type Archive} from './archive';
export function workspaceMetadata(sources:Source[],plots:Plot[],plotView?:PlotView,overviewColumns?:OverviewColumns,view:Archive['view']=null,diagram?:DrawingBook,calibration?:CalibrationSetup,settings?:ToolSettings){
 const ids=new Set(sources.map(s=>s.id)),cal=storedCalibration(calibration,ids),tools=storedTools(settings,ids);
 const drawn=diagram?.pages.some(p=>p.drawing.shapes.length)?bookOf(diagram.pages,diagram.activePageId):undefined;
 const checked=validatePlots(plots,sources);
 const selection=validatePlotView(plotView,checked);
 const columns=validateOverviewColumns(overviewColumns);
 return {...(tools?{tools}:{}),...(cal?{calibration:cal}:{}),...(drawn?{diagram:drawn}:{}),...(columns===1?{}:{overviewColumns:columns}),...(selection===undefined?{}:{plotView:selection}),format:'RF Studio Project' as const,version:usesLoadOhms(cal)||usesTangent(cal)||usesCutoff(cal)||usesPadBridge(cal)||usesGroundedPads(cal)||usesInstrumentSwitch(cal)||usesMatchedThru(cal)||usesJoins(cal)||usesSwitchState(cal)||usesLoadOfEachPort(cal)||usesAgain(cal)||usesOffsetLine(tools)||usesPortLoss(tools)||usesUncertainty(tools)?13:usesLineLoad(cal)||cal&&linesFromFiles(cal)?12:usesInstrument(cal)?11:usesReflectMatch(cal)?10:tools?9:usesLater(sources,checked)?8:cal?7:drawn?6:sources.some(s=>s.edits)||usesFigureExtras(checked)?5:hasEngineeringProjection(checked,view)?4:checked.some(p=>p.traces.some(t=>t.derivation))?3:2,plots:checked,operations:checked.flatMap(p=>p.traces.map(t=>({sourceId:t.sourceId,algorithm:t.derivation?'curve-math':'plot-view',version:t.derivation?1:2,parameters:{plotId:p.id,traceId:t.id,param:t.param,mode:t.mode,kind:p.kind,grid:p.grid,...(t.projectionVersion===2?{projectionVersion:'2'}:{}),...(t.derivation?{derivation:JSON.stringify(t.derivation)}:{})}})))};
}
/** Forms of project this program reads. */
export const VERSIONS:readonly number[]=[2,3,4,5,6,7,8,9,10,11,12,13];
/** Results that follow their data, units of columns, and figures drawn on charts came with format 8. */
const usesLater=(sources:readonly Source[],plots:readonly Plot[])=>sources.some(s=>s.made||s.edits?.some(e=>e.units||e.notes))||plots.some(p=>p.settings?.drawn?.length||p.settings?.titleShift);
/** Edited tables and the chart elements added with format 5; an older program must refuse them rather than drop them. */
const usesFigureExtras=(plots:readonly Plot[])=>plots.some(p=>p.traces.some(hasExtra)||p.settings?.notes.some(n=>n.to||n.font||n.size||n.color));
export function hasEngineeringProjection(plots:readonly Plot[],view:Archive['view']){return view?.projectionVersion===2||plots.some(p=>p.traces.some(t=>t.projectionVersion===2||t.derivation?.a.projectionVersion===2||t.derivation?.b.projectionVersion===2));}
export function validateWorkspacePlots(raw:unknown,version:number,sources:Source[],view:Archive['view']=null){
 if(!VERSIONS.includes(version))throw Error('不支援的工作區版本');
 const plots=validatePlots(raw,sources);if(version<8&&usesLater(sources,plots))throw Error('會跟著更新的結果與圖上的圖形需要專案格式 V8');if(version<5&&(sources.some(s=>s.edits)||usesFigureExtras(plots)))throw Error('表格修改與曲線圖新元素需要專案格式 V5');if(version<4&&hasEngineeringProjection(plots,view))throw Error('RF 數值投影需要專案格式 V4');if(version===2&&plots.some(p=>p.traces.some(t=>t.derivation)))throw Error('衍生曲線需要專案格式 V3');return delayInNanoseconds(plots);
}
/** Block diagrams stored with format 6; an older program must refuse them rather than drop them. */
export function projectDiagram(a:{version:number;diagram?:unknown}):DrawingBook|undefined{
 if(a.diagram===undefined)return undefined;if(a.version<6)throw Error('方塊圖需要專案格式 V6');
 return parseDrawingBook(JSON.stringify(a.diagram));
}
/** Calibration settings stored with format 7, refused by older programs for the same reason. */
export function projectCalibration(a:{version:number;calibration?:unknown},sources:readonly Source[]):CalibrationSetup|undefined{
 if(a.calibration===undefined)return undefined;if(a.version<7)throw Error('校正設定需要專案格式 V7');
 const s=parseCalibration(a.calibration,new Set(sources.map(s=>s.id)));if(a.version<10&&usesReflectMatch(s))throw Error('LRM、LRRM 與焊墊的設定需要專案格式 V10');if(a.version<11&&usesInstrument(s))throw Error('儀器校正檔的設定需要專案格式 V11');if(a.version<12&&usesLineLoad(s))throw Error('由匹配算出線的阻抗需要專案格式 V12');if(a.version<12&&s?.autoLengths&&linesFromFiles(s))throw Error('從檔案算出線長需要專案格式 V12');if(a.version<13&&usesLoadOhms(s))throw Error('填匹配的直流電阻需要專案格式 V13');if(a.version<13&&usesTangent(s))throw Error('損耗正切需要專案格式 V13');if(a.version<13&&usesCutoff(s))throw Error('波導的標準件需要專案格式 V13');if(a.version<13&&usesPadBridge(s))throw Error('短接焊墊自己的電感需要專案格式 V13');if(a.version<13&&usesGroundedPads(s))throw Error('一埠待測件的焊墊需要專案格式 V13');if(a.version<13&&usesInstrumentSwitch(s))throw Error('儀器校正檔的切換項需要專案格式 V13');if(a.version<13&&usesMatchedThru(s))throw Error('當作沒有反射的直通需要專案格式 V13');if(a.version<13&&usesJoins(s))throw Error('四埠直通的其他接法需要專案格式 V13');if(a.version<13&&usesSwitchState(s))throw Error('由儀器校正檔算出的切換項需要專案格式 V13');if(a.version<13&&usesLoadOfEachPort(s))throw Error('兩埠各自的匹配值需要專案格式 V13');if(a.version<13&&usesAgain(s))throw Error('同一件重複量測的平均需要專案格式 V13');return s;
}
/** Settings of the analysis tools stored with format 9: without them an older program would judge by another specification. */
export function projectTools(a:{version:number;tools?:unknown},sources:readonly Source[]):ToolSettings|undefined{
 if(a.tools===undefined)return undefined;if(a.version<9)throw Error('分析工具的設定需要專案格式 V9');
 const t=parseTools(a.tools,new Set(sources.map(s=>s.id)));if(a.version<13&&usesOffsetLine(t))throw Error('不在正中央的帶線需要專案格式 V13');if(a.version<13&&usesPortLoss(t))throw Error('各級之間的回波損耗需要專案格式 V13');if(a.version<13&&usesUncertainty(t))throw Error('規格檢查的不確定度需要專案格式 V13');return t;
}
export async function packWorkspace(sources:Source[],plots:Plot[],plotView?:PlotView,overviewColumns?:OverviewColumns,view:Archive['view']=null,diagram?:DrawingBook,calibration?:CalibrationSetup,tools?:ToolSettings){const meta=workspaceMetadata(sources,plots,plotView,overviewColumns,view,diagram,calibration,tools);const a=await pack(sources,null);return {...a,...meta};}
/** Encode once, using the exact UTF-8 file size checked by the project reader. */
export async function packJsonProject(sources:Source[],plots:Plot[],view:Archive['view'],plotView?:PlotView,overviewColumns?:OverviewColumns,diagram?:DrawingBook):Promise<Blob>{
 const archive=await packWorkspace(sources,plots,plotView,overviewColumns,view,diagram);
 const metadata=validateMetadata({...archive,view},new Set(archive.sources.map(s=>s.id)));
 const blob=new Blob([JSON.stringify({...archive,...metadata})],{type:'application/json'});
 if(blob.size>LIMITS.legacyBytes)throw new JsonProjectSizeError('JSON 專案匯出後會超過 64 MiB，請使用「下載二進位專案」');
 return blob;
}
export async function unpackWorkspace(raw:unknown){const a=raw as any;if(a?.version===1){const v=await unpack(a);return {...v,plots:[] as Plot[]}}if(!VERSIONS.includes(a?.version))throw Error('不支援的工作區版本');const v=await unpack({...a,version:1,view:null});const {view}=validateMetadata(a,new Set(v.sources.map(s=>s.id)));const plots=validateWorkspacePlots(a.plots,a.version,v.sources,view),plotView=validatePlotView(a.plotView,plots),overviewColumns=validateOverviewColumns(a.overviewColumns),diagram=projectDiagram(a),calibration=projectCalibration(a,v.sources),tools=projectTools(a,v.sources);return {...v,view,plots,...(diagram?{diagram}:{}),...(calibration?{calibration}:{}),...(tools?{tools}:{}),...(overviewColumns===1?{}:{overviewColumns}),...(plotView===undefined?{}:{plotView})};}
