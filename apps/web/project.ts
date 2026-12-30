import {ParsedCache} from '../../packages/app/parsed-cache';
import type {PlotCommand} from '../../packages/app/plot-commands';
import {ProjectionCache} from '../../packages/app/projection-cache';
import {preparePlotLoad} from '../../packages/app/prepare-plot-load';
import {stageSources,type ImportFile} from '../../packages/app/import-sources';
import {resolveCurves,validateMarkers,validateSelection} from '../../packages/app/resolve-plot';
import {applyTableEdits} from '../../packages/app/table-edits';
import {WorkspaceTransaction} from '../../packages/app/transaction';
import {WorkspaceController,type RowsMoved} from '../../packages/app/workspace-controller';
import {WorkspaceSaveState} from '../../packages/app/workspace-save-state';
import {renderPlot,type Curve,type Plot} from '../../packages/chart/multi';
import type {ParsedView} from '../../packages/model/dataset';
import type {PlotView} from '../../packages/model/plot-view';
import type {TraceInput} from '../../packages/model/plot';
import type {Recipe} from '../../packages/model/recipe';
import {workedOut} from '../../packages/app/worked-out';
import {sha256,sourceByteLength,sourceLabel,withSourceMade,type Source} from '../../packages/model/source';
import type {ToolSettings} from '../../packages/model/tool-settings';
import type {TableEdits} from '../../packages/model/table-edit';
import {hasGeneratedColumns} from '../../packages/parsers/table';
import {forgetProject,listRecent,RECENT_BYTES,rememberProject,type RecentProject} from '../../packages/platform/recent-projects';
import {hasWorkspace,readPreviousWorkspace,readWorkspace,saveWorkspace,WorkspaceReadbackError} from '../../packages/platform/workspace-storage';
import {JsonProjectSizeError,LIMITS} from '../../packages/project/archive';
import {packBinary,unpackProject} from '../../packages/project/binary';
import {migrateLegacy} from '../../packages/project/legacy';
import {packJsonProject} from '../../packages/project/workspace';
import {download} from './browser/export';
import {BrowserParser} from './browser/parser';
import * as localFile from './browser/local-file';
import {csvCell} from '../../packages/format/csv';
import {el} from './dom';
import {madeBy} from './program';
import {diagramPicture,hasDrawing,projectPicture} from './recent';

const DEMO='# RI GHz S R 75\n1 .1 0 .8 0 .02 0 .2 0\n2 .05 0 .6 0 .02 0 .3 0\n3 .2 0 .4 0 .01 0 .1 0';
const ACTIONS:Partial<Record<PlotCommand['type'],string>>={add:'新增圖表',duplicate:'複製圖表',remove:'刪除圖表','trace-add':'加入曲線','trace-remove':'移除曲線','trace-view':'換資料或格式','trace-edit':'改曲線樣式','trace-order':'改曲線順序','plot-edit':'改圖表設定','marker-add':'加標記'};
const shortFile=(n:string)=>n.length>24?n.slice(0,23)+'…':n;
/** The storage of the browser or the disk is full; each browser has its own English words for it. */
const full=(e:unknown):boolean=>e instanceof Error&&(e.name==='QuotaExceededError'||full(e.cause));
const say=(e:unknown)=>full(e)?'儲存空間不足':e instanceof Error?e.message:String(e);
const named=(s:Source)=>sourceLabel(s).replace(/\.[a-z0-9]{1,5}$/i,'');
let serial=0;
export const newId=()=>Date.now().toString(36)+'-'+(++serial).toString(36);

export interface ProjectEvents {
 /** Anything the user can see may have changed; `own` when an analysis tool only stored what it shows already. */
 changed(own?:boolean):void;
 /** Charts have to be drawn again. */
 draw():void;
 report(message:string):void;
 imported(ids:readonly string[]):void;
 remembered():void;
 /** Another project took the place of the open one. */
 opened():void;
}
export type SaveKind='empty'|'dirty'|'saved'|'local'|'failed';
/** The open project: its data, history, files on disk and copies in this browser. It draws nothing,
 * apart from the one question that has to be answered before unsaved work is replaced. */
