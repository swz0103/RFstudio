/** Presentation-only workspace navigation; never owns engineering state. */
export function initWorkspaceShell():void {
  const root=document.getElementById('workspace');
  const toggle=document.getElementById('navToggle');
  if(!root||!(toggle instanceof HTMLButtonElement))throw Error('工作區導覽結構不完整');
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
  mark(location.hash||'#dataTools');window.addEventListener('hashchange',()=>{if(location.hash==='#dataTools'||location.hash==='#previewPanel')setWorkstation(false);mark(location.hash)});
  for(const link of links){
    link.addEventListener('click',()=>{
      if(link.hash==='#dataTools'||link.hash==='#previewPanel')setWorkstation(false);
      const target=document.getElementById(link.hash.slice(1));
      target?.focus({preventScroll:true});mark(link.hash);
    });
  }
}
