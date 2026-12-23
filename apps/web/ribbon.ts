/**
 * Ribbon: a tab strip over the toolbar. The Home panel holds the real controls (fixed ids);
 * every other tab and the File menu only trigger those existing controls, so no engineering
 * state lives here and the two can never disagree.
 */
import {icon} from './icons';
import {toggleTheme} from './theme';

type Command={label:string;icon:string;target?:string;run?:()=>void;shortcut?:string;big?:boolean};
type Group={label:string;items:Command[]};

function trigger(id:string){
 const el=document.getElementById(id);
 if(!el||(el instanceof HTMLButtonElement&&el.disabled))return;
 el.click();
}
const enabled=(c:Command)=>{
 if(!c.target)return true;
 const el=document.getElementById(c.target);
 return !!el&&!(el instanceof HTMLButtonElement&&el.disabled);
};
const execute=(c:Command)=>{if(!enabled(c))return;if(c.run)c.run();else if(c.target)trigger(c.target)};

function showDialog(title:string,body:HTMLElement){
 const d=document.createElement('dialog');d.className='app-dialog';
 const h=document.createElement('h2');h.textContent=title;
 const close=document.createElement('button');close.textContent='關閉';close.onclick=()=>d.close();
 const foot=document.createElement('div');foot.className='dialog-actions';foot.append(close);
 d.append(h,body,foot);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();close.focus();
}
function shortcutsDialog(){
 const t=document.createElement('table');t.className='shortcut-table';
 for(const [k,v] of [['Ctrl+O','開啟專案檔'],['Ctrl+S','儲存'],['Ctrl+Shift+S','另存新檔'],['Ctrl+Z','復原'],['Ctrl+Shift+Z／Ctrl+Y','重做'],['Alt','移到功能區'],['Ctrl+F1','收合／展開功能區'],['Ctrl+F2','收合／展開格式窗格'],['Ctrl+Shift+L','深色／淺色主題']]){
  const r=t.insertRow();const kbd=document.createElement('kbd');kbd.textContent=k;r.insertCell().append(kbd);r.insertCell().textContent=v;
 }
 showDialog('鍵盤快捷鍵',t);
}
function aboutDialog(version:string){
 const p=document.createElement('div');p.className='about';
 const lines=[`RF Studio ${version}`,'單一 HTML 檔，免安裝；專案以 .rfproject 存在你的電腦。原始量測資料以 SHA-256 識別，永不修改。','直接存檔需 Chrome 或 Edge；其他瀏覽器以下載代替。'];
 for(const l of lines){const e=document.createElement('p');e.textContent=l;p.append(e)}
 showDialog('關於 RF Studio',p);
}
const openBatchExport=()=>{
 const d=document.querySelector<HTMLDetailsElement>('#plotWorkspace > details');
 if(!d)return;d.open=true;d.scrollIntoView({block:'nearest'});d.querySelector<HTMLElement>('select,input,button')?.focus();
};

/** Pages open through their left-rail link so navigation state stays in one place. */
const openPage=(hash:string)=>()=>document.querySelector<HTMLElement>(`.work-nav a[href="${hash}"]`)?.click();
/** Opens RF analysis on one tool; the launcher owns the tool list. */
const openTool=(tool:number)=>()=>{openPage('#rfAnalysisPanel')();document.querySelector<HTMLElement>(`.analysis-launch [data-tool="${tool}"]`)?.click()};

