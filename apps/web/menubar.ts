/**
 * Application menu bar. Presentation-only: every item triggers an existing control by id, so
 * the menu and the toolbar can never diverge and no engineering state lives here.
 */
type Item = {label:string;target?:string;run?:()=>void;shortcut?:string}|'-';
type Menu = {label:string;items:Item[]};

const shortcutsHelp=[
 ['Ctrl+O','開啟專案檔'],['Ctrl+S','儲存'],['Ctrl+Shift+S','另存新檔'],
 ['Ctrl+Z','復原'],['Ctrl+Shift+Z／Ctrl+Y','重做'],['Alt','移到選單列'],
];

function trigger(id:string){
 const el=document.getElementById(id);
 if(!el)return;
 if(el instanceof HTMLButtonElement&&el.disabled)return;
 el.click();
}
function enabled(item:Item){
 if(item==='-'||!item.target)return true;
 const el=document.getElementById(item.target);
 return !!el&&!(el instanceof HTMLButtonElement&&el.disabled);
}
function showDialog(title:string,body:HTMLElement){
 const d=document.createElement('dialog');d.className='app-dialog';
 const h=document.createElement('h2');h.textContent=title;
 const close=document.createElement('button');close.textContent='關閉';close.className='primary';close.onclick=()=>d.close();
 const foot=document.createElement('div');foot.className='dialog-actions';foot.append(close);
 d.append(h,body,foot);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();close.focus();
}
function shortcutsDialog(){
 const t=document.createElement('table');t.className='shortcut-table';
 for(const [k,v] of shortcutsHelp){const r=t.insertRow();const a=r.insertCell(),b=r.insertCell();const kbd=document.createElement('kbd');kbd.textContent=k;a.append(kbd);b.textContent=v}
 showDialog('鍵盤快捷鍵',t);
}
function aboutDialog(version:string){
 const p=document.createElement('div');p.className='about';
 p.innerHTML='<p><b>RF Studio R2</b> — <span></span></p><p>單一 HTML 檔，免安裝；專案以 .rfproject 存在你的電腦。原始量測資料以 SHA-256 識別，永不修改。</p><p>直接存檔需 Chrome 或 Edge；其他瀏覽器以下載代替。</p>';
 p.querySelector('span')!.textContent=version;
 showDialog('關於 RF Studio',p);
}

