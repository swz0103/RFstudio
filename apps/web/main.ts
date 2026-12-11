import {StyleLibrary} from '../../packages/model/style-library';
import {styleLibraryPanel} from './style-library-controls';
import {polarAppearancePanel} from './polar-appearance-controls';
import {smithAppearancePanel} from './smith-appearance-controls';
import {curveSettings} from './curve-settings';
import {markerControls,markerOperations} from './marker-controls';
import type {PlotControlActions} from './plot-control-actions';
import {preparePlotLoad} from '../../packages/app/prepare-plot-load';
import {stageSourceReplacement} from '../../packages/app/replace-source';
import {plotInspector} from './plot-inspector';
import {settingsPanel} from './settings-controls';
import {SourceManager} from './source-manager';
import {sourceLabel} from '../../packages/model/source';
import {sourceUsage} from '../../packages/app/source-management';
import {showChartFocus} from './chart-focus';
import {applyOverview,applyTile,overviewControl,tileControls,aspectControls} from './overview-layout';
import {reconcilePlotView,visiblePlots,type OverviewColumns,type PlotView} from '../../packages/model/plot-view';
import {renderPlotNavigation} from './plot-navigation';
import {initWorkspaceShell} from './workspace-shell';
import {download,pngBytes,svgExport} from './browser-export';
import {appearancePanel} from './appearance-controls';
import {ParsedCache} from '../../packages/app/parsed-cache';
import {stageSources,ImportFile} from '../../packages/app/import-sources';
import {WorkspaceTransaction} from '../../packages/app/transaction';
import {resolveCurves,validateMarkers,tableChoice} from '../../packages/app/resolve-plot';
import {packBinary,unpackProject} from '../../packages/project/binary';
import {JsonProjectSizeError,LIMITS} from '../../packages/project/archive';
import {BrowserParser} from './browser-parser';
import {migrateLegacy} from '../../packages/project/legacy';
import {exportPlotBatch} from '../../packages/app/export-plot-batch';
import {WorkspaceController} from '../../packages/app/workspace-controller';
import type {PlotCommand} from '../../packages/app/plot-commands';
import {intersections,curveCsv,MathOp} from '../../packages/chart/operations';
import {viewportControls,clearViewportTools} from './viewport-controls';
import {defaults,validateSettings} from '../../packages/chart/settings';
import {Plot,Curve,renderPlot} from '../../packages/chart/multi';import {packJsonProject} from '../../packages/project/workspace';
import type {Network} from '../../packages/model/network';
import type {Dataset,ParsedSource} from '../../packages/model/dataset';
import {trace,svg} from '../../packages/chart/xy';import {storeSources,listSources,readSource,Source} from '../../packages/platform/storage';
type Parsed=ParsedSource;let workerFallback=false;
const parser=new BrowserParser(()=> (window as Window & {rfParserWorker?:string}).rfParserWorker);
const parsedCache=new ParsedCache(async s=>{const result=await parser.parse(s);workerFallback ||= result.fallback;return result.value});
async function parseAsync(s:Source):Promise<Parsed>{return parsedCache.load(s)}
function parsed(s:Source):Parsed{return parsedCache.get(s)}
function tableMode(){return 'table:'+($<HTMLSelectElement>('sheet').value||'0')+':'+$<HTMLSelectElement>('xcol').value}
const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;let net:Network|undefined,table:Dataset|undefined;let name='',active='';const workspace=new WorkspaceController();const styleLibrary=new StyleLibrary();let plotView:PlotView;let overviewColumns:OverviewColumns=1;let serial=0;const uid=()=>Date.now().toString(36)+'-'+(++serial).toString(36);const status=$('status'),select=$<HTMLSelectElement>('param'),mode=$<HTMLSelectElement>('mode');
const transaction=new WorkspaceTransaction();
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
function refreshSourceManager(){const s=workspace.sources.find(v=>v.id===active);const retained=workspace.retainedSources;sourceManager.update({sources:workspace.sources,plots:workspace.plots,active,usage:sourceUsage(workspace.plots),reason:s?workspace.removalReason(s.id):undefined,retainedCount:retained.length-workspace.sources.length,retainedBytes:retained.reduce((n,s)=>n+s.bytes.byteLength,0)-workspace.sources.reduce((n,s)=>n+s.bytes.byteLength,0),data:s?parsed(s):undefined,sheet:Number($<HTMLSelectElement>('sheet').value||0),canClearHistory:workspace.canUndo||workspace.canRedo,canUndo:workspace.canUndo,canRedo:workspace.canRedo});}
async function loadBatch(files:readonly ImportFile[]){if(!files.length)return;try{const staged=await stageSources(workspace.retainedSources,files,parseAsync);if(!staged.active)return;workspace.importSelected(staged.selected);activate(workspace.sources.find(s=>s.id===staged.active!.id)!);pruneCache();syncHistory();refresh();try{await storeSources(staged.selected);status.textContent='已解析並保存原始檔'+(workerFallback?'（Worker 備援模式）':'')}catch{status.textContent='已解析；永久儲存失敗，請匯出專案備份'+(workerFallback?'（Worker 備援模式）':'')}}catch(e){status.textContent='匯入失敗：'+(e as Error).message}}
async function load(name:string,bytes:ArrayBuffer){await loadBatch([{name,size:bytes.byteLength,arrayBuffer:async()=>bytes}])}

