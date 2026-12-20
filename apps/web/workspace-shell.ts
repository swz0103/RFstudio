import {initStudioHome} from "./studio-home";
/** Presentation-only workspace navigation; never owns engineering state. */
export function initWorkspaceShell():void {
  const root=document.getElementById('workspace');
  const toggle=document.getElementById('navToggle');
  if(!root||!(toggle instanceof HTMLButtonElement))throw Error('工作區導覽結構不完整');
  initStudioHome(root);
  toggle.addEventListener('click',()=>{
    const compact=root.classList.toggle('nav-compact');
    const label=compact?'展開導覽':'收合導覽';
    toggle.setAttribute('aria-expanded',String(!compact));
    toggle.setAttribute('aria-label',label);
    toggle.title=label;
  });
  const workstation=document.getElementById('workstationToggle');
  if(!(workstation instanceof HTMLButtonElement))throw Error('圖表工作站控制不完整');
  const setWorkstation=(enabled:boolean)=>{
    root.classList.toggle('workstation-mode',enabled);
    workstation.setAttribute('aria-pressed',String(enabled));
    workstation.textContent=enabled?'返回完整工作區':'圖表工作站';
  };
  workstation.addEventListener('click',()=>setWorkstation(!root.classList.contains('workstation-mode')));
  // Native links keep keyboard navigation and deep links working. Focus the target
  // without changing application state or intercepting browser history.
  const links=Array.from(root.querySelectorAll<HTMLAnchorElement>('.work-nav a[href^="#"]'));
  const mark=(hash:string)=>{for(const link of links){if(link.hash===hash)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current')}};
  const selectLocation=(hash:string)=>{
    const analysis=hash==='#rfAnalysisPanel';
    const visio=hash==='#rfVisioPanel';
    root.classList.toggle('plot-location',hash==='#plotWorkspace');
    root.classList.toggle('visio-mode',visio);
    const drawing=document.getElementById('rfVisioPanel');
    if(drawing)drawing.hidden=!visio;
    root.classList.toggle('analysis-mode',analysis);
    const panel=document.getElementById('rfAnalysisPanel');
    if(panel)panel.hidden=!analysis;
    workstation.hidden=analysis||visio;
    const heading=root.querySelector('.workspace-heading h1');
    const eyebrow=root.querySelector('.workspace-heading .eyebrow');
    if(heading)heading.textContent=visio?'RF Visio 工程繪圖':analysis?'RF 分析工作區':'繪圖工作區';
    if(eyebrow)eyebrow.textContent=visio?'RF Visio / 工程圖':analysis?'RF Analysis / 網路分析':'資料分析 / 繪圖';
    if(hash==='#dataTools'||hash==='#previewPanel')setWorkstation(false);
    mark(hash);
  };
  const focusLocation=(hash:string)=>document.getElementById(hash.slice(1))?.focus({preventScroll:true});
  const followHash=()=>{const hash=location.hash||'#dataTools';selectLocation(hash);if(location.hash){
    focusLocation(hash);
    document.getElementById(hash.slice(1))?.scrollIntoView({block:'start'});
  }};
  followHash();window.addEventListener('hashchange',followHash);
  for(const link of links){
    link.addEventListener('click',()=>{
      selectLocation(link.hash);
      focusLocation(link.hash);
    });
  }
}
