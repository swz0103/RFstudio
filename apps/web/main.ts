import {initStartPanel} from './start-panel';
import {StyleLibrary} from '../../packages/model/style-library';
import {styleLibraryPanel} from './style-library-controls';
import {polarAppearancePanel} from './polar-appearance-controls';
import {smithAppearancePanel} from './smith-appearance-controls';
import {appendMarker,markerNumbers} from '../../packages/model/marker';
import {rfMarkerDetails,nearestRfFrequency} from '../../packages/app/rf-marker';
import {stageSourceReplacement} from '../../packages/app/replace-source';
import {plotInspector,disclosure,restoreInspectors} from './plot-inspector';
import {settingsPanel} from './settings-controls';
import {SourceManager} from './source-manager';
import {sourceLabel} from '../../packages/model/source';
import {sourceUsage} from '../../packages/app/source-management';
import {showChartFocus} from './chart-focus';
import {applyOverview,applyTile,overviewControl,tileControls,aspectControls} from './overview-layout';
import {reconcilePlotView,visiblePlots,movePlot,type OverviewColumns,type PlotView} from '../../packages/model/plot-view';
import {renderPlotNavigation} from './plot-navigation';
import {initWorkspaceShell} from './workspace-shell';
import {download,pngBytes,svgExport} from './browser-export';
import {traceStyleControls} from './trace-style-controls';
import {appearancePanel} from './appearance-controls';
import {ParsedCache} from '../../packages/app/parsed-cache';
import {stageSources,ImportFile} from '../../packages/app/import-sources';
import {WorkspaceTransaction} from '../../packages/app/transaction';
import {resolveCurves,validateSelection,validateMarkers,tableChoice} from '../../packages/app/resolve-plot';
import {packBinary,unpackProject} from '../../packages/project/binary';
import {JsonProjectSizeError,LIMITS} from '../../packages/project/archive';
import {BrowserParser} from './browser-parser';
import {migrateLegacy} from '../../packages/project/legacy';
import {zipFiles} from '../../packages/chart/export';
import {WorkspaceController} from '../../packages/app/workspace-controller';
import {intersections,delta,curveCsv,csvCell,MathOp} from '../../packages/chart/operations';
import {viewportControls,clearViewportTools} from './viewport-controls';
import {defaults,validateSettings,extremum,targetCrossings} from '../../packages/chart/settings';
import {Plot,Curve,nearest,renderPlot} from '../../packages/chart/multi';import {packJsonProject} from '../../packages/project/workspace';
import type {Network} from '../../packages/model/network';
import type {Dataset,ParsedSource} from '../../packages/model/dataset';
import {trace,svg} from '../../packages/chart/xy';import {storeSources,listSources,readSource,Source,saveWorkspaceSnapshot,readWorkspaceSnapshot,clearWorkspaceSnapshot} from '../../packages/platform/storage';
import {snapshotManifest,restoreSnapshot,type RestoredWorkspace} from '../../packages/project/snapshot';
import * as localFile from './local-file';
import {initRibbon} from './ribbon';
import {attachOriginInteraction,openFormatTarget} from './origin-interaction';
import {originPlotSettings,nextTraceColor} from '../../packages/model/origin-style';
import {initCalibrationPage} from './calibration-page';
import {initDiagramPage} from './diagram-page';
import {initInspectorResize} from './inspector-resize';
import {decorate} from './icons';import {initContextMenu} from './context-menu';import {initTheme} from './theme';import {statusToast} from './status-toast';
type Parsed=ParsedSource;let workerFallback=false;
const parser=new BrowserParser(()=> (window as Window & {rfParserWorker?:string}).rfParserWorker);
const parsedCache=new ParsedCache(async s=>{const result=await parser.parse(s);workerFallback ||= result.fallback;return result.value});
async function parseAsync(s:Source):Promise<Parsed>{return parsedCache.load(s)}
function parsed(s:Source):Parsed{return parsedCache.get(s)}
function tableMode(){return 'table:'+($<HTMLSelectElement>('sheet').value||'0')+':'+$<HTMLSelectElement>('xcol').value}
const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;let net:Network|undefined,table:Dataset|undefined;let name='',active='';const workspace=new WorkspaceController();const styleLibrary=new StyleLibrary();let plotView:PlotView;let overviewColumns:OverviewColumns=1;let serial=0;const uid=()=>Date.now().toString(36)+'-'+(++serial).toString(36);const status=$('status'),select=$<HTMLSelectElement>('param'),mode=$<HTMLSelectElement>('mode');
const transaction=new WorkspaceTransaction();
// Workspace autosave state; declared before any render can call syncHistory().
let autosaveReady=false,autosaveTimer:ReturnType<typeof setTimeout>|undefined,autosaveRun:Promise<void>=Promise.resolve();
const autosaveLabel=$('autosave');
// Linked local project file; savedSignature undefined = no file yet, UNKNOWN = linked but content unknown.
const UNKNOWN='\u0000unknown';
let fileHandle:localFile.ProjectHandle|undefined,fileName:string|undefined,savedSignature:string|undefined,dirty=false,persistAsked=false;
function pruneCache(){parsedCache.retain(workspace.retainedSources)}
async function workspaceTask(task:()=>Promise<void>){
 if(transaction.busy)return;
 workerFallback=false;
 const panels=Array.from(document.querySelectorAll<HTMLElement>('main > :not(#status)'));
 const prior=panels.map(p=>p.inert);
 try{await transaction.run(async()=>{for(const p of panels)p.inert=true;status.textContent='工作區處理中…';try{await task()}finally{pruneCache();}})}
 catch(e){status.textContent=String(e)}finally{panels.forEach((p,i)=>p.inert=prior[i]);}
}
function option(s:HTMLSelectElement,value:string,label:string){const o=document.createElement('option');o.value=value;o.textContent=label;s.append(o)}
function draw(){if(net){const [i,j]=select.value.split(',').map(Number);$('chart').innerHTML=svg(trace(net,i,j,mode.value as 'db'|'mag'|'phase'|'re'|'im'),mode.value)}else if(table){const x=+($<HTMLSelectElement>('xcol').value),y=+select.value;$('chart').innerHTML=svg(table.rows.map(r=>({x:r[x]??NaN,y:r[x]===null?NaN:r[y]??NaN})),'',table.columns[x],1,table.columns[y])}else return;$('title').textContent=select.selectedOptions[0]?.textContent+' · '+name;}
function activate(s:Source){const p=parsed(s);net=p.net;table=p.table;const sh=$<HTMLSelectElement>('sheet');sh.replaceChildren();sh.hidden=!p.sheets||p.sheets.length<2;if(p.sheets)p.sheets.forEach((v,i)=>option(sh,String(i),v.name??`工作表 ${i+1}`));active=s.id;name=sourceLabel(s);select.replaceChildren();const x=$<HTMLSelectElement>('xcol');x.replaceChildren();x.hidden=!table;mode.hidden=!!table;if(net){for(let i=0;i<net.ports;i++)for(let j=0;j<net.ports;j++)option(select,i+','+j,`S${i+1},${j+1}`);$('info').textContent=`${net.ports} 埠 · ${net.freqHz.length} 點 · ${net.z0[0].re} Ω`}else if(table){table.columns.forEach((v,i)=>{option(select,String(i),v);option(x,String(i),v)});select.selectedIndex=Math.min(1,table.columns.length-1);$('info').textContent=`${table.columns.length} 欄 · ${table.rows.length} 列`}$('source').textContent=s.id;draw()}
function selectSheet(i:number){const s=workspace.sources.find(s=>s.id===active);if(!s)return;const p=parsed(s);table=p.sheets?.[i]??p.table;if(!table)return;select.replaceChildren();const x=$<HTMLSelectElement>('xcol');x.replaceChildren();table.columns.forEach((v,j)=>{option(select,String(j),v);option(x,String(j),v)});select.selectedIndex=Math.min(1,table.columns.length-1);$('info').textContent=`${table.columns.length} 欄 · ${table.rows.length} 列`;draw()}
$('sheet').onchange=()=>{selectSheet(+$<HTMLSelectElement>('sheet').value);refreshSourceManager()};
function refresh(){const s=$<HTMLSelectElement>('current');s.replaceChildren();for(const f of workspace.sources)option(s,f.id,sourceLabel(f));s.value=active;refreshSourceManager();}
function clearActiveSource(){active='';name='';net=undefined;table=undefined;for(const id of ['sheet','xcol','param'])$<HTMLSelectElement>(id).replaceChildren();$('sheet').hidden=true;$('xcol').hidden=true;mode.hidden=false;$('chart').replaceChildren();$('title').textContent='直角座標圖';$('info').textContent='尚未選取';$('source').textContent='';}
function reconcileActive(){const s=workspace.sources.find(v=>v.id===active);if(s){name=sourceLabel(s);$('title').textContent=select.selectedOptions[0]?.textContent+' · '+name;}else if(workspace.sources.length)activate(workspace.sources[0]);else clearActiveSource();}
function refreshAfterSourceChange(){reconcileActive();pruneCache();syncHistory();refresh();}
function removeSources(ids:readonly string[]){if(transaction.busy||!ids.length)return;try{workspace.validateRemoval(ids);if(!confirm(`移除 ${ids.length} 個工作區來源？可復原；原始檔與本機備份不會刪除。`))return;workspace.remove(ids);refreshAfterSourceChange();status.textContent='已移除工作區來源；歷史仍保留原檔與解析快取，可復原'}catch(e){status.textContent=String(e)}}
const sourceManager=new SourceManager($('sourceManager'),{
 select(id){if(transaction.busy||active===id)return;const s=workspace.sources.find(v=>v.id===id);if(s){activate(s);refresh()}},
 rename(id,value){if(transaction.busy)return;try{workspace.rename(id,value);refreshAfterSourceChange();status.textContent='顯示名稱已更新，可復原'}catch(e){status.textContent=String(e)}},
 remove(id){removeSources([id])},
 removeBatch(ids){removeSources(ids)},
 undo(){moveHistory('undo')},redo(){moveHistory('redo')},
 clearHistory(){if(transaction.busy||!confirm('清除工作區的復原與重做紀錄？目前來源及圖表不會改變；已移除來源的快取將釋放。'))return;workspace.clearHistory();pruneCache();syncHistory();refreshSourceManager();status.textContent='已清除工作區歷史'},
 replace(from,to){if(transaction.busy)return;const previous=workspace.plots;let committed=false;try{
  const byId=new Map(workspace.sources.map(s=>[s.id,s]));const a=byId.get(from),b=byId.get(to);if(!a||!b)throw Error('來源不存在');
  const staged=stageSourceReplacement(workspace.plots,from,to,id=>{const s=byId.get(id);return s?parsed(s):undefined});
  if(!confirm(`將 ${sourceLabel(a)} 替換為 ${sourceLabel(b)}？影響 ${staged.plotCount} 張圖、${staged.traceCount} 條曲線、${staged.markerCount} 個標記。標記數值將重新計算；原檔與曲線名稱保留。`))return;
  workspace.plots=staged.plots;renderPlots(false);workspace.commit();pruneCache();committed=true;syncHistory();refreshSourceManager();status.textContent=`已替換 ${staged.plotCount} 張圖、${staged.traceCount} 條曲線；原始檔保留，可復原`;
 }catch(e){if(!committed&&workspace.plots!==previous){workspace.plots=previous;renderPlots(false)}status.textContent=(committed?'替換已提交，但介面更新失敗：':'替換失敗：')+String(e)}},
 download(id){if(transaction.busy)return;const s=workspace.sources.find(v=>v.id===id);if(s)download(new Blob([s.bytes]),s.name)}
});
function refreshSourceManager(){const s=workspace.sources.find(v=>v.id===active);const retained=workspace.retainedSources;sourceManager.update({sources:workspace.sources,plots:workspace.plots,active,usage:sourceUsage(workspace.plots),reason:s?workspace.removalReason(s.id):undefined,retainedCount:retained.length-workspace.sources.length,retainedBytes:retained.reduce((n,s)=>n+s.bytes.byteLength,0)-workspace.sources.reduce((n,s)=>n+s.bytes.byteLength,0),data:s?parsed(s):undefined,sheet:Number($<HTMLSelectElement>('sheet').value||0),canClearHistory:workspace.canUndo||workspace.canRedo,canUndo:workspace.canUndo,canRedo:workspace.canRedo});}
async function loadBatch(files:readonly ImportFile[]){if(!files.length)return;try{const staged=await stageSources(workspace.retainedSources,files,parseAsync);if(!staged.active)return;workspace.importSelected(staged.selected);activate(workspace.sources.find(s=>s.id===staged.active!.id)!);pruneCache();syncHistory();refresh();try{await storeSources(staged.selected);status.textContent='已解析並保存原始檔'+(workerFallback?'（Worker 備援模式）':'')}catch{status.textContent='已解析；永久儲存失敗，請匯出專案備份'+(workerFallback?'（Worker 備援模式）':'')}}catch(e){status.textContent='匯入失敗：'+(e as Error).message}}
async function load(name:string,bytes:ArrayBuffer){await loadBatch([{name,size:bytes.byteLength,arrayBuffer:async()=>bytes}])}

