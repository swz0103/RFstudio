import {initStudioHome} from "./studio-home";
/** Presentation-only workspace navigation; never owns engineering state. */
export function initWorkspaceShell():void {
  const root=document.getElementById('workspace');
  const toggle=document.getElementById('navToggle');
  if(!root||!(toggle instanceof HTMLButtonElement))throw Error('工作區導覽結構不完整');
  initStudioHome(root);
  const setCompact=(compact:boolean)=>{
    root.classList.toggle('nav-compact',compact);
    const label=compact?'展開導覽':'收合導覽';
    toggle.setAttribute('aria-expanded',String(!compact));
    toggle.setAttribute('aria-label',label);
    toggle.title=label;
  };
  // Wide screens start with an icon rail so the chart and its inspector get the space.
  setCompact(matchMedia('(min-width:1100px)').matches);
  toggle.addEventListener('click',()=>setCompact(!root.classList.contains('nav-compact')));
  const pane=document.getElementById('dataPane'),paneToggle=document.getElementById('dataPaneToggle');
  const setPane=(open:boolean)=>{
    root.classList.toggle('data-collapsed',!open);
    if(!(paneToggle instanceof HTMLButtonElement))return;
    const label=open?'收合資料面板':'展開資料面板';
    paneToggle.setAttribute('aria-expanded',String(open));paneToggle.setAttribute('aria-label',label);paneToggle.title=label;
  };
  paneToggle?.addEventListener('click',()=>setPane(root.classList.contains('data-collapsed')));
  // Native links keep keyboard navigation and deep links working. Focus the target
  // without changing application state or intercepting browser history.
  const links=Array.from(root.querySelectorAll<HTMLAnchorElement>('.work-nav a[href^="#"]'));
  const mark=(hash:string)=>{for(const link of links){if(link.hash===hash)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current')}};
  // One page at a time: charts, RF analysis or the drawing editor.
  const selectLocation=(hash:string)=>{
    const analysis=hash==='#rfAnalysisPanel',visio=hash==='#rfVisioPanel';
    root.classList.toggle('analysis-mode',analysis);root.classList.toggle('visio-mode',visio);
    const drawing=document.getElementById('rfVisioPanel'),panel=document.getElementById('rfAnalysisPanel');
    if(drawing)drawing.hidden=!visio;
    if(panel)panel.hidden=!analysis;
    mark(hash);
  };
  selectLocation(location.hash||'#dataTools');window.addEventListener('hashchange',()=>selectLocation(location.hash));
  // Commands that act on data or charts bring the chart workspace back.
  document.getElementById('ribbonHome')?.addEventListener('click',e=>{if((e.target as Element).closest('#addPlot'))selectLocation('#plotWorkspace')},true);
  for(const link of links){
    link.addEventListener('click',()=>{
      selectLocation(link.hash);
      const target=document.getElementById(link.hash.slice(1));
      if(target&&pane?.contains(target))setPane(true);
      target?.focus({preventScroll:true});mark(link.hash);
    });
  }
  initSplitter(root,setPane);
  initPaneSections();
}

const PANE_KEY='rf-studio-pane-width',PANE_MIN=240,PANE_MAX=640,PANE_DEFAULT=330;
/** Drag (or arrow keys) to resize the data pane; double-click restores the default. View-only preference. */
function initSplitter(root:HTMLElement,setPane:(open:boolean)=>void){
  const bar=document.getElementById('paneSplitter'),pane=document.getElementById('dataPane');
  if(!bar||!pane)return;
  const max=()=>Math.max(PANE_MIN,Math.min(PANE_MAX,innerWidth-560));
  const apply=(w:number,save=true)=>{
    const v=Math.round(Math.max(PANE_MIN,Math.min(max(),w)));
    root.style.setProperty('--pane-width',v+'px');
    bar.setAttribute('aria-valuenow',String(v));bar.setAttribute('aria-valuemin',String(PANE_MIN));bar.setAttribute('aria-valuemax',String(max()));
    if(save)try{localStorage.setItem(PANE_KEY,String(v))}catch{/* preference only */}
  };
  let stored=NaN;try{stored=Number(localStorage.getItem(PANE_KEY))}catch{/* ignore */}
  apply(Number.isFinite(stored)&&stored>0?stored:PANE_DEFAULT,false);
  bar.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;e.preventDefault();
    if(root.classList.contains('data-collapsed'))setPane(true);
    const start=e.clientX,from=pane.getBoundingClientRect().width;
    bar.setPointerCapture(e.pointerId);root.classList.add('resizing');
    const move=(ev:PointerEvent)=>apply(from+ev.clientX-start);
    const up=()=>{bar.removeEventListener('pointermove',move);root.classList.remove('resizing')};
    bar.addEventListener('pointermove',move);bar.addEventListener('pointerup',up,{once:true});bar.addEventListener('pointercancel',up,{once:true});
  });
  bar.addEventListener('dblclick',()=>apply(PANE_DEFAULT));
  bar.addEventListener('keydown',e=>{
    const w=pane.getBoundingClientRect().width,step=e.shiftKey?64:16;
    if(e.key==='ArrowLeft'){e.preventDefault();apply(w-step)}
    else if(e.key==='ArrowRight'){e.preventDefault();apply(w+step)}
    else if(e.key==='Home'){e.preventDefault();apply(PANE_MIN)}
    else if(e.key==='End'){e.preventDefault();apply(max())}
  });
  addEventListener('resize',()=>apply(pane.getBoundingClientRect().width||PANE_DEFAULT,false));
}

const SECTIONS_KEY='rf-studio-collapsed-sections';
/** Data-pane sections fold like stencil headers; only the view changes, and the choice is remembered. */
function initPaneSections(){
  const sections:[string,HTMLElement|null,HTMLElement|null][]=[
    ['sources',document.getElementById('sourceManager'),document.querySelector('#sourceManager > .panel-head')],
    ['preview',document.querySelector('#previewPanel .preview-panel'),document.querySelector('#previewPanel .preview-panel > .panel-head')],
    ['storage',document.querySelector('#previewPanel .side'),document.querySelector('#previewPanel .side > h2')],
  ];
  // Browser storage is rarely needed and every action in it is also in the File menu or the Data tab.
  let collapsed=new Set<string>(['storage']);
  try{collapsed=new Set(JSON.parse(localStorage.getItem(SECTIONS_KEY)??'["storage"]'))}catch{/* preference only */}
  for(const [key,section,head] of sections){
    if(!section||!head)continue;
    const title=head.querySelector('h2')??head;
    const b=document.createElement('button');b.type='button';b.className='section-toggle';
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" class="ui-icon"><path d="M6 9l6 6 6-6"/></svg>';
    const set=(c:boolean,save=true)=>{
      section.classList.toggle('section-collapsed',c);b.setAttribute('aria-expanded',String(!c));
      b.setAttribute('aria-label',`${c?'展開':'收合'}「${title.textContent??''}」`);
      if(c)collapsed.add(key);else collapsed.delete(key);
      if(save)try{localStorage.setItem(SECTIONS_KEY,JSON.stringify([...collapsed]))}catch{/* preference only */}
    };
    b.onclick=()=>set(!section.classList.contains('section-collapsed'));
    head.prepend(b);head.classList.add('section-head');
    set(collapsed.has(key),false);
  }
}