export class Project {
 readonly workspace=new WorkspaceController();
 private readonly transaction=new WorkspaceTransaction();
 private readonly state=new WorkspaceSaveState();
 private readonly projections=new ProjectionCache();
 private fellBack=false;
 private readonly parser=new BrowserParser(()=>(window as Window & {rfParserWorker?:string}).rfParserWorker);
 private readonly cache=new ParsedCache(async s=>{const r=await this.parser.parse(s);this.fellBack||=r.fallback;return r.value});
 private failed=false;private arrived:string[]=[];
 /** Revision that is the same as the project file: just opened from it, or written and read back. A download proves nothing. */
 private fileRevision:number|undefined;private handle:localFile.ProjectHandle|undefined;private name:string|undefined;
 /** Program that wrote the open project; empty for a new one. */
 savedBy='';
 private recentId=newId();private recentRevision=0;private timer=0;private warned='';
 constructor(private readonly on:ProjectEvents){
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')void this.remember()});
  // Only the localhost development preview reads this. A failed or running save never allows a reload.
  (window as Window & {rfPreviewReloadState?:()=>'busy'|'dirty'|'safe'}).rfPreviewReloadState=()=>this.busy?'busy':this.dirty?'dirty':'safe';
 }
 get busy(){return this.transaction.busy}
 private get dirty(){const w=this.workspace;return w.revision!==0&&!this.state.isSaved(w.revision)&&this.fileRevision!==w.revision}
 private readonly leave=(e:BeforeUnloadEvent)=>{if(this.busy||this.dirty){e.preventDefault();e.returnValue=''}};
 private guard(){removeEventListener('beforeunload',this.leave);if(this.busy||this.dirty)addEventListener('beforeunload',this.leave)}
 private set action(v:string){this.workspace.step=v}
 private sync(own=false){
  this.guard();const w=this.workspace;document.title=(this.name??'未命名專案')+(w.revision!==0&&this.fileRevision!==w.revision?'*':'')+' — RF Studio';
  if(w.revision!==this.recentRevision){clearTimeout(this.timer);this.timer=window.setTimeout(()=>void this.remember(),1500)}
  this.on.changed(own);
 }
 /** One change of the whole project at a time; the page is closed to input meanwhile. */
 async task(work:()=>Promise<void>){
  if(this.busy)return;this.fellBack=false;
  const page=document.getElementById('bench'),before=page?.inert??false;
  try{await this.transaction.run(async()=>{if(page)page.inert=true;this.guard();try{await work()}finally{this.prune()}})}
  catch(e){this.on.report(say(e))}finally{if(page)page.inert=before;this.sync();const ids=this.arrived;this.arrived=[];if(ids.length)this.on.imported(ids)}
 }
 private prune(){this.cache.retain(this.workspace.retainedSources)}

