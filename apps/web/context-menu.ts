/**
 * Desktop-style right-click menus (Alpha 0.36). Presentation only: every item clicks an existing
 * control, so a menu can never do something the visible UI could not, and its disabled state
 * mirrors that control. The browser's own menu is suppressed inside the app except in text fields.
 */
import {icon} from './icons';

export type MenuItem={label:string;icon?:string;shortcut?:string;checked?:boolean;disabled?:boolean;run:()=>void}|'-';

const textField=(t:EventTarget|null)=>{
 if(!(t instanceof Element))return false;
 const el=t.closest('input,textarea,[contenteditable=""],[contenteditable=true]');
 if(!el)return false;
 if(el instanceof HTMLInputElement)return !['checkbox','radio','button','submit','reset','color','range','file','image'].includes(el.type);
 return true;
};
const byText=(root:ParentNode,text:string)=>Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(b=>(b.textContent??'').trim()===text);
/** An item that clicks `b`; disabled when the button is. Missing buttons give no item. */
const via=(b:HTMLButtonElement|undefined,label:string,glyph?:string,extra:Partial<Exclude<MenuItem,'-'>>={}):MenuItem[]=>
 b?[{label,icon:glyph,disabled:b.disabled,run:()=>{if(!b.disabled)b.click()},...extra}]:[];

let menu:HTMLDivElement|undefined,restoreFocus:HTMLElement|null=null;

export function closeContextMenu(){
 if(!menu)return;
 menu.remove();menu=undefined;
 if(restoreFocus&&document.contains(restoreFocus))restoreFocus.focus({preventScroll:true});
 restoreFocus=null;
}

export function openContextMenu(items:MenuItem[],x:number,y:number,label='內容功能表'){
 closeContextMenu();
 const list=items.filter((it,i,a)=>it!=='-'||(i>0&&i<a.length-1&&a[i-1]!=='-'));
 if(!list.length)return;
 restoreFocus=document.activeElement as HTMLElement|null;
 const m=document.createElement('div');m.className='context-menu';m.setAttribute('role','menu');m.setAttribute('aria-label',label);m.tabIndex=-1;
 for(const it of list){
  if(it==='-'){const s=document.createElement('div');s.className='menu-sep';s.setAttribute('role','separator');m.append(s);continue}
  const b=document.createElement('button');b.type='button';
  b.setAttribute('role',it.checked===undefined?'menuitem':'menuitemradio');
  if(it.checked!==undefined)b.setAttribute('aria-checked',String(it.checked));
  if(it.disabled)b.setAttribute('aria-disabled','true');
  const l=document.createElement('span');l.className='menu-label';
  l.append(it.icon?icon(it.icon):Object.assign(document.createElement('span'),{className:'menu-gutter'}),document.createTextNode(it.label));b.append(l);
  if(it.shortcut){const k=document.createElement('kbd');k.textContent=it.shortcut;b.append(k)}
  b.onclick=()=>{if(it.disabled)return;closeContextMenu();it.run()};
  b.onpointerenter=()=>{if(!it.disabled)b.focus({preventScroll:true})};
  m.append(b);
 }
 m.onkeydown=e=>{
  const enabled=Array.from(m.querySelectorAll<HTMLButtonElement>('button:not([aria-disabled=true])'));
  const at=enabled.indexOf(document.activeElement as HTMLButtonElement);
  const go=(i:number)=>{e.preventDefault();enabled[(i+enabled.length)%enabled.length]?.focus()};
  if(e.key==='ArrowDown')go(at+1);
  else if(e.key==='ArrowUp')go(at<0?-1:at-1);
  else if(e.key==='Home')go(0);
  else if(e.key==='End')go(-1);
  else if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();closeContextMenu()}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();(document.activeElement as HTMLElement|null)?.click()}
  e.stopPropagation();
 };
 m.oncontextmenu=e=>e.preventDefault();
 document.body.append(m);menu=m;
 // Never off-screen: flip to the other side of the pointer when needed, then clamp.
 const r=m.getBoundingClientRect(),pad=4;
 let left=x,top=y;
 if(left+r.width>innerWidth-pad)left=Math.max(pad,x-r.width);
 if(top+r.height>innerHeight-pad)top=Math.max(pad,y-r.height);
 left=Math.min(left,innerWidth-r.width-pad);top=Math.min(top,innerHeight-r.height-pad);
 m.style.left=Math.max(pad,left)+'px';m.style.top=Math.max(pad,top)+'px';
 m.focus({preventScroll:true});
}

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
  {label:'下載原始檔',icon:'export',disabled:state('下載原始檔'),run:act('下載原始檔')},
  {label:'移除工作區來源',icon:'trash',disabled:state('移除工作區來源'),run:act('移除工作區來源')},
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
 document.addEventListener('contextmenu',e=>{
  if(menu&&menu.contains(e.target as Node)){e.preventDefault();return}
  if(textField(e.target)){closeContextMenu();return}
  e.preventDefault();
  const t=e.target as Element|null;if(!t||!t.closest)return;
  // Not while a modal dialog is up (its content lives in the top layer).
  if(document.querySelector('dialog[open]')&&!t.closest('dialog[open]')){closeContextMenu();return}
  let x=e.clientX,y=e.clientY;
  // Keyboard (Menu key / Shift+F10): place the menu at the focused element.
  if(x===0&&y===0){const r=t.getBoundingClientRect();x=r.left+Math.min(24,r.width/2);y=r.top+Math.min(r.height,24)}
  const card=t.closest<HTMLElement>('#plots .plot-card');
  const row=t.closest<HTMLElement>('#sourceList .source-batch-item');
  if(card){
   // Commands inside the format pane are its own; only the chart page itself gets the chart menu.
   if(t.closest('.plot-inspector'))return closeContextMenu();
   return openContextMenu(chartItems(card),x,y,'圖表');
  }
  if(row)return openContextMenu(sourceItems(row),x,y,'資料來源');
  if(t.closest('#plotWorkspace')&&!t.closest('button,select,input,label,a,summary'))return openContextMenu(canvasItems(),x,y,'工作區');
  closeContextMenu();
 });
 document.addEventListener('pointerdown',e=>{if(menu&&!menu.contains(e.target as Node))closeContextMenu()},true);
 addEventListener('resize',()=>closeContextMenu());
 addEventListener('blur',()=>closeContextMenu());
 document.addEventListener('scroll',e=>{if(menu&&!menu.contains(e.target as Node))closeContextMenu()},true);
}
