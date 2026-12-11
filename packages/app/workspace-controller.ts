import type {Source} from '../model/source';
import type {Plot} from '../model/plot';
import {checkSourceSizes,validateSourceInfo} from '../model/source-policy';
import {History} from './history';
import {validatePlots} from '../model/plot-validation';
import {applyPlotCommand,type PlotCommand} from './plot-commands';
import {removalReason,renameSource,sourceUsage} from './source-management';

interface Snapshot {sources:Source[];plots:Plot[]}
// Raw bytes have shared ownership within the workspace; only metadata and plots are copied.
// This does not make ArrayBuffer immutable against arbitrary external mutation.
const copy=(s:Snapshot):Snapshot=>({sources:s.sources.map(v=>({...v})),plots:structuredClone(s.plots)});
const signature=(s:Snapshot)=>JSON.stringify([s.sources.map(({id,name,alias})=>[id,name,alias]),s.plots]);
/** One chronological history for source membership, aliases, and plot edits.
 * UI may edit the current plot draft; committed snapshots are isolated from that draft.
 * Removed sources remain available until their last retained history snapshot is released. */
export class WorkspaceController {
 private liveSources:Source[]=[];
 get sources():readonly Source[]{return this.liveSources;}
 plots:Plot[]=[];
 private readonly history:History<Snapshot>;
 private commandRunning=false;
 private assertIdle(){if(this.commandRunning)throw Error('圖表命令正在處理');}
 constructor(limit=50){this.history=new History({sources:[],plots:[]},limit,copy,(a,b)=>signature(a)===signature(b));}
 get canUndo(){return this.history.canUndo;}
 get canRedo(){return this.history.canRedo;}
 get committedPlots(){return this.history.current.plots;}
 get retainedSources():Source[]{
  const all=new Map<string,Source>();
  const add=(sources:readonly Source[])=>{for(const s of sources)if(!all.has(s.id))all.set(s.id,{...s});};
  add(this.sources);this.history.some(s=>{add(s.sources);return false;});return [...all.values()];
 }
 private validate(sources:readonly Source[],plots:readonly Plot[]){
  checkSourceSizes(sources.map(s=>s.bytes.byteLength));const ids=new Set<string>();
  for(const s of sources){validateSourceInfo(s);if(!(s.bytes instanceof ArrayBuffer))throw Error('來源資料格式錯誤');if(ids.has(s.id))throw Error('重複來源識別');ids.add(s.id);}
  for(const id of sourceUsage(plots).keys())if(!ids.has(id))throw Error('圖表來源不存在');
 }
 commit(){this.assertIdle();this.validate(this.sources,this.plots);checkSourceSizes(this.retainedSources.map(s=>s.bytes.byteLength));return this.history.commit({sources:this.liveSources,plots:this.plots});}
 /** Lifecycle commands validate a detached candidate before publishing any history or state.
  * The verifier receives a separate copy of each changed plot; a failing verifier cannot
  * mutate the candidate. Existing mutable UI drafts remain a transitional compatibility path. */
 executePlotCommand(command:PlotCommand,verify:(plot:Plot)=>void):boolean{
  this.assertIdle();
  this.commandRunning=true;
  try{
   const current=this.history.current.plots;
   if(JSON.stringify(this.plots)!==JSON.stringify(current))throw Error('請先完成或取消目前圖表編輯');
   const candidate=validatePlots(applyPlotCommand(current,command),this.sources);
   this.validate(this.sources,candidate);
   checkSourceSizes(this.retainedSources.map(s=>s.bytes.byteLength));
   const previous=new Map(current.map(p=>[p.id,JSON.stringify(p)]));
   for(const p of candidate)if(previous.get(p.id)!==JSON.stringify(p))verify(structuredClone(p));
   const changed=this.history.commit({sources:this.liveSources,plots:candidate});
   if(changed)this.plots=candidate;
   return changed;
  }finally{this.commandRunning=false;}
 }
 private publishSources(next:Source[]){this.assertIdle();this.validate(next,this.plots);const changed=this.history.commit({sources:next,plots:this.plots});this.liveSources=next;return changed;}
 reset(sources=this.sources,plots=this.plots){this.assertIdle();this.validate(sources,plots);const next=copy({sources:[...sources],plots});this.history.reset(next);this.liveSources=next.sources;this.plots=next.plots;}
 clearHistory(){this.assertIdle();this.history.reset({sources:this.liveSources,plots:this.plots});}
 private apply(s:Snapshot){this.liveSources=s.sources;this.plots=s.plots;}
 undo(){this.assertIdle();this.apply(this.history.undo());}
 redo(){this.assertIdle();this.apply(this.history.redo());}
 historicalUsage(id:string){return this.history.some(s=>sourceUsage(s.plots).has(id));}
 removalReason(id:string){return removalReason(id,this.plots,v=>this.historicalUsage(v));}
 rename(id:string,value:string){this.assertIdle();const s=this.sources.find(v=>v.id===id);if(!s)throw Error('來源不存在');const n=renameSource(s,value);return this.publishSources(this.sources.map(v=>v.id===id?n:v));}
 /** Import was staged against the union of live and retained raw sources. Do not revive
  * unrelated removed sources. Reimport of a retained source reuses its original buffer. */
 importSelected(selected:readonly Source[]){this.assertIdle();
  const retained=new Map(this.retainedSources.map(s=>[s.id,s]));const byId=new Map(this.sources.map(s=>[s.id,s]));
  for(const s of selected){validateSourceInfo(s);const known=retained.get(s.id);if(known&&(known.name!==s.name||known.bytes!==s.bytes))throw Error('已保留來源必須沿用原始緩衝區與檔名');if(!known)retained.set(s.id,s);if(!byId.has(s.id))byId.set(s.id,known??s);}
  const next=[...byId.values()];this.validate(next,this.plots);checkSourceSizes([...retained.values()].map(s=>s.bytes.byteLength));return this.publishSources(next);
 }
 /** Atomic preflight: scan current and retained graph references once, including hidden and derived traces. */
 validateRemoval(ids:readonly string[]){
  const unique=new Set(ids),byId=new Map(this.sources.map(s=>[s.id,s])),current=sourceUsage(this.plots),historical=new Set<string>();
  this.history.some(s=>{for(const id of sourceUsage(s.plots).keys())historical.add(id);return false;});
  for(const id of unique){const s=byId.get(id);if(!s)throw Error('來源不存在');const reason=current.has(id)?'目前圖表仍使用此來源（含隱藏與衍生曲線）':historical.has(id)?'復原／重做紀錄仍使用此來源；請先清除圖表歷史':undefined;if(reason)throw Error(`${s.alias??s.name}：${reason}`);}
  return unique;
 }
 remove(ids:readonly string[]){this.assertIdle();const unique=this.validateRemoval(ids);return unique.size?this.publishSources(this.sources.filter(s=>!unique.has(s.id))):false;}
}
