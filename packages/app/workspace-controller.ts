import {madeFrom,type Recipe} from '../model/recipe';
import {ownSource,withSourceEdits,withSourceMade,sourceByteLength,sameSourceBytes,type Source} from '../model/source';
import type {Plot,TraceInput} from '../model/plot';
import {defaultPresentation,validatePresentation,reconcilePresentation,type WorkspacePresentation,type WorkspaceSnapshot} from '../model/workspace-state';
import {EDIT_LIMITS,editSize,type TableEdits} from '../model/table-edit';
import {checkSourceSizes,validateSourceInfo} from '../model/source-policy';
import {History} from './history';
import {validatePlots} from '../model/plot-validation';
import {applyPlotCommand,type PlotCommand} from './plot-commands';
import type {DrawingBook} from '../rf-visio/book';
import type {CalibrationSetup} from '../model/calibration-setup';
import {parseTools,type ToolSettings} from '../model/tool-settings';
import {renameSource,sourceUsage,withoutSources} from './source-management';

/** `step` says what was done to get here; it is not part of the state. Settings of the tools are replaced, never changed in place. */
interface Snapshot {sources:Source[];plots:Plot[];tools?:ToolSettings|undefined;step:string}
// Immutable source records share one private raw backing across history.
const copy=(s:Snapshot):Snapshot=>({sources:s.sources.map(ownSource),plots:structuredClone(s.plots),tools:s.tools,step:s.step});
const signature=(s:Snapshot)=>JSON.stringify([s.sources.map(({id,name,alias,edits,made})=>[id,name,alias,edits,made]),s.plots]);
const same=(a:Snapshot,b:Snapshot)=>signature(a)===signature(b)&&(a.tools===b.tools||JSON.stringify(a.tools)===JSON.stringify(b.tools));
/** Rows of one sheet that were put in or taken out. */
export interface RowsMoved{readonly source:string;readonly sheet:number;readonly to:(row:number)=>number|null}
/** Markers stay on the row they were put on, and go with it when it is taken away. */
function followRows(p:Plot,m:RowsMoved):Plot{
 const on=new Set(p.traces.filter(t=>t.sourceId===m.source&&t.mode.startsWith(`table:${m.sheet}:`)&&t.bins===undefined).map(t=>t.id));if(!p.markers.some(q=>on.has(q.traceId)))return p;
 return {...p,markers:p.markers.flatMap(q=>{if(!on.has(q.traceId))return [q];const index=m.to(q.index);return index===null?[]:[{...q,index}]})};
}
/** One chronological history for source membership, aliases, plot edits and settings of the analysis tools.
 * UI receives detached plot snapshots; only commands publish plot changes.
 * Removed sources remain available until their last retained history snapshot is released. */