 // ---- Data ----
 private readonly parse=async(s:Source):Promise<ParsedView>=>applyTableEdits(await this.cache.load(s),s.edits);
 /** The numbers of a file before the user's changes; those of a result are worked out from the files it came from. */
 private base(s:Source,all:readonly Source[]=this.workspace.sources,depth=0):{value:ParsedView;why:string}{const first=this.cache.get(s);return s.made&&depth<20?workedOut(first,s.made,id=>{const q=all.find(v=>v.id===id);return q&&this.view(q,all,depth+1)}):{value:first,why:''}}
 private view(s:Source,all:readonly Source[]=this.workspace.sources,depth=0):ParsedView{return applyTableEdits(this.base(s,all,depth).value,s.edits)}
 /** Why a result has no numbers now. */
 broken(id:string):string{const s=this.workspace.sources.find(v=>v.id===id);return s?this.base(s).why:''}
 lookup(id:string){const s=this.workspace.sources.find(v=>v.id===id);return s?this.view(s):undefined}
 original(id:string):ParsedView|undefined{const s=this.workspace.sources.find(v=>v.id===id);try{return s&&this.base(s).value}catch{return undefined}}
 resolve(p:Plot,available:readonly Source[]=this.workspace.sources):Curve[]{const byId=new Map(available.map(s=>[s.id,s]));return resolveCurves(p,id=>{const s=byId.get(id);return s?this.view(s,available):undefined},this.projections)}
 /** Selection stored with the project, for tools that start from the current file. */
 private first(s:Source):TraceInput{const d=this.view(s);return d.net?{sourceId:s.id,param:'0,0',mode:'db',projectionVersion:2}:{sourceId:s.id,param:String(Math.min(1,d.table.columns.length-1)),mode:'table:0:0'}}
 private readonly verify=(v:TraceInput)=>{const d=this.lookup(v.sourceId);if(!d)throw Error('圖表來源錯誤');validateSelection(v,d,'xy')};
 active(){return this.workspace.presentation.view?.sourceId??this.workspace.sources[0]?.id??''}
 async load(files:readonly ImportFile[],recipe?:Recipe){
  if(!files.length)return;
  try{
   const staged=await stageSources(this.workspace.retainedSources,files,this.parse);if(!staged.active)return;
   const selected=recipe?staged.selected.map(s=>withSourceMade(s,recipe)):staged.selected,first=this.first(staged.active);validateSelection(first,this.view(staged.active),'xy');
   this.action=staged.selected.length>1?`匯入 ${staged.selected.length} 個檔案`:`匯入「${named(staged.selected[0])}」`;this.workspace.importSelected(selected,first);this.arrived=staged.selected.map(s=>s.id);this.edited();
   const made=hasGeneratedColumns(this.view(staged.active).table?.columns??[])?'；第一列是數字，已當成資料並自動命名欄位':'',notes=staged.selected.flatMap(s=>{const n=this.view(s).note;return n?[staged.selected.length>1?`${shortFile(s.name)}：${n}`:n]:[]}),said=notes.length?`；${notes.slice(0,2).join('；')}${notes.length>2?`；另有 ${notes.length-2} 個檔案也整理過`:''}`:'',back=this.fellBack?'（Worker 備援模式）':'';
   this.on.report(`已匯入${staged.selected.length>1?` ${staged.selected.length} 個檔案`:`「${named(staged.selected[0])}」`}`+made+said+back);
  }catch(e){this.on.report('匯入失敗：'+say(e))}
 }
 import(files:readonly ImportFile[]){return this.task(()=>this.load(files))}
 importText(name:string,text:string){const bytes=new TextEncoder().encode(text).buffer as ArrayBuffer;return this.import([{name,size:bytes.byteLength,arrayBuffer:async()=>bytes}])}
 /** A table worked out from data of the project, which goes on following them. */
 async result(name:string,text:string,from:Recipe):Promise<string>{
  const made:Recipe={...from,by:madeBy};
  // The same numbers from other data are another result.
  for(;;){const id=await sha256(new TextEncoder().encode(text).buffer as ArrayBuffer),old=this.workspace.retainedSources.find(s=>s.id===id);if(!old||JSON.stringify(old.made)===JSON.stringify(made)&&this.workspace.sources.some(s=>s.id===id))break;text+='\n'}
  const bytes=new TextEncoder().encode(text).buffer as ArrayBuffer,id=await sha256(bytes);await this.task(()=>this.load([{name,size:bytes.byteLength,arrayBuffer:async()=>bytes}],made));return this.workspace.sources.some(s=>s.id===id)?id:'';
 }
 private check(sources:readonly Source[],plots:readonly Plot[],ids:ReadonlySet<string>){for(const s of sources)if(ids.has(s.id)||s.made)this.view(s,sources);for(const p of plots){const c=this.resolve(p,sources);validateMarkers(p,c);renderPlot(p,c)}}
 /** Let a result follow its data, or keep the numbers it has now. */
 follow(id:string,on:boolean){
  const s=this.workspace.sources.find(v=>v.id===id);if(this.busy||!s?.made)return;
  try{const said=on?'跟著原始數據更新':'不再跟著更新';this.action=said;const held=on?undefined:this.base(s).value.table?.rows;this.workspace.setMade(id,{work:s.made.work,...(s.made.by?{by:s.made.by}:{}),...(held?{held:held.map(r=>[...r])}:{})},(sources,plots)=>this.check(sources,plots,new Set([id])));this.edited();this.on.draw();this.on.report(said)}catch(e){this.on.report(say(e))}
 }
 demo(){return this.importText('示範.s2p',DEMO)}
 /** Something kept outside the chart history changed: the title, the leave question and the copy in this browser follow. */
 touched(){this.sync()}
 private edited(){this.prune();this.sync()}
 rename(id:string,name:string){if(this.busy)return;try{this.action='改檔案名稱';this.workspace.rename(id,name);this.edited();this.on.draw()}catch(e){this.on.report(say(e))}}
 remove(ids:readonly string[]){
  if(this.busy)return;
  try{const {curves,charts}=this.workspace.removal(ids),what=ids.length>1?`${ids.length} 個檔案`:'這個檔案';if(curves&&!confirm(`${what}畫出的 ${curves} 條曲線${charts?`和 ${charts} 張圖`:''}也會拿掉。可以復原，電腦上的原始檔不會動。`))return;this.action=ids.length>1?`移除 ${ids.length} 個檔案`:`移除「${named(this.workspace.sources.find(s=>s.id===ids[0])!)}」`;this.workspace.remove(ids);this.edited();this.on.draw();this.on.report(`已移除${what}，Ctrl+Z 可以復原`)}catch(e){this.on.report(say(e))}
 }
 downloadSource(id:string){const s=this.workspace.sources.find(v=>v.id===id);const t=s?.made&&this.base(s).value.table;if(s)download(new Blob([t?[t.columns.map(csvCell),...t.rows.map(r=>r.map(v=>v===null?'':String(v)))].map(r=>r.join()).join('\n')+'\n':s.bytes]),s.name)}
 editTables(changes:ReadonlyMap<string,TableEdits|undefined>,action:string,moved?:RowsMoved):string|undefined{
  if(this.busy)return '還在處理上一個動作';
  try{this.action=action;this.workspace.editTables(changes,(sources,plots)=>this.check(sources,plots,new Set(changes.keys())),moved);this.edited();this.on.draw();const lost=this.workspace.sources.find(s=>s.made&&this.base(s).why);if(lost)queueMicrotask(()=>this.on.report(`「${sourceLabel(lost)}」現在算不出來：${this.base(lost).why}`));return undefined}
  catch(e){return say(e)}
 }

