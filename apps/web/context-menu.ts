/**
 * Desktop-style right-click menus (Alpha 0.36). Presentation only: every item clicks an existing
 * control, so a menu can never do something the visible UI could not, and its disabled state
 * mirrors that control. The browser's own menu is suppressed inside the app except in text fields.
 */
import {initMenus,openContextMenu,type MenuItem} from './bench/menu';
import {icon} from './icons';

const byText=(root:ParentNode,text:string)=>Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(b=>(b.textContent??'').trim()===text);
/** An item that clicks `b`; disabled when the button is. Missing buttons give no item. */
const via=(b:HTMLButtonElement|undefined,label:string,glyph?:string,extra:Partial<Exclude<MenuItem,'-'>>={}):MenuItem[]=>
 b?[{label,icon:glyph?icon(glyph):undefined,disabled:b.disabled,run:()=>{if(!b.disabled)b.click()},...extra}]:[];

function chartItems(card:HTMLElement):MenuItem[]{
 return [
  ...via(byText(card,'專注檢視'),'專注檢視','focus'),
  ...via(byText(card,'編輯圖表'),'編輯圖表','edit'),
  ...via(byText(card,'加入曲線'),'加入曲線','plus'),
  '-',
  ...via(byText(card,'複製'),'複製','copy'),
  ...via(byText(card,'刪除'),'刪除','trash'),
  '-',
  ...via(byText(card,'匯出 SVG'),'匯出 SVG','export'),
  ...via(byText(card,'匯出 PNG'),'匯出 PNG','export'),
 ];
}
function sourceItems(row:HTMLElement):MenuItem[]{
 const pick=row.querySelector<HTMLButtonElement>('button.source-item');
 if(!pick)return [];
 // The detail actions act on the selected source, so select this one first and wait for its detail.
 const id=pick.dataset.sourceId??'';
 const ready=()=>{
  const now=document.querySelector(`#sourceList button.source-item[data-source-id="${CSS.escape(id)}"]`);
  return now?.getAttribute('aria-pressed')==='true'&&!document.querySelector('main > .bar')?.hasAttribute('inert');
 };
 const detail=()=>document.getElementById('sourceDetail');
 const act=(text:string)=>()=>{
  if(!ready())pick.click();
  const started=Date.now();
  const tryRun=()=>{
   if(!ready()){if(Date.now()-started<4000)setTimeout(tryRun,40);return}
   const b=detail()&&byText(detail()!,text);if(b&&!b.disabled)b.click();
  };
  tryRun();
 };
 const selected=pick.getAttribute('aria-pressed')==='true';
 const state=(text:string)=>{const b=detail()&&byText(detail()!,text);return selected?!b||b.disabled:false};
 return [
  {label:'下載原始檔',icon:icon('export'),disabled:state('下載原始檔'),run:act('下載原始檔')},
  {label:'移除工作區來源',icon:icon('trash'),disabled:state('移除工作區來源'),run:act('移除工作區來源')},
 ];
}
function canvasItems():MenuItem[]{
 const items:MenuItem[]=[...via((document.getElementById('addPlot') as HTMLButtonElement|null)??undefined,'新增圖表','chart')];
 const all=document.querySelector<HTMLButtonElement>('#plotNavigation [data-nav-key=all]');
 if(all&&all.offsetParent)items.push(...via(all,'全部圖表','grid'));
 const cols=document.querySelector<HTMLSelectElement>('#overviewOptions select[aria-label=總覽欄數]');
 if(cols&&cols.offsetParent&&!cols.disabled){
  items.push('-');
  for(const o of Array.from(cols.options))items.push({label:`總覽配置：${o.textContent}`,checked:cols.value===o.value,run:()=>{if(cols.value===o.value)return;cols.value=o.value;cols.dispatchEvent(new Event('change',{bubbles:true}))}});
 }
 return items;
}

/** Install once at startup. */
export function initContextMenu(){
 initMenus((t,x,y)=>{
  const card=t.closest<HTMLElement>('#plots .plot-card'),row=t.closest<HTMLElement>('#sourceList .source-batch-item');
  if(card){
   // Commands inside the format pane are its own; only the chart page itself gets the chart menu.
   if(t.closest('.plot-inspector'))return false;
   openContextMenu(chartItems(card),x,y,'圖表');return true;
  }
  if(row){openContextMenu(sourceItems(row),x,y,'資料來源');return true}
  if(t.closest('#plotWorkspace')&&!t.closest('button,select,input,label,a,summary')){openContextMenu(canvasItems(),x,y,'工作區');return true}
  return false;
 });
}
