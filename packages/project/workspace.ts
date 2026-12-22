import {validateMarkerNumbers} from '../model/marker';
import {validateRfRadius} from '../model/rf-radius';
import {chartGeometry} from '../model/plot-geometry';
import {validatePlotView,validateOverviewColumns,validateTileLayout,validateAspectRatio,type OverviewColumns, type PlotView} from '../model/plot-view';
import {validateTraceStyle} from '../model/trace-style';
import {validateSettings} from '../model/plot';
import {diagramsField,readDiagramsField,type Diagram} from '../diagram/model';
import type {Plot} from '../model/plot';import {Source} from '../model/source';import {JsonProjectSizeError,LIMITS,pack,unpack,validateMetadata,type Archive} from './archive';
export function validatePlots(raw:unknown,sources:Source[]):Plot[]{if(!Array.isArray(raw))throw Error('圖表格式錯誤');const ids=new Set<string>(),sourceIds=new Set(sources.map(s=>s.id));for(const p of raw){if(!p||typeof p.id!=='string'||!/^[-a-zA-Z0-9_]+$/.test(p.id)||ids.has(p.id)||typeof p.title!=='string'||!['xy','smith','polar'].includes(p.kind)||!['z','y','zy'].includes(p.grid)||!Array.isArray(p.traces)||!Array.isArray(p.markers))throw Error('圖表設定錯誤');ids.add(p.id);validateTileLayout(p.tile);validateAspectRatio(p.aspectRatio);if(p.settings!==undefined){validateSettings(p.settings);validateRfRadius(p.settings.rfRadius,p.kind);}const traces=new Set<string>();for(const t of p.traces){if(!t||typeof t.id!=='string'||!t.id||traces.has(t.id)||!sourceIds.has(t.sourceId)||typeof t.param!=='string'||typeof t.mode!=='string'||typeof t.name!=='string'||!/^#[0-9a-f]{6}$/i.test(t.color))throw Error('曲線設定錯誤');if(t.axis!==undefined&&!['left','right'].includes(t.axis)||t.hidden!==undefined&&typeof t.hidden!=='boolean')throw Error('曲線樣式錯誤');validateTraceStyle(t);if(t.derivation!==undefined){const d=t.derivation;if(!d||p.kind!=='xy'||d.version!==1||!['add','sub','mul','div'].includes(d.op)||! [d.a,d.b].every(v=>v&&sourceIds.has(v.sourceId)&&typeof v.param==='string'&&typeof v.mode==='string')||t.sourceId!==d.a.sourceId||t.param!==d.a.param||t.mode!==d.a.mode)throw Error('衍生曲線來源錯誤')}traces.add(t.id)}for(const m of p.markers)if(!m||!traces.has(m.traceId)||!Number.isSafeInteger(m.index)||m.index<0)throw Error('標記設定錯誤');validateMarkerNumbers(p.markers);if(p.aspectRatio!==undefined){const shown=p.traces.filter((t:Plot['traces'][number])=>!t.hidden);chartGeometry(p,shown.length,shown.some((t:Plot['traces'][number])=>t.axis==='right'));}}return structuredClone(raw) as Plot[]}
export function workspaceMetadata(sources:Source[],plots:Plot[],plotView?:PlotView,overviewColumns?:OverviewColumns,diagrams?:readonly Diagram[]){
 const checked=validatePlots(plots,sources);
 const selection=validatePlotView(plotView,checked);
 const columns=validateOverviewColumns(overviewColumns);
 return {...(columns===1?{}:{overviewColumns:columns}),...(selection===undefined?{}:{plotView:selection}),format:'RF Studio Project' as const,version:checked.some(p=>p.traces.some(t=>t.derivation))?3:2,plots:checked,operations:checked.flatMap(p=>p.traces.map(t=>({sourceId:t.sourceId,algorithm:t.derivation?'curve-math':'plot-view',version:t.derivation?1:2,parameters:{plotId:p.id,traceId:t.id,param:t.param,mode:t.mode,kind:p.kind,grid:p.grid,...(t.derivation?{derivation:JSON.stringify(t.derivation)}:{})}}))),...diagramsField(diagrams)};
}
export function validateWorkspacePlots(raw:unknown,version:number,sources:Source[]){
 if(version!==2&&version!==3)throw Error('不支援的工作區版本');
 const plots=validatePlots(raw,sources);if(version===2&&plots.some(p=>p.traces.some(t=>t.derivation)))throw Error('衍生曲線需要專案格式 V3');return plots;
}
export async function packWorkspace(sources:Source[],plots:Plot[],plotView?:PlotView,overviewColumns?:OverviewColumns,diagrams?:readonly Diagram[]){const meta=workspaceMetadata(sources,plots,plotView,overviewColumns,diagrams);const a=await pack(sources,null);return {...a,...meta};}
/** Encode once, using the exact UTF-8 file size checked by the project reader. */
export async function packJsonProject(sources:Source[],plots:Plot[],view:Archive['view'],plotView?:PlotView,overviewColumns?:OverviewColumns,diagrams?:readonly Diagram[]):Promise<Blob>{
 const archive=await packWorkspace(sources,plots,plotView,overviewColumns,diagrams);
 const metadata=validateMetadata({...archive,view},new Set(archive.sources.map(s=>s.id)));
 const blob=new Blob([JSON.stringify({...archive,...metadata})],{type:'application/json'});
 if(blob.size>LIMITS.legacyBytes)throw new JsonProjectSizeError('JSON 專案匯出後會超過 64 MiB，請使用「儲存」或「下載二進位專案」');
 return blob;
}
export async function unpackWorkspace(raw:unknown){const a=raw as any;if(a?.version===1){const v=await unpack(a);return {...v,plots:[] as Plot[]}}if(a?.version!==2&&a?.version!==3)throw Error('不支援的工作區版本');const v=await unpack({...a,version:1});const plots=validateWorkspacePlots(a.plots,a.version,v.sources),plotView=validatePlotView(a.plotView,plots),overviewColumns=validateOverviewColumns(a.overviewColumns);return {...v,plots,...readDiagramsField(a),...(overviewColumns===1?{}:{overviewColumns}),...(plotView===undefined?{}:{plotView})};}