 // ---- Charts and history ----
 /** The change is committed before anything is drawn, so a drawing error never undoes it. */
 dispatch(command:PlotCommand,selectAfter?:string):boolean{
  if(this.busy)return false;let committed=false;this.action=ACTIONS[command.type]??'編輯圖表';
  try{
   committed=this.workspace.executePlotCommand(command,p=>{const c=this.resolve(p);validateMarkers(p,c);renderPlot(p,c)});if(!committed)return true;
   if(selectAfter!==undefined)this.workspace.setPresentation({...this.workspace.presentation,plotView:selectAfter},this.verify);
   this.edited();this.on.draw();return true;
  }catch(e){this.on.report((committed?'已套用，但畫面更新失敗：':'圖表命令失敗：')+say(e));return false}
 }
 openPlot(id:PlotView){if(this.busy)return;try{if(this.workspace.setPresentation({...this.workspace.presentation,plotView:id},this.verify)){this.sync();this.on.draw()}}catch(e){this.on.report(say(e))}}
 /** Settings of the analysis tools. Without files or charts there is nothing to save yet: the browser keeps them for the next time. */
 setTools(tools:ToolSettings,how:'look'|'fill'|{step:string}):boolean{
  if(this.busy)return false;const w=this.workspace,blank=!w.sources.length&&!w.plots.length&&!hasDrawing(w.diagram)&&!this.name,stored=this.fileRevision===w.revision||this.state.isSaved(w.revision);
  try{w.setTools(tools,typeof how==='object'?how.step:undefined,blank||how==='look'||how==='fill'&&!stored);this.sync(true);return true}catch(e){this.on.report(say(e));return false}
 }
 history(){return {...this.workspace.historyDepth,last:this.workspace.lastStep}}
 step(direction:'undo'|'redo'){
  const w=this.workspace;if(this.busy||!(direction==='undo'?w.canUndo:w.canRedo))return;
  const step=w[direction]();this.edited();this.on.draw();this.on.report((direction==='undo'?'已復原':'已重做')+(step?'：'+step:''));
 }