export function initMenubar(host:HTMLElement,version:string){
 const menus:Menu[]=[
  {label:'檔案',items:[
   {label:'開啟…',target:'openFile',shortcut:'Ctrl+O'},
   {label:'儲存',target:'saveFile',shortcut:'Ctrl+S'},
   {label:'另存新檔…',target:'saveFileAs',shortcut:'Ctrl+Shift+S'},'-',
   {label:'下載二進位專案',target:'saveBinary'},
   {label:'下載 JSON 相容專案',target:'saveProject'},
   {label:'從檔案載入專案…',target:'project'},
   {label:'遷移舊工作區…',target:'legacy'},'-',
   {label:'清除自動保存',target:'clearAutosave'},
  ]},
  {label:'編輯',items:[
   {label:'復原',target:'undoPlot',shortcut:'Ctrl+Z'},
   {label:'重做',target:'redoPlot',shortcut:'Ctrl+Shift+Z'},
  ]},
  {label:'資料',items:[
   {label:'匯入資料…',target:'file'},
   {label:'示範資料',target:'demo'},'-',
   {label:'列出已存原始檔',target:'saved'},
  ]},
  {label:'圖表',items:[
   {label:'新增圖表',target:'addPlot'},'-',
   {label:'匯出目前預覽 SVG',target:'export'},
   {label:'批次圖表匯出…',run:()=>{const d=document.querySelector<HTMLDetailsElement>('#plotWorkspace > details');if(d){d.open=true;d.scrollIntoView({block:'nearest'});d.querySelector('summary')?.focus()}}},
  ]},
  {label:'檢視',items:[
   {label:'資料面板',target:'dataPaneToggle'},
   {label:'導覽列',target:'navToggle'},
  ]},
  {label:'說明',items:[
   {label:'鍵盤快捷鍵',run:shortcutsDialog},
   {label:'關於 RF Studio',run:()=>aboutDialog(version)},
  ]},
 ];
 host.setAttribute('role','menubar');host.setAttribute('aria-label','應用程式選單');
 const tops:HTMLButtonElement[]=[];let openIndex=-1;
 const popups:HTMLElement[]=[];
 const close=()=>{if(openIndex<0)return;popups[openIndex].hidden=true;tops[openIndex].setAttribute('aria-expanded','false');openIndex=-1};
 const items=(i:number)=>Array.from(popups[i].querySelectorAll<HTMLButtonElement>('[role=menuitem]:not([aria-disabled=true])'));
 const open=(i:number,focusFirst=false)=>{
  close();openIndex=i;
  for(const b of Array.from(popups[i].querySelectorAll<HTMLButtonElement>('[role=menuitem]'))){const ok=enabled(menus[i].items[Number(b.dataset.index)]);b.setAttribute('aria-disabled',String(!ok))}
  popups[i].hidden=false;tops[i].setAttribute('aria-expanded','true');
  if(focusFirst)items(i)[0]?.focus();
 };
 menus.forEach((m,i)=>{
  const wrap=document.createElement('div');wrap.className='menu';
  const top=document.createElement('button');top.type='button';top.className='menu-top';top.textContent=m.label;
  top.setAttribute('role','menuitem');top.setAttribute('aria-haspopup','menu');top.setAttribute('aria-expanded','false');
  const pop=document.createElement('div');pop.className='menu-popup';pop.setAttribute('role','menu');pop.setAttribute('aria-label',m.label);pop.hidden=true;
  m.items.forEach((it,j)=>{
   if(it==='-'){const s=document.createElement('div');s.className='menu-sep';s.setAttribute('role','separator');pop.append(s);return}
   const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.dataset.index=String(j);
   const l=document.createElement('span');l.textContent=it.label;b.append(l);
   if(it.shortcut){const k=document.createElement('kbd');k.textContent=it.shortcut;b.append(k)}
   b.onclick=()=>{if(b.getAttribute('aria-disabled')==='true')return;close();top.focus();if(it.run)it.run();else if(it.target)trigger(it.target)};
   pop.append(b);
  });
  top.onclick=()=>openIndex===i?close():open(i);
  top.onmouseenter=()=>{if(openIndex>=0&&openIndex!==i)open(i)};
  top.onkeydown=e=>{
   if(e.key==='ArrowDown'||e.key==='Enter'||e.key===' '){e.preventDefault();open(i,true)}
   else if(e.key==='ArrowRight'){e.preventDefault();tops[(i+1)%tops.length].focus();if(openIndex>=0)open((i+1)%tops.length)}
   else if(e.key==='ArrowLeft'){e.preventDefault();const k=(i-1+tops.length)%tops.length;tops[k].focus();if(openIndex>=0)open(k)}
   else if(e.key==='Escape')close();
  };
  pop.onkeydown=e=>{
   const list=items(i),at=list.indexOf(document.activeElement as HTMLButtonElement);
   if(e.key==='ArrowDown'){e.preventDefault();list[(at+1)%list.length]?.focus()}
   else if(e.key==='ArrowUp'){e.preventDefault();list[(at-1+list.length)%list.length]?.focus()}
   else if(e.key==='Escape'){e.preventDefault();close();top.focus()}
   else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();const k=(i+(e.key==='ArrowRight'?1:-1)+tops.length)%tops.length;open(k,true);tops[k].focus();items(k)[0]?.focus()}
   else if(e.key==='Tab')close();
  };
  wrap.append(top,pop);host.append(wrap);tops.push(top);popups.push(pop);
 });
 document.addEventListener('pointerdown',e=>{if(!host.contains(e.target as Node))close()});
 // Alt alone focuses the menu bar, as in desktop applications.
 let altAlone=false;
 addEventListener('keydown',e=>{altAlone=e.key==='Alt'&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey});
 addEventListener('keyup',e=>{if(e.key==='Alt'&&altAlone){e.preventDefault();if(document.activeElement&&host.contains(document.activeElement)){close();(document.activeElement as HTMLElement).blur()}else tops[0].focus()}altAlone=false});
}
