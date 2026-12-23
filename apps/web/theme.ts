/**
 * Light / dark chrome (Alpha 0.36). View preference only: it never touches project data, and
 * charts stay white "paper" pages on screen; exported SVG/PNG are always the light rendering.
 */
export const THEME_KEY='rf-studio-theme';
export type Theme='light'|'dark';

export function currentTheme():Theme{return document.documentElement.dataset.theme==='dark'?'dark':'light'}

export function setTheme(t:Theme,save=true){
 const root=document.documentElement;
 if(t==='dark')root.dataset.theme='dark';else delete root.dataset.theme;
 root.style.colorScheme=t;
 for(const b of Array.from(document.querySelectorAll<HTMLElement>('[data-theme-toggle]')))b.setAttribute('aria-pressed',String(t==='dark'));
 if(save)try{localStorage.setItem(THEME_KEY,t)}catch{/* preference only */}
}
export const toggleTheme=()=>setTheme(currentTheme()==='dark'?'light':'dark');

/** Apply the remembered theme (default light) and wire the shortcut Ctrl+Shift+L. */
export function initTheme(){
 let stored:string|null=null;try{stored=localStorage.getItem(THEME_KEY)}catch{/* ignore */}
 setTheme(stored==='dark'?'dark':'light',false);
 addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='l'){e.preventDefault();toggleTheme()}
 });
 // Ribbon buttons are created later; mark them once they exist.
 queueMicrotask(()=>{
  for(const b of Array.from(document.querySelectorAll<HTMLElement>('#dataTools .ribbon-panel button')))if((b.textContent??'').trim()==='深色主題')b.dataset.themeToggle='';
  setTheme(currentTheme(),false);
 });
}
