import {validatePlotView,validateOverviewColumns,type OverviewColumns,type PlotView} from '../model/plot-view';
import {sha256,type Source} from '../model/source';
import type {Plot} from '../model/plot';
import {readDiagramsField,type Diagram} from '../diagram/model';
import {checkSourceSizes,LIMITS,validateMetadata,validateSourceInfo,type Archive} from './archive';
import {workspaceMetadata,validateWorkspacePlots} from './workspace';

/**
 * Workspace snapshot manifest: the same metadata a binary project carries, with raw
 * sources referenced by byte SHA-256 instead of embedded. Persisted next to the raw
 * sources so both commit in one storage transaction.
 */
export interface SnapshotEntry {id:string;name:string;alias?:string;length:number}
export type SnapshotManifest = Omit<ReturnType<typeof workspaceMetadata>,'operations'>&ReturnType<typeof validateMetadata>&{sources:SnapshotEntry[]};
export interface RestoredWorkspace {sources:Source[];view:Archive['view'];plots:Plot[];plotView?:PlotView;overviewColumns?:OverviewColumns;diagrams?:Diagram[]}
const encoder=new TextEncoder();

export function snapshotManifest(sources:readonly Source[],plots:Plot[],view:Archive['view'],plotView?:PlotView,overviewColumns?:OverviewColumns,diagrams?:readonly Diagram[]):SnapshotManifest{
 checkSourceSizes(sources.map(s=>s.bytes.byteLength));
 const list=[...sources],metadata=workspaceMetadata(list,plots,plotView,overviewColumns,diagrams),ids=new Set<string>(),entries:SnapshotEntry[]=[];
 for(const s of list){validateSourceInfo(s);if(ids.has(s.id))throw Error('重複來源');ids.add(s.id);entries.push({id:s.id,name:s.name,...(s.alias===undefined?{}:{alias:s.alias}),length:s.bytes.byteLength});}
 const checked=validateMetadata({view,operations:metadata.operations},ids);
 const manifest={...metadata,...checked,sources:entries};
 if(encoder.encode(JSON.stringify(manifest)).byteLength>LIMITS.metadataBytes)throw Error('工作區中繼資料超過容量限制');
 return manifest;
}

/** Validate a stored manifest against raw sources looked up by id; bytes are re-hashed here. */
export async function restoreSnapshot(raw:unknown,lookup:(id:string)=>ArrayBuffer|undefined):Promise<RestoredWorkspace>{
 const a=raw as any;
 if(a?.format!=='RF Studio Project'||![2,3].includes(a.version)||!Array.isArray(a.sources)||a.sources.length>LIMITS.sources)throw Error('不支援的工作區快照格式');
 const ids=new Set<string>(),entries:SnapshotEntry[]=a.sources;
 for(const s of entries){validateSourceInfo(s);if(ids.has(s.id))throw Error('重複來源');if(!Number.isSafeInteger(s.length)||s.length<0)throw Error('快照來源長度錯誤');ids.add(s.id);}
 checkSourceSizes(entries.map(s=>s.length));
 const {view}=validateMetadata(a,ids),sources:Source[]=[];
 for(const s of entries){
  const bytes=lookup(s.id);
  if(!(bytes instanceof ArrayBuffer))throw Error(`快照引用的原始檔不存在：${s.name}`);
  if(bytes.byteLength!==s.length||await sha256(bytes)!==s.id)throw Error(`原始檔完整性錯誤：${s.name}`);
  sources.push({id:s.id,name:s.name,...(s.alias===undefined?{}:{alias:s.alias}),bytes});
 }
 const plots=validateWorkspacePlots(a.plots,a.version,sources),plotView=validatePlotView(a.plotView,plots),overviewColumns=validateOverviewColumns(a.overviewColumns);
 return {sources,view,plots,...readDiagramsField(a),...(overviewColumns===1?{}:{overviewColumns}),...(plotView===undefined?{}:{plotView})};
}