 // ---- Saving ----
 save():{kind:SaveKind;name:string|undefined}{const r=this.workspace.revision;return {kind:this.failed?'failed':r===0&&!this.name?'empty':this.fileRevision===r?'saved':this.state.isSaved(r)?'local':'dirty',name:this.name}}
 private checked(){const s={...this.workspace.snapshot(),program:madeBy};for(const p of s.plots)validateMarkers(p,this.resolve(p,s.sources));return s}
 private pack(s=this.checked()){return packBinary([...s.sources],s.plots,s.view,s.plotView,s.overviewColumns,s.diagram,s.calibration,s.tools,s.program)}
 private async checkpoint(){
  const snapshot=this.checked();
  try{const r=await saveWorkspace(snapshot,this.state.generation);this.state.acknowledge(r.generation,r.revision);this.failed=false;this.sync();this.on.report('已存在瀏覽器裡，並讀回確認')}
  catch(e){this.failed=true;if(e instanceof WorkspaceReadbackError)this.state.invalidate();throw e}
 }
 /** Keep a copy in this browser. */
 keep(){return this.task(async()=>{try{
  // Asks the browser not to clear the copy when the disk runs low; it may refuse.
  void navigator.storage?.persist?.().catch(()=>false);await this.checkpoint()}catch(e){this.on.report('瀏覽器儲存失敗：'+say(e))}})}
 /** Write the project file (Chrome, Edge); other browsers download it. */
 async write(as=false){
  if(this.busy){this.on.report('還在處理上一個動作，完成後再存檔');return}
  let handle=as?undefined:this.handle;const wanted=this.name&&/\.rfproject$/i.test(this.name)?this.name:'RF_Studio.rfproject';
  if(localFile.supported())try{
   // Pickers run first, directly in the user gesture.
   if(!handle){handle=await localFile.pickSave(wanted);if(!handle)return}
   else if(!await localFile.ensurePermission(handle,'readwrite')){this.on.report(`無法寫入 ${handle.name}；請改用「另存新檔」`);return}
  }catch(e){this.on.report('無法選擇檔案：'+say(e));return}
  await this.task(async()=>{const name=handle?.name??wanted;try{
   const revision=this.workspace.revision,blob=await this.pack();
   if(handle)await localFile.writeProject(handle,blob);else download(blob,name);
   // A download cannot be verified, so only a file written directly counts as saved.
   this.handle=handle;this.name=name;this.recentRevision=-1;if(handle)this.fileRevision=revision;this.failed=false;
   this.on.report(handle?`已儲存到 ${name}（${new Date().toLocaleTimeString()}）`:`已下載專案檔 ${name}`);
  }catch(e){
   const stage=e instanceof localFile.ProjectWriteError?e.stage:'before-close';
   // On a full disk Chromium sometimes names a pipe or a file it cannot read instead of the space.
   const unclear=stage==='before-close'&&e instanceof Error&&e.cause instanceof DOMException&&!full(e);
   // After closing, the file on disk may no longer match the last verified save.
   if(stage!=='before-close')this.fileRevision=undefined;this.failed=true;
   this.on.report(`${name}：${stage==='readback'?'已寫入但無法驗證，請先確認磁碟上的檔案':stage==='close'?'無法確認寫入結果，請先確認磁碟上的檔案':'儲存失敗，原檔未變更'}：`+(unclear?'請確認磁碟空間與檔案權限':say(e)));
  }});
 }