export class WorkspaceController {
 #presentation=defaultPresentation();
 #revision=0;
 get presentation():WorkspacePresentation{return structuredClone(this.#presentation);}
 get revision(){return this.#revision;}
 snapshot():WorkspaceSnapshot{return {...this.presentation,revision:this.#revision,sources:this.sources,plots:this.plots,diagram:this.#diagram,calibration:this.#calibration,tools:this.#tools};}
 #diagram:DrawingBook|undefined;
 /** The block diagrams of the project. The editor keeps their undo; here they only count as a change to save. */
 get diagram(){return this.#diagram;}
 setDiagram(book:DrawingBook|undefined):boolean{this.assertIdle();if(book===this.#diagram)return false;this.#diagram=book;this.#revision++;return true;}
 #calibration:CalibrationSetup|undefined;
 get calibration(){return this.#calibration;}
 /** Only looking around on the calibration page is `quiet`: kept with the next save, but not a change to save. */
 setCalibration(setup:CalibrationSetup,quiet=false):void{this.assertIdle();this.#calibration=setup;if(!quiet)this.#revision++;}
 #tools:ToolSettings|undefined;
 get tools(){return this.#tools;}
 /** With a name it is a step of the history. `quiet` when nothing worth saving changed. */
 setTools(raw:ToolSettings,step:string|undefined,quiet=false):void{
  this.assertIdle();const tools=parseTools(raw),next={sources:this.liveSources,plots:this.#livePlots,tools,step:step??this.history.now.step};
  if(step===undefined)this.history.amend(next);else if(!this.history.commit(next))return;this.#tools=tools;if(!quiet)this.#revision++;
 }
 #opened=false;
 /** A project was read into this workspace, so nothing in it comes from elsewhere. */
 get opened(){return this.#opened;}
 /** What the next change is called in the history. */
 step='';
 /** What was done last, or undone to get here. */
 get lastStep(){return this.history.now.step;}
 setPresentation(p:WorkspacePresentation,verify:(view:TraceInput)=>void=()=>{}):boolean{
  this.assertIdle();this.commandRunning=true;
  try{const next=validatePresentation(p,this.liveSources,this.#livePlots);
   if(next.view)verify(structuredClone(next.view));
   if(JSON.stringify(next)===JSON.stringify(this.#presentation))return false;
   this.#presentation=next;this.#revision++;return true;
  }finally{this.commandRunning=false;}
 }
 private reconcile(){this.#presentation=reconcilePresentation(this.#presentation,this.liveSources,this.#livePlots);}
 private liveSources:Source[]=[];
 get sources():readonly Source[]{return this.liveSources.slice();}
 #livePlots:Plot[]=[];
 get plots():Plot[]{return structuredClone(this.#livePlots);}
 private readonly history:History<Snapshot>;
 private commandRunning=false;
 private assertIdle(){if(this.commandRunning)throw Error('曲線圖命令正在處理');}
 constructor(limit=50){this.history=new History<Snapshot>({sources:[],plots:[],step:''},limit,copy,same);}
 get historyDepth(){return this.history.depth;}
 get canUndo(){return this.history.canUndo;}
 get canRedo(){return this.history.canRedo;}
 get committedPlots(){return this.history.current.plots;}
 get retainedSources():Source[]{
  const all=new Map<string,Source>();
  const add=(sources:readonly Source[])=>{for(const s of sources)if(!all.has(s.id))all.set(s.id,s);};
  add(this.sources);this.history.some(s=>{add(s.sources);return false;});return [...all.values()];
 }
 private validate(sources:readonly Source[],plots:readonly Plot[]){
  checkSourceSizes(sources.map(sourceByteLength));const ids=new Set<string>();
  for(const s of sources){validateSourceInfo(s);if(ids.has(s.id))throw Error('重複來源識別');ids.add(s.id);}
  if(sources.reduce((n,s)=>n+editSize(s.edits),0)>EDIT_LIMITS.total)throw Error('修改的儲存格太多；請改用貼上成新表格');
  for(const id of sourceUsage(plots).keys())if(!ids.has(id))throw Error('曲線圖來源不存在');
 }
 /** Commands validate a detached candidate before publishing any history or state.
  * The verifier receives a separate copy of each changed plot. */
 executePlotCommand(command:PlotCommand,verify:(plot:Plot)=>void):boolean{
  this.assertIdle();
  this.commandRunning=true;
  try{
   const current=this.history.current.plots;
   const candidate=validatePlots(applyPlotCommand(current,command),this.sources);
   this.validate(this.sources,candidate);
   checkSourceSizes(this.retainedSources.map(sourceByteLength));
   const previous=new Map(current.map(p=>[p.id,JSON.stringify(p)]));
   for(const p of candidate)if(previous.get(p.id)!==JSON.stringify(p))verify(structuredClone(p));
   const changed=this.history.commit({sources:this.liveSources,plots:candidate,tools:this.#tools,step:this.step});
   if(changed){this.#livePlots=candidate;this.reconcile();this.#revision++;}
   return changed;
  }finally{this.commandRunning=false;}
 }
 private publishSources(next:Source[],preview?:TraceInput,plots:Plot[]=this.#livePlots){this.assertIdle();this.validate(next,plots);const admitted=next.map(ownSource);const presentation=preview===undefined?reconcilePresentation(this.#presentation,admitted,plots):validatePresentation({...this.#presentation,view:preview},admitted,plots);const changed=this.history.commit({sources:admitted,plots,tools:this.#tools,step:this.step});if(changed)this.#livePlots=plots;if(changed||JSON.stringify(presentation)!==JSON.stringify(this.#presentation))this.#revision++;this.liveSources=admitted;this.#presentation=presentation;return changed;}
 reset(sources=this.sources,plots=this.#livePlots,presentation:WorkspacePresentation=defaultPresentation(),diagram?:DrawingBook,calibration?:CalibrationSetup,tools?:ToolSettings){this.assertIdle();this.validate(sources,plots);const preferences=validatePresentation(presentation,sources,plots);const next=copy({sources:[...sources],plots:validatePlots(plots,sources),tools:tools&&parseTools(tools),step:''});this.history.reset(next);this.#tools=next.tools;this.#opened=true;this.liveSources=next.sources;this.#livePlots=next.plots;this.#presentation=preferences;this.#diagram=diagram;this.#calibration=calibration;this.#revision++;}
 clearHistory(){this.assertIdle();this.history.reset({sources:this.liveSources,plots:this.#livePlots,tools:this.#tools,step:''});}
 private apply(s:Snapshot){this.liveSources=s.sources;this.#livePlots=s.plots;this.#tools=s.tools;this.reconcile();this.#revision++;}
 /** Both say which step was taken back or done again. */
 undo():string{this.assertIdle();const step=this.lastStep;if(!this.canUndo)return '';this.apply(this.history.undo());return step;}
 redo():string{this.assertIdle();if(!this.canRedo)return '';this.apply(this.history.redo());return this.lastStep;}
 rename(id:string,value:string){this.assertIdle();const s=this.sources.find(v=>v.id===id);if(!s)throw Error('來源不存在');const n=renameSource(s,value);return this.publishSources(this.sources.map(v=>v.id===id?n:v));}
 /** Change the numbers of a table without touching its file. The verifier sees the candidate sources
  * first, so a change that would break a chart is refused as a whole. */
 editTables(changes:ReadonlyMap<string,TableEdits|undefined>,verify:(sources:readonly Source[],plots:readonly Plot[])=>void,moved?:RowsMoved){this.assertIdle();for(const id of changes.keys())if(!this.liveSources.some(v=>v.id===id))throw Error('來源不存在');
  const sources=this.liveSources.map(v=>changes.has(v.id)?withSourceEdits(v,structuredClone(changes.get(v.id))):v),plots=moved?this.#livePlots.map(p=>followRows(p,moved)):this.#livePlots;this.validate(sources,plots);
  verify(sources,structuredClone(this.touched(plots,sources,[...changes.keys()])));return this.publishSources(sources,undefined,plots);
 }
 /** Charts that show one of these files, or a table worked out from one. */
 private touched(plots:readonly Plot[],sources:readonly Source[],ids:readonly string[]):Plot[]{
  const all=new Set(ids);for(let n=-1;n!==all.size;){n=all.size;for(const s of sources)if(s.made&&!s.made.held&&madeFrom(s.made).some(id=>all.has(id)))all.add(s.id)}return plots.filter(p=>[...sourceUsage([p]).keys()].some(id=>all.has(id)));
 }
 /** Say whether a table goes on following the data it was worked out from. */
 setMade(id:string,made:Recipe,verify:(sources:readonly Source[],plots:readonly Plot[])=>void){this.assertIdle();if(!this.liveSources.some(s=>s.id===id&&s.made))throw Error('來源不存在');const sources=this.liveSources.map(s=>s.id===id?withSourceMade(s,made):s);this.validate(sources,this.#livePlots);verify(sources,structuredClone(this.touched(this.#livePlots,sources,[id])));return this.publishSources(sources)}
 /** Import was staged against the union of live and retained raw sources. Do not revive
  * unrelated removed sources. Reimport of a retained source reuses its original buffer. */
 importSelected(selected:readonly Source[],preview?:TraceInput){this.assertIdle();
  const retained=new Map(this.retainedSources.map(s=>[s.id,s]));const byId=new Map(this.sources.map(s=>[s.id,s]));
  for(const s of selected){validateSourceInfo(s);const known=retained.get(s.id);if(known&&(known.name!==s.name||!sameSourceBytes(known,s)))throw Error('已保留來源必須沿用原始緩衝區與檔名');if(!known)retained.set(s.id,s);if(!byId.has(s.id)){const v=known?.edits?withSourceEdits(known,undefined):known??s;byId.set(s.id,v.made===s.made?v:withSourceMade(v,s.made))}}
  const next=[...byId.values()];this.validate(next,this.#livePlots);checkSourceSizes([...retained.values()].map(sourceByteLength));return this.publishSources(next,preview);
 }
 /** What goes when these files go. Undo brings back the files and their curves, since every step holds both. */
 removal(ids:readonly string[]){
  const unique=new Set(ids),byId=new Map(this.sources.map(s=>[s.id,s]));
  for(const id of unique){const s=byId.get(id);if(!s)throw Error('來源不存在');const reason=this.child(id,unique);if(reason)throw Error(reason)}
  return withoutSources(this.#livePlots,unique);
 }
 private child(id:string,gone:ReadonlySet<string>){const q=this.liveSources.find(s=>s.made&&!s.made.held&&!gone.has(s.id)&&madeFrom(s.made).includes(id));return q&&`「${q.alias??q.name}」是用它算出來的，請先移除那個結果，或讓它不再跟著更新`}
 remove(ids:readonly string[]){this.assertIdle();const {plots}=this.removal(ids);return ids.length?this.publishSources(this.sources.filter(s=>!ids.includes(s.id)),undefined,validatePlots(plots,this.sources)):false;}
}