$<HTMLInputElement>('file').onchange=e=>{const input=e.target as HTMLInputElement,files=Array.from(input.files??[]);input.value='';return workspaceTask(()=>loadBatch(files))};select.onchange=draw;mode.onchange=draw;$('xcol').onchange=draw;$('current').onchange=()=>{const s=workspace.sources.find(s=>s.id===$<HTMLSelectElement>('current').value);if(s){activate(s);refreshSourceManager()}};$('demo').onclick=()=>workspaceTask(()=>load('示範.s2p',new TextEncoder().encode('# RI GHz S R 75\n1 .1 0 .8 0 .02 0 .2 0\n2 .05 0 .6 0 .02 0 .3 0\n3 .2 0 .4 0 .01 0 .1 0').buffer));$('export').onclick=()=>{const el=$('chart').querySelector('svg');if(el)download(new Blob([el.outerHTML],{type:'image/svg+xml'}),'rf-chart.svg')};
$('saved').onclick=()=>workspaceTask(async()=>{try{const sel=$<HTMLSelectElement>('savedList');sel.replaceChildren();for(const s of await listSources())option(sel,s.id,s.name);status.textContent='已讀取清單'}catch(e){status.textContent=String(e)}});$('restore').onclick=()=>workspaceTask(async()=>{try{const s=await readSource($<HTMLSelectElement>('savedList').value);if(!s)throw Error('來源不存在或完整性錯誤');await load(s.name,s.bytes)}catch(e){status.textContent=String(e)}});
$('saveProject').onclick=()=>workspaceTask(async()=>{try{const view=active?{sourceId:active,param:select.value,mode:table?tableMode():mode.value}:null;for(const p of workspace.plots)validateMarkers(p,resolvePlot(p));const archive=await packJsonProject([...workspace.sources],workspace.plots,view,plotView,overviewColumns,diagramPage.getDiagrams());download(archive,'RF_Studio.rfproject');status.textContent='已匯出 JSON 專案'}catch(e){status.textContent='專案匯出失敗：'+String(e)}});
$('saveBinary').onclick=()=>workspaceTask(async()=>{const b=$<HTMLButtonElement>('saveBinary');if(b.disabled)return;b.disabled=true;try{const view=active?{sourceId:active,param:select.value,mode:table?tableMode():mode.value}:null;for(const p of workspace.plots)validateMarkers(p,resolvePlot(p));const archive=await packBinary([...workspace.sources],workspace.plots,view,plotView,overviewColumns,diagramPage.getDiagrams());download(archive,'RF_Studio.rfproject');status.textContent='已匯出二進位專案'}catch(e){status.textContent='專案匯出失敗：'+String(e)}finally{b.disabled=false}});
/** Validate everything against the incoming sources first; only then replace the workspace. */
async function applyProject(a:RestoredWorkspace){for(const s of a.sources)await parseAsync(s);if(a.view){const s=a.sources.find(s=>s.id===a.view!.sourceId)!;validateSelection(a.view,parsed(s),'xy')}for(const p of a.plots){const curves=resolvePlot(p,a.sources);validateMarkers(p,curves);renderPlot(p,curves)}diagramPage.load(a.diagrams);workspace.reset(a.sources,a.plots);sourceManager.resetSelection();plotView=a.plotView;overviewColumns=a.overviewColumns??1;clearViewportTools();clearActiveSource();renderPlots(false);if(a.view){activate(workspace.sources.find(s=>s.id===a.view!.sourceId)!);select.value=a.view.param;if(table){const {sheet,x}=tableChoice(a.view.mode);$<HTMLSelectElement>('sheet').value=String(sheet);selectSheet(sheet);$<HTMLSelectElement>('xcol').value=String(x);select.value=a.view.param}else mode.value=a.view.mode;draw()}refresh();}
$<HTMLInputElement>('project').onchange=e=>{const input=e.target as HTMLInputElement,f=input.files?.[0];input.value='';if(!f)return;return workspaceTask(async()=>{try{await applyProject(await unpackProject(f));linkFile(undefined,f.name);status.textContent='專案完整性驗證通過，已載入'}catch(e){status.textContent='專案載入失敗：'+String(e)}});};
$<HTMLInputElement>('legacy').onchange=e=>{
 const input=e.target as HTMLInputElement,f=input.files?.[0];input.value='';if(!f)return;
 return workspaceTask(async()=>{try{
  if(f.size>LIMITS.legacyBytes)throw Error('舊工作區超過容量限制');
  const bytes=await f.arrayBuffer(),m=await migrateLegacy(JSON.parse(new TextDecoder().decode(bytes)),bytes);
  for(const s of m.sources)await parseAsync(s);
  for(const p of m.plots){const curves=resolvePlot(p,m.sources);validateMarkers(p,curves);renderPlot(p,curves)}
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
function resolvePlot(p:Plot,available=workspace.sources):Curve[]{const byId=new Map(available.map(s=>[s.id,s]));return resolveCurves(p,id=>{const s=byId.get(id);return s?parsed(s):undefined})}
// Resolve engineering metadata from the exact source and sample, never the projected SVG.
function rfSelection(p:Plot,traceId:string){const t=p.traces.find(t=>t.id===traceId);if(!t||t.derivation)throw Error('RF 標記來源無效');const source=workspace.sources.find(s=>s.id===t.sourceId);if(!source)throw Error('RF 標記來源不存在');const sel=validateSelection(t,parsed(source),p.kind);if(sel.kind!=='network')throw Error('RF 標記需要 SnP');return sel}
function rfDetails(p:Plot,m:Plot['markers'][number]){const {net,i,j}=rfSelection(p,m.traceId);return rfMarkerDetails(net,i,j,m.index)}
const rfFmt=(x:number|null)=>x===null?'—':Number(x.toPrecision(7)).toString();
function rfMarkerCaption(p:Plot,m:Plot['markers'][number]){const d=rfDetails(p,m);const z=d.impedance;const status=z?`反射等效 Z = ${rfFmt(z.re)} ${z.im<0?'−':'+'} j${rfFmt(Math.abs(z.im))} Ω；Z₀ = ${d.z0} Ω`:d.impedanceStatus==='open'?'Z = 開路（Γ = 1）':d.impedanceStatus==='not-reflection'?'傳輸參數，不換算阻抗':'阻抗無法表示';const outside=p.settings?.rfRadius!==undefined&&Math.hypot(d.re,d.im)>p.settings.rfRadius;return `${rfFmt(d.frequencyHz/1e9)} GHz；RI = ${rfFmt(d.re)}, ${rfFmt(d.im)}；|S| = ${rfFmt(d.magnitude)}；${d.db===null?'−∞':rfFmt(d.db)} dB；相位 ${rfFmt(d.phaseDeg)}°；${status}${outside?'（超出顯示半徑）':''}`}
function btn(label:string,fn:()=>void){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{try{fn()}catch(e){workspace.plots=workspace.committedPlots;renderPlots(false);status.textContent=String(e)}};return b}
function sourceCaption(t:Plot['traces'][number],byId:ReadonlyMap<string,Source>):HTMLElement{
 const label=(id:string)=>{const s=byId.get(id);return s?`${s.name} [${id.slice(0,12)}]`:`未知來源 [${id.slice(0,12)}]`};
 const caption=document.createElement('small');caption.className='trace-origin';caption.textContent=t.derivation?`實際運算來源：A ${label(t.derivation.a.sourceId)}；B ${label(t.derivation.b.sourceId)}`:`實際來源：${label(t.sourceId)}`;return caption;
}
function renderPlots(record=true){const byId=new Map(workspace.sources.map(s=>[s.id,s]));const root=$('plots');plotView=reconcilePlotView(plotView,workspace.plots);const fragment=document.createDocumentFragment();for(const p of visiblePlots(workspace.plots,plotView)){const card=document.createElement('article');card.className='plot-card';applyTile(card,p.tile,plotView!==undefined);const heading=document.createElement('h3');heading.textContent=p.title;card.append(heading);if(plotView===undefined&&overviewColumns>1){card.classList.add('overview-tile');const chart=document.createElement('div');chart.className='plot-canvas';chart.innerHTML=renderPlot(p,resolvePlot(p));card.append(chart,btn('專注檢視',()=>showChartFocus(p,resolvePlot(p),workspace.plots.map(q=>q.id))),btn('編輯圖表',()=>{plotView=p.id;renderPlots(false)}));fragment.append(card);continue;}const toolbar=document.createElement('div');toolbar.className='plot-controls';const kind=document.createElement('select');kind.setAttribute('aria-label','圖表類型');for(const [v,l] of [['xy','直角座標圖'],['smith','史密斯圖'],['polar','極座標圖']])option(kind,v,l);kind.value=p.kind;kind.onchange=()=>{const old=p.kind;p.kind=kind.value as Plot['kind'];try{validateMarkers(p,resolvePlot(p));renderPlots()}catch(e){p.kind=old;kind.value=old;status.textContent=String(e)}};const grid=document.createElement('select');grid.setAttribute('aria-label','史密斯圖格線');for(const [v,l] of [['z','阻抗 Z'],['y','導納 Y'],['zy','Z＋Y']])option(grid,v,l);grid.value=p.grid;grid.hidden=p.kind!=='smith';grid.onchange=()=>{p.grid=grid.value as Plot['grid'];renderPlots()};toolbar.append(kind,grid,btn('專注檢視',()=>showChartFocus(p,resolvePlot(p),workspace.plots.map(q=>q.id))),btn('加入曲線',()=>{if(!active)throw Error('請先匯入資料');const t={id:uid(),sourceId:active,param:select.value,mode:table?tableMode():mode.value,name:name+' · '+(select.selectedOptions[0]?.textContent??''),color:nextTraceColor(p)};p.traces.push(t);try{resolvePlot(p)}catch(e){p.traces.pop();throw e}renderPlots()}),btn('複製',()=>{const q=structuredClone(p);q.id=uid();q.title+=' 副本';workspace.plots.push(q);if(plotView!==undefined)plotView=q.id;renderPlots()}),btn('刪除',()=>{workspace.plots=workspace.plots.filter(q=>q.id!==p.id);renderPlots()}));card.append(toolbar);const layout=plotInspector(card,plotView!==undefined,p.id);const curves=resolvePlot(p);const chart=document.createElement('div');chart.innerHTML=renderPlot(p,curves);layout.chart.append(chart);attachLegend(chart,p);card.dataset.plotId=p.id;attachOriginInteraction(chart,p,curves,target=>{const live=Array.from(document.querySelectorAll<HTMLElement>('.plot-card')).find(c=>c.dataset.plotId===p.id);if(live)openFormatTarget(live,p.id,target)});const vp=viewportControls(chart,p,curves,cfg=>{renderPlot({...p,settings:cfg},curves);const before=p.settings;p.settings=cfg;try{renderPlots()}catch(e){p.settings=before;throw e}},e=>{status.textContent=String(e)});if(vp)layout.chart.append(vp);const aspect=aspectControls(p.aspectRatio,next=>{const candidate={...p,aspectRatio:next};renderPlot(candidate,curves);if(next===undefined)delete p.aspectRatio;else p.aspectRatio=next;renderPlots();status.textContent='已套用圖表長寬比'},e=>{status.textContent=String(e)});const tiles=tileControls(p.tile,next=>{p.tile=next;renderPlots()},e=>{status.textContent=String(e)});const ul=document.createElement('ul');for(const t of p.traces){const li=document.createElement('li');const c=document.createElement('input');c.type='color';c.value=t.color;c.setAttribute('aria-label','曲線顏色');c.onchange=()=>{t.color=c.value;renderPlots()};const n=document.createElement('input');n.value=t.name;n.setAttribute('aria-label','曲線名稱');n.onchange=()=>{t.name=n.value;renderPlots()};const ax=document.createElement('select');ax.setAttribute('aria-label','Y 軸位置');option(ax,'left','左 Y');option(ax,'right','右 Y');ax.value=t.axis??'left';ax.hidden=p.kind!=='xy';ax.onchange=()=>{t.axis=ax.value as 'left'|'right';renderPlots()};const hide=document.createElement('input');hide.type='checkbox';hide.checked=!t.hidden;hide.title='顯示曲線';hide.setAttribute('aria-label','顯示曲線');hide.onchange=()=>{const before=t.hidden;try{const candidate={...p,traces:p.traces.map(q=>q.id===t.id?{...q,hidden:!hide.checked}:q)};renderPlot(candidate,resolvePlot(candidate));t.hidden=!hide.checked;renderPlots()}catch(e){if(before===undefined)delete t.hidden;else t.hidden=before;hide.checked=!before;status.textContent=String(e)}};const dash=document.createElement('select');dash.setAttribute('aria-label','曲線線型');for(const [v,l] of [['','實線'],['5 3','虛線'],['1 3','點線'],['8 3 1 3','點畫線']])option(dash,v,l);dash.value=t.dash??'';dash.onchange=()=>{t.dash=dash.value;renderPlots()};const remove=btn('移除',()=>{p.traces=p.traces.filter(q=>q.id!==t.id);p.markers=p.markers.filter(m=>m.traceId!==t.id);renderPlots()});remove.classList.add('trace-remove');const more=disclosure('trace:'+p.id+':'+t.id,'樣式','曲線樣式');const head=document.createElement('div');head.className='trace-head';head.append(hide,c,n,more.button,remove);const caption=sourceCaption(t,byId);li.title=caption.textContent??'';const dashRow=document.createElement('label');dashRow.className='trace-dash';if(p.kind==='xy')dashRow.append('Y 軸',ax);dashRow.append('線型',dash);li.append(head,more.body);more.body.append(dashRow,traceStyleControls(t,next=>{const preview={...p,traces:p.traces.map(q=>q.id===t.id?{...q,...next}:q)};renderPlot(preview,resolvePlot(preview));const before=p.traces;p.traces=preview.traces;try{renderPlots()}catch(e){p.traces=before;throw e}},e=>{status.textContent=String(e)}),caption);ul.append(li)}layout.category('series');layout.section('曲線',ul);if(curves.length){const marker=document.createElement('div');marker.className='plot-controls marker-controls';const tr=document.createElement('select');tr.setAttribute('aria-label','標記曲線');for(const c of curves)option(tr,c.id,c.name);const input=document.createElement('input');input.type='number';input.step='any';input.placeholder=p.kind==='xy'?'X 值':'資料索引 (從 0 開始)';marker.append(tr,input,btn('新增標記',()=>{if(input.value.trim()==='')throw Error('請輸入座標');const c=curves.find(c=>c.id===tr.value)!;const v=Number(input.value),i=p.kind==='xy'?nearest(c.points,v):v;if(!Number.isSafeInteger(i)||i<0||i>=c.points.length||!Number.isFinite(c.points[i].x)||!Number.isFinite(c.points[i].y))throw Error('無有效資料點');appendMarker(p.markers,c.id,i);renderPlots()}));if(p.kind!=='xy'){const f=document.createElement('input');f.type='number';f.step='any';f.min='0';f.placeholder='指定頻率 (GHz)';f.setAttribute('aria-label','指定頻率 (GHz)');marker.append(f,btn('新增最近頻率標記',()=>{if(!f.value.trim())throw Error('請輸入頻率');const {net,i,j}=rfSelection(p,tr.value),k=nearestRfFrequency(net,i,j,Number(f.value)*1e9);if(k<0)throw Error('無有效資料點');appendMarker(p.markers,tr.value,k);renderPlots()}))}if(p.kind==='xy'){for(const k of ['min','max'] as const)marker.append(btn(k==='min'?'最小值':'最大值',()=>{const c=curves.find(c=>c.id===tr.value)!;const i=extremum(c.points,k);if(i<0)throw Error('無有效資料');appendMarker(p.markers,c.id,i);renderPlots()}));marker.append(btn('目標值搜尋',()=>{if(!input.value.trim())throw Error('請輸入目標 Y 值');const c=curves.find(c=>c.id===tr.value)!;const out=targetCrossings(c.points,Number(input.value));status.textContent=out.length?`交點 X：${out.map(q=>q.x.toPrecision(7)).join('、')}`:'無交點'}))}const list=document.createElement('div');list.className='marker-list';const numbers=markerNumbers(p.markers);for(const [i,m] of p.markers.entries()){const q=curves.find(c=>c.id===m.traceId)?.points[m.index];if(!q)continue;const row=document.createElement('p');row.textContent=p.kind==='xy'?`M${numbers[i]} · ${q.x.toPrecision(6)}, ${q.y.toPrecision(6)}`:`M${numbers[i]} · ${rfMarkerCaption(p,m)}`;row.append(btn('移除',()=>{p.markers.splice(i,1);renderPlots()}));list.append(row)}layout.section('標記',marker,list)}const titleInput=document.createElement('input');titleInput.value=p.title;titleInput.setAttribute('aria-label','圖表名稱');titleInput.onchange=()=>{p.title=titleInput.value;renderPlots()};const controls=document.createElement('div');controls.className='plot-controls';controls.append(titleInput,btn('匯出 SVG',()=>download(new Blob([svgExport(p,curves)],{type:'image/svg+xml'}),'rf-chart.svg')),btn('匯出 PNG',()=>{void workspaceTask(async()=>{await exportPng(p,curves);status.textContent='已匯出 PNG'})}));layout.category('axes');layout.inspector.append(settingsPanel(p,next=>{renderPlot({...p,settings:next},curves);p.settings=next;renderPlots();status.textContent='已套用圖表設定'},btn));layout.category('look');layout.inspector.append(appearancePanel(p.kind==='xy'?p.settings?.appearance:p.settings?.rfAppearance,a=>{const before=p.settings;const next={...structuredClone(before??defaults()),[p.kind==='xy'?'appearance':'rfAppearance']:a};validateSettings(next);renderPlot({...p,settings:next},curves);p.settings=next;try{renderPlots()}catch(e){p.settings=before;throw e}},e=>{status.textContent=String(e)},p.kind));if(p.kind==='smith')layout.inspector.append(smithAppearancePanel(p.settings?.smithAppearance,p.settings?.rfAppearance,a=>{const before=p.settings;const next=structuredClone(before??defaults());if(a===undefined)delete next.smithAppearance;else next.smithAppearance=a;validateSettings(next);renderPlot({...p,settings:next},curves);p.settings=next;try{renderPlots()}catch(e){p.settings=before;throw e}},e=>{status.textContent=String(e)}));if(p.kind==='polar')layout.inspector.append(polarAppearancePanel(p.settings?.polarAppearance,p.settings?.rfAppearance,a=>{const before=p.settings;const next=structuredClone(before??defaults());if(a===undefined)delete next.polarAppearance;else next.polarAppearance=a;validateSettings(next);renderPlot({...p,settings:next},curves);p.settings=next;try{renderPlots()}catch(e){p.settings=before;throw e}},e=>{status.textContent=String(e)}));layout.inspector.append(styleLibraryPanel(styleLibrary,p,next=>{const before=p.settings;renderPlot({...p,settings:next},curves);p.settings=next;try{renderPlots()}catch(e){p.settings=before;throw e}},message=>{status.textContent=message}));layout.category('layout');layout.section('名稱與匯出',controls);layout.fold('layout:'+p.id,'版面配置',aspect,tiles);if(curves.length)layout.inspector.append(operationPanel(p,curves));fragment.append(card)}applyOverview(root,overviewColumns,plotView!==undefined);root.replaceChildren(fragment);restoreInspectors(root);if(record){workspace.commit();pruneCache();}syncHistory();refreshSourceManager();$('overviewOptions').replaceChildren(overviewControl(overviewColumns,next=>{const prev=overviewColumns,view=plotView;overviewColumns=next;plotView=undefined;try{renderPlots(false);$('overviewOptions').querySelector('select')?.focus({preventScroll:true})}catch(e){overviewColumns=prev;plotView=view;renderPlots(false);status.textContent=String(e)}}));renderPlotNavigation($('plotNavigation'),workspace.plots,plotView,id=>{if(id===plotView)return;const previous=plotView;plotView=id;try{renderPlots(false)}catch(e){plotView=previous;status.textContent=String(e)}},direction=>{if(plotView!==undefined){const previous=workspace.plots;workspace.plots=movePlot(workspace.plots,plotView,direction);try{renderPlots()}catch(e){workspace.plots=previous;status.textContent=String(e)}}})}
$('addPlot').onclick=()=>{const p:Plot={id:uid(),title:'圖表 '+(workspace.plots.length+1),kind:'xy',grid:'z',traces:[],markers:[],settings:originPlotSettings()};workspace.plots.push(p);if(plotView!==undefined)plotView=p.id;renderPlots()};


function attachLegend(chart:HTMLElement,p:Plot){const svg=chart.querySelector('svg'),g=chart.querySelector<SVGGElement>('[data-legend]');if(!svg||!g)return;g.style.cursor='move';g.style.touchAction='none';g.onpointerdown=e=>{e.preventDefault();const matrix=svg.getScreenCTM()?.inverse();if(!matrix)return;const start=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix);const tr=g.transform.baseVal.getItem(0).matrix;const x0=tr.e,y0=tr.f;const W=svg.viewBox.baseVal.width-Number(g.dataset.lw),H=svg.viewBox.baseVal.height-Number(g.dataset.lh);g.setPointerCapture(e.pointerId);g.onpointermove=v=>{const q=new DOMPoint(v.clientX,v.clientY).matrixTransform(matrix);const x=Math.max(0,Math.min(W,x0+q.x-start.x)),y=Math.max(0,Math.min(H,y0+q.y-start.y));g.setAttribute('transform',`translate(${x} ${y})`);p.settings??=defaults();p.settings.legendPosition={x:W?x/W:0,y:H?y/H:0}};g.onpointerup=g.onpointercancel=()=>{g.onpointermove=null;workspace.commit();pruneCache();syncHistory();refreshSourceManager()}};g.ondblclick=()=>{if(p.settings)delete p.settings.legendPosition;renderPlots()}}

const diagramPage=initDiagramPage({onChange:()=>{try{refreshDirty()}catch{}scheduleAutosave()},status:m=>{status.textContent=m}});
function syncHistory(){try{refreshDirty()}catch{}scheduleAutosave();($<HTMLButtonElement>('undoPlot')).disabled=!workspace.canUndo;($<HTMLButtonElement>('redoPlot')).disabled=!workspace.canRedo}
function moveHistory(direction:'undo'|'redo'){if(transaction.busy||!(direction==='undo'?workspace.canUndo:workspace.canRedo))return;workspace[direction]();try{reconcileActive();renderPlots(false);refreshAfterSourceChange();status.textContent=direction==='undo'?'已復原工作區操作':'已重做工作區操作'}catch(e){workspace[direction==='undo'?'redo':'undo']();reconcileActive();renderPlots(false);refreshAfterSourceChange();status.textContent=String(e)}}
$('undoPlot').onclick=()=>moveHistory('undo');
$('redoPlot').onclick=()=>moveHistory('redo');
// Workspace-wide undo/redo; text fields keep the browser's own undo.
addEventListener('keydown',e=>{if(!(e.ctrlKey||e.metaKey)||e.altKey)return;const t=e.target as HTMLElement|null;if(t&&(t.isContentEditable||(t instanceof HTMLInputElement&&!['checkbox','radio','color','file','button'].includes(t.type))||t instanceof HTMLTextAreaElement))return;const k=e.key.toLowerCase();if(k==='z'&&!e.shiftKey){e.preventDefault();moveHistory('undo')}else if((k==='z'&&e.shiftKey)||k==='y'){e.preventDefault();moveHistory('redo')}});
syncHistory();
function operationPanel(p:Plot,curves:Curve[]){
  const d=document.createElement('details');const sum=document.createElement('summary');sum.textContent='數據操作與匯出';d.append(sum);
  const r=document.createElement('div');r.className='plot-controls';const a=document.createElement('select'),b=document.createElement('select');a.setAttribute('aria-label','曲線 A');b.setAttribute('aria-label','曲線 B');for(const c of curves){option(a,c.id,c.name);option(b,c.id,c.name)}b.selectedIndex=Math.min(1,curves.length-1);
  r.append(a,btn('匯出曲線 CSV',()=>{const c=curves.find(c=>c.id===a.value)!;download(new Blob(['\ufeff',curveCsv(c.name,p.kind==='xy'?c.xLabel??'X':'實部',p.kind==='xy'?c.yLabel??'Y':'虛部',c.points)],{type:'text/csv;charset=utf-8'}),'rf-curve.csv')}));
  if(p.kind==='xy'&&curves.length>=2){r.append(b,btn('曲線交點',()=>{const x=curves.find(c=>c.id===a.value)!,y=curves.find(c=>c.id===b.value)!;if(x.id===y.id||x.xLabel!==y.xLabel||x.yLabel!==y.yLabel||(x.axis??'left')!==(y.axis??'left'))throw Error('請選擇不同曲線，且 X／Y 欄位單位及座標軸需一致');const q=intersections(x.points,y.points);status.textContent=q.points.length||q.coincident.length?`交點：${q.points.slice(0,30).map(v=>`(${v.x.toPrecision(7)}, ${v.y.toPrecision(7)})`).join('、')}；重合區間 ${q.coincident.length} 組${q.points.length>30?'（僅顯示前 30 點）':''}`:'無交點'}));}
  if(p.kind==='xy'&&curves.length>=2){const op=document.createElement('select');op.setAttribute('aria-label','曲線運算');for(const [v,l] of [['add','A + B'],['sub','A − B'],['mul','A × B'],['div','A ÷ B']])option(op,v,l);r.append(op,btn('建立衍生曲線',()=>{const x=p.traces.find(t=>t.id===a.value),y=p.traces.find(t=>t.id===b.value);if(!x||!y||x.id===y.id||x.derivation||y.derivation)throw Error('請選擇兩條不同的原始曲線（暫不支援連鎖運算）');const symbol={add:'+',sub:'−',mul:'×',div:'÷'}[op.value as MathOp];const input=(t:typeof x)=>({sourceId:t.sourceId,param:t.param,mode:t.mode});const t={...x,id:uid(),name:`${x.name} ${symbol} ${y.name}`,color:nextTraceColor(p),hidden:false,derivation:{version:1 as const,op:op.value as MathOp,a:input(x),b:input(y)}};resolvePlot({...p,traces:[t]});p.traces.push(t);renderPlots();status.textContent='已建立衍生曲線；原始資料未變更'}));}d.append(r);if(p.markers.length){const m=document.createElement('div');m.className='plot-controls';const aa=document.createElement('select'),bb=document.createElement('select');aa.setAttribute('aria-label','標記 A');bb.setAttribute('aria-label','標記 B');const numbers=markerNumbers(p.markers);p.markers.forEach((_,i)=>{option(aa,String(i),'M'+numbers[i]);option(bb,String(i),'M'+numbers[i])});bb.selectedIndex=Math.min(1,p.markers.length-1);
    function marker(i:number){const m=p.markers[i],c=curves.find(c=>c.id===m.traceId),q=c?.points[m.index];if(!c||!q)throw Error('標記不存在');return {c,q}}
    m.append(aa,bb,btn('標記差值 B − A',()=>{const x=marker(+aa.value),y=marker(+bb.value);if(x.c.xLabel!==y.c.xLabel||x.c.yLabel!==y.c.yLabel)throw Error('標記單位不一致');const v=delta(x.q,y.q);status.textContent=`Δ${p.kind==='xy'?'X':'實部'} = ${v.x.toPrecision(7)}；Δ${p.kind==='xy'?'Y':'虛部'} = ${v.y.toPrecision(7)}`}));
    const pos=document.createElement('input');pos.type='number';pos.step='any';pos.placeholder=p.kind==='xy'?'新 X 座標':'新資料索引';m.append(pos,btn('更新標記 A',()=>{if(!pos.value.trim())throw Error('請輸入位置');const idx=+aa.value,{c}=marker(idx),v=+pos.value,k=p.kind==='xy'?nearest(c.points,v):v;if(!Number.isSafeInteger(k)||k<0||k>=c.points.length||![c.points[k].x,c.points[k].y].every(Number.isFinite))throw Error('無有效資料點');p.markers[idx].index=k;renderPlots()}));
    m.append(btn('匯出標記 CSV',()=>{const rf=p.kind!=='xy';const rows=[(rf?['標記','曲線','頻率 (Hz)','實部','虛部','幅度','幅度 (dB)','相位 (°)','Z0 (Ω)','R (Ω)','X (Ω)','阻抗狀態']:['標記','曲線','X','Y','X 單位／欄名','Y 單位／欄名']).map(csvCell).join(',')];for(let i=0;i<p.markers.length;i++){const {c,q}=marker(i);if(rf){const d=rfDetails(p,p.markers[i]);rows.push([`M${numbers[i]}`,c.name,d.frequencyHz,d.re,d.im,d.magnitude??'',d.db??'',d.phaseDeg??'',d.z0??'',d.impedance?.re??'',d.impedance?.im??'',d.impedanceStatus].map(csvCell).join(','))}else rows.push([`M${numbers[i]}`,c.name,q.x,q.y,c.xLabel??'X',c.yLabel??'Y'].map(csvCell).join(','))}download(new Blob(['\ufeff',rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),'rf-markers.csv')}));d.append(m)}return d;
}

async function exportPng(p:Plot,curves:Curve[]){download(new Blob([await pngBytes(p,curves)],{type:'image/png'}),'rf-chart.png')}
$('batchExport').onclick=()=>workspaceTask(async()=>{const button=$<HTMLButtonElement>('batchExport');button.disabled=true;try{const format=$<HTMLSelectElement>('batchFormat').value;const width=Number($<HTMLInputElement>('exportWidth').value),dpi=Number($<HTMLInputElement>('exportDpi').value);if(!workspace.plots.length||workspace.plots.length>100)throw Error('請建立 1–100 張圖表');const snapshot=structuredClone(workspace.plots),available=workspace.sources.slice(),files:{name:string;bytes:Uint8Array}[]=[];let total=0;for(const [i,p] of snapshot.entries()){const curves=resolvePlot(p,available);const bytes=format==='png'?await pngBytes(p,curves,width,dpi):new TextEncoder().encode(svgExport(p,curves));total+=bytes.length;if(total>120*1024*1024)throw Error('批次輸出超過容量限制');files.push({name:`chart-${String(i+1).padStart(3,'0')}.${format}`,bytes})}download(new Blob([zipFiles(files)],{type:'application/zip'}),'RF_Studio_Charts.zip');status.textContent=`已匯出 ${files.length} 張圖表`}catch(e){status.textContent='批次匯出失敗：'+String(e)}finally{button.disabled=false}});

// Local project file state. `savedSignature` is the manifest the linked file holds:
// undefined = no file yet; UNKNOWN = file linked but its exact content is not known here.
function currentView(sources:readonly Source[]){return active&&sources.some(s=>s.id===active)?{sourceId:active,param:select.value,mode:table?tableMode():mode.value}:null}
function currentManifest(sources:readonly Source[]){try{return snapshotManifest(sources,workspace.plots,currentView(sources),plotView,overviewColumns,diagramPage.getDiagrams())}catch{return snapshotManifest(sources,workspace.plots,null,plotView,overviewColumns,diagramPage.getDiagrams())}}
function updateFileState(){
 const name=fileName??'未命名專案';
 $('fileState').textContent=`${fileHandle||fileName?'檔案：':''}${name}${dirty?' ● 尚未儲存':''}`;
 document.title=`${dirty?'● ':''}${name} — RF Studio R2`;
 $('headerFile').textContent=`${name}${dirty?' ●':''}`;
 $('statusFile').textContent=`${name}${dirty?' ● 未儲存':''}`;
}
/** Recompute whether the workspace differs from the linked file; returns the manifest it compared. */
function refreshDirty(){
 const manifest=currentManifest([...workspace.sources]),empty=!workspace.sources.length&&!workspace.plots.length&&diagramPage.isBlank();
 dirty=savedSignature===undefined?!empty:JSON.stringify(manifest)!==savedSignature;
 updateFileState();return manifest;
}
function linkFile(handle:localFile.ProjectHandle|undefined,name:string){fileHandle=handle;fileName=name;savedSignature=JSON.stringify(currentManifest([...workspace.sources]));dirty=false;updateFileState();scheduleAutosave(0)}
function askPersistence(){if(persistAsked)return;persistAsked=true;void navigator.storage?.persist?.().catch(()=>false)}

// Workspace autosave: manifest + referenced raw sources + linked-file state commit in one IndexedDB transaction.
function scheduleAutosave(delay=600){if(!autosaveReady)return;clearTimeout(autosaveTimer);autosaveTimer=setTimeout(()=>void autosaveNow(),delay)}
function autosaveNow():Promise<void>{
 clearTimeout(autosaveTimer);autosaveTimer=undefined;
 if(!autosaveReady)return autosaveRun;
 if(transaction.busy){scheduleAutosave(300);return autosaveRun}
 let manifest:ReturnType<typeof snapshotManifest>,sources:Source[];
 try{sources=[...workspace.sources];manifest=refreshDirty()}
 catch(e){autosaveLabel.textContent='工作區自動保存失敗：'+(e as Error).message+'；請儲存專案檔';return autosaveRun}
 const savedAt=new Date(),file={dirty,...(fileName===undefined?{}:{name:fileName}),...(fileHandle===undefined?{}:{handle:fileHandle})};
 autosaveRun=autosaveRun.then(()=>saveWorkspaceSnapshot(sources,manifest,savedAt.toISOString(),file)).then(
  ()=>{autosaveLabel.textContent=`工作區已自動保存 ${savedAt.toLocaleTimeString()}`;askPersistence()},
  e=>{autosaveLabel.textContent='工作區自動保存失敗：'+(e instanceof Error?e.message:String(e))+'；請儲存專案檔'});
 return autosaveRun;
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&autosaveTimer!==undefined)void autosaveNow()});
addEventListener('pagehide',()=>{if(autosaveTimer!==undefined)void autosaveNow()});
addEventListener('beforeunload',e=>{try{refreshDirty()}catch{}if(dirty){e.preventDefault();e.returnValue=''}});
$('clearAutosave').onclick=()=>workspaceTask(async()=>{clearTimeout(autosaveTimer);autosaveTimer=undefined;try{await autosaveRun;await clearWorkspaceSnapshot();autosaveReady=false;autosaveLabel.textContent='已清除自動保存的工作區；下次變更時重新開始保存';status.textContent='已清除自動保存的工作區（原始檔清單與硬碟上的專案檔不受影響）'}catch(e){status.textContent='清除自動保存失敗：'+String(e)}finally{setTimeout(()=>{autosaveReady=true},0)}});

// Open / Save / Save As on local files. Pickers run first, directly in the user gesture.
async function projectBlob(){for(const p of workspace.plots)validateMarkers(p,resolvePlot(p));return packBinary([...workspace.sources],workspace.plots,currentView(workspace.sources),plotView,overviewColumns,diagramPage.getDiagrams())}
const suggestedName=()=>fileName&&/\.rfproject$/i.test(fileName)?fileName:'RF_Studio.rfproject';
async function saveToFile(saveAs:boolean){
 if(transaction.busy)return;
 if(!localFile.supported()){
  // Fallback (Firefox/Safari): the browser's download folder is the save location.
  await workspaceTask(async()=>{try{const name=suggestedName();download(await projectBlob(),name);linkFile(undefined,name);status.textContent=`已下載專案檔 ${name}（此瀏覽器不支援直接存檔，請到下載資料夾取用）`;statusToast('已下載專案檔')}catch(e){status.textContent='專案儲存失敗：'+String(e)}});
  return;
 }
 let handle=saveAs?undefined:fileHandle;
 try{
  if(!handle){handle=await localFile.pickSave(suggestedName());if(!handle)return}
  else if(!await localFile.ensurePermission(handle,'readwrite')){status.textContent=`沒有寫入 ${handle.name} 的權限；請改用「另存新檔…」`;return}
 }catch(e){status.textContent='無法選擇檔案：'+String(e);return}
 const target=handle;
 await workspaceTask(async()=>{try{await localFile.writeProject(target,await projectBlob());linkFile(target,target.name);status.textContent=`已儲存到 ${target.name}（${new Date().toLocaleTimeString()}）`;statusToast('已儲存')}catch(e){
  const stage=e instanceof localFile.ProjectWriteError?e.stage:'before-close';
  // The previously linked file may no longer match its last verified snapshot.
  // This also covers Save As when the picker selected the same existing file.
  if(stage!=='before-close'&&fileHandle){savedSignature=UNKNOWN;refreshDirty();scheduleAutosave(0)}
  const outcome=stage==='readback'?'已寫入但無法驗證，請先確認磁碟上的檔案':stage==='close'?'無法確認寫入結果，請先確認磁碟上的檔案':'儲存失敗，原檔未變更';
  status.textContent=`${target.name}：${outcome}：`+(e instanceof Error?e.message:String(e));
 }});
 askPersistence();
}
async function openFromFile(){
 if(transaction.busy)return;
 try{refreshDirty()}catch{}
 if(dirty&&!confirm('目前的變更尚未儲存到專案檔，仍要開啟其他專案？\n（變更仍保留在瀏覽器自動保存，直到下一次變更）'))return;
 if(!localFile.supported()){projectGuardPassed=true;$<HTMLInputElement>('project').click();return}
 let handle:localFile.ProjectHandle|undefined;
 try{handle=await localFile.pickOpen();if(!handle)return}catch(e){status.textContent='無法開啟檔案：'+String(e);return}
 const target=handle;
 await workspaceTask(async()=>{try{await applyProject(await unpackProject(await target.getFile()));linkFile(target,target.name);status.textContent=`已開啟 ${target.name}，專案完整性驗證通過`}catch(e){status.textContent=`開啟 ${target.name} 失敗：`+String(e)}});
}
$('saveFile').onclick=()=>void saveToFile(false);
$('saveFileAs').onclick=()=>void saveToFile(true);
$('openFile').onclick=()=>void openFromFile();let projectGuardPassed=false;$('project').addEventListener('click',e=>{if(projectGuardPassed){projectGuardPassed=false;return}try{refreshDirty()}catch{}if(dirty&&!confirm('目前的變更尚未儲存到專案檔，仍要開啟其他專案？\n（變更仍保留在瀏覽器自動保存，直到下一次變更）'))e.preventDefault()});
addEventListener('keydown',e=>{
 if(!(e.ctrlKey||e.metaKey)||e.altKey)return;
 const k=e.key.toLowerCase();
 if(k==='s'){e.preventDefault();void saveToFile(e.shiftKey)}
 else if(k==='o'&&!e.shiftKey){e.preventDefault();void openFromFile()}
});
/**
 * Startup restore. The snapshot is read without holding the workspace lock, so a slow or
 * unavailable IndexedDB never blocks the UI; it is applied only while the workspace is still
 * the untouched startup state, never over work the user has already started.
 */
async function restoreLastWorkspace(){
 const pristine=()=>!workspace.sources.length&&!workspace.plots.length&&!workspace.canUndo&&!workspace.canRedo&&diagramPage.isBlank();
 let stored:Awaited<ReturnType<typeof readWorkspaceSnapshot>>;
 try{stored=await readWorkspaceSnapshot()}catch(e){autosaveLabel.textContent='此環境無法使用瀏覽器儲存，請匯出專案備份';return}
 if(!stored){autosaveLabel.textContent='工作區會自動保存在此瀏覽器';return}
 const saved=stored;
 if(!pristine()||transaction.busy){autosaveLabel.textContent='已有新的工作，未恢復上次工作區；下一次變更會覆蓋自動保存';return}
 await workspaceTask(async()=>{
  if(!pristine()){autosaveLabel.textContent='已有新的工作，未恢復上次工作區；下一次變更會覆蓋自動保存';return}
  try{
   const a=await restoreSnapshot(saved.manifest,id=>saved.bytes.get(id));
   await applyProject(a);
   fileHandle=saved.file.handle;fileName=saved.file.name;savedSignature=saved.file.dirty?(fileName===undefined?undefined:UNKNOWN):JSON.stringify(currentManifest([...workspace.sources]));refreshDirty();
   const when=new Date(saved.savedAt);
   status.textContent=`已恢復上次工作區${fileName?`「${fileName}」${dirty?'（含尚未儲存的變更）':''}`:''}（${a.sources.length} 個來源、${a.plots.length} 張圖表；保存於 ${isNaN(when.getTime())?saved.savedAt:when.toLocaleString()}）`;
   autosaveLabel.textContent='工作區會自動保存在此瀏覽器';
  }catch(e){
   status.textContent='上次工作區無法恢復：'+(e instanceof Error?e.message:String(e))+'。原始檔仍可從「列出已存原始檔」讀取；下一次變更會覆蓋自動保存。';
   autosaveLabel.textContent='自動保存的工作區無法恢復';
  }
 });
}

initWorkspaceShell();initStartPanel();
initTheme();initRibbon(document.querySelector('.brand .version')?.textContent??'');initContextMenu();
initCalibrationPage();
decorate({file:'import',demo:'demo',openFile:'open',saveFile:'save',saveFileAs:'saveAs',undoPlot:'undo',redoPlot:'redo',addPlot:'chart',export:'export',batchExport:'zip'});
{const src=$('autosave'),dst=$('statusSave');const mirror=()=>{dst.textContent=src.textContent??''};new MutationObserver(mirror).observe(src,{childList:true,characterData:true,subtree:true});mirror()}
// Chart-card commands get recognisable icons (CSS masks: the card's own SVG count stays the chart's); the primary one is emphasised. Names stay unchanged.
{const glyph:Record<string,string>={'專注檢視':'focus','加入曲線':'plus','複製':'copy','刪除':'trash','編輯圖表':'edit'};
 const mark=()=>{for(const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#plots .plot-card > .plot-controls > button, #plots .plot-card > button'))){const t=(b.textContent??'').trim();if(!glyph[t]||b.dataset.glyph)continue;b.classList.add('with-icon','card-command');if(t==='加入曲線')b.classList.add('card-primary');if(t==='刪除')b.classList.add('card-danger');b.dataset.glyph=glyph[t]}};
 new MutationObserver(mark).observe($('plots'),{childList:true,subtree:true});mark()}
initInspectorResize();
renderPlots(false);
void restoreLastWorkspace().finally(()=>{autosaveReady=true;updateFileState();if(!workspace.sources.length&&!workspace.plots.length&&diagramPage.isBlank())return;scheduleAutosave()});