 // ---- Opening ----
 /** Everything was checked before this: the open project is replaced as a whole. */
 private publish(a:Awaited<ReturnType<typeof unpackProject>>,id=newId()){
  this.handle=undefined;this.name=undefined;this.fileRevision=undefined;this.recentId=id;this.recentRevision=-1;this.failed=false;this.savedBy='program' in a?a.program??'':'';
  this.workspace.reset(a.sources,a.plots,{view:a.view,plotView:a.plotView,overviewColumns:a.overviewColumns??1},'diagram' in a?a.diagram:undefined,'calibration' in a?a.calibration:undefined,'tools' in a?a.tools:undefined);
  this.state.invalidate();this.prune();this.sync();this.on.draw();this.on.opened();
 }
 /** Asked only after the candidate has passed its checks. Saving must succeed before replacement. */
 private async allowed():Promise<boolean>{
  if(!this.dirty)return true;const answer=await askReplacement();if(answer==='cancel')return false;
  if(answer==='save'){await this.checkpoint();if(this.dirty)throw Error('工作區仍有未保存變更')}return true;
 }
 private async read(file:Blob){const a=await unpackProject(file);for(const s of a.sources)await this.cache.load(s);await preparePlotLoad(a,async s=>this.view(s,a.sources));return a}
 private replace(name:string,file:()=>Promise<Blob>|Blob,handle?:localFile.ProjectHandle){
  return this.task(async()=>{try{
   const a=await this.read(await file());if(!await this.allowed()){this.on.report('已取消開啟專案');return}
   this.publish(a);this.handle=handle;this.name=name;this.fileRevision=this.workspace.revision;this.sync();this.on.report(`已開啟 ${name}，專案完整性驗證通過`);
  }catch(e){this.on.report(`開啟 ${name} 失敗：`+say(e))}});
 }
 async open(){
  if(this.busy)return;if(!localFile.supported()){document.getElementById('project')?.click();return}
  let handle:localFile.ProjectHandle|undefined;try{handle=await localFile.pickOpen()}catch(e){this.on.report('無法開啟檔案：'+say(e));return}
  if(handle){const h=handle;await this.replace(h.name,()=>h.getFile(),h)}
 }
 openFile(f:File){return this.replace(f.name,()=>f)}
 readonly hasStored=hasWorkspace;
 restore(){
  if(this.busy||this.dirty&&!confirm('還原瀏覽器裡的那份會取代目前未儲存的變更，確定繼續？'))return;
  return this.task(async()=>{try{
   const stored=await readWorkspace();if(!stored)throw Error('瀏覽器裡還沒有存檔');await preparePlotLoad(stored.project,this.parse);
   this.publish(stored.project);this.state.acknowledge(stored.generation,this.workspace.revision);this.sync();this.on.report('已還原瀏覽器裡的那份，完整性驗證通過');
  }catch(e){this.on.report('還原失敗：'+say(e))}});
 }
 recover(){
  if(this.busy||!confirm('還原更早的一份會取代目前的內容，但不會直接覆寫瀏覽器裡的存檔。確定繼續？'))return;
  return this.task(async()=>{try{
   const stored=await readPreviousWorkspace();if(!stored)throw Error('沒有更早的一份');await preparePlotLoad(stored.project,this.parse);
   this.publish(stored.project);this.state.recover(stored.expectedGeneration);this.sync();this.on.report('已還原更早的一份；確認後請再存一次');
  }catch(e){this.on.report('還原失敗：'+say(e))}});
 }
 migrate(f:File){return this.task(async()=>{try{
  if(f.size>LIMITS.legacyBytes)throw Error('舊工作區超過容量限制');
  const bytes=await f.arrayBuffer(),m=await migrateLegacy(JSON.parse(new TextDecoder().decode(bytes)),bytes);await preparePlotLoad(m,this.parse);
  let archive:Blob;try{archive=await packJsonProject(m.sources,m.plots,null,m.plotView,m.overviewColumns)}catch(e){if(!(e instanceof JsonProjectSizeError))throw e;archive=await packBinary(m.sources,m.plots,null,m.plotView,m.overviewColumns)}
  download(archive,'RF_Studio_Migrated.rfproject');this.on.report(`已產生新格式專案（${m.plots.length} 張圖）。${m.warnings.join(' ')}`);
 }catch(e){this.on.report('舊工作區遷移失敗：'+say(e))}})}

