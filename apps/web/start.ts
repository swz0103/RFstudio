import {DRAWING_FILE} from './diagram/page';
import {sha256} from '../../packages/model/source';
import {byId} from './dom';
import {watchFaults} from './faults';
import type {BenchHost} from './host';
import {initMenus} from './menu';
import {newId,Project} from './project';
import type {AnalysisPart} from './analysis';
import {initBench,type Bench} from './shell';

/** One project, one shell, and the inputs of the page wired to them. */
export function start(analysis?:AnalysisPart):void{
let bench:Bench|undefined;
const status=byId('status'),report=(message:string,plain=false)=>{status.dataset.plain=plain?'1':'';status.textContent=message};
document.addEventListener('doubt',e=>report((e as CustomEvent<string>).detail));
const project=new Project({changed(own){bench?.changed(own)},draw(){bench?.draw()},report,imported(ids){bench?.imported(ids)},remembered(){bench?.remembered()},opened(){bench?.opened()}});
const {workspace}=project;
watchFaults(report);

const host:BenchHost={
 sources:()=>workspace.sources,plots:()=>workspace.plots,plotView:()=>workspace.presentation.plotView,
 parsed(id){try{return project.lookup(id)}catch{return undefined}},curves:p=>project.resolve(p),busy:()=>project.busy,
 dispatch:(c,after)=>project.dispatch(c,after),openPlot:id=>project.openPlot(id),redraw:()=>bench?.draw(),
 save:()=>project.save(),hasStored:project.hasStored,recent:project.recent,project,history:()=>project.history(),undo:()=>project.step('undo'),redo:()=>project.step('redo'),
 rename:(id,name)=>project.rename(id,name),original:id=>project.original(id),editTables:(changes,action,moved)=>project.editTables(changes,action,moved),
 remove:(...ids)=>project.remove(ids),downloadSource:id=>project.downloadSource(id),
 async addFile(name,text){const id=await sha256(new TextEncoder().encode(text).buffer as ArrayBuffer);await project.importText(name,text);return workspace.sources.some(s=>s.id===id)?id:undefined},
 async addResult(name,text,made){return await project.result(name,text,made)||undefined},follow:(id,on)=>project.follow(id,on),
 diagram:()=>workspace.diagram,setDiagram(book){if(project.busy)return false;if(workspace.setDiagram(book))project.touched();return true},
 calibration:()=>workspace.calibration,setCalibration(setup,quiet){if(project.busy)return false;workspace.setCalibration(setup,quiet);project.touched();return true},
 tools:()=>workspace.tools,setTools:(tools,how)=>project.setTools(tools,how),opened:()=>workspace.opened,
 report,newId,
};
bench=initBench(host,analysis);initMenus();bench.draw();

const input=(id:string,run:(files:File[])=>unknown)=>{const i=byId<HTMLInputElement>(id);i.onchange=()=>{const files=Array.from(i.files??[]);i.value='';if(files.length)void run(files)}};
/** A project taken for data would become a table of nonsense: alone it is opened, together with other files nothing is taken. */
const PROJECT_FILE=/\.rfproject$/i;
const take=(files:File[])=>{
 if(files.some(f=>PROJECT_FILE.test(f.name))){if(files.length===1)void project.openFile(files[0]);else report('專案檔請單獨開啟；這次沒有加入任何檔案');return}
 const drawn=files.filter(f=>DRAWING_FILE.test(f.name)),data=files.filter(f=>!drawn.includes(f));if(drawn.length&&!project.busy)void bench?.drawings(drawn);if(data.length)void project.import(data);
};
input('file',take);input('project',([f])=>project.openFile(f));input('legacy',([f])=>project.migrate(f));

// Files may be dropped anywhere; a page that takes them itself has already marked the event.
const carries=(e:DragEvent)=>!!e.dataTransfer?.types.includes('Files');
addEventListener('dragover',e=>{if(carries(e))e.preventDefault()});
addEventListener('drop',e=>{
 if(!carries(e))return;const handled=e.defaultPrevented;e.preventDefault();const files=Array.from(e.dataTransfer!.files);if(handled||project.busy||!files.length)return;
 take(files);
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
}