/** Browser storage is folded by default, so open it before listing what is stored. */
const openStorage=()=>{const main=document.getElementById('workspace');if(main?.classList.contains('data-collapsed'))document.getElementById('dataPaneToggle')?.click();const side=document.querySelector<HTMLElement>('#previewPanel .side');side?.querySelector<HTMLElement>('.section-toggle[aria-expanded=false]')?.click();trigger('saved');side?.scrollIntoView({block:'nearest'})};
const fileMenu:(Command|'-')[]=[
 {label:'開啟…',icon:'open',target:'openFile',shortcut:'Ctrl+O'},
 {label:'儲存',icon:'save',target:'saveFile',shortcut:'Ctrl+S'},
 {label:'另存新檔…',icon:'saveAs',target:'saveFileAs',shortcut:'Ctrl+Shift+S'},'-',
 {label:'下載二進位專案',icon:'binary',target:'saveBinary'},
 {label:'下載 JSON 相容專案',icon:'json',target:'saveProject'},
 {label:'從檔案載入專案…',icon:'folderIn',target:'project'},
 {label:'遷移舊工作區…',icon:'migrate',target:'legacy'},'-',
 {label:'保存本機工作區',icon:'save',target:'saveWorkspace'},
 {label:'還原本機工作區',icon:'open',target:'restoreWorkspace'},
 {label:'復原上一版',icon:'undo',target:'recoverWorkspace'},
];
function tabs(version:string):Record<string,Group[]>{return {
 '資料':[
  {label:'瀏覽器儲存',items:[{label:'已存原始檔',icon:'list',run:openStorage,big:true},{label:'保存工作區',icon:'save',target:'saveWorkspace'},{label:'還原工作區',icon:'open',target:'restoreWorkspace'}]},
  {label:'轉換',items:[{label:'遷移舊工作區…',icon:'migrate',target:'legacy'},{label:'載入專案檔…',icon:'folderIn',target:'project'}]},
  {label:'預覽',items:[{label:'預覽圖 SVG',icon:'export',target:'export'}]},
 ],
 '圖表':[
  {label:'匯出',items:[{label:'批次匯出',icon:'zip',run:openBatchExport,big:true}]},
  {label:'頁面',items:[{label:'全部圖表',icon:'grid',run:()=>document.querySelector<HTMLElement>('#plotNavigation [data-nav-key=all]')?.click()}]},
 ],
 'RF 工具':[
  {label:'校正',items:[{label:'SOLT 校正',icon:'calibrate',run:openTool(1),big:true},{label:'TRL',icon:'calibrate',run:openTool(2)},{label:'多線 TRL',icon:'calibrate',run:openTool(3)},{label:'SOL 單埠',icon:'calibrate',run:openTool(4)}]},
  {label:'分析',items:[{label:'網路參數',icon:'chart',run:openTool(0),big:true},{label:'去嵌入',icon:'chart',run:openTool(10)}]},
  {label:'繪圖',items:[{label:'工程繪圖',icon:'diagram',run:openPage('#rfVisioPanel'),big:true}]},
 ],
 '檢視':[
  {label:'窗格',items:[{label:'資料窗格',icon:'panel',target:'dataPaneToggle',big:true},{label:'導覽列',icon:'nav',target:'navToggle'}]},
  {label:'主題',items:[{label:'深色主題',icon:'moon',run:toggleTheme,shortcut:'Ctrl+Shift+L',big:true}]},
 ],
 '說明':[
  {label:'說明',items:[{label:'鍵盤快捷鍵',icon:'keyboard',run:shortcutsDialog,big:true},{label:'關於',icon:'info',run:()=>aboutDialog(version)}]},
 ],
}}

function commandButton(c:Command){
 const b=document.createElement('button');b.type='button';b.className=c.big?'rbig with-icon':'with-icon';
 b.append(icon(c.icon));const l=document.createElement('span');l.textContent=c.label;b.append(l);
 if(c.shortcut)b.title=c.shortcut;
 if(c.target)b.dataset.target=c.target;
 b.onclick=()=>execute(c);return b;
}

