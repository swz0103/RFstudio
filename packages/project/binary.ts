import {validatePlotView,validateOverviewColumns,type OverviewColumns, type PlotView} from '../model/plot-view';
import {sha256,Source,sourceByteLength,verifiedSourceBlob,ownSource} from '../model/source';
import type {Plot} from '../model/plot';
import {checkSourceSizes,LIMITS,validateMetadata,validateSourceInfo,Archive} from './archive';
import type {DrawingBook} from '../rf-visio/book';
import type {CalibrationSetup} from '../model/calibration-setup';
import {projectCalibration,projectDiagram,workspaceMetadata,validateWorkspacePlots,unpackWorkspace} from './workspace';

// RFSBIN01: 8-byte magic, uint32 LE manifest length, 64 ASCII hex SHA-256,
// UTF-8 manifest, then consecutive uncompressed raw source bytes in manifest order.
// Hashes detect corruption, not authenticity. The manifest's offsets are implicit.
const MAGIC='RFSBIN01', HEADER=76, encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
export async function packBinary(sources:Source[],plots:Plot[],view:Archive['view'],plotView?:PlotView,overviewColumns?:OverviewColumns,diagram?:DrawingBook,calibration?:CalibrationSetup):Promise<Blob>{
 checkSourceSizes(sources.map(s=>sourceByteLength(s)));
 // Snapshot plain source metadata and bytes before any await. Owned sources
 // already share immutable storage, so this adds no copy on workspace export.
 sources=sources.map(ownSource);
 const metadata=workspaceMetadata(sources,plots,plotView,overviewColumns,view,diagram,calibration),ids=new Set<string>(),entries:{id:string;name:string;alias?:string;edits?:Source['edits'];length:number}[]=[],parts:Blob[]=[];
 for(const s of sources){
  validateSourceInfo(s);if(ids.has(s.id))throw Error('重複來源');
  // Hash and Blob construction use the same private immutable snapshot.
  const part=await verifiedSourceBlob(s);
  ids.add(s.id);entries.push({id:s.id,name:s.name,...(s.alias===undefined?{}:{alias:s.alias}),...(s.edits===undefined?{}:{edits:s.edits}),length:part.size});parts.push(part);
 }
 const checked=validateMetadata({view,operations:metadata.operations},ids);
 const manifest=encoder.encode(JSON.stringify({...metadata,...checked,sources:entries}));
 if(manifest.byteLength>LIMITS.metadataBytes)throw Error('專案中繼資料超過容量限制');
 const header=new Uint8Array(HEADER);header.set(encoder.encode(MAGIC));new DataView(header.buffer).setUint32(8,manifest.length,true);header.set(encoder.encode(await sha256(manifest.buffer)),12);
 return new Blob([header,manifest,...parts],{type:'application/octet-stream'});
}
export async function unpackProject(blob:Blob):Promise<{sources:Source[];view:Archive['view'];plots:Plot[];plotView?:PlotView;overviewColumns?:OverviewColumns;diagram?:DrawingBook;calibration?:CalibrationSetup}>{
 if(blob.size>HEADER+LIMITS.metadataBytes+LIMITS.totalBytes)throw Error('專案檔案超過容量限制');
 const prefix=new Uint8Array(await blob.slice(0,8).arrayBuffer());
 if(String.fromCharCode(...prefix)!==MAGIC){
  if(blob.size>LIMITS.legacyBytes)throw Error('舊版 JSON 專案超過容量限制');
  let old:unknown;try{old=JSON.parse(decoder.decode(await blob.arrayBuffer()))}catch{throw Error('這不是 RF Studio 專案檔，或檔案開頭已損壞')}
  return unpackWorkspace(old);
 }
 if(blob.size<HEADER)throw Error('二進位專案標頭截斷');
 const header=await blob.slice(0,HEADER).arrayBuffer(),length=new DataView(header).getUint32(8,true),hash=String.fromCharCode(...new Uint8Array(header,12));
 if(length===0||length>LIMITS.metadataBytes||HEADER+length>blob.size||! /^[0-9a-f]{64}$/.test(hash))throw Error('專案中繼資料長度錯誤');
 const bytes=await blob.slice(HEADER,HEADER+length).arrayBuffer();if(await sha256(bytes)!==hash)throw Error('專案中繼資料雜湊不符');
 const a=JSON.parse(decoder.decode(bytes));
 if(a?.format!=='RF Studio Project'||![2,3,4,5,6,7].includes(a.version)||!Array.isArray(a.sources)||a.sources.length>LIMITS.sources)throw Error('不支援的二進位專案格式');
 const ids=new Set<string>(),entries:{id:string;name:string;alias?:string;edits?:Source['edits'];length:number}[]=a.sources;
 for(const s of entries){validateSourceInfo(s);if(ids.has(s.id))throw Error('重複來源');ids.add(s.id);}
 checkSourceSizes(entries.map(s=>s.length));
 if(HEADER+length+entries.reduce((n,s)=>n+s.length,0)!==blob.size)throw Error('專案來源長度不符');
 const {view}=validateMetadata(a,ids),sources:Source[]=[];let offset=HEADER+length;
 for(const s of entries){const raw=await blob.slice(offset,offset+s.length).arrayBuffer();if(await sha256(raw)!==s.id)throw Error('原始檔雜湊不符');sources.push({id:s.id,name:s.name,...(s.alias===undefined?{}:{alias:s.alias}),...(s.edits===undefined?{}:{edits:s.edits}),bytes:raw});offset+=s.length;}
 const plots=validateWorkspacePlots(a.plots,a.version,sources,view),plotView=validatePlotView(a.plotView,plots),overviewColumns=validateOverviewColumns(a.overviewColumns),diagram=projectDiagram(a),calibration=projectCalibration(a,sources);return {sources,view,plots,...(diagram?{diagram}:{}),...(calibration?{calibration}:{}),...(overviewColumns===1?{}:{overviewColumns}),...(plotView===undefined?{}:{plotView})};
}