$<HTMLInputElement>('file').onchange=e=>{const input=e.target as HTMLInputElement,files=Array.from(input.files??[]);input.value='';return workspaceTask(()=>loadBatch(files))};select.onchange=draw;mode.onchange=draw;$('xcol').onchange=draw;$('current').onchange=()=>{const s=workspace.sources.find(s=>s.id===$<HTMLSelectElement>('current').value);if(s){activate(s);refreshSourceManager()}};$('demo').onclick=()=>workspaceTask(()=>load('示範.s2p',new TextEncoder().encode('# RI GHz S R 75\n1 .1 0 .8 0 .02 0 .2 0\n2 .05 0 .6 0 .02 0 .3 0\n3 .2 0 .4 0 .01 0 .1 0').buffer));$('export').onclick=()=>{const el=$('chart').querySelector('svg');if(el)download(new Blob([el.outerHTML],{type:'image/svg+xml'}),'rf-chart.svg')};
$('saved').onclick=()=>workspaceTask(async()=>{try{const sel=$<HTMLSelectElement>('savedList');sel.replaceChildren();for(const s of await listSources())option(sel,s.id,s.name);status.textContent='已讀取清單'}catch(e){status.textContent=String(e)}});$('restore').onclick=()=>workspaceTask(async()=>{try{const s=await readSource($<HTMLSelectElement>('savedList').value);if(!s)throw Error('來源不存在或完整性錯誤');await load(s.name,s.bytes)}catch(e){status.textContent=String(e)}});
$('saveProject').onclick=()=>workspaceTask(async()=>{try{const view=active?{sourceId:active,param:select.value,mode:table?tableMode():mode.value}:null;for(const p of workspace.plots)validateMarkers(p,resolvePlot(p));const archive=await packJsonProject([...workspace.sources],workspace.plots,view,plotView,overviewColumns);download(archive,'RF_Studio.rfproject');status.textContent='已匯出 JSON 專案'}catch(e){status.textContent='專案匯出失敗：'+String(e)}});
$('saveBinary').onclick=()=>workspaceTask(async()=>{const b=$<HTMLButtonElement>('saveBinary');if(b.disabled)return;b.disabled=true;try{const view=active?{sourceId:active,param:select.value,mode:table?tableMode():mode.value}:null;for(const p of workspace.plots)validateMarkers(p,resolvePlot(p));const archive=await packBinary([...workspace.sources],workspace.plots,view,plotView,overviewColumns);download(archive,'RF_Studio.rfproject');status.textContent='已匯出二進位專案'}catch(e){status.textContent='專案匯出失敗：'+String(e)}finally{b.disabled=false}});
$<HTMLInputElement>('project').onchange=e=>{const input=e.target as HTMLInputElement,f=input.files?.[0];input.value='';if(!f)return;return workspaceTask(async()=>{try{const a=await unpackProject(f);await preparePlotLoad(a,parseAsync);workspace.reset(a.sources,a.plots);sourceManager.resetSelection();plotView=a.plotView;overviewColumns=a.overviewColumns??1;clearViewportTools();clearActiveSource();renderPlots(false);if(a.view){activate(workspace.sources.find(s=>s.id===a.view!.sourceId)!);select.value=a.view.param;if(table){const {sheet,x}=tableChoice(a.view.mode);$<HTMLSelectElement>('sheet').value=String(sheet);selectSheet(sheet);$<HTMLSelectElement>('xcol').value=String(x);select.value=a.view.param}else mode.value=a.view.mode;draw()}refresh();status.textContent='專案完整性驗證通過，已載入'}catch(e){status.textContent='專案載入失敗：'+String(e)}});};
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
function resolvePlot(p:Plot,available=workspace.sources):Curve[]{const byId=new Map(available.map(s=>[s.id,s]));return resolveCurves(p,id=>{const s=byId.get(id);return s?parsed(s):undefined})}
function lookupParsedSource(id:string){const source=workspace.sources.find(s=>s.id===id);return source?parsed(source):undefined}
function btn(label:string,fn:()=>void){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{try{fn()}catch(e){workspace.plots=workspace.committedPlots;renderPlots(false);status.textContent=String(e)}};return b}
/** Commands commit engineering state before refreshing the view. A rendering
 * error after commit is reported separately; do not corrupt undo/redo by undoing
 * a successful command just because the adapter failed. */