export function initRibbon(version:string){
 const strip=document.getElementById('ribbonTabs'),home=document.getElementById('ribbonHome'),bar=document.getElementById('dataTools');
 if(!strip||!home||!bar)throw Error('功能區結構不完整');
 strip.setAttribute('role','tablist');strip.setAttribute('aria-label','功能區');
 // File: a menu, styled as the accent tab.
 const fileWrap=document.createElement('div');fileWrap.className='menu file-menu';
 const fileBtn=document.createElement('button');fileBtn.type='button';fileBtn.className='ribbon-file';fileBtn.textContent='檔案';
 fileBtn.setAttribute('aria-haspopup','menu');fileBtn.setAttribute('aria-expanded','false');
 const pop=document.createElement('div');pop.className='menu-popup';pop.setAttribute('role','menu');pop.setAttribute('aria-label','檔案');pop.hidden=true;
 fileMenu.forEach(c=>{
  if(c==='-'){const s=document.createElement('div');s.className='menu-sep';s.setAttribute('role','separator');pop.append(s);return}
  const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');
  const l=document.createElement('span');l.className='menu-label';l.append(icon(c.icon),document.createTextNode(c.label));b.append(l);
  if(c.shortcut){const k=document.createElement('kbd');k.textContent=c.shortcut;b.append(k)}
  (b as HTMLButtonElement&{command?:Command}).command=c;
  b.onclick=()=>{if(b.getAttribute('aria-disabled')==='true')return;closeMenu();fileBtn.focus();execute(c)};
  pop.append(b);
 });
 const menuItems=()=>Array.from(pop.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not([aria-disabled=true])'));
 const openMenu=(focus:boolean)=>{
  for(const b of Array.from(pop.querySelectorAll<HTMLButtonElement>('[role=menuitem]')))b.setAttribute('aria-disabled',String(!enabled((b as HTMLButtonElement&{command:Command}).command)));
  pop.hidden=false;fileBtn.setAttribute('aria-expanded','true');if(focus)menuItems()[0]?.focus();
 };
 const closeMenu=()=>{pop.hidden=true;fileBtn.setAttribute('aria-expanded','false')};
 fileBtn.onclick=()=>pop.hidden?openMenu(false):closeMenu();
 fileBtn.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='Enter'||e.key===' '){e.preventDefault();openMenu(true)}else if(e.key==='Escape')closeMenu()};
 pop.onkeydown=e=>{
  const list=menuItems(),at=list.indexOf(document.activeElement as HTMLButtonElement);
  if(e.key==='ArrowDown'){e.preventDefault();list[(at+1)%list.length]?.focus()}
  else if(e.key==='ArrowUp'){e.preventDefault();list[(at-1+list.length)%list.length]?.focus()}
  else if(e.key==='Escape'){e.preventDefault();closeMenu();fileBtn.focus()}
  else if(e.key==='Tab')closeMenu();
 };
 document.addEventListener('pointerdown',e=>{if(!fileWrap.contains(e.target as Node))closeMenu()});
 fileWrap.append(fileBtn,pop);strip.before(fileWrap);

 // Tabs and panels
 const panels:HTMLElement[]=[home];const tabButtons:HTMLButtonElement[]=[];
 home.setAttribute('role','tabpanel');
 for(const [name,groups] of Object.entries(tabs(version))){
  const panel=document.createElement('div');panel.className='ribbon-panel';panel.dataset.tab=name;panel.setAttribute('role','tabpanel');panel.hidden=true;
  for(const g of groups){
   const group=document.createElement('div');group.className='rgroup';
   const body=document.createElement('div');body.className='rgroup-body';
   const stack=document.createElement('div');stack.className='rstack';
   for(const c of g.items){const b=commandButton(c);(c.big?body:stack).append(b)}
   if(stack.childElementCount)body.append(stack);
   const label=document.createElement('h2');label.className='rgroup-label';label.textContent=g.label;
   group.append(body,label);panel.append(group);
  }
  panel.addEventListener('pointerenter',()=>refresh(panel));
  bar.append(panel);panels.push(panel);
 }
 // Mirror the disabled state of the controls each command triggers.
 const refresh=(panel:HTMLElement)=>{for(const b of Array.from(panel.querySelectorAll<HTMLButtonElement>('button[data-target]')))b.disabled=!enabled({label:'',icon:'',target:b.dataset.target})};
 const select=(i:number,focus=false)=>{
  panels.forEach((p,j)=>{p.hidden=j!==i;tabButtons[j].setAttribute('aria-selected',String(j===i));tabButtons[j].tabIndex=j===i?0:-1});
  refresh(panels[i]);
  if(focus)tabButtons[i].focus();
 };
 panels.forEach((p,i)=>{
  const t=document.createElement('button');t.type='button';t.className='ribbon-tab';t.setAttribute('role','tab');
  t.textContent=p.dataset.tab??'';t.id='ribbonTab'+i;p.id||(p.id='ribbonPanel'+i);
  t.setAttribute('aria-controls',p.id);p.setAttribute('aria-labelledby',t.id);
  t.onclick=()=>select(i);
  t.onkeydown=e=>{
   if(e.key==='ArrowRight'){e.preventDefault();select((i+1)%panels.length,true)}
   else if(e.key==='ArrowLeft'){e.preventDefault();select((i-1+panels.length)%panels.length,true)}
   else if(e.key==='Home'){e.preventDefault();select(0,true)}
   else if(e.key==='End'){e.preventDefault();select(panels.length-1,true)}
  };
  tabButtons.push(t);strip.append(t);
 });
 select(0);
 // Collapse: only the tab strip stays; a tab click shows its panel as a temporary overlay.
 const RIBBON_KEY='rf-studio-ribbon-collapsed';
 const pin=document.createElement('button');pin.type='button';pin.id='ribbonCollapse';pin.className='ribbon-pin';
 pin.append(icon('chevronUp'));
 const setCollapsed=(c:boolean,save=true)=>{
  bar.classList.toggle('ribbon-collapsed',c);bar.classList.remove('ribbon-peek');
  const label=c?'展開功能區 (Ctrl+F1)':'收合功能區 (Ctrl+F1)';pin.setAttribute('aria-label',label);pin.title=label;pin.setAttribute('aria-expanded',String(!c));
  if(save)try{localStorage.setItem(RIBBON_KEY,c?'1':'0')}catch{/* preference only */}
 };
 pin.onclick=()=>setCollapsed(!bar.classList.contains('ribbon-collapsed'));
 strip.parentElement!.append(pin);
 let storedCollapsed=false;try{storedCollapsed=localStorage.getItem(RIBBON_KEY)==='1'}catch{/* ignore */}
 setCollapsed(storedCollapsed,false);
 strip.addEventListener('dblclick',e=>{if((e.target as HTMLElement).closest('[role=tab]'))setCollapsed(!bar.classList.contains('ribbon-collapsed'))});
 strip.addEventListener('click',e=>{if(bar.classList.contains('ribbon-collapsed')&&(e.target as HTMLElement).closest('[role=tab]'))bar.classList.add('ribbon-peek')});
 document.addEventListener('pointerdown',e=>{if(bar.classList.contains('ribbon-peek')&&!bar.contains(e.target as Node))bar.classList.remove('ribbon-peek')});
 bar.addEventListener('click',e=>{if(bar.classList.contains('ribbon-peek')&&(e.target as HTMLElement).closest('.ribbon-panel button,.ribbon-panel label'))setTimeout(()=>bar.classList.remove('ribbon-peek'))});
 addEventListener('keydown',e=>{if(e.key==='F1'&&e.ctrlKey){e.preventDefault();setCollapsed(!bar.classList.contains('ribbon-collapsed'))}});
 // The left rail starts below the ribbon, whose height depends on the window width.
 new ResizeObserver(()=>document.documentElement.style.setProperty('--ribbon-h',bar.offsetHeight+'px')).observe(bar);
 // Alt alone moves focus to the active tab, as in desktop applications.
 let altAlone=false;
 addEventListener('keydown',e=>{altAlone=e.key==='Alt'&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey});
 addEventListener('keyup',e=>{
  if(e.key!=='Alt'||!altAlone)return;altAlone=false;e.preventDefault();
  if(strip.contains(document.activeElement))(document.activeElement as HTMLElement).blur();
  else tabButtons.find(t=>t.getAttribute('aria-selected')==='true')?.focus();
 });
}
