/** Presentation-only workspace navigation; never owns engineering state. */
export function initWorkspaceShell():void {
  const root=document.getElementById('workspace');
  const toggle=document.getElementById('navToggle');
  if(!root||!(toggle instanceof HTMLButtonElement))throw Error('工作區導覽結構不完整');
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
  mark(location.hash||'#dataTools');window.addEventListener('hashchange',()=>mark(location.hash));
  for(const link of links){
    link.addEventListener('click',()=>{
      const target=document.getElementById(link.hash.slice(1));
      if(target&&pane?.contains(target))setPane(true);
      target?.focus({preventScroll:true});mark(link.hash);
    });
  }
}