function dispatchPlotCommand(command:PlotCommand,selectAfter?:string):boolean{
 if(transaction.busy)return false;
 let committed=false;
 try{
  committed=workspace.executePlotCommand(command,p=>{const curves=resolvePlot(p);validateMarkers(p,curves);renderPlot(p,curves)});
  if(!committed)return true;
  if(selectAfter!==undefined)plotView=selectAfter;
  pruneCache();renderPlots(false);return true;
 }catch(e){status.textContent=(committed?'圖表命令已提交，但介面更新失敗：':'圖表命令失敗：')+String(e);return false;}
}
function renderPlots(record=true){const byId=new Map(workspace.sources.map(s=>[s.id,s]));const root=$('plots');plotView=reconcilePlotView(plotView,workspace.plots);const fragment=document.createDocumentFragment();for(const p of visiblePlots(workspace.plots,plotView)){const card=document.createElement('article');card.className='plot-card';applyTile(card,p.tile,plotView!==undefined);const heading=document.createElement('h3');heading.textContent=p.title;card.append(heading);if(plotView===undefined&&overviewColumns>1){card.classList.add('overview-tile');const chart=document.createElement('div');chart.className='plot-canvas';chart.innerHTML=renderPlot(p,resolvePlot(p));card.append(chart,btn('專注檢視',()=>showChartFocus(p,resolvePlot(p),workspace.plots.map(q=>q.id))),btn('編輯圖表',()=>{plotView=p.id;renderPlots(false)}));fragment.append(card);continue;}const toolbar=document.createElement('div');toolbar.className='plot-controls';const kind=document.createElement('select');kind.setAttribute('aria-label','圖表類型');for(const [v,l] of [['xy','直角座標圖'],['smith','史密斯圖'],['polar','極座標圖']])option(kind,v,l);kind.value=p.kind;kind.onchange=()=>{const old=p.kind;p.kind=kind.value as Plot['kind'];try{validateMarkers(p,resolvePlot(p));renderPlots()}catch(e){p.kind=old;kind.value=old;status.textContent=String(e)}};const grid=document.createElement('select');grid.setAttribute('aria-label','史密斯圖格線');for(const [v,l] of [['z','阻抗 Z'],['y','導納 Y'],['zy','Z＋Y']])option(grid,v,l);grid.value=p.grid;grid.hidden=p.kind!=='smith';grid.onchange=()=>{p.grid=grid.value as Plot['grid'];renderPlots()};toolbar.append(kind,grid,btn('專注檢視',()=>showChartFocus(p,resolvePlot(p),workspace.plots.map(q=>q.id))),btn('加入曲線',()=>{if(!active)throw Error('請先匯入資料');const t={id:uid(),sourceId:active,param:select.value,mode:table?tableMode():mode.value,name:name+' · '+(select.selectedOptions[0]?.textContent??''),color:palette[p.traces.length%palette.length]};p.traces.push(t);try{resolvePlot(p)}catch(e){p.traces.pop();throw e}renderPlots()}),btn('複製',()=>{const id=uid();dispatchPlotCommand({type:'duplicate',id:p.id,newId:id},plotView===undefined?undefined:id)}),btn('刪除',()=>{dispatchPlotCommand({type:'remove',id:p.id})}));card.append(toolbar);const layout=plotInspector(card,plotView!==undefined);const curves=resolvePlot(p);const chart=document.createElement('div');chart.innerHTML=renderPlot(p,curves);layout.chart.append(chart);attachLegend(chart,p);const vp=viewportControls(chart,p,curves,cfg=>{renderPlot({...p,settings:cfg},curves);const before=p.settings;p.settings=cfg;try{renderPlots()}catch(e){p.settings=before;throw e}},e=>{status.textContent=String(e)});if(vp)layout.chart.append(vp);layout.inspector.append(settingsPanel(p,next=>{renderPlot({...p,settings:next},curves);p.settings=next;renderPlots();status.textContent='已套用圖表設定'},btn));layout.inspector.append(styleLibraryPanel(styleLibrary,p,next=>{const before=p.settings;renderPlot({...p,settings:next},curves);p.settings=next;try{renderPlots()}catch(e){p.settings=before;throw e}},message=>{status.textContent=message}));layout.inspector.append(appearancePanel(p.kind==='xy'?p.settings?.appearance:p.settings?.rfAppearance,a=>{const before=p.settings;const next={...structuredClone(before??defaults()),[p.kind==='xy'?'appearance':'rfAppearance']:a};validateSettings(next);renderPlot({...p,settings:next},curves);p.settings=next;try{renderPlots()}catch(e){p.settings=before;throw e}},e=>{status.textContent=String(e)}));if(p.kind==='smith')layout.inspector.append(smithAppearancePanel(p.settings?.smithAppearance,p.settings?.rfAppearance,a=>{const before=p.settings;const next=structuredClone(before??defaults());if(a===undefined)delete next.smithAppearance;else next.smithAppearance=a;validateSettings(next);renderPlot({...p,settings:next},curves);p.settings=next;try{renderPlots()}catch(e){p.settings=before;throw e}},e=>{status.textContent=String(e)}));if(p.kind==='polar')layout.inspector.append(polarAppearancePanel(p.settings?.polarAppearance,p.settings?.rfAppearance,a=>{const before=p.settings;const next=structuredClone(before??defaults());if(a===undefined)delete next.polarAppearance;else next.polarAppearance=a;validateSettings(next);renderPlot({...p,settings:next},curves);p.settings=next;try{renderPlots()}catch(e){p.settings=before;throw e}},e=>{status.textContent=String(e)}));const titleInput=document.createElement('input');titleInput.value=p.title;titleInput.setAttribute('aria-label','圖表名稱');titleInput.onchange=()=>{p.title=titleInput.value;renderPlots()};const controls=document.createElement('div');controls.className='plot-controls';controls.append(titleInput,btn('匯出 SVG',()=>download(new Blob([svgExport(p,curves)],{type:'image/svg+xml'}),'rf-chart.svg')),btn('匯出 PNG',()=>{void workspaceTask(async()=>{await exportPng(p,curves);status.textContent='已匯出 PNG'})}));layout.section('名稱與匯出',controls);layout.section('圖表長寬比',aspectControls(p.aspectRatio,next=>{const candidate={...p,aspectRatio:next};renderPlot(candidate,curves);if(next===undefined)delete p.aspectRatio;else p.aspectRatio=next;renderPlots();status.textContent='已套用圖表長寬比'},e=>{status.textContent=String(e)}));layout.section('總覽圖表配置',tileControls(p.tile,next=>{p.tile=next;renderPlots()},e=>{status.textContent=String(e)}));layout.section('曲線設定',curveSettings(p,byId,resolvePlot,plotActions));if(curves.length){layout.section('標記',...markerControls(p,curves,lookupParsedSource,plotActions));layout.inspector.append(operationPanel(p,curves))}fragment.append(card)}applyOverview(root,overviewColumns,plotView!==undefined);root.replaceChildren(fragment);if(record){workspace.commit();pruneCache();}syncHistory();refreshSourceManager();$('overviewOptions').replaceChildren(overviewControl(overviewColumns,next=>{const prev=overviewColumns,view=plotView;overviewColumns=next;plotView=undefined;try{renderPlots(false);$('overviewOptions').querySelector('select')?.focus({preventScroll:true})}catch(e){overviewColumns=prev;plotView=view;renderPlots(false);status.textContent=String(e)}}));renderPlotNavigation($('plotNavigation'),workspace.plots,plotView,id=>{if(id===plotView)return;const previous=plotView;plotView=id;try{renderPlots(false)}catch(e){plotView=previous;status.textContent=String(e)}},direction=>{if(plotView!==undefined)dispatchPlotCommand({type:'move',id:plotView,direction})})}
$('addPlot').onclick=()=>{const p:Plot={id:uid(),title:'圖表 '+(workspace.plots.length+1),kind:'xy',grid:'z',traces:[],markers:[]};dispatchPlotCommand({type:'add',plot:p},plotView===undefined?undefined:p.id)};