 // ---- Projects used lately: noted by themselves shortly after a change, in this browser only ----
 private async remember(){
  clearTimeout(this.timer);const w=this.workspace,revision=w.revision;if(revision===this.recentRevision||!w.sources.length&&!w.plots.length&&!hasDrawing(w.diagram))return;
  // Large projects are left to the explicit save: packing them on every pause would be felt.
  if(w.sources.reduce((n,s)=>n+sourceByteLength(s),0)>RECENT_BYTES){this.unprotected('專案較大，不會自動備份');return}
  try{
   const id=this.recentId,name=(this.name??(w.sources[0]?sourceLabel(w.sources[0]):undefined)??w.plots[0]?.title??(hasDrawing(w.diagram)?w.diagram.pages[0].name:'')).replace(/\.[^.]+$/,'')||'未命名';
   const s={...w.snapshot(),program:madeBy},plot=s.plots.find(p=>p.id===s.plotView&&p.traces.length)??s.plots.find(p=>p.traces.length),picture=plot?projectPicture(plot,this.resolve(plot,s.sources)):diagramPicture(s.diagram);
   await rememberProject({id,name,at:Date.now(),picture,archive:await this.pack(s)});if(id===this.recentId)this.recentRevision=revision;this.warned='';this.on.remembered();
  }catch(e){this.unprotected(full(e)?'瀏覽器空間不足，無法自動備份':'無法自動備份')}
 }
 /** Said once for each project and reason: from here on only a saved file survives a crash. */
 private unprotected(why:string){const key=this.recentId+why;if(!this.dirty||this.warned===key)return;this.warned=key;this.on.report(why+'；請按 Ctrl+S 存成檔案')}
 readonly recent={list:listRecent,current:()=>this.recentId,forget:async(id:string)=>{await forgetProject(id);if(id===this.recentId)this.recentRevision=this.workspace.revision},open:async(r:RecentProject)=>{
  let opened=false;
  await this.task(async()=>{try{
   const a=await this.read(r.archive);if(!await this.allowed())return;
   this.publish(a,r.id);this.recentRevision=this.workspace.revision;this.name=r.name+'.rfproject';this.sync();opened=true;this.on.report(`已打開 ${r.name}；要存成檔案請按儲存`);
  }catch(e){this.on.report(`打開 ${r.name} 失敗：`+say(e))}});return opened;
 }};
}
function askReplacement():Promise<'save'|'discard'|'cancel'>{
 return new Promise(resolve=>{
  const d=el('dialog');d.id='unsavedWorkspaceDialog';d.setAttribute('aria-labelledby','unsavedWorkspaceTitle');const title=el('h2','','目前的變更還沒儲存');title.id='unsavedWorkspaceTitle';
  const row=el('div','unsaved-actions');for(const [value,label] of [['save','儲存後開啟'],['discard','不儲存，直接開啟'],['cancel','取消']] as const){const b=el('button','',label);b.type='button';b.dataset.action=value;b.onclick=()=>d.close(value);b.autofocus=value==='cancel';row.append(b)}
  d.append(title,el('p','','開啟其他專案會取代現在的內容。'),row);document.body.append(d);
  d.addEventListener('close',()=>{const v=d.returnValue;d.remove();resolve(v==='save'||v==='discard'?v:'cancel')},{once:true});d.showModal();
 });
}
