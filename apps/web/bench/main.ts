import {gainModes,rfModeLabels,stabilityModes} from '../../../packages/model/projection-version';
import {sha256} from '../../../packages/model/source';
import {benchPalette,benchPlotSettings} from '../../../packages/model/origin-style';
import {initAnalysisTools} from '../analysis-tools';
import {initNetworkAnalysis} from '../network-analysis';
import {byId} from './dom';
import {shortName} from './files';
import type {BenchHost} from './host';
import {initMenus} from './menu';
import {newId,Project} from './project';
import {initBench,type Bench} from './shell';

/** Entry point of the product: one project, one shell, and the inputs of the page wired to them. */
let bench:Bench|undefined,refreshPanels=()=>{};
const status=byId('status'),report=(message:string)=>{status.textContent=message};
const project=new Project({changed(){refreshPanels();bench?.changed()},draw(){bench?.draw()},report,imported(ids){bench?.imported(ids)},remembered(){bench?.remembered()}});
const {workspace}=project;

refreshPanels=initNetworkAnalysis({
 sources:()=>workspace.sources,active:()=>project.active(),lookup:id=>project.lookup(id),run:work=>project.task(work),
 async importKitModels(files){
  const items=files.map(f=>{const bytes=new TextEncoder().encode(f.text).buffer as ArrayBuffer;return {name:f.name,size:bytes.byteLength,arrayBuffer:async()=>bytes,bytes}}),ids=await Promise.all(items.map(f=>sha256(f.bytes)));
  await project.load(items);if(ids.some(id=>!project.lookup(id)?.net))throw Error('候選模型匯入未完整提交');return ids;
 },
 plotMetrics(id,kind){
  const s=workspace.sources.find(v=>v.id===id);if(!s||project.lookup(id)?.net?.ports!==2)return false;const plot=newId();
  const done=project.dispatch({type:'add',plot:{id:plot,title:shortName(s)+(kind==='gain'?' 增益':' 穩定度'),kind:'xy',grid:'z',traces:(kind==='gain'?gainModes:stabilityModes).map((mode,i)=>({id:newId(),sourceId:id,param:'0,0',mode,projectionVersion:2,name:rfModeLabels[mode],color:benchPalette[i%benchPalette.length]})),markers:[],settings:benchPlotSettings()}},plot);
  if(done)bench?.go('chart');return done;
 },
});
initAnalysisTools(byId('workspace'));

const host:BenchHost={
 sources:()=>workspace.sources,plots:()=>workspace.plots,plotView:()=>workspace.presentation.plotView,
 parsed(id){try{return project.lookup(id)}catch{return undefined}},curves:p=>project.resolve(p),busy:()=>project.busy,
 dispatch:(c,after)=>project.dispatch(c,after),openPlot:id=>project.openPlot(id),redraw:()=>bench?.draw(),
 save:()=>project.save(),hasStored:project.hasStored,recent:project.recent,project,history:()=>project.history(),undo:()=>project.step('undo'),redo:()=>project.step('redo'),
 rename:(id,name)=>project.rename(id,name),original:id=>project.original(id),editTables:(changes,action)=>project.editTables(changes,action),
 remove:id=>project.remove(id),downloadSource:id=>project.downloadSource(id),
 async addFile(name,text){const id=await sha256(new TextEncoder().encode(text).buffer as ArrayBuffer);await project.importText(name,text);return workspace.sources.some(s=>s.id===id)?id:undefined},
 diagram:()=>workspace.diagram,setDiagram(book){if(project.busy)return false;if(workspace.setDiagram(book))bench?.changed();return true},
 report,newId,
};
bench=initBench(host);initMenus();bench.draw();

const input=(id:string,run:(files:File[])=>unknown)=>{const i=byId<HTMLInputElement>(id);i.onchange=()=>{const files=Array.from(i.files??[]);i.value='';if(files.length)void run(files)}};
input('file',files=>project.import(files));input('project',([f])=>project.openFile(f));input('legacy',([f])=>project.migrate(f));

// Files may be dropped anywhere; a page that takes them itself has already marked the event.
const carries=(e:DragEvent)=>!!e.dataTransfer?.types.includes('Files');
addEventListener('dragover',e=>{if(carries(e))e.preventDefault()});
addEventListener('drop',e=>{
 if(!carries(e))return;const handled=e.defaultPrevented;e.preventDefault();const files=Array.from(e.dataTransfer!.files);if(handled||project.busy||!files.length)return;
 void(files.length===1&&/\.rfproject$/i.test(files[0].name)?project.openFile(files[0]):project.import(files));
});
addEventListener('keydown',e=>{
 if(!(e.ctrlKey||e.metaKey)||e.altKey)return;const k=e.key.toLowerCase();
 if(k==='s'){e.preventDefault();void project.write(e.shiftKey)}
 else if(k==='o'&&!e.shiftKey){e.preventDefault();void project.open()}
 else if(k==='z'||k==='y'){
  // Text fields keep their own undo; the drawing editor and dialogs handle these keys themselves.
  if((e.target as Element|null)?.closest?.('input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=range]),textarea,select,[contenteditable=true],.b-diagram,dialog'))return;
  e.preventDefault();project.step(k==='y'||e.shiftKey?'redo':'undo');
 }
});