function attachLegend(chart:HTMLElement,p:Plot){const svg=chart.querySelector('svg'),g=chart.querySelector<SVGGElement>('[data-legend]');if(!svg||!g)return;g.style.cursor='move';g.style.touchAction='none';g.onpointerdown=e=>{e.preventDefault();const matrix=svg.getScreenCTM()?.inverse();if(!matrix)return;const start=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix);const tr=g.transform.baseVal.getItem(0).matrix;const x0=tr.e,y0=tr.f;const W=svg.viewBox.baseVal.width-Number(g.dataset.lw),H=svg.viewBox.baseVal.height-Number(g.dataset.lh);g.setPointerCapture(e.pointerId);g.onpointermove=v=>{const q=new DOMPoint(v.clientX,v.clientY).matrixTransform(matrix);const x=Math.max(0,Math.min(W,x0+q.x-start.x)),y=Math.max(0,Math.min(H,y0+q.y-start.y));g.setAttribute('transform',`translate(${x} ${y})`);p.settings??=defaults();p.settings.legendPosition={x:W?x/W:0,y:H?y/H:0}};g.onpointerup=g.onpointercancel=()=>{g.onpointermove=null;workspace.commit();pruneCache();syncHistory();refreshSourceManager()}};g.ondblclick=()=>{if(p.settings)delete p.settings.legendPosition;renderPlots()}}

