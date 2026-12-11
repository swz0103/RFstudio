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
  // Native links keep keyboard navigation and deep links working. Focus the target
  // without changing application state or intercepting browser history.
  const links=Array.from(root.querySelectorAll<HTMLAnchorElement>('.work-nav a[href^="#"]'));
  const mark=(hash:string)=>{for(const link of links){if(link.hash===hash)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current')}};
  mark(location.hash||'#dataTools');window.addEventListener('hashchange',()=>mark(location.hash));
  for(const link of links){
    link.addEventListener('click',()=>{
      const target=document.getElementById(link.hash.slice(1));
      target?.focus({preventScroll:true});mark(link.hash);
    });
  }
}
