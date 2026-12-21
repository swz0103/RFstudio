/**
 * macOS-style toolbar helpers: a "more" (⋯) menu holding secondary commands, and a transient
 * status toast. Menu items only trigger existing controls by id, so no engineering state lives here.
 */
import {icon} from './icons';

type Command={label:string;icon:string;target?:string;run?:()=>void;shortcut?:string};
type Entry=Command|'-'|{heading:string};

const control=(id:string)=>document.getElementById(id);
const enabled=(c:Command)=>{
 if(!c.target)return true;
 const el=control(c.target);
 return !!el&&!(el instanceof HTMLButtonElement&&el.disabled);
};
const execute=(c:Command)=>{if(!enabled(c))return;if(c.run)c.run();else if(c.target)control(c.target)?.click()};

function showDialog(title:string,body:HTMLElement){
 const d=document.createElement('dialog');d.className='app-dialog';
 const h=document.createElement('h2');h.textContent=title;
 const close=document.createElement('button');close.textContent='完成';close.className='primary';close.onclick=()=>d.close();
 const foot=document.createElement('div');foot.className='dialog-actions';foot.append(close);
 d.append(h,body,foot);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();close.focus();
}
function shortcutsDialog(){
 const t=document.createElement('table');t.className='shortcut-table';
 for(const [k,v] of [['Ctrl+O','開啟'],['Ctrl+S','儲存'],['Ctrl+Shift+S','另存新檔'],['Ctrl+Z','復原'],['Ctrl+Shift+Z','重做']]){
  const r=t.insertRow();r.insertCell().textContent=v;const kbd=document.createElement('kbd');kbd.textContent=k;r.insertCell().append(kbd);
 }
 showDialog('鍵盤快捷鍵',t);
}
function aboutDialog(version:string){
 const p=document.createElement('div');p.className='about';
 for(const l of [`RF Studio ${version}`,'免安裝，專案存在你的電腦。']){const e=document.createElement('p');e.textContent=l;p.append(e)}
 showDialog('關於 RF Studio',p);
}
const openBatchExport=()=>{
 const d=document.querySelector<HTMLDetailsElement>('#plotWorkspace > details');
 if(!d)return;d.open=true;d.scrollIntoView({block:'nearest'});d.querySelector<HTMLElement>('select,input,button')?.focus();
};

function entries(version:string):Entry[]{return [
 {heading:'檔案'},
 {label:'下載二進位專案',icon:'binary',target:'saveBinary'},
 {label:'下載 JSON 相容專案',icon:'json',target:'saveProject'},
 {label:'從檔案載入專案…',icon:'folderIn',target:'project'},
 {label:'遷移舊工作區…',icon:'migrate',target:'legacy'},'-',
 {heading:'資料'},
 {label:'已存原始檔',icon:'list',target:'saved'},
 {label:'清除自動保存',icon:'trash',target:'clearAutosave'},'-',
 {heading:'圖表'},
 {label:'批次匯出…',icon:'zip',run:openBatchExport},
 {label:'匯出預覽 SVG',icon:'export',target:'export'},'-',
 {heading:'顯示'},
 {label:'側邊欄',icon:'panel',target:'dataPaneToggle'},
 {label:'導覽列',icon:'nav',target:'navToggle'},'-',
 {label:'鍵盤快捷鍵',icon:'keyboard',run:shortcutsDialog},
 {label:'關於 RF Studio',icon:'info',run:()=>aboutDialog(version)},
]}

/** Toolbar buttons show icons only; the text stays as the accessible name and becomes the tooltip. */
function iconOnly(){
 for(const b of Array.from(document.querySelectorAll<HTMLElement>('#dataTools button,#dataTools label.button'))){
  b.classList.add('tb-button');
  if(!b.title)b.title=(b.textContent??'').trim();
 }
}

function moreMenu(host:HTMLElement,version:string){
 const wrap=document.createElement('div');wrap.className='menu';
 const btn=document.createElement('button');btn.type='button';btn.id='moreMenu';btn.className='tb-button';
 btn.setAttribute('aria-haspopup','menu');btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-label','更多');btn.title='更多';
 btn.append(icon('more'));
 const pop=document.createElement('div');pop.className='menu-popup';pop.setAttribute('role','menu');pop.setAttribute('aria-label','更多');pop.hidden=true;
 const commands=new Map<HTMLButtonElement,Command>();
 for(const e of entries(version)){
  if(e==='-'){const s=document.createElement('div');s.className='menu-sep';s.setAttribute('role','separator');pop.append(s);continue}
  if('heading' in e){const h=document.createElement('div');h.className='menu-heading';h.textContent=e.heading;h.setAttribute('aria-hidden','true');pop.append(h);continue}
  const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');
  const l=document.createElement('span');l.className='menu-label';l.append(icon(e.icon),document.createTextNode(e.label));b.append(l);
  commands.set(b,e);
  b.onclick=()=>{if(b.getAttribute('aria-disabled')==='true')return;close();btn.focus();execute(e)};
  pop.append(b);
 }
 const items=()=>[...commands.keys()].filter(b=>b.getAttribute('aria-disabled')!=='true');
 const open=(focus:boolean)=>{
  for(const [b,c] of commands)b.setAttribute('aria-disabled',String(!enabled(c)));
  pop.hidden=false;btn.setAttribute('aria-expanded','true');if(focus)items()[0]?.focus();
 };
 const close=()=>{pop.hidden=true;btn.setAttribute('aria-expanded','false')};
 btn.onclick=()=>pop.hidden?open(false):close();
 btn.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='Enter'||e.key===' '){e.preventDefault();open(true)}else if(e.key==='Escape')close()};
 pop.onkeydown=e=>{
  const list=items(),at=list.indexOf(document.activeElement as HTMLButtonElement);
  if(e.key==='ArrowDown'){e.preventDefault();list[(at+1)%list.length]?.focus()}
  else if(e.key==='ArrowUp'){e.preventDefault();list[(at-1+list.length)%list.length]?.focus()}
  else if(e.key==='Escape'){e.preventDefault();close();btn.focus()}
  else if(e.key==='Tab')close();
 };
 document.addEventListener('pointerdown',e=>{if(!wrap.contains(e.target as Node))close()});
 wrap.append(btn,pop);host.append(wrap);
}

/** Status messages appear as a short-lived toast instead of a permanent status bar. */
function statusToast(){
 const status=control('status');if(!status)return;
 let timer=0;
 new MutationObserver(()=>{
  const text=(status.textContent??'').trim();
  clearTimeout(timer);
  if(!text||text==='就緒'){status.classList.remove('toast-show');return}
  status.classList.add('toast-show');
  timer=window.setTimeout(()=>status.classList.remove('toast-show'),Math.min(9000,2600+text.length*45));
 }).observe(status,{childList:true,characterData:true,subtree:true});
}

export function initToolbar(version:string){
 const host=control('moreMenuHost');if(!host)throw Error('工具列結構不完整');
 iconOnly();moreMenu(host,version);statusToast();
}