function syncHistory(){($<HTMLButtonElement>('undoPlot')).disabled=!workspace.canUndo;($<HTMLButtonElement>('redoPlot')).disabled=!workspace.canRedo}
function moveHistory(direction:'undo'|'redo'){if(transaction.busy||!(direction==='undo'?workspace.canUndo:workspace.canRedo))return;workspace[direction]();try{reconcileActive();renderPlots(false);refreshAfterSourceChange();status.textContent=direction==='undo'?'已復原工作區操作':'已重做工作區操作'}catch(e){workspace[direction==='undo'?'redo':'undo']();reconcileActive();renderPlots(false);refreshAfterSourceChange();status.textContent=String(e)}}
$('undoPlot').onclick=()=>moveHistory('undo');
$('redoPlot').onclick=()=>moveHistory('redo');
syncHistory();
function operationPanel(p:Plot,curves:Curve[]){
  const d=document.createElement('details');const sum=document.createElement('summary');sum.textContent='數據操作與匯出';d.append(sum);
  const r=document.createElement('div');r.className='plot-controls';const a=document.createElement('select'),b=document.createElement('select');a.setAttribute('aria-label','曲線 A');b.setAttribute('aria-label','曲線 B');for(const c of curves){option(a,c.id,c.name);option(b,c.id,c.name)}b.selectedIndex=Math.min(1,curves.length-1);
  r.append(a,btn('匯出曲線 CSV',()=>{const c=curves.find(c=>c.id===a.value)!;download(new Blob(['\ufeff',curveCsv(c.name,p.kind==='xy'?c.xLabel??'X':'實部',p.kind==='xy'?c.yLabel??'Y':'虛部',c.points)],{type:'text/csv;charset=utf-8'}),'rf-curve.csv')}));
  if(p.kind==='xy'&&curves.length>=2){r.append(b,btn('曲線交點',()=>{const x=curves.find(c=>c.id===a.value)!,y=curves.find(c=>c.id===b.value)!;if(x.id===y.id||x.xLabel!==y.xLabel||x.yLabel!==y.yLabel||(x.axis??'left')!==(y.axis??'left'))throw Error('請選擇不同曲線，且 X／Y 欄位單位及座標軸需一致');const q=intersections(x.points,y.points);status.textContent=q.points.length||q.coincident.length?`交點：${q.points.slice(0,30).map(v=>`(${v.x.toPrecision(7)}, ${v.y.toPrecision(7)})`).join('、')}；重合區間 ${q.coincident.length} 組${q.points.length>30?'（僅顯示前 30 點）':''}`:'無交點'}));}
  if(p.kind==='xy'&&curves.length>=2){const op=document.createElement('select');op.setAttribute('aria-label','曲線運算');for(const [v,l] of [['add','A + B'],['sub','A − B'],['mul','A × B'],['div','A ÷ B']])option(op,v,l);r.append(op,btn('建立衍生曲線',()=>{const x=p.traces.find(t=>t.id===a.value),y=p.traces.find(t=>t.id===b.value);if(!x||!y||x.id===y.id||x.derivation||y.derivation)throw Error('請選擇兩條不同的原始曲線（暫不支援連鎖運算）');const symbol={add:'+',sub:'−',mul:'×',div:'÷'}[op.value as MathOp];const input=(t:typeof x)=>({sourceId:t.sourceId,param:t.param,mode:t.mode});const t={...x,id:uid(),name:`${x.name} ${symbol} ${y.name}`,color:palette[p.traces.length%palette.length],hidden:false,derivation:{version:1 as const,op:op.value as MathOp,a:input(x),b:input(y)}};resolvePlot({...p,traces:[t]});p.traces.push(t);renderPlots();status.textContent='已建立衍生曲線；原始資料未變更'}));}d.append(r);if(p.markers.length)d.append(markerOperations(p,curves,lookupParsedSource,plotActions));return d;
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

const plotActions:PlotControlActions={option,btn,renderPlots,report:message=>{status.textContent=message}};
initWorkspaceShell();
renderPlots(false);
