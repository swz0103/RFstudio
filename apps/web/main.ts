import {hasGeneratedColumns} from '../../packages/parsers/table';
import {originPlotSettings,originPalette,nextTraceColor} from '../../packages/model/origin-style';
import {rememberInspectors,restoreInspectors} from './plot-inspector';
import * as localFile from './local-file';
import {decorate} from './icons';import {initRibbon} from './ribbon';import {initTheme} from './theme';import {statusToast} from './status-toast';
import {initContextMenu} from './context-menu';import {initInspectorResize} from './inspector-resize';import {initStartPanel} from './start-panel';
import {complexMatchComparison,complexMatrixMatchComparison} from '../../packages/analysis/complex-comparison';
import {worksheetSpectrumMany,worksheetWelchMany,worksheetCrossSpectrum,worksheetTransferEstimate,worksheetCrossCorrelation,worksheetPeaksMany,worksheetSmoothMany,worksheetIntegralMany,worksheetBaselineMany,worksheetBandStatsMany,worksheetResampleMany} from '../../packages/app/worksheet-spectrum';
import {fitSaturationWorksheet} from '../../packages/app/worksheet-saturation-fit';
import {fitQuadraticWorksheet} from '../../packages/app/worksheet-quadratic-fit';
import {fitLinearWorksheet} from '../../packages/app/worksheet-linear-fit';
import {combineWorksheetCurves,deriveWorksheet,worksheetCsv} from '../../packages/app/worksheet-formula';
import {StyleLibrary} from '../../packages/model/style-library';
import {markerOperations} from './marker-controls';
import {COMPACT_CHART,renderPlotCards,type PlotRenderActions} from './plot-workspace-renderer';
import {preparePlotLoad} from '../../packages/app/prepare-plot-load';
import {stageSourceReplacement} from '../../packages/app/replace-source';
import {SourceManager} from './source-manager';
import {sourceLabel,sourceByteLength,sha256} from '../../packages/model/source';
import {sourceUsage} from '../../packages/app/source-management';
import {applyOverview,overviewControl} from './overview-layout';
import {type PlotView} from '../../packages/model/plot-view';
import {renderPlotNavigation} from './plot-navigation';
import {initRfVisio} from './rf-visio';
import {initWorkspaceShell} from './workspace-shell';
import {initBench,type Bench} from './bench/shell';
import type {SaveKind} from './bench/host';
import {initNetworkAnalysis} from './network-analysis';
import {renderProjectTree} from './project-tree';
import {download,pngBytes,svgExport} from './browser-export';
import type {ParsedView} from '../../packages/model/dataset';
import {ParsedCache} from '../../packages/app/parsed-cache';
import {stageSources,ImportFile} from '../../packages/app/import-sources';
import {WorkspaceTransaction} from '../../packages/app/transaction';
import {ProjectionCache} from '../../packages/app/projection-cache';
import {applyTableEdits} from '../../packages/app/table-edits';
import {resolveCurves,validateMarkers,tableChoice,validateSelection} from '../../packages/app/resolve-plot';
import {packBinary,unpackProject} from '../../packages/project/binary';
import {JsonProjectSizeError,LIMITS} from '../../packages/project/archive';
import {BrowserParser} from './browser-parser';
import {migrateLegacy} from '../../packages/project/legacy';
import {exportPlotBatch} from '../../packages/app/export-plot-batch';
import {WorkspaceController} from '../../packages/app/workspace-controller';
import {WorkspaceSaveState} from '../../packages/app/workspace-save-state';
import {forgetProject,listRecent,RECENT_BYTES,rememberProject,type RecentProject} from '../../packages/platform/recent-projects';
import {diagramPicture,hasDrawing,projectPicture} from './bench/recent';
import {hasWorkspace,readWorkspace,readPreviousWorkspace,saveWorkspace,WorkspaceReadbackError} from '../../packages/platform/workspace-storage';
import type {PlotCommand} from '../../packages/app/plot-commands';
import {bandPowerAverage,phaseMatchCompliance,fitLinearPhaseDelay,filterBandCompliance,ensembleRepeatabilityBandwidth,ensembleRepeatability,ensembleCurveStats,curveLimitMask,peakRelativeBandwidth,curveResidualAnalysis,simultaneousThresholdIntervals,thresholdIntervals,intervalCurveStats,cumulativeIntegralTable,integrateCurve,alignedCurveTable,intersections,curveCsv,MathOp} from '../../packages/chart/operations';
import {clearViewportTools} from './viewport-controls';
import {Plot,Curve,renderPlot} from '../../packages/chart/multi';import {packJsonProject} from '../../packages/project/workspace';
import type {TraceInput} from '../../packages/model/plot';
import {rfModes,rfModeLabels,isAdvancedPhaseMode,isRestrictedRfMode,isTwoPortMetricMode,stabilityModes,gainModes,type RfMode} from '../../packages/model/projection-version';
import {axisForNewTrace} from '../../packages/model/rf-axis-policy';
import {trace,svg} from '../../packages/chart/xy';import {storeSources,listSources,readSource,Source} from '../../packages/platform/storage';
type Parsed=ParsedView;let workerFallback=false;
const parser=new BrowserParser(()=> (window as Window & {rfParserWorker?:string}).rfParserWorker);
const parsedCache=new ParsedCache(async s=>{const result=await parser.parse(s);workerFallback ||= result.fallback;return result.value});
async function parseAsync(s:Source):Promise<Parsed>{return applyTableEdits(await parsedCache.load(s),s.edits)}
function parsed(s:Source):Parsed{return applyTableEdits(parsedCache.get(s),s.edits)}
const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;const workspace=new WorkspaceController();const styleLibrary=new StyleLibrary();let serial=0;const uid=()=>Date.now().toString(36)+'-'+(++serial).toString(36);const status=$('status'),select=$<HTMLSelectElement>('param'),mode=$<HTMLSelectElement>('mode');
const transaction=new WorkspaceTransaction();
const saveState=new WorkspaceSaveState();
/** Present only in the workbench interface; the classic one runs without it. */
let bench:Bench|undefined;
let lastAction='',saveFailed=false,arrived:string[]=[];
const ACTIONS:Partial<Record<PlotCommand['type'],string>>={add:'新增圖表',duplicate:'複製圖表',remove:'刪除圖表','trace-add':'加入曲線','trace-remove':'移除曲線','trace-view':'換資料或格式','trace-edit':'改曲線樣式','plot-edit':'改圖表設定','marker-add':'加標記'};
/** Revision that matches the project file. Only a file this page can write back to (a handle) counts as saved. */
let fileRevision:number|undefined,fileHandle:localFile.ProjectHandle|undefined,fileName:string|undefined;
function isDirty(){return workspace.revision!==0&&!saveState.isSaved(workspace.revision)&&!(fileHandle&&fileRevision===workspace.revision)}
function beforeUnload(event:BeforeUnloadEvent){if(transaction.busy||isDirty()){event.preventDefault();event.returnValue='';}}
function syncUnloadGuard(){window.removeEventListener('beforeunload',beforeUnload);if(transaction.busy||isDirty())window.addEventListener('beforeunload',beforeUnload);}
// Only the localhost development preview consumes this read-only status.
// A failed or in-flight save never authorizes an automatic page replacement.
(window as Window & {rfPreviewReloadState?:()=> 'busy'|'dirty'|'safe'}).rfPreviewReloadState=()=>transaction.busy?'busy':isDirty()?'dirty':'safe';
function syncSaveState(){bench?.changed();rememberSoon();syncUnloadGuard();syncFileState();const el=$('workspaceSaveState');el.textContent=saveState.isSaved(workspace.revision)?'本機工作區已保存（修訂 '+workspace.revision+'）':workspace.revision===0?'本機工作區尚未保存':'本機工作區有未保存變更（修訂 '+workspace.revision+'）';}
function syncFileState(){
 const name=fileName??'未命名專案',dirty=workspace.revision!==0&&fileRevision!==workspace.revision;
 document.title=(dirty?'● ':'')+name+' — RF Studio';
 $('fileState').textContent=`${fileName?'檔案：':''}${name}${dirty?' ● 尚未儲存':''}`;
 $('headerFile').textContent=name+(dirty?' ●':'');$('statusFile').textContent=name+(dirty?' ● 未儲存':'');
}
function linkFile(handle:localFile.ProjectHandle|undefined,name:string|undefined){fileHandle=handle;fileName=name;}
function pruneCache(){parsedCache.retain(workspace.retainedSources)}
async function workspaceTask(task:()=>Promise<void>){
 if(transaction.busy)return;
 workerFallback=false;
 const panels=Array.from(document.querySelectorAll<HTMLElement>('main > :not(#status)'));
 const prior=panels.map(p=>p.inert);
 try{await transaction.run(async()=>{for(const p of panels)p.inert=true;syncUnloadGuard();status.textContent='工作區處理中…';try{await task()}finally{pruneCache();}})}
 catch(e){status.textContent=String(e)}finally{panels.forEach((p,i)=>p.inert=prior[i]);syncSaveState();const ids=arrived;arrived=[];if(ids.length)bench?.imported(ids)}
}
function option(s:HTMLSelectElement,value:string,label:string){const o=document.createElement('option');o.value=value;o.textContent=label;s.append(o)}
/** DOM controls propose a selection. The controller owns the accepted selection. */
function defaultPreview(s:Source):TraceInput{
 const data=parsed(s),prior=workspace.presentation.view;
 if(data.net){const previous=prior?.mode;const strict=!prior||!rfModes.includes(prior.mode as RfMode)||prior.projectionVersion===2;const candidate=previous&&rfModes.includes(previous as RfMode)?previous:mode.value;const chosen=isRestrictedRfMode(candidate)&&(!strict||isTwoPortMetricMode(candidate)&&data.net.ports!==2)?'phase':candidate;return {sourceId:s.id,param:'0,0',mode:chosen,...(strict?{projectionVersion:2 as const}:{})};}
 return {sourceId:s.id,param:String(Math.min(1,data.table.columns.length-1)),mode:'table:0:0'};
}
function verifyPreview(v:TraceInput){const data=lookupParsedSource(v.sourceId);if(!data)throw Error('圖表來源錯誤');validateSelection(v,data,'xy');}
function renderPreview(){
 const view=workspace.presentation.view,s=workspace.sources.find(v=>v.id===view?.sourceId);
 const sh=$<HTMLSelectElement>('sheet'),x=$<HTMLSelectElement>('xcol'),projection=$<HTMLSelectElement>('projectionVersion');
 sh.replaceChildren();x.replaceChildren();select.replaceChildren();select.disabled=false;sh.hidden=true;x.hidden=true;mode.hidden=false;projection.hidden=true;projection.value='2';
 if(!s||!view){$('chart').replaceChildren();$('title').textContent='直角座標圖';$('info').textContent='尚未選取';$('source').textContent='';return;}
 const data=parsed(s),sel=validateSelection(view,data,'xy');
 if(sel.kind==='network'){
  const {net,i,j}=sel;
  for(let a=0;a<net.ports;a++)for(let b=0;b<net.ports;b++)option(select,a+','+b,`S${a+1},${b+1}`);
  select.value=view.param;mode.value=view.mode;projection.hidden=false;projection.value=String(view.projectionVersion??1);
  for(const opt of Array.from(mode.options))if(isRestrictedRfMode(opt.value))opt.disabled=view.projectionVersion!==2||(isTwoPortMetricMode(opt.value)&&net.ports!==2);
  select.disabled=isTwoPortMetricMode(view.mode);
  $('info').textContent=`${net.ports} 埠 · ${net.freqHz.length} 點 · ${net.z0[0].re} Ω`;
  $('chart').innerHTML=svg(trace(net,i,j,sel.mode,1,sel.policy),sel.mode,'頻率 (GHz)',1e9,rfModeLabels[sel.mode],sel.policy==='engineering-v2');
 }else{
  const {sheet}=tableChoice(view.mode),table=sel.table;
  sh.hidden=!data.sheets||data.sheets.length<2;if(data.sheets)data.sheets.forEach((v,i)=>option(sh,String(i),v.name??`工作表 ${i+1}`));
  sh.value=String(sheet);x.hidden=false;mode.hidden=true;
  table.columns.forEach((v,i)=>{option(select,String(i),v);option(x,String(i),v)});
  select.value=view.param;x.value=String(sel.x);
  $('info').textContent=`${table.columns.length} 欄 · ${table.rows.length} 列`;
  $('chart').innerHTML=svg(table.rows.map(r=>({x:r[sel.x]??NaN,y:r[sel.x]===null?NaN:r[sel.y]??NaN})),'',table.columns[sel.x],1,table.columns[sel.y]);
 }
 $('source').textContent=s.id;$('title').textContent=(isTwoPortMetricMode(view.mode)?rfModeLabels[view.mode]:select.selectedOptions[0]?.textContent)+' · '+sourceLabel(s);
}
function setPreview(view:TraceInput|null){
 workspace.setPresentation({...workspace.presentation,view},verifyPreview);syncSaveState();renderPreview();
}
function activate(s:Source){setPreview(defaultPreview(s))}
function updatePreview(sheetChanged=false){
 if(transaction.busy)return;
 const view=workspace.presentation.view;if(!view)return;
 try{
  const data=lookupParsedSource(view.sourceId);if(!data)throw Error('圖表來源錯誤');
  if(data.net){const strict=$<HTMLSelectElement>('projectionVersion').value==='2';if(!strict&&isRestrictedRfMode(mode.value))throw Error('進階 RF 分析需要工程 V2；請先選擇其他曲線形式');setPreview({sourceId:view.sourceId,param:isTwoPortMetricMode(mode.value)?'0,0':select.value,mode:mode.value,...(strict?{projectionVersion:2 as const}:{})});}
  else{
   const sheet=Number($<HTMLSelectElement>('sheet').value||0),table=data.sheets?.[sheet]??(sheet===0?data.table:undefined);
   if(!table)throw Error('資料欄位錯誤');
   const param=sheetChanged?String(Math.min(1,table.columns.length-1)):select.value;
   const x=sheetChanged?'0':$<HTMLSelectElement>('xcol').value;
   setPreview({...view,param,mode:'table:'+sheet+':'+x});
  }
  refreshSourceManager();
 }catch(e){renderPreview();status.textContent=String(e)}
}
$('sheet').onchange=()=>updatePreview(true);
function refresh(){const s=$<HTMLSelectElement>('current');s.replaceChildren();for(const f of workspace.sources)option(s,f.id,sourceLabel(f));s.value=workspace.presentation.view?.sourceId??'';refreshSourceManager();}
function reconcileActive(){if(!workspace.presentation.view&&workspace.sources.length)activate(workspace.sources[0]);else renderPreview();}
function refreshAfterSourceChange(){reconcileActive();pruneCache();syncHistory();refresh();}
function removeSources(ids:readonly string[]){if(transaction.busy||!ids.length)return;try{workspace.validateRemoval(ids);if(!confirm(`移除 ${ids.length} 個工作區來源？可復原；原始檔與本機備份不會刪除。`))return;workspace.remove(ids);refreshAfterSourceChange();status.textContent='已移除工作區來源；歷史仍保留原檔與解析快取，可復原'}catch(e){status.textContent=String(e)}}
const sourceManager=new SourceManager($('sourceManager'),{
 lookup:lookupParsedSource,
 bandStats(id,sheet,x,ys,bands){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetBandStatsMany(t,x,ys,bands),csv=worksheetCsv(q);await load('band-stats-'+ys.join('-')+'-'+id+'-sheet'+(sheet+1)+'.csv',new TextEncoder().encode(csv).buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立多欄頻段統計工作表；'+q.channelColumns.length+' 欄，'+q.rows.length+' 頻段。';});},
 resample(id,sheet,x,ys,count,options){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetResampleMany(t,x,ys,count,options),csv=worksheetCsv(q);await load('resampled-'+ys.join('-')+'-'+id+'-sheet'+(sheet+1)+'.csv',new TextEncoder().encode(csv).buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立等距重採樣工作表；'+q.channelColumns.length+' 欄，'+q.rows.length+' 點。';});},
 baseline(id,sheet,x,ys,bands,degree){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetBaselineMany(t,x,ys,bands,degree),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('結果過大');await load('baseline-'+degree+'-'+ys.join('-')+'-'+id+'-sheet'+(sheet+1)+'.csv',new TextEncoder().encode(csv).buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立多欄基線校正工作表；'+q.channelColumns.length+' 欄，'+q.rows.length+' 筆。';});},
 integrate(id,sheet,x,ys,lo,hi){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetIntegralMany(t,x,ys,lo,hi),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('結果過大');await load('multi-integral-'+ys.join('-')+'-'+id+'-sheet'+(sheet+1)+'.csv',new TextEncoder().encode(csv).buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立多欄累積積分工作表；'+q.channelColumns.length+' 欄，'+q.rows.length+' 筆。';});},
 smooth(id,sheet,x,ys,window){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetSmoothMany(t,x,ys,window),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('結果過大');await load('smooth-'+window+'-'+ys.join('-')+'-'+id+'-sheet'+(sheet+1)+'.csv',new TextEncoder().encode(csv).buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立平滑及微分工作表；'+q.channelColumns.length+' 欄，'+q.rows.length+' 筆。';});},
 peaks(id,sheet,x,ys,prominence){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetPeaksMany(t,x,ys,prominence);if(!q.rows.length)throw Error('沒有符合條件的峰值');const csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('結果過大');await load('peaks-'+ys.join('-')+'-'+id+'-sheet'+(sheet+1)+'.csv',new TextEncoder().encode(csv).buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立峰值結果工作表；'+q.channels.length+' 欄，'+q.totalPeaks+' 個峰值。';});},
 crossSpectrum(id,sheet,x,a,b,window,demean,length,overlap){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetCrossSpectrum(t,x,a,b,window,demean,length,overlap),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('互頻譜資料過大');const bytes=new TextEncoder().encode(csv);await load('cross-spectrum-'+window+'-'+length+'-'+overlap+'-'+a+'-'+b+'-'+id+'-sheet'+(sheet+1)+'.csv',bytes.buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立互頻譜工作表；'+q.segments+' 區段；'+q.missing+' 頻點相干性無定義。';});},
 transferSpectrum(id,sheet,x,a,b,window,demean,length,overlap){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetTransferEstimate(t,x,a,b,window,demean,length,overlap),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('傳遞函數資料過大');const bytes=new TextEncoder().encode(csv);await load('transfer-spectrum-'+window+'-'+length+'-'+overlap+'-'+a+'-'+b+'-'+id+'-sheet'+(sheet+1)+'.csv',bytes.buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立傳遞函數估計工作表；'+q.segments+' 區段；'+q.missing+' 頻點至少一項幅度估計無定義。';});},
 correlation(id,sheet,x,a,b,demean,maxLag){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetCrossCorrelation(t,x,a,b,demean,maxLag),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('互相關資料過大');const bytes=new TextEncoder().encode(csv);await load('cross-correlation-'+maxLag+'-'+(demean?'demean':'raw')+'-'+a+'-'+b+'-'+id+'-sheet'+(sheet+1)+'.csv',bytes.buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立互相關工作表；'+q.rows.length+' 個延遲點；'+q.missing+' 點正規化無定義。';});},
 welch(id,sheet,x,ys,window,demean,length,overlap,average){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetWelchMany(t,x,ys,window,demean,length,overlap,average),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('頻譜資料過大');const bytes=new TextEncoder().encode(csv);await load('welch-'+(average==='median'?'median-':'')+window+'-'+length+'-'+overlap+(ys.length>1?'-multi-'+ys.join('-'):'')+'-'+id+'-sheet'+(sheet+1)+'.csv',bytes.buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立 Welch PSD 工作表；'+q.channelColumns.length+' 欄；'+(q.average==='median'?'中位數（偏差修正）；':'算術平均；')+q.segments+' 個區段，尾端未使用 '+q.unusedTail+' 筆。';});},
 spectrum(id,sheet,x,ys,window,demean){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=worksheetSpectrumMany(t,x,ys,window,demean),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('頻譜資料過大');const bytes=new TextEncoder().encode(csv);await load('fft-'+ys.length+'ch-'+ys.join('-')+'-'+window+(demean?'-demean':'')+'-'+id+'-sheet'+(sheet+1)+'.csv',bytes.buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立獨立 FFT 工作表；'+q.channelColumns.length+' 欄、'+q.count+' 筆輸入、'+q.rows.length+' 筆單邊頻譜，頻率間距 '+q.resolution.toPrecision(8)+'。';});},
 fitSaturation(id,sheet,x,y,min,max){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=fitSaturationWorksheet(t,x,y,min,max),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('擬合資料過大');const bytes=new TextEncoder().encode(csv);await load('saturation-fit-'+id+'-sheet'+(sheet+1)+'.csv',bytes.buffer);if(status.textContent?.startsWith('已解析'))status.textContent='飽和指數擬合：A='+q.amplitude.toPrecision(9)+'；k='+q.rate.toPrecision(9)+'；SSE='+q.sse.toPrecision(9)+'。'+(q.boundary?'速率在搜尋邊界附近。':'有限範圍候選。')+'已建立結果工作表。';});},
 fitWorksheet(id,sheet,x,y,degree){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const quadratic=degree===2?fitQuadraticWorksheet(t,x,y):undefined,q=quadratic??fitLinearWorksheet(t,x,y),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('擬合資料過大');const bytes=new TextEncoder().encode(csv);await load((degree===2?'quadratic-fit-':'linear-fit-')+id+'-sheet'+(sheet+1)+'.csv',bytes.buffer);if(status.textContent?.startsWith('已解析'))status.textContent=(degree===2?'二次擬合：a=':'線性擬合：a=')+q.intercept.toPrecision(8)+'；b='+q.slope.toPrecision(8)+(quadratic?'；c='+quadratic.curvature.toPrecision(8):'')+'；R²='+ (q.rSquared===null?'未定義':q.rSquared.toPrecision(8))+'；殘差 SD='+ (q.residualSD===null?'未定義':q.residualSD.toPrecision(8))+'；有效 '+q.count+' 點。擬合與殘差已建立獨立工作表。';});},

 combineCurves(id,sheet,formula){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const q=combineWorksheetCurves(t,formula),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('結果過大');await load('curve-'+formula.op+'-'+formula.grid+'-'+id+'-sheet'+(sheet+1)+'.csv',new TextEncoder().encode(csv).buffer);});},
 deriveWorksheet(id,sheet,formula){if(transaction.busy)return;void workspaceTask(async()=>{const data=lookupParsedSource(id);if(!data||data.net)throw Error('請選擇工作表');const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);if(!t)throw Error('無效工作表');const derived=deriveWorksheet(t,formula),csv=worksheetCsv(derived);if(csv.length>40_000_000)throw Error('衍生資料過大');const bytes=new TextEncoder().encode(csv);await load('worksheet-'+id+'-sheet'+(sheet+1)+'.csv',bytes.buffer);if(status.textContent?.startsWith('已解析'))status.textContent='已建立衍生工作表；'+derived.missing+' 筆無定義值留空，原始資料保留，可復原';});},

 plotWorksheet(id,sheet,x,ys){if(transaction.busy)return;try{
  const data=lookupParsedSource(id),s=workspace.sources.find(v=>v.id===id);if(!s||!data||data.net)throw Error('請選擇工作表');
  const t=data.sheets?.[sheet]??(sheet===0?data.table:undefined);
  if(!t||!Number.isInteger(x)||x<0||x>=t.columns.length||!ys.length||ys.some(y=>!Number.isInteger(y)||y<0||y>=t.columns.length||y===x)||new Set(ys).size!==ys.length)throw Error('無效 X/Y 欄位');
  const p:Plot={id:uid(),title:sourceLabel(s)+' · '+(t.name??'Worksheet'),kind:'xy',grid:'z',traces:ys.map((y,i)=>({id:uid(),sourceId:id,param:String(y),mode:'table:'+sheet+':'+x,name:t.columns[y],color:originPalette[i%originPalette.length]})),markers:[],settings:originPlotSettings()};
  if(dispatchPlotCommand({type:'add',plot:p},p.id)){navigateWorkspace('#plotWorkspace');status.textContent='已由工作表建立 '+ys.length+' 條曲線，可復原；原始資料未變更';}
 }catch(e){status.textContent=String(e)}},

 select(id){if(transaction.busy||workspace.presentation.view?.sourceId===id)return;const s=workspace.sources.find(v=>v.id===id);if(s){activate(s);refresh()}},
 rename(id,value){if(transaction.busy)return;try{workspace.rename(id,value);refreshAfterSourceChange();status.textContent='顯示名稱已更新，可復原；請儲存專案'}catch(e){status.textContent=String(e)}},
 remove(id){removeSources([id])},
 removeBatch(ids){removeSources(ids)},
 undo(){moveHistory('undo')},redo(){moveHistory('redo')},
 clearHistory(){if(transaction.busy||!confirm('清除工作區的復原與重做紀錄？目前來源及圖表不會改變；已移除來源的快取將釋放。'))return;workspace.clearHistory();pruneCache();syncHistory();refreshSourceManager();status.textContent='已清除工作區歷史'},
 replace(from,to){if(transaction.busy)return;try{
  const byId=new Map(workspace.sources.map(s=>[s.id,s]));const a=byId.get(from),b=byId.get(to);if(!a||!b)throw Error('來源不存在');
  const staged=stageSourceReplacement(workspace.plots,from,to,id=>{const s=byId.get(id);return s?parsed(s):undefined});
  if(!confirm(`將 ${sourceLabel(a)} 替換為 ${sourceLabel(b)}？影響 ${staged.plotCount} 張圖、${staged.traceCount} 條曲線、${staged.markerCount} 個標記。標記數值將重新計算；原檔與曲線名稱保留。`))return;
  if(!dispatchPlotCommand({type:'replace',plots:staged.plots}))return;status.textContent=`已替換 ${staged.plotCount} 張圖、${staged.traceCount} 條曲線；原始檔保留，可復原`;
 }catch(e){status.textContent='替換失敗：'+String(e)}},
 download(id){if(transaction.busy)return;const s=workspace.sources.find(v=>v.id===id);if(s)download(new Blob([s.bytes]),s.name)}
});
let refreshNetworkAnalysis:()=>void=()=>{};
function navigateWorkspace(hash:string){document.querySelector<HTMLAnchorElement>('.work-nav a[href="'+hash+'"]')?.click();}
function refreshProjectTree(){
 renderProjectTree({sources:workspace.sources,plots:workspace.plots,active:workspace.presentation.view?.sourceId??'',plotView:workspace.presentation.plotView},{
  selectSource(id){if(transaction.busy)return;try{const s=workspace.sources.find(v=>v.id===id);if(!s)return;if(workspace.presentation.view?.sourceId!==id){activate(s);refresh();}navigateWorkspace('#previewPanel');}catch(e){status.textContent=String(e)}},
  selectPlot(id){if(transaction.busy)return;setPlotView(id);if(workspace.presentation.plotView===id)navigateWorkspace('#plotWorkspace');}
 });
}
function refreshSourceManager(){refreshProjectTree();refreshNetworkAnalysis();const view=workspace.presentation.view,active=view?.sourceId??'';const s=workspace.sources.find(v=>v.id===active);const retained=workspace.retainedSources;sourceManager.update({sources:workspace.sources,plots:workspace.plots,active,usage:sourceUsage(workspace.plots),reason:s?workspace.removalReason(s.id):undefined,retainedCount:retained.length-workspace.sources.length,retainedBytes:retained.reduce((n,s)=>n+sourceByteLength(s),0)-workspace.sources.reduce((n,s)=>n+sourceByteLength(s),0),data:s?parsed(s):undefined,sheet:view?.mode.startsWith('table:')?tableChoice(view.mode).sheet:0,canClearHistory:workspace.canUndo||workspace.canRedo,canUndo:workspace.canUndo,canRedo:workspace.canRedo});}
async function loadBatch(files:readonly ImportFile[]){if(!files.length)return;try{const staged=await stageSources(workspace.retainedSources,files,parseAsync);if(!staged.active)return;const view=defaultPreview(staged.active);validateSelection(view,parsed(staged.active),'xy');lastAction='匯入檔案';workspace.importSelected(staged.selected,view);arrived=staged.selected.map(s=>s.id);renderPreview();pruneCache();syncHistory();refresh();try{await storeSources(staged.selected);const made=hasGeneratedColumns(parsed(staged.active).table?.columns??[])?'；第一列是數字，已當成資料並自動命名欄位':'';status.textContent='已解析並保存原始檔'+made+(workerFallback?'（Worker 備援模式）':'')}catch{status.textContent='已解析；永久儲存失敗，請匯出專案備份'+(workerFallback?'（Worker 備援模式）':'')}}catch(e){status.textContent='匯入失敗：'+(e as Error).message}}
async function load(name:string,bytes:ArrayBuffer){await loadBatch([{name,size:bytes.byteLength,arrayBuffer:async()=>bytes}])}

$<HTMLInputElement>('file').onchange=e=>{const input=e.target as HTMLInputElement,files=Array.from(input.files??[]);input.value='';return workspaceTask(()=>loadBatch(files))};select.onchange=mode.onchange=$('xcol').onchange=$('projectionVersion').onchange=()=>updatePreview();$('current').onchange=()=>{if(transaction.busy)return;const s=workspace.sources.find(s=>s.id===$<HTMLSelectElement>('current').value);if(s){activate(s);refreshSourceManager()}};$('demo').onclick=()=>workspaceTask(()=>load('示範.s2p',new TextEncoder().encode('# RI GHz S R 75\n1 .1 0 .8 0 .02 0 .2 0\n2 .05 0 .6 0 .02 0 .3 0\n3 .2 0 .4 0 .01 0 .1 0').buffer));$('export').onclick=()=>{const el=$('chart').querySelector('svg');if(el)download(new Blob([el.outerHTML],{type:'image/svg+xml'}),'rf-chart.svg')};
$('saved').onclick=()=>workspaceTask(async()=>{try{const sel=$<HTMLSelectElement>('savedList');sel.replaceChildren();for(const s of await listSources())option(sel,s.id,s.name);status.textContent='已讀取清單'}catch(e){status.textContent=String(e)}});$('restore').onclick=()=>workspaceTask(async()=>{try{const s=await readSource($<HTMLSelectElement>('savedList').value);if(!s)throw Error('來源不存在或完整性錯誤');await load(s.name,s.bytes)}catch(e){status.textContent=String(e)}});
$('saveProject').onclick=()=>workspaceTask(async()=>{try{const snapshot=workspace.snapshot();for(const p of snapshot.plots)validateMarkers(p,resolvePlot(p,snapshot.sources));const archive=await packJsonProject([...snapshot.sources],snapshot.plots,snapshot.view,snapshot.plotView,snapshot.overviewColumns,snapshot.diagram);download(archive,'RF_Studio.rfproject');status.textContent='已匯出 JSON 專案'}catch(e){status.textContent='專案匯出失敗：'+String(e)}});
$('saveBinary').onclick=()=>workspaceTask(async()=>{const b=$<HTMLButtonElement>('saveBinary');if(b.disabled)return;b.disabled=true;try{const snapshot=workspace.snapshot();for(const p of snapshot.plots)validateMarkers(p,resolvePlot(p,snapshot.sources));const archive=await packBinary([...snapshot.sources],snapshot.plots,snapshot.view,snapshot.plotView,snapshot.overviewColumns,snapshot.diagram);download(archive,'RF_Studio.rfproject');status.textContent='已匯出二進位專案'}catch(e){status.textContent='專案匯出失敗：'+String(e)}finally{b.disabled=false}});
/** A restore is staged and verified before replacing the live project. */
function publishLoadedProject(a:Awaited<ReturnType<typeof unpackProject>>){
 linkFile(undefined,undefined);fileRevision=undefined;recentId=uid();recentRevision=-1;
 workspace.reset(a.sources,a.plots,{view:a.view,plotView:a.plotView,overviewColumns:a.overviewColumns??1},'diagram' in a?a.diagram:undefined);
 saveState.invalidate();syncSaveState();sourceManager.resetSelection();clearViewportTools();renderPreview();renderPlots();refresh();
}
async function saveCheckpoint(){
 const snapshot=workspace.snapshot();for(const p of snapshot.plots)validateMarkers(p,resolvePlot(p,snapshot.sources));
 try{
  const result=await saveWorkspace(snapshot,saveState.generation);
  saveState.acknowledge(result.generation,result.revision);saveFailed=false;syncSaveState();
  status.textContent='本機工作區保存成功，已讀回驗證';
 }catch(e){saveFailed=true;if(e instanceof WorkspaceReadbackError)saveState.invalidate();throw e;}
}
$('saveWorkspace').onclick=()=>workspaceTask(async()=>{
 try{await saveCheckpoint()}catch(e){status.textContent='本機工作區保存失敗：'+String(e);}
});
/** Ask only after the candidate has passed preflight. Saving must succeed before
 * replacement; cancel never changes the engineering state or its history. */
async function authorizeProjectReplacement():Promise<boolean>{
 if(!isDirty())return true;
 const action=await chooseReplacement();
 if(action==='cancel')return false;
 if(action==='save'){await saveCheckpoint();if(isDirty())throw Error('工作區仍有未保存變更');}
 return true;
}
function chooseReplacement():Promise<'save'|'discard'|'cancel'>{
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.id='unsavedWorkspaceDialog';dialog.setAttribute('aria-labelledby','unsavedWorkspaceTitle');
  const title=document.createElement('h2');title.id='unsavedWorkspaceTitle';title.textContent='工作區有未保存變更';
  const detail=document.createElement('p');detail.textContent='開啟其他專案會取代目前工作區。可先保存本機工作區、捨棄變更或取消。';
  const actions=document.createElement('div');actions.className='unsaved-actions';
  for(const [value,label] of [['save','保存後開啟'],['discard','捨棄後開啟'],['cancel','取消']] as const){
   const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.action=value;b.onclick=()=>dialog.close(value);if(value==='cancel')b.autofocus=true;actions.append(b);
  }
  dialog.append(title,detail,actions);document.body.append(dialog);
  dialog.addEventListener('close',()=>{const v=dialog.returnValue;dialog.remove();resolve(v==='save'||v==='discard'?v:'cancel')},{once:true});
  dialog.showModal();
 });
}
$('restoreWorkspace').onclick=()=>{
 if(transaction.busy)return;
 if(isDirty()&&!confirm('還原本機工作區會取代目前未保存變更，確定繼續？'))return;
 return workspaceTask(async()=>{
  try{
   const stored=await readWorkspace();if(!stored)throw Error('尚無本機工作區');
   await preparePlotLoad(stored.project,parseAsync);
   publishLoadedProject(stored.project);saveState.acknowledge(stored.generation,workspace.revision);syncSaveState();
   status.textContent='本機工作區還原成功，完整性驗證通過';
  }catch(e){status.textContent='本機工作區還原失敗：'+String(e);}
 });
};
$('recoverWorkspace').onclick=()=>{
 if(transaction.busy||!confirm('復原上一版會取代目前工作區，但不會直接覆寫本機保存。確認繼續？'))return;
 return workspaceTask(async()=>{
  try{
   const stored=await readPreviousWorkspace();if(!stored)throw Error('尚無上一版備份');
   await preparePlotLoad(stored.project,parseAsync);
   publishLoadedProject(stored.project);saveState.recover(stored.expectedGeneration);syncSaveState();
   status.textContent='已復原上一版；尚未保存，請確認後保存本機工作區';
  }catch(e){status.textContent='上一版復原失敗：'+String(e);}
 });
};
$<HTMLInputElement>('project').onchange=e=>{const input=e.target as HTMLInputElement,f=input.files?.[0];input.value='';if(!f)return;return workspaceTask(async()=>{try{const a=await unpackProject(f);await preparePlotLoad(a,parseAsync);if(!await authorizeProjectReplacement()){status.textContent='已取消開啟專案';return;}publishLoadedProject(a);linkFile(undefined,f.name);fileRevision=workspace.revision;saveState.invalidate();syncSaveState();status.textContent='專案完整性驗證通過，已載入'}catch(e){status.textContent='專案載入失敗：'+String(e)}});};
$<HTMLInputElement>('legacy').onchange=e=>{
 const input=e.target as HTMLInputElement,f=input.files?.[0];input.value='';if(!f)return;
 return workspaceTask(async()=>{try{
  if(f.size>LIMITS.legacyBytes)throw Error('舊工作區超過容量限制');
  const bytes=await f.arrayBuffer(),m=await migrateLegacy(JSON.parse(new TextDecoder().decode(bytes)),bytes);
  await preparePlotLoad(m,parseAsync);
  let archive:Blob,format='JSON';
  try{archive=await packJsonProject(m.sources,m.plots,null,m.plotView,m.overviewColumns)}
  catch(e){
   if(!(e instanceof JsonProjectSizeError))throw e;
   archive=await packBinary(m.sources,m.plots,null,m.plotView,m.overviewColumns);
   format='二進位';
  }
  download(archive,'RF_Studio_Migrated.rfproject');
  status.textContent=`已產生遷移專案（${m.plots.length} 張圖，${format}）；原始工作區 SHA-256：${m.originalHash}。${m.warnings.join(' ')}`;
 }catch(e){status.textContent='舊工作區遷移失敗：'+String(e)}});
};
const palette=['#315d89','#b46d60','#548b78','#8568a6','#b18a3d','#287c9b'];
const projectionCache=new ProjectionCache();
function resolvePlot(p:Plot,available=workspace.sources):Curve[]{const byId=new Map(available.map(s=>[s.id,s]));return resolveCurves(p,id=>{const s=byId.get(id);return s?parsed(s):undefined},projectionCache)}
function lookupParsedSource(id:string){const source=workspace.sources.find(s=>s.id===id);return source?parsed(source):undefined}
function btn(label:string,fn:()=>void){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{try{fn()}catch(e){renderPlots();status.textContent=String(e)}};return b}
/** Commands commit engineering state before refreshing the view. A rendering
 * error after commit is reported separately; do not corrupt undo/redo by undoing
 * a successful command just because the adapter failed. */
function dispatchPlotCommand(command:PlotCommand,selectAfter?:string):boolean{
 if(transaction.busy)return false;
 let committed=false;lastAction=ACTIONS[command.type]??'編輯圖表';
 try{
  committed=workspace.executePlotCommand(command,p=>{const curves=resolvePlot(p);validateMarkers(p,curves);renderPlot(p,curves)});
  if(!committed)return true;
  if(selectAfter!==undefined)workspace.setPresentation({...workspace.presentation,plotView:selectAfter},verifyPreview);
  pruneCache();renderPlots();return true;
 }catch(e){status.textContent=(committed?'圖表命令已提交，但介面更新失敗：':'圖表命令失敗：')+String(e);return false;}
}
function setPlotView(id:PlotView){if(transaction.busy)return;try{if(workspace.setPresentation({...workspace.presentation,plotView:id},verifyPreview))renderPlots()}catch(e){status.textContent=String(e)}}
function renderPlots() { const root = $('plots'); const { overviewColumns } = workspace.presentation, plotView = bench ? bench.view() : workspace.presentation.plotView; const fragment = bench && plotView === undefined ? bench.overview() : renderPlotCards({ plots: workspace.plots, sources: workspace.sources, plotView, overviewColumns, styleLibrary, display: bench?.display() }, plotActions); applyOverview(root, overviewColumns, plotView !== undefined); rememberInspectors(root); root.replaceChildren(fragment); restoreInspectors(root); syncHistory(); refreshSourceManager(); $('overviewOptions').replaceChildren(overviewControl(overviewColumns, next => { try {
    workspace.setPresentation({ ...workspace.presentation, overviewColumns: next, plotView: undefined }, verifyPreview);
    renderPlots();
    $('overviewOptions').querySelector('select')?.focus({ preventScroll: true });
}
catch (e) {
    status.textContent = String(e);
} })); renderPlotNavigation($('plotNavigation'), workspace.plots, plotView, id => setPlotView(id), direction => { if (plotView !== undefined)
    dispatchPlotCommand({ type: 'move', id: plotView, direction }); }); }
$('addPlot').onclick=()=>{const p:Plot={id:uid(),title:'圖表 '+(workspace.plots.length+1),kind:'xy',grid:'z',traces:[],markers:[],settings:originPlotSettings()};dispatchPlotCommand({type:'add',plot:p},workspace.presentation.plotView===undefined?undefined:p.id)};



function syncHistory(){syncSaveState();($<HTMLButtonElement>('undoPlot')).disabled=!workspace.canUndo;($<HTMLButtonElement>('redoPlot')).disabled=!workspace.canRedo}
function moveHistory(direction:'undo'|'redo'){if(transaction.busy||!(direction==='undo'?workspace.canUndo:workspace.canRedo))return;workspace[direction]();try{reconcileActive();renderPlots();refreshAfterSourceChange();status.textContent=direction==='undo'?'已復原工作區操作':'已重做工作區操作'}catch(e){status.textContent='歷史已提交，但介面更新失敗：'+String(e)}}
$('undoPlot').onclick=()=>moveHistory('undo');
$('redoPlot').onclick=()=>moveHistory('redo');
syncHistory();
function operationPanel(p:Plot,curves:Curve[]){
  const d=document.createElement('details');const sum=document.createElement('summary');sum.textContent='數據操作與匯出';d.append(sum);
  const r=document.createElement('div');r.className='plot-controls';const a=document.createElement('select'),b=document.createElement('select');a.setAttribute('aria-label','曲線 A');b.setAttribute('aria-label','曲線 B');for(const c of curves){option(a,c.id,c.name);option(b,c.id,c.name)}b.selectedIndex=Math.min(1,curves.length-1);if(p.kind==='xy'){const lower=document.createElement('input'),upper=document.createElement('input');lower.type=upper.type='number';lower.step=upper.step='any';lower.placeholder='分析起點 X';upper.placeholder='分析終點 X';const threshold=document.createElement('input'),direction=document.createElement('select');threshold.type='number';threshold.step='any';threshold.placeholder='Y 門檻';option(direction,'above','≥ 門檻');option(direction,'below','≤ 門檻');const drop=document.createElement('input');drop.type='number';drop.step='any';drop.min='0';drop.value='3';drop.setAttribute('aria-label','相對峰值下降 dB');const bandResult=document.createElement('output');bandResult.setAttribute('aria-live','polite');let bandCsv:string|undefined;const resetBand=()=>{bandCsv=undefined;bandResult.textContent='';};for(const q of [a,lower,upper,drop])q.addEventListener('input',resetBand);r.append(lower,upper,drop,btn('相對峰值頻寬',()=>{resetBand();const c=curves.find(c=>c.id===a.value);if(!c||!lower.value.trim()||!upper.value.trim()||!drop.value.trim()||!/dB/i.test(c.yLabel??''))throw Error('請選擇 dB 曲線並輸入分析範圍與下降量');const q=peakRelativeBandwidth(c.points,lower.valueAsNumber,upper.valueAsNumber,drop.valueAsNumber),primary=q.bands.find(b=>b.containsPeak),freq=/頻率|frequency|Hz/i.test(c.xLabel??'');bandResult.textContent='峰值 '+q.peak.y.toPrecision(7)+' dB @ '+q.peak.x.toPrecision(7)+'；門檻 '+q.level.toPrecision(7)+' dB；符合 '+q.bands.length+' 段；總寬 '+q.totalWidth.toPrecision(7)+'；覆蓋 '+(q.coverage*100).toFixed(2)+'%'+(primary?'；峰值頻段 '+primary.start.toPrecision(7)+'–'+primary.end.toPrecision(7)+(primary.complete?'；寬度 '+primary.width.toPrecision(7):'（邊界截斷，非完整頻寬）')+(freq&&q.completeCoverage&&primary.q!==null?'；Q '+primary.q.toPrecision(7):''):'');bandCsv=worksheetCsv({columns:[(c.xLabel??'X')+' start',(c.xLabel??'X')+' end','Observed width','Center','Threshold dB','Both crossings observed (1/0)','Contains peak (1/0)','Q (complete frequency band only)','Valid coverage fraction'],rows:q.bands.map(b=>[b.start,b.end,b.width,b.center,q.level,Number(b.complete),Number(b.containsPeak),freq&&q.completeCoverage?b.q:null,q.coverage]),missing:0});}),bandResult,btn('匯出相對峰值頻寬 CSV',()=>{if(!bandCsv)throw Error('請先執行相對峰值頻寬');download(new Blob(['\ufeff',bandCsv],{type:'text/csv;charset=utf-8'}),'relative-peak-bandwidth.csv');}),threshold,direction,btn('門檻頻寬工作表',()=>{const c=curves.find(c=>c.id===a.value);if(!c||![lower,upper,threshold].every(v=>v.value.trim()))throw Error('請輸入範圍與門檻');if(/相位|°/i.test(c.yLabel??''))throw Error('相位須先轉為適當連續工程量');const q=thresholdIntervals(c.points,lower.valueAsNumber,upper.valueAsNumber,threshold.valueAsNumber,direction.value as 'above'|'below');if(!q.intervals.length){status.textContent='無符合門檻的非零寬度區間；有效覆蓋 '+(q.coverage*100).toFixed(2)+'%';return;}const csv=worksheetCsv({columns:[(c.xLabel??'X')+' start',(c.xLabel??'X')+' end','Width','Threshold ['+(c.yLabel??'Y')+']','Valid coverage fraction'],rows:q.intervals.map(v=>[v.start,v.end,v.width,threshold.valueAsNumber,q.coverage]),missing:0});if(transaction.busy)return;void workspaceTask(async()=>{await load('threshold-intervals-'+uid()+'.csv',new TextEncoder().encode(csv).buffer);});}),btn('區間統計',()=>{const c=curves.find(c=>c.id===a.value);if(!c||!lower.value.trim()||!upper.value.trim())throw Error('請輸入統計範圍');if(/相位|°/i.test(c.yLabel??''))throw Error('相位須先轉為適當連續工程量');const q=intervalCurveStats(c.points,lower.valueAsNumber,upper.valueAsNumber);status.textContent='Min '+q.min.toPrecision(7)+'；Max '+q.max.toPrecision(7)+'；加權平均 '+q.mean.toPrecision(7)+'；RMS '+q.rms.toPrecision(7)+'；標準差 '+q.std.toPrecision(7)+'；覆蓋 '+(q.coverage*100).toFixed(2)+'%；以顯示 Y 數值計算';}),btn('區間積分',()=>{const c=curves.find(c=>c.id===a.value);if(!c||!lower.value.trim()||!upper.value.trim())throw Error('請輸入積分範圍');if(/dB|相位|°/i.test(c.yLabel??''))throw Error('請先轉換為線性工程量再積分');const q=integrateCurve(c.points,lower.valueAsNumber,upper.valueAsNumber);status.textContent='積分 '+q.integral.toPrecision(8)+'；有效區間平均 '+q.mean.toPrecision(8)+'；覆蓋 '+(q.coverage*100).toFixed(2)+'%；缺值區間未積分';}),btn('建立累積積分工作表',()=>{const c=curves.find(c=>c.id===a.value);if(!c||!lower.value.trim()||!upper.value.trim())throw Error('請輸入積分範圍');if(/dB|相位|°/i.test(c.yLabel??''))throw Error('請先轉換為線性工程量再積分');const q=cumulativeIntegralTable(c.points,lower.valueAsNumber,upper.valueAsNumber,c.xLabel??'X',c.yLabel??'Y'),csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('結果過大');if(transaction.busy)return;void workspaceTask(async()=>{await load('cumulative-integral-'+uid()+'.csv',new TextEncoder().encode(csv).buffer);});}));}
  if(p.kind==='xy'){
   const panel=document.createElement('fieldset');panel.className='analysis-fields';const legend=document.createElement('legend');legend.textContent='濾波器通帶／阻帶規格';panel.append(legend);
   const field=(label:string,value='')=>{const l=document.createElement('label'),f=document.createElement('input');f.type='number';f.step='any';f.value=value;f.setAttribute('aria-label',label);l.append(label,f);panel.append(l);return f;};
   const ps=field('通帶起始 X'),pe=field('通帶結束 X'),s1=field('第一阻帶起始 X'),e1=field('第一阻帶結束 X'),s2=field('第二阻帶起始 X（選填）'),e2=field('第二阻帶結束 X（選填）'),min=field('通帶最低 dB','-3'),ripple=field('通帶最大漣波 dB','1'),stop=field('阻帶最高 dB','-20');
   const result=document.createElement('output');result.setAttribute('aria-live','polite');let saved:string|undefined;
   const reset=()=>{saved=undefined;result.replaceChildren();};for(const input of [a,ps,pe,s1,e1,s2,e2,min,ripple,stop])input.addEventListener('input',reset);
   panel.append(btn('分析濾波器規格',()=>{reset();const c=curves.find(c=>c.id===a.value);
    if(!c||!/dB/i.test(c.yLabel??'')||!/頻率|frequency|Hz/i.test(c.xLabel??'')||![ps,pe,s1,e1,min,ripple,stop].every(f=>f.value.trim())||!!s2.value.trim()!==!!e2.value.trim())throw Error('請選擇頻率對 dB 傳輸曲線，填妥通帶、阻帶及規格（第二阻帶可選）');
    const sb=[{start:s1.valueAsNumber,end:e1.valueAsNumber}];if(s2.value.trim())sb.push({start:s2.valueAsNumber,end:e2.valueAsNumber});
    const q=filterBandCompliance(c.points,{start:ps.valueAsNumber,end:pe.valueAsNumber},sb,{minimumPassDb:min.valueAsNumber,maximumRippleDb:ripple.valueAsNumber,maximumStopDb:stop.valueAsNumber});
    const summary=document.createElement('p');summary.textContent='整體 '+q.verdict+'；以曲線 A 顯示單位 X 與連續 dB 線段分析，缺值不外插。';result.append(summary);
    const t=document.createElement('table'),h=t.createTHead().insertRow();for(const k of ['頻帶','最低 dB','最高 dB','漣波 dB','覆蓋','超限寬度','結果']){const th=document.createElement('th');th.textContent=k;h.append(th);}
    const body=t.createTBody();for(const [i,b] of q.bands.entries()){const row=body.insertRow(),fmt=(n:number|null)=>n===null?'—':n.toPrecision(7);for(const v of [i===0?'通帶':'阻帶 '+i,fmt(b.minDb),fmt(b.maxDb),fmt(b.rippleDb),(100*b.coverage).toFixed(2)+'%',fmt(b.violatedWidth),b.verdict])row.insertCell().textContent=v;}result.append(t);
    saved=worksheetCsv({columns:[(c.xLabel??'X')+' start',(c.xLabel??'X')+' end','Passband (1/0)','Minimum dB','Maximum dB','Ripple dB','Threshold dB','Max ripple dB spec','Coverage','Unobserved width','Threshold violation width','PASS=1 FAIL=0 INCOMPLETE=-1'],rows:q.bands.map(b=>[b.start,b.end,Number(b.role==='pass'),b.minDb,b.maxDb,b.rippleDb,b.thresholdDb,b.role==='pass'?q.limits.maximumRippleDb:null,b.coverage,b.unobservedWidth,b.violatedWidth,b.verdict==='PASS'?1:b.verdict==='FAIL'?0:-1]),missing:0});
   }),result,btn('匯出濾波器規格 CSV',()=>{if(!saved)throw Error('請先完成濾波器規格分析');download(new Blob(['\ufeff',saved],{type:'text/csv;charset=utf-8'}),'filter-band-compliance.csv');}));r.append(panel);
  }
  if(p.kind==='xy'&&p.traces.some(t=>t.mode==='phase-unwrapped')){
   const panel=document.createElement('fieldset');panel.className='analysis-fields';const legend=document.createElement('legend');legend.textContent='電氣延遲／線性相位擬合';panel.append(legend);
   const field=(name:string)=>{const l=document.createElement('label'),f=document.createElement('input');f.type='number';f.step='any';f.setAttribute('aria-label',name);l.append(name,f);panel.append(l);return f;};
   const lo=field('相位擬合起點 GHz'),hi=field('相位擬合終點 GHz'),output=document.createElement('output');output.setAttribute('aria-live','polite');let data:string|undefined;
   const clear=()=>{data=undefined;output.replaceChildren();};for(const f of [a,lo,hi])f.addEventListener('input',clear);
   panel.append(btn('擬合電氣延遲',()=>{clear();const c=curves.find(c=>c.id===a.value),tr=p.traces.find(t=>t.id===a.value);
    if(!c||tr?.mode!=='phase-unwrapped'||!c.xLabel?.includes('GHz')||!lo.value.trim()||!hi.value.trim())throw Error('請選擇已展開的 RF 相位曲線 A，並輸入 GHz 頻帶');
    const q=fitLinearPhaseDelay(c.points,lo.valueAsNumber,hi.valueAsNumber),summary=document.createElement('p');summary.textContent='電氣延遲 '+q.delayPs.toPrecision(8)+' ps；最大相位殘差 '+q.maxResidualDeg.toPrecision(7)+'°；RMS '+q.rmsResidualDeg.toPrecision(7)+'°；峰峰值 '+q.peakToPeakDeg.toPrecision(7)+'°。假設相位展開無混疊；不等同逐頻群延遲。';output.append(summary);
    const host=document.createElement('div'),rp:Plot={id:'delay-fit-residual',title:'移除線性相位後的殘差',kind:'xy',grid:'z',traces:[],markers:[]};host.innerHTML=renderPlot(rp,[{id:'delay-residual',name:'相位殘差',xLabel:'頻率 (GHz)',yLabel:'殘差 (°)',color:'#315d89',points:q.rows.map(r=>({x:r.x,y:r.residualDeg}))}]);output.append(host);
    data=worksheetCsv({columns:['Frequency (GHz)','Observed phase (deg)','Fitted phase (deg)','Phase residual (deg)','Fitted delay (ps)'],rows:q.rows.map(r=>[r.x,r.observedDeg,r.fittedDeg,r.residualDeg,q.delayPs]),missing:0});
   }),output,btn('匯出相位擬合 CSV',()=>{if(!data)throw Error('請先執行電氣延遲擬合');download(new Blob(['\ufeff',data],{type:'text/csv;charset=utf-8'}),'electrical-delay-fit.csv');}),btn('建立相位殘差工作表',()=>{if(!data)throw Error('請先執行電氣延遲擬合');const csv=data;if(transaction.busy)return;void workspaceTask(async()=>{await load('electrical-delay-fit-'+uid()+'.csv',new TextEncoder().encode(csv).buffer);});}));r.append(panel);
  }
  if(p.kind==='xy'&&p.traces.length>=2){
   const panel=document.createElement('fieldset');panel.className='analysis-fields';const legend=document.createElement('legend');legend.textContent='複數 S 參數匹配規格（原始頻點）';panel.append(legend);
   const field=(label:string,value='')=>{const l=document.createElement('label'),f=document.createElement('input');f.type='number';f.step='any';f.value=value;f.setAttribute('aria-label',label);l.append(label,f);panel.append(l);return f;};
   const lo=field('複數匹配起點 GHz'),hi=field('複數匹配終點 GHz'),complex=field('複數差容許值','0.1'),amp=field('幅度差容許值 dB','1'),phase=field('相位差容許值（度）','10'),out=document.createElement('output');let saved:string|undefined;
   const clear=()=>{saved=undefined;out.replaceChildren();};for(const f of [a,b,lo,hi,complex,amp,phase])f.addEventListener('input',clear);
   panel.append(btn('分析複數 S 參數匹配',()=>{clear();const ta=p.traces.find(t=>t.id===a.value),tb=p.traces.find(t=>t.id===b.value);
    if(!ta||!tb||ta===tb||ta.param!==tb.param||!/^\d+,\d+$/.test(ta.param)||ta.projectionVersion!==2||tb.projectionVersion!==2||![lo,hi,complex,amp,phase].every(f=>f.value.trim()))throw Error('選擇兩個不同 RF V2 曲線、相同 Sij 與明示規格');
    const na=lookupParsedSource(ta.sourceId)?.net,nb=lookupParsedSource(tb.sourceId)?.net;if(!na||!nb)throw Error('需要原始量測 SnP');
    const [row,col]=ta.param.split(',').map(Number),q=complexMatchComparison(na,nb,row,col,lo.valueAsNumber*1e9,hi.valueAsNumber*1e9,{complex:complex.valueAsNumber,amplitudeDb:amp.valueAsNumber,phaseDeg:phase.valueAsNumber}),summary=document.createElement('p');
    summary.textContent=q.verdict+'；有效 '+q.valid+'/'+q.rows.length+' 原始頻點；通過 '+q.passed+'；最大複數差 '+(q.maxComplex?.toPrecision(7)??'—')+'；最大幅度差 '+(q.maxAmplitudeDb?.toPrecision(7)??'—')+' dB；最大相位差 '+(q.maxPhaseDeg?.toPrecision(7)??'—')+'°；樣點 RMS '+(q.rmsComplex?.toPrecision(7)??'—')+'。不插值，不代表連續頻帶認證。';out.append(summary);
    const host=document.createElement('div'),rp:Plot={id:'complex-match',title:'原始複數 S 參數差',kind:'xy',grid:'z',traces:[],markers:[]};host.innerHTML=renderPlot(rp,[{id:'delta',name:'複數差',xLabel:'頻率 (GHz)',yLabel:'|ΔS|',color:'#315d89',points:q.rows.map(r=>({x:r.frequencyHz/1e9,y:r.complexDelta??NaN}))},{id:'limit',name:'容許值',xLabel:'頻率 (GHz)',yLabel:'|ΔS|',color:'#b45309',points:[{x:lo.valueAsNumber,y:complex.valueAsNumber},{x:hi.valueAsNumber,y:complex.valueAsNumber}]}]);out.append(host);
    saved=worksheetCsv({columns:['Frequency (Hz)','A real','A imag','B real','B imag','Complex delta','Amplitude delta (dB)','Circular phase delta (deg)','Status (1 pass / 0 fail / -1 missing / -2 invalid)'],rows:q.rows.map(r=>[r.frequencyHz,r.aRe??null,r.aIm??null,r.bRe??null,r.bIm??null,r.complexDelta??null,r.amplitudeDeltaDb??null,r.phaseDeltaDeg??null,r.status==='pass'?1:r.status==='fail'?0:r.status==='missing'?-1:-2]),missing:q.rows.length-q.valid});
   }),btn('分析完整 S 矩陣',()=>{clear();
    const ta=p.traces.find(t=>t.id===a.value),tb=p.traces.find(t=>t.id===b.value);
    if(!ta||!tb||ta.sourceId===tb.sourceId||ta.projectionVersion!==2||tb.projectionVersion!==2||![lo,hi,complex,amp,phase].every(f=>f.value.trim()))throw Error('選擇兩個不同原始 RF V2 網路與明示規格');
    const na=lookupParsedSource(ta.sourceId)?.net,nb=lookupParsedSource(tb.sourceId)?.net;if(!na||!nb)throw Error('需要原始量測 SnP');
    const q=complexMatrixMatchComparison(na,nb,lo.valueAsNumber*1e9,hi.valueAsNumber*1e9,{complex:complex.valueAsNumber,amplitudeDb:amp.valueAsNumber,phaseDeg:phase.valueAsNumber});
    const summary=document.createElement('p');summary.textContent='完整 '+q.ports+' 埠矩陣：'+q.verdict+'；'+q.elements+' 個 S 參數；有效 '+q.valid+'/'+q.total+'；已確認超限 '+q.failed+'；覆蓋 '+(q.coverage*100).toFixed(2)+'%。缺值不插值；未完整覆蓋不代表通過。';out.append(summary);
    const t=document.createElement('table'),h=t.createTHead().insertRow();for(const k of ['S 參數','有效點','超限點','最大 |ΔS|','最大幅度差 dB','最大相位差 °','結果']){const th=document.createElement('th');th.textContent=k;h.append(th);}
    const body=t.createTBody(),fmt=(v:number|null)=>v===null?'—':v.toPrecision(7);
    for(const m of q.comparisons){const row=body.insertRow();for(const v of ['S'+(m.row+1)+','+(m.col+1),m.valid+'/'+m.rows.length,String(m.valid-m.passed),fmt(m.maxComplex),fmt(m.maxAmplitudeDb),fmt(m.maxPhaseDeg),m.verdict])row.insertCell().textContent=v;}out.append(t);
    const host=document.createElement('div'),rp:Plot={id:'complex-matrix-match',title:'所有 S 參數逐點最大複數差',kind:'xy',grid:'z',traces:[],markers:[]};host.innerHTML=renderPlot(rp,[{id:'max-delta',name:'矩陣最大差',xLabel:'頻率 (GHz)',yLabel:'|ΔS|',color:'#315d89',points:q.knots.map(k=>({x:k.frequencyHz/1e9,y:k.maxComplex??NaN}))},{id:'limit',name:'容許值',xLabel:'頻率 (GHz)',yLabel:'|ΔS|',color:'#b45309',points:[{x:lo.valueAsNumber,y:complex.valueAsNumber},{x:hi.valueAsNumber,y:complex.valueAsNumber}]}]);out.append(host);
    saved=worksheetCsv({columns:['S row (1-based)','S column (1-based)','Frequency (Hz)','A real','A imag','B real','B imag','Complex delta','Amplitude delta (dB)','Circular phase delta (deg)','Status (1 pass / 0 fail / -1 missing / -2 invalid)'],rows:q.comparisons.flatMap(m=>m.rows.map(r=>[m.row+1,m.col+1,r.frequencyHz,r.aRe??null,r.aIm??null,r.bRe??null,r.bIm??null,r.complexDelta??null,r.amplitudeDeltaDb??null,r.phaseDeltaDeg??null,r.status==='pass'?1:r.status==='fail'?0:r.status==='missing'?-1:-2])),missing:q.total-q.valid});
   }),out,btn('匯出複數匹配 CSV',()=>{if(!saved)throw Error('請先分析');download(new Blob(['\ufeff',saved],{type:'text/csv;charset=utf-8'}),'complex-s-match.csv');}));r.append(panel);
  }
  if(p.kind==='xy'&&p.traces.some(t=>t.mode==='db')){
   const panel=document.createElement('fieldset');panel.className='analysis-fields';const legend=document.createElement('legend');legend.textContent='頻帶平均傳輸功率';panel.append(legend);
   const field=(label:string)=>{const l=document.createElement('label'),f=document.createElement('input');f.type='number';f.step='any';f.setAttribute('aria-label',label);l.append(label,f);panel.append(l);return f;};
   const lo=field('功率平均起點 GHz'),hi=field('功率平均終點 GHz'),out=document.createElement('output');out.setAttribute('aria-live','polite');let saved:string|undefined;
   const clear=()=>{saved=undefined;out.replaceChildren();};for(const f of [a,lo,hi])f.addEventListener('input',clear);
   panel.append(btn('計算頻帶平均功率',()=>{clear();const c=curves.find(c=>c.id===a.value),t=p.traces.find(t=>t.id===a.value);
    if(!c||t?.mode!=='db'||!c.xLabel?.includes('GHz')||!lo.value.trim()||!hi.value.trim())throw Error('請選擇 RF S 參數 dB 曲線與 GHz 頻帶');
    const q=bandPowerAverage(c.points,lo.valueAsNumber,hi.valueAsNumber);out.textContent=(q.complete?'全頻帶':'覆蓋不足（僅有效區間）')+'；頻率加權平均 '+q.averageDb.toPrecision(8)+' dB；線性功率比 '+(q.linearPowerRatio?.toPrecision(8)??'超出數值範圍')+'；覆蓋 '+(q.coverage*100).toFixed(2)+'%。以 dB 線性插值後積分 10^(dB/10)，不是量測絕對功率。';
    saved=worksheetCsv({columns:['Start (GHz)','End (GHz)','Segment mean power ratio (dB)','Band mean power ratio (dB)','Coverage fraction'],rows:q.rows.map(r=>[r.start,r.end,Number.isFinite(r.meanDb)?r.meanDb:null,q.averageDb,q.coverage]),missing:q.rows.filter(r=>!Number.isFinite(r.meanDb)).length});
   }),out,btn('匯出頻帶平均功率 CSV',()=>{if(!saved)throw Error('請先計算頻帶平均功率');download(new Blob(['\ufeff',saved],{type:'text/csv;charset=utf-8'}),'band-power-average.csv');}));r.append(panel);
  }
  if(p.kind==='xy'&&p.traces.filter(t=>t.mode==='phase-unwrapped').length>=2){
   const panel=document.createElement('fieldset');panel.className='analysis-fields';const legend=document.createElement('legend');legend.textContent='雙曲線相位匹配規格';panel.append(legend);
   const field=(name:string,value='')=>{const l=document.createElement('label'),f=document.createElement('input');f.type='number';f.step='any';f.value=value;f.setAttribute('aria-label',name);l.append(name,f);panel.append(l);return f;};
   const lo=field('相位匹配起點 GHz'),hi=field('相位匹配終點 GHz'),tol=field('相位差容許度（度）','10'),out=document.createElement('output');out.setAttribute('aria-live','polite');let saved:string|undefined,spans:string|undefined;
   const clear=()=>{saved=spans=undefined;out.replaceChildren();};for(const f of [a,b,lo,hi,tol])f.addEventListener('input',clear);
   panel.append(btn('分析相位匹配',()=>{clear();const ca=curves.find(c=>c.id===a.value),cb=curves.find(c=>c.id===b.value),ta=p.traces.find(t=>t.id===a.value),tb=p.traces.find(t=>t.id===b.value);
    if(!ca||!cb||ca===cb||ta?.mode!=='phase-unwrapped'||tb?.mode!=='phase-unwrapped'||!ca.xLabel?.includes('GHz')||ca.xLabel!==cb.xLabel||![lo,hi,tol].every(f=>f.value.trim()))throw Error('請選擇 A、B 兩條不同的已展開 RF 相位曲線並輸入 GHz 頻帶');
    const q=phaseMatchCompliance(ca.points,cb.points,lo.valueAsNumber,hi.valueAsNumber,tol.valueAsNumber),summary=document.createElement('p');summary.textContent=q.verdict+'；最大圓周相位差 '+q.maxErrorDeg.toPrecision(7)+'°；RMS '+q.rmsErrorDeg.toPrecision(7)+'°；超限頻寬 '+q.violatedWidth.toPrecision(7)+' GHz；覆蓋 '+(100*q.coverage).toFixed(2)+'%。假設原始相位展開可靠，不外插缺值。';out.append(summary);
    const host=document.createElement('div'),rp:Plot={id:'phase-match',title:'圓周相位差及容差',kind:'xy',grid:'z',traces:[],markers:[]};host.innerHTML=renderPlot(rp,[{id:'error',name:'相位差絕對值',xLabel:'頻率 (GHz)',yLabel:'相位差 (°)',color:'#315d89',points:q.error},{id:'limit',name:'容差',xLabel:'頻率 (GHz)',yLabel:'相位差 (°)',color:'#b45309',points:[{x:lo.valueAsNumber,y:q.toleranceDeg},{x:hi.valueAsNumber,y:q.toleranceDeg}]}]);out.append(host);
    saved=worksheetCsv({columns:['Frequency (GHz)','Circular phase difference (deg)','Tolerance (deg)'],rows:q.error.map(r=>[r.x,Number.isFinite(r.y)?r.y:null,q.toleranceDeg]),missing:q.error.filter(p=>!Number.isFinite(p.y)).length});spans=worksheetCsv({columns:['Violation start (GHz)','Violation end (GHz)','Width (GHz)','Coverage fraction'],rows:q.violations.map(r=>[r.start,r.end,r.width,q.coverage]),missing:0});
   }),out,btn('匯出相位差曲線 CSV',()=>{if(!saved)throw Error('請先執行相位匹配');download(new Blob(['\ufeff',saved],{type:'text/csv;charset=utf-8'}),'phase-match.csv');}),btn('匯出相位超限區間 CSV',()=>{if(!spans)throw Error('請先執行相位匹配');download(new Blob(['\ufeff',spans],{type:'text/csv;charset=utf-8'}),'phase-match-violations.csv');}));r.append(panel);
  }
  r.append(a,btn('匯出曲線 CSV',()=>{const c=curves.find(c=>c.id===a.value)!;download(new Blob(['\ufeff',curveCsv(c.name,p.kind==='xy'?c.xLabel??'X':'實部',p.kind==='xy'?c.yLabel??'Y':'虛部',c.points)],{type:'text/csv;charset=utf-8'}),'rf-curve.csv')}));
  if(p.kind==='xy'&&curves.length>=2){const l=document.createElement('input'),h=document.createElement('input'),t1=document.createElement('input'),t2=document.createElement('input'),d1=document.createElement('select'),d2=document.createElement('select');for(const [v,label] of [[l,'共同範圍起點'],[h,'共同範圍終點'],[t1,'A 門檻'],[t2,'B 門檻']] as const){v.type='number';v.step='any';v.placeholder=label;}for(const v of [d1,d2]){option(v,'above','≥');option(v,'below','≤');}const tolerance=document.createElement('input');tolerance.type='number';tolerance.step='any';tolerance.min='0';tolerance.placeholder='± 誤差容許值';tolerance.setAttribute('aria-label','雙曲線誤差容許值');const residualResult=document.createElement('output');residualResult.setAttribute('aria-live','polite');let residualCsv:string|undefined,violationCsv:string|undefined;const invalidateResidual=()=>{residualCsv=violationCsv=undefined;residualResult.textContent='';};for(const input of [a,b,l,h,tolerance])input.addEventListener('input',invalidateResidual);r.append(b,l,h,t1,d1,t2,d2,btn('雙曲線共同頻寬',()=>{const x=curves.find(c=>c.id===a.value),y=curves.find(c=>c.id===b.value);if(!x||!y||x.id===y.id||x.xLabel!==y.xLabel||![l,h,t1,t2].every(v=>v.value.trim()))throw Error('選擇不同曲線、相同 X 單位及分析範圍');if([x,y].some(c=>/相位|°/i.test(c.yLabel??'')))throw Error('相位門檻暫不支援');const q=simultaneousThresholdIntervals(x.points,y.points,l.valueAsNumber,h.valueAsNumber,{level:t1.valueAsNumber,direction:d1.value as 'above'|'below'},{level:t2.valueAsNumber,direction:d2.value as 'above'|'below'});status.textContent='共同符合 '+q.intervals.length+' 段；總寬 '+q.matched.toPrecision(8)+'；有效覆蓋 '+(q.coverage*100).toFixed(2)+'%';if(!q.intervals.length)return;const csv=worksheetCsv({columns:[(x.xLabel??'X')+' start',(x.xLabel??'X')+' end','Width','Common valid coverage fraction'],rows:q.intervals.map(v=>[v.start,v.end,v.width,q.coverage]),missing:0});if(transaction.busy)return;void workspaceTask(async()=>{await load('simultaneous-bandwidth-'+uid()+'.csv',new TextEncoder().encode(csv).buffer);});}),tolerance,btn('雙曲線誤差分析',()=>{invalidateResidual();const x=curves.find(c=>c.id===a.value),y=curves.find(c=>c.id===b.value);if(!x||!y||x.id===y.id||x.xLabel!==y.xLabel||x.yLabel!==y.yLabel||![l,h,tolerance].every(v=>v.value.trim()))throw Error('選擇相同 X/Y 單位的不同曲線，輸入共同範圍及誤差容許值');if([x,y].some(c=>/相位|°/i.test(c.yLabel??'')))throw Error('相位須先轉為適當連續工程量');const ta=p.traces.find(t=>t.id===x.id)!,tb=p.traces.find(t=>t.id===y.id)!;if(Boolean(lookupParsedSource(ta.sourceId)?.net)!==Boolean(lookupParsedSource(tb.sourceId)?.net)||ta.projectionVersion!==tb.projectionVersion)throw Error('來源規約不一致');const q=curveResidualAnalysis(x.points,y.points,l.valueAsNumber,h.valueAsNumber,tolerance.valueAsNumber);residualResult.textContent=(q.accepted?'符合':'未符合／覆蓋不足')+'；最大差異 '+q.maxError.toPrecision(8)+' @ '+q.worst.x.toPrecision(8)+'；RMS '+q.stats.rms.toPrecision(8)+'；平均差異 '+q.stats.mean.toPrecision(8)+'；覆蓋 '+(q.stats.coverage*100).toFixed(2)+'%；有效頻段符合 '+(q.compliantFraction*100).toFixed(2)+'%；超差總寬 '+q.violatedWidth.toPrecision(8);residualCsv=worksheetCsv({columns:[x.xLabel??'X','A-B ['+(x.yLabel??'Y')+']','+Tolerance','-Tolerance'],rows:q.residual.map(v=>[v.x,Number.isFinite(v.y)?v.y:null,tolerance.valueAsNumber,-tolerance.valueAsNumber]),missing:q.residual.filter(v=>!Number.isFinite(v.y)).length});violationCsv=worksheetCsv({columns:[(x.xLabel??'X')+' start',(x.xLabel??'X')+' end','Width','Direction (+1/-1)'],rows:[...q.positiveLimitIntervals.map(v=>[v.start,v.end,v.width,1]),...q.negativeLimitIntervals.map(v=>[v.start,v.end,v.width,-1])].sort((a,b)=>a[0]-b[0]),missing:0});}),residualResult,btn('匯出誤差 CSV',()=>{if(!residualCsv)throw Error('請先執行誤差分析');download(new Blob(['\ufeff',residualCsv],{type:'text/csv;charset=utf-8'}),'curve-residual.csv');}),btn('匯出超差頻段 CSV',()=>{if(!violationCsv)throw Error('請先執行誤差分析');download(new Blob(['\ufeff',violationCsv],{type:'text/csv;charset=utf-8'}),'curve-violations.csv');}),btn('曲線交點',()=>{const x=curves.find(c=>c.id===a.value)!,y=curves.find(c=>c.id===b.value)!;if(x.id===y.id||x.xLabel!==y.xLabel||x.yLabel!==y.yLabel||(x.axis??'left')!==(y.axis??'left'))throw Error('請選擇不同曲線，且 X／Y 欄位單位及座標軸需一致');const ta=p.traces.find(t=>t.id===x.id)!,tb=p.traces.find(t=>t.id===y.id)!;if(Boolean(lookupParsedSource(ta.sourceId)?.net)!==Boolean(lookupParsedSource(tb.sourceId)?.net)||ta.projectionVersion!==tb.projectionVersion)throw Error('曲線來源類型或數值規約不一致');if([a.value,b.value].some(id=>['phase','phase-unwrapped'].includes(p.traces.find(t=>t.id===id)?.mode??'')))throw Error('主值相位或展相區段的基準可能產生假交點，暫不支援相位曲線交點');const q=intersections(x.points,y.points);status.textContent=q.points.length||q.coincident.length?`交點：${q.points.slice(0,30).map(v=>`(${v.x.toPrecision(7)}, ${v.y.toPrecision(7)})`).join('、')}；重合區間 ${q.coincident.length} 組${q.points.length>30?'（僅顯示前 30 點）':''}`:'無交點'}));}
  if(p.kind==='xy'&&curves.length>=3){
   const maskLow=document.createElement('select'),maskHigh=document.createElement('select');maskLow.setAttribute('aria-label','規格下限曲線');maskHigh.setAttribute('aria-label','規格上限曲線');
   for(const curve of curves){option(maskLow,curve.id,'下限：'+curve.name);option(maskHigh,curve.id,'上限：'+curve.name);}maskLow.selectedIndex=1;maskHigh.selectedIndex=2;
   const ml=document.createElement('input'),mh=document.createElement('input');ml.type=mh.type='number';ml.step=mh.step='any';ml.placeholder='遮罩起點 X';mh.placeholder='遮罩終點 X';
   const result=document.createElement('output');result.setAttribute('aria-live','polite');let maskCsv:string|undefined,maskDataCsv:string|undefined;
   const reset=()=>{result.textContent='';maskCsv=maskDataCsv=undefined;};for(const input of [a,maskLow,maskHigh,ml,mh])input.addEventListener('input',reset);
   r.append(maskLow,maskHigh,ml,mh,btn('三曲線規格遮罩分析',()=>{
    reset();const s=curves.find(c=>c.id===a.value),l=curves.find(c=>c.id===maskLow.value),u=curves.find(c=>c.id===maskHigh.value);
    if(!s||!l||!u||new Set([s.id,l.id,u.id]).size!==3||![l,u].every(c=>c.xLabel===s.xLabel&&c.yLabel===s.yLabel&&(c.axis??'left')===(s.axis??'left'))||!ml.value.trim()||!mh.value.trim())throw Error('選取不同的訊號 A、下限與上限曲線，單位／軸須相同，且輸入分析範圍');
    if(/相位|°/i.test(s.yLabel??'')||[s,l,u].some(c=>['phase','phase-unwrapped'].includes(p.traces.find(t=>t.id===c.id)?.mode??'')))throw Error('相位須先轉為適當連續工程量');
    const q=curveLimitMask(s.points,l.points,u.points,ml.valueAsNumber,mh.valueAsNumber);
    result.textContent=(q.accepted?'符合全部規格':'不符合／覆蓋不足')+'；有效覆蓋 '+(100*q.coverage).toFixed(2)+'%；有效頻段符合 '+(100*q.fraction).toFixed(2)+'%；低於下限 '+q.belowWidth.toPrecision(7)+'；高於上限 '+q.aboveWidth.toPrecision(7)+'；未覆蓋寬 '+q.unobservedWidth.toPrecision(7)+(q.worst?'；最小裕量 '+q.worst.margin.toPrecision(7)+' @ '+q.worst.x.toPrecision(7):'');
    const states={pass:0,below:-1,above:1,unobserved:2};
    maskCsv=worksheetCsv({columns:[(s.xLabel??'X')+' start',(s.xLabel??'X')+' end','Width','State (-1 below; 0 pass; 1 above; 2 unobserved)'],rows:q.spans.map(v=>[v.start,v.end,v.width,states[v.state]]),missing:0});
    const finite=(n:number)=>Number.isFinite(n)?n:null;
    const data=q.rows.map(v=>[v.x,finite(v.signal),finite(v.lower),finite(v.upper),finite(v.margin)]);
    maskDataCsv=worksheetCsv({columns:[s.xLabel??'X','Signal ['+(s.yLabel??'Y')+']','Lower','Upper','Signed margin'],rows:data,missing:data.reduce((n,row)=>n+row.filter(v=>v===null).length,0)});
   }),result,btn('匯出遮罩結果 CSV',()=>{if(!maskCsv)throw Error('請先執行規格遮罩分析');download(new Blob(['\ufeff',maskCsv],{type:'text/csv;charset=utf-8'}),'curve-limit-mask.csv');}),btn('建立遮罩裕量工作表',()=>{if(!maskDataCsv)throw Error('請先執行規格遮罩分析');if(maskDataCsv.length>40_000_000)throw Error('結果過大');if(transaction.busy)return;const csv=maskDataCsv;void workspaceTask(async()=>{await load('mask-margin-'+uid()+'.csv',new TextEncoder().encode(csv).buffer);});}));
  }
  if(p.kind==='xy'&&curves.length>=2){
   const ensemble=document.createElement('fieldset'),heading=document.createElement('legend');heading.textContent='多曲線統計包絡';ensemble.append(heading);
   const controls=document.createElement('div');controls.className='plot-controls';ensemble.append(controls);
   const runs=document.createElement('select');runs.multiple=true;runs.size=Math.min(6,curves.length);runs.setAttribute('aria-label','統計曲線（多選）');for(const c of curves)option(runs,c.id,c.name);
   const policy=document.createElement('select');policy.setAttribute('aria-label','統計頻率網格');option(policy,'exact','精確共點（不插值）');option(policy,'linear','線性插值（不跨缺值、不外推）');
   const count=document.createElement('select');count.setAttribute('aria-label','有效曲線要求');option(count,'all','要求所有選取曲線');option(count,'partial','至少兩條，保留實際數量');
   const lo=document.createElement('input'),hi=document.createElement('input');lo.type=hi.type='number';lo.step=hi.step='any';lo.placeholder='統計起點 X';hi.placeholder='統計終點 X';
   const tolerance=document.createElement('input');tolerance.type='number';tolerance.min='0';tolerance.step='any';tolerance.placeholder='峰峰值容差';tolerance.setAttribute('aria-label','多曲線峰峰值容差');
   const result=document.createElement('output');result.setAttribute('aria-live','polite');let csv:string|undefined;const reset=()=>{csv=undefined;result.textContent='';};for(const field of [runs,policy,count,lo,hi,tolerance])field.addEventListener('input',reset);
   controls.append(runs,policy,count,lo,hi,tolerance,btn('計算統計包絡',()=>{
    reset();const picked=Array.from(runs.selectedOptions,o=>curves.find(c=>c.id===o.value)!);
    if(picked.length<2||picked.length>32||!lo.value.trim()||!hi.value.trim())throw Error('選擇 2–32 條曲線及範圍');
    const first=picked[0];if(picked.some(c=>c.xLabel!==first.xLabel||c.yLabel!==first.yLabel||(c.axis??'left')!==(first.axis??'left')||/相位|°/i.test(c.yLabel??'')||['phase','phase-unwrapped'].includes(p.traces.find(t=>t.id===c.id)?.mode??'')))throw Error('曲線單位／軸需一致，不支援相位統計');
    const q=ensembleCurveStats(picked.map(c=>c.points),lo.valueAsNumber,hi.valueAsNumber,policy.value as 'exact'|'linear',count.value==='all'?picked.length:2);
    const rows=q.rows.map(v=>[v.x,v.count,v.min,v.max,v.mean,v.std]);csv=worksheetCsv({columns:[first.xLabel??'X','Contributors','Min ['+(first.yLabel??'Y')+']','Max','Mean','Sample Std (n-1)'],rows,missing:rows.reduce((n,v)=>n+v.filter(x=>x===null).length,0)});
    result.textContent='共 '+q.rows.length+' 個網格點；'+q.computedRows+' 點可計算；'+q.completeRows+' 點涵蓋全部 '+q.curves+' 條曲線。統計使用顯示單位與樣本標準差（n−1），非連續頻寬。';
   }),btn('檢查重複性容差',()=>{
    reset();const picked=Array.from(runs.selectedOptions,o=>curves.find(c=>c.id===o.value)!);
    if(picked.length<2||picked.length>32||![lo,hi,tolerance].every(v=>v.value.trim()))throw Error('選擇 2–32 條曲線及範圍、峰峰值容差');
    const first=picked[0],t=p.traces.find(v=>v.id===first.id)!;
    if(picked.some(c=>{const trace=p.traces.find(v=>v.id===c.id)!;return c.xLabel!==first.xLabel||c.yLabel!==first.yLabel||(c.axis??'left')!==(first.axis??'left')||/相位|°/i.test(c.yLabel??'')||['phase','phase-unwrapped'].includes(trace.mode??'')||trace.projectionVersion!==t.projectionVersion||Boolean(lookupParsedSource(trace.sourceId)?.net)!==Boolean(lookupParsedSource(t.sourceId)?.net);}))throw Error('曲線單位、軸及數值規約須一致，不支援相位統計');
    const q=ensembleRepeatability(picked.map(c=>c.points),lo.valueAsNumber,hi.valueAsNumber,policy.value as 'exact'|'linear',tolerance.valueAsNumber);
    const rows=q.rows.map(v=>[v.x,v.count,v.min,v.max,v.mean,v.std,v.spread,q.tolerance,v.state==='pass'?0:v.state==='fail'?1:2]);csv=worksheetCsv({columns:[first.xLabel??'X','Contributors','Min ['+(first.yLabel??'Y')+']','Max','Mean','Sample Std (n-1)','Peak-to-peak','Tolerance','State (0 pass / 1 fail / 2 incomplete)'],rows,missing:rows.reduce((n,v)=>n+v.filter(x=>x===null).length,0)});
    result.textContent=(q.accepted?'通過':'未通過／資料不足')+'；'+q.pass+' 點符合、'+q.fail+' 點超差、'+q.unobserved+' 點未完整觀測'+(q.worst?'；最差峰峰值 '+q.worst.spread!.toPrecision(8)+' @ '+q.worst.x.toPrecision(8):'')+'；僅逐點判定，非連續頻寬或不確定度。';
   }),btn('連續重複性頻寬',()=>{
    reset();const picked=Array.from(runs.selectedOptions,o=>curves.find(c=>c.id===o.value)!);
    if(picked.length<2||picked.length>32||![lo,hi,tolerance].every(v=>v.value.trim()))throw Error('選擇 2–32 條曲線及範圍、峰峰值容差');
    if(policy.value!=='linear')throw Error('連續頻寬須明示選擇線性插值規約');
    const first=picked[0],t=p.traces.find(v=>v.id===first.id)!;
    if(picked.some(c=>{const trace=p.traces.find(v=>v.id===c.id)!;return c.xLabel!==first.xLabel||c.yLabel!==first.yLabel||(c.axis??'left')!==(first.axis??'left')||/相位|°/i.test(c.yLabel??'')||['phase','phase-unwrapped'].includes(trace.mode??'')||trace.projectionVersion!==t.projectionVersion||Boolean(lookupParsedSource(trace.sourceId)?.net)!==Boolean(lookupParsedSource(t.sourceId)?.net);}))throw Error('曲線單位、軸及數值規約須一致，不支援相位統計');
    const q=ensembleRepeatabilityBandwidth(picked.map(c=>c.points),lo.valueAsNumber,hi.valueAsNumber,tolerance.valueAsNumber);
    const rows=q.spans.map(v=>[v.start,v.end,v.width,v.state==='pass'?0:v.state==='fail'?1:2,tolerance.valueAsNumber]);csv=worksheetCsv({columns:[(first.xLabel??'X')+' start',(first.xLabel??'X')+' end','Width','State (0 pass / 1 fail / 2 unobserved)','Peak-to-peak tolerance'],rows,missing:0});
    result.textContent=(q.accepted?'全區間通過':'未通過／資料不足')+'；符合總寬 '+q.passWidth.toPrecision(8)+'、超差 '+q.failWidth.toPrecision(8)+'、未觀測 '+q.unobservedWidth.toPrecision(8)+'；分段線性假設，非物理不確定度。';
   }),result,btn('匯出統計包絡 CSV' ,()=>{if(!csv)throw Error('請先計算統計包絡');download(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),'curve-ensemble.csv');}),btn('建立統計包絡工作表',()=>{if(!csv)throw Error('請先計算統計包絡');if(csv.length>40_000_000)throw Error('結果過大');if(transaction.busy)return;const value=csv;void workspaceTask(async()=>{await load('curve-ensemble-'+uid()+'.csv',new TextEncoder().encode(value).buffer);});}));d.append(ensemble);
  }
  if(p.kind==='xy'&&curves.length>=2){const op=document.createElement('select');op.setAttribute('aria-label','曲線運算');for(const [v,l] of [['add','A + B'],['sub','A − B'],['mul','A × B'],['div','A ÷ B']])option(op,v,l);const alignPolicy=document.createElement('select');alignPolicy.setAttribute('aria-label','比較網格');option(alignPolicy,'exact','精確共點');option(alignPolicy,'linear','共同頻帶線性插值');const derivedTrace=()=>{const x=p.traces.find(t=>t.id===a.value),y=p.traces.find(t=>t.id===b.value);if(!x||!y||x.id===y.id||x.derivation||y.derivation)throw Error('請選擇兩條不同的原始曲線（暫不支援連鎖運算）');const symbol={add:'+',sub:'−',mul:'×',div:'÷'}[op.value as MathOp];const input=(t:typeof x)=>({sourceId:t.sourceId,param:t.param,mode:t.mode,...(t.projectionVersion===2?{projectionVersion:2 as const}:{})});const t={...x,id:uid(),name:`${x.name} ${symbol} ${y.name}`,color:palette[p.traces.length%palette.length],hidden:false,derivation:{version:1 as const,op:op.value as MathOp,a:input(x),b:input(y)}};return t;};r.append(op,alignPolicy,btn('建立對齊比較工作表',()=>{const x=curves.find(c=>c.id===a.value),y=curves.find(c=>c.id===b.value);if(!x||!y||x.id===y.id||x.xLabel!==y.xLabel||x.yLabel!==y.yLabel||(x.axis??'left')!==(y.axis??'left'))throw Error('X/Y 單位及座標軸須一致');const ta=p.traces.find(t=>t.id===x.id)!,tb=p.traces.find(t=>t.id===y.id)!;if(ta.derivation||tb.derivation||Boolean(lookupParsedSource(ta.sourceId)?.net)!==Boolean(lookupParsedSource(tb.sourceId)?.net)||ta.projectionVersion!==tb.projectionVersion||[ta.mode,tb.mode].some(m=>['phase','phase-unwrapped'].includes(m??'')))throw Error('僅支援規約一致的原始非相位曲線');const q=alignedCurveTable(x.points,y.points,x.xLabel??'X',x.yLabel??'Y',alignPolicy.value as 'exact'|'linear');if(!q.rows.some(r=>r[1]!==null&&r[2]!==null))throw Error('沒有共同有效資料');const csv=worksheetCsv(q);if(csv.length>40_000_000)throw Error('結果過大');if(transaction.busy)return;void workspaceTask(async()=>{await load('aligned-curves-'+uid()+'.csv',new TextEncoder().encode(csv).buffer);});}),btn('建立衍生曲線',()=>{const t=derivedTrace();if(dispatchPlotCommand({type:'trace-add',plotId:p.id,trace:t}))status.textContent='已建立衍生曲線；原始資料未變更'}),btn('建立運算結果工作表',()=>{const t=derivedTrace();const q=resolvePlot({...p,traces:[t],markers:[]})[0];if(!q||!q.points.some(v=>Number.isFinite(v.y)))throw Error('無有效運算結果');const table={columns:[q.xLabel??'X',q.yLabel??'Y'],rows:q.points.map(v=>[v.x,Number.isFinite(v.y)?v.y:null]),missing:q.points.filter(v=>!Number.isFinite(v.y)).length},csv=worksheetCsv(table);if(csv.length>40_000_000)throw Error('結果過大');if(transaction.busy)return;void workspaceTask(async()=>{await load('curve-result-'+t.id+'.csv',new TextEncoder().encode(csv).buffer);});}));}d.append(r);if(p.markers.length)d.append(markerOperations(p,curves,lookupParsedSource,plotActions));return d;
}

async function exportPng(p:Plot,curves:Curve[]){download(new Blob([await pngBytes(p,curves)],{type:'image/png'}),'rf-chart.png')}
$('batchExport').onclick=()=>workspaceTask(async()=>{
 const button=$<HTMLButtonElement>('batchExport');
 button.disabled=true;
 try{
  const format=$<HTMLSelectElement>('batchFormat').value;
  const width=Number($<HTMLInputElement>('exportWidth').value),dpi=Number($<HTMLInputElement>('exportDpi').value);
  const sources=workspace.sources.slice(),encoder=new TextEncoder();
  const {archive,count}=await exportPlotBatch(workspace.plots,format,(plot,kind)=>{
   const curves=resolvePlot(plot,sources);
   return kind==='png'?pngBytes(plot,curves,width,dpi):encoder.encode(svgExport(plot,curves));
  });
  download(new Blob([archive],{type:'application/zip'}),'RF_Studio_Charts.zip');
  status.textContent=`已匯出 ${count} 張圖表`;
 }catch(e){status.textContent='批次匯出失敗：'+String(e)}
 finally{button.disabled=false}
});

const plotActions:PlotRenderActions={
 option,btn,dispatch:dispatchPlotCommand,report:message=>{status.textContent=message},
 resolvePlot,lookupParsedSource,openPlot:setPlotView,available:()=>!transaction.busy,
 refresh:renderPlots,operationPanel,
 addTrace(p){
  const view=workspace.presentation.view;if(!view)throw Error('請先匯入資料');
  const source=workspace.sources.find(s=>s.id===view.sourceId)!;
  const axis=axisForNewTrace(p.traces,view.mode);
  const trace={id:uid(),...view,...(axis==='right'?{axis}:{}),name:sourceLabel(source)+' · '+(isTwoPortMetricMode(view.mode)?rfModeLabels[view.mode]: (select.selectedOptions[0]?.textContent??'')+(isAdvancedPhaseMode(view.mode)?' · '+rfModeLabels[view.mode as RfMode]:'')),color:nextTraceColor(p)};
  dispatchPlotCommand({type:'trace-add',plotId:p.id,trace});
 },
 duplicatePlot(plotId){const id=uid();dispatchPlotCommand({type:'duplicate',id:plotId,newId:id},workspace.presentation.plotView===undefined?undefined:id)},
 exportPng(p,curves){void workspaceTask(async()=>{await exportPng(p,curves);status.textContent='已匯出 PNG'})}
};
refreshNetworkAnalysis=initNetworkAnalysis({sources:()=>workspace.sources,active:()=>workspace.presentation.view?.sourceId??'',lookup:lookupParsedSource,run:workspaceTask,async importKitModels(files){
 const items=files.map(f=>{const bytes=new TextEncoder().encode(f.text).buffer;return {name:f.name,size:bytes.byteLength,arrayBuffer:async()=>bytes,bytes};});
 const ids=await Promise.all(items.map(f=>sha256(f.bytes)));await loadBatch(items);
 if(ids.some(id=>!workspace.sources.some(s=>s.id===id)||!lookupParsedSource(id)?.net))throw Error('候選模型匯入未完整提交');return ids;
},plotMetrics(id,kind){
 const s=workspace.sources.find(s=>s.id===id);if(!s||lookupParsedSource(id)?.net?.ports!==2)return false;
 const p:Plot={id:uid(),title:(kind==='gain'?'Gain':'Stability')+' · '+sourceLabel(s),kind:'xy',grid:'z',traces:(kind==='gain'?gainModes:stabilityModes).map((mode,i)=>({id:uid(),sourceId:id,param:'0,0',mode,projectionVersion:2,name:rfModeLabels[mode],color:palette[i%palette.length]})),markers:[]};
 if(!dispatchPlotCommand({type:'add',plot:p},p.id))return false;navigateWorkspace('#plotWorkspace');return true;
}});

// ---- Project files on disk (Chrome/Edge); other browsers download and upload instead. ----
const suggestedName=()=>fileName&&/\.rfproject$/i.test(fileName)?fileName:'RF_Studio.rfproject';
async function saveToFile(saveAs:boolean){
 if(transaction.busy)return;
 const direct=localFile.supported();let handle=saveAs?undefined:fileHandle;
 if(direct)try{
  // Pickers run first, directly in the user gesture.
  if(!handle){handle=await localFile.pickSave(suggestedName());if(!handle)return}
  else if(!await localFile.ensurePermission(handle,'readwrite')){status.textContent=`沒有寫入 ${handle.name} 的權限；請改用「另存新檔…」`;return}
 }catch(e){status.textContent='無法選擇檔案：'+String(e);return}
 await workspaceTask(async()=>{const name=handle?.name??suggestedName();try{
  const snapshot=workspace.snapshot(),revision=workspace.revision;for(const p of snapshot.plots)validateMarkers(p,resolvePlot(p,snapshot.sources));
  const blob=await packBinary([...snapshot.sources],snapshot.plots,snapshot.view,snapshot.plotView,snapshot.overviewColumns,snapshot.diagram);
  if(handle)await localFile.writeProject(handle,blob);else download(blob,name);
  // A download cannot be verified, so only a file written directly counts as saved.
  linkFile(handle,name);recentRevision=-1;if(handle)fileRevision=revision;saveFailed=false;
  status.textContent=handle?`已儲存到 ${name}（${new Date().toLocaleTimeString()}）`:`已下載專案檔 ${name}`;statusToast(handle?'已儲存':'已下載專案檔');
 }catch(e){
  const stage=e instanceof localFile.ProjectWriteError?e.stage:'before-close';
  // After closing, the file on disk may no longer match the last verified save.
  if(stage!=='before-close')fileRevision=undefined;saveFailed=true;
  const outcome=stage==='readback'?'已寫入但無法驗證，請先確認磁碟上的檔案':stage==='close'?'無法確認寫入結果，請先確認磁碟上的檔案':'儲存失敗，原檔未變更';
  status.textContent=`${name}：${outcome}：`+(e instanceof Error?e.message:String(e));
 }});
}
async function openFromFile(){
 if(transaction.busy)return;
 if(!localFile.supported()){$('project').click();return}
 let handle:localFile.ProjectHandle|undefined;
 try{handle=await localFile.pickOpen()}catch(e){status.textContent='無法開啟檔案：'+String(e);return}
 if(!handle)return;const target=handle;
 await workspaceTask(async()=>{try{
  const a=await unpackProject(await target.getFile());await preparePlotLoad(a,parseAsync);
  if(!await authorizeProjectReplacement()){status.textContent='已取消開啟專案';return}
  publishLoadedProject(a);linkFile(target,target.name);fileRevision=workspace.revision;syncSaveState();
  status.textContent=`已開啟 ${target.name}，專案完整性驗證通過`;
 }catch(e){status.textContent=`開啟 ${target.name} 失敗：`+String(e)}});
}
$('saveFile').onclick=()=>void saveToFile(false);$('saveFileAs').onclick=()=>void saveToFile(true);$('openFile').onclick=()=>void openFromFile();
addEventListener('keydown',e=>{
 if(!(e.ctrlKey||e.metaKey)||e.altKey)return;const k=e.key.toLowerCase();
 if(k==='s'){e.preventDefault();void saveToFile(e.shiftKey)}
 else if(k==='o'&&!e.shiftKey){e.preventDefault();void openFromFile()}
 else if(k==='z'||k==='y'){
  // Text fields keep their own undo; the drawing editor and dialogs handle these keys themselves.
  const t=e.target as Element|null;
  if(t?.closest('input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=range]),textarea,select,[contenteditable=true],#rfVisioPanel,.b-diagram,dialog')||$('workspace').classList.contains('visio-mode'))return;
  const button=$<HTMLButtonElement>(k==='y'||e.shiftKey?'redoPlot':'undoPlot');e.preventDefault();if(!button.disabled)button.click();
 }
});

initRfVisio();initStartPanel(hasWorkspace);initWorkspaceShell();
// Rotating a phone switches the chart layout; leave a field that is being typed in alone.
matchMedia(COMPACT_CHART).addEventListener('change',()=>{if(!transaction.busy&&!document.activeElement?.matches('#plots input,#plots textarea'))renderPlots()});
initTheme();initRibbon(document.querySelector('.brand .version')?.textContent??'');initContextMenu();initInspectorResize();
decorate({file:'import',demo:'demo',openFile:'open',saveFile:'save',saveFileAs:'saveAs',undoPlot:'undo',redoPlot:'redo',addPlot:'chart',export:'export',batchExport:'zip'});
{const src=$('workspaceSaveState'),dst=$('statusSave');const mirror=()=>{dst.textContent=src.textContent??''};new MutationObserver(mirror).observe(src,{childList:true,characterData:true,subtree:true});mirror()}
// Chart-card commands get an icon; the text stays the accessible name.
{const glyph:Record<string,string>={'專注檢視':'focus','加入曲線':'plus','複製':'copy','刪除':'trash','編輯圖表':'edit'};
 const mark=()=>{for(const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#plots .plot-card > .plot-controls > button, #plots .plot-card > button'))){const t=(b.textContent??'').trim();if(!glyph[t]||b.dataset.glyph)continue;b.classList.add('with-icon','card-command');if(t==='加入曲線')b.classList.add('card-primary');if(t==='刪除')b.classList.add('card-danger');b.dataset.glyph=glyph[t]}};
 new MutationObserver(mark).observe($('plots'),{childList:true,subtree:true});mark()}
// ---- Projects used lately: noted by themselves shortly after a change, in this browser only. ----
let recentId=uid(),recentRevision=0,recentTimer=0;
const recentName=()=>(fileName??workspace.sources[0]?.name??workspace.plots[0]?.title??(hasDrawing(workspace.diagram)?workspace.diagram.pages[0].name:'')).replace(/\.[^.]+$/,'')||'未命名';
async function rememberNow(){
 clearTimeout(recentTimer);const revision=workspace.revision;if(revision===recentRevision||!workspace.sources.length&&!workspace.plots.length&&!hasDrawing(workspace.diagram))return;
 // Large projects are left to the explicit save: packing them on every pause would be felt.
 if(workspace.sources.reduce((n,s)=>n+sourceByteLength(s),0)>RECENT_BYTES)return;
 try{
  const id=recentId,name=recentName(),snapshot=workspace.snapshot(),plot=snapshot.plots.find(p=>p.id===snapshot.plotView&&p.traces.length)??snapshot.plots.find(p=>p.traces.length),picture=plot?projectPicture(plot,resolvePlot(plot,snapshot.sources)):diagramPicture(snapshot.diagram);
  await rememberProject({id,name,at:Date.now(),picture,archive:await packBinary([...snapshot.sources],snapshot.plots,snapshot.view,snapshot.plotView,snapshot.overviewColumns,snapshot.diagram)});
  if(id===recentId)recentRevision=revision;bench?.remembered();
 }catch{/* A convenience list; the saved state shown to the user does not depend on it. */}
}
function rememberSoon(){if(!bench||workspace.revision===recentRevision)return;clearTimeout(recentTimer);recentTimer=window.setTimeout(()=>void rememberNow(),1500)}
document.addEventListener('visibilitychange',()=>{if(bench&&document.visibilityState==='hidden')void rememberNow()});
async function openRecent(r:RecentProject):Promise<boolean>{
 let opened=false;
 await workspaceTask(async()=>{try{
  const a=await unpackProject(r.archive);await preparePlotLoad(a,parseAsync);
  if(!await authorizeProjectReplacement())return;
  publishLoadedProject(a);recentId=r.id;recentRevision=workspace.revision;linkFile(undefined,r.name+'.rfproject');syncSaveState();opened=true;
  status.textContent=`已打開 ${r.name}；要存成檔案請按儲存`;
 }catch(e){status.textContent=`打開 ${r.name} 失敗：`+String(e)}});
 return opened;
}
if(document.documentElement.dataset.shell==='bench'){
 bench=initBench({
  sources:()=>workspace.sources,plots:()=>workspace.plots,plotView:()=>workspace.presentation.plotView,
  parsed(id){try{return lookupParsedSource(id)}catch{return undefined}},curves:p=>resolvePlot(p),busy:()=>transaction.busy,
  dispatch:dispatchPlotCommand,openPlot:setPlotView,redraw:renderPlots,
  save(){const r=workspace.revision,kind:SaveKind=saveFailed?'failed':r===0&&!fileName?'empty':fileHandle&&fileRevision===r?'saved':saveState.isSaved(r)?'local':'dirty';return {kind,name:fileName}},
  hasStored:hasWorkspace,recent:{list:listRecent,open:openRecent,current:()=>recentId,async forget(id){await forgetProject(id);if(id===recentId)recentRevision=workspace.revision}},history:()=>({...workspace.historyDepth,last:lastAction}),undo:()=>moveHistory('undo'),redo:()=>moveHistory('redo'),
  rename(id,value){if(transaction.busy)return;try{lastAction='改檔案名稱';workspace.rename(id,value);refreshAfterSourceChange();renderPlots()}catch(e){status.textContent=String(e)}},
  original(id){const s=workspace.sources.find(v=>v.id===id);try{return s&&parsedCache.get(s)}catch{return undefined}},
  editTables(changes,action){if(transaction.busy)return '還在處理上一個動作';
   try{lastAction=action;workspace.editTables(changes,(sources,plots)=>{for(const s of sources)if(changes.has(s.id))parsed(s);for(const p of plots){const curves=resolvePlot(p,sources);validateMarkers(p,curves);renderPlot(p,curves)}});syncHistory();refreshAfterSourceChange();renderPlots();return undefined}
   catch(e){return e instanceof Error?e.message:String(e)}},
  remove:id=>{lastAction='移除檔案';removeSources([id])},downloadSource(id){const s=workspace.sources.find(v=>v.id===id);if(s)download(new Blob([s.bytes]),s.name)},
  async addFile(name,text){
   const bytes=new TextEncoder().encode(text).buffer as ArrayBuffer,id=await sha256(bytes);await workspaceTask(()=>load(name,bytes));return workspace.sources.some(s=>s.id===id)?id:undefined;
  },
  diagram:()=>workspace.diagram,setDiagram(book){if(transaction.busy)return false;if(workspace.setDiagram(book))syncSaveState();return true},
  report:message=>{status.textContent=message},newId:uid,
 });
 plotActions.attach=bench.attach;
}
renderPlots();



