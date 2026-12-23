/** Draggable divider between each chart and its format pane. One width for all cards; a view preference only. */
const KEY='rf-studio-inspector-width',MIN=240,MAX=560,DEFAULT=320;

export function initInspectorResize(){
 const host=document.getElementById('plotWorkspace'),plots=document.getElementById('plots');
 if(!host||!plots)return;
 const clamp=(w:number)=>Math.round(Math.max(MIN,Math.min(MAX,w)));
 let width=DEFAULT;
 try{const v=Number(localStorage.getItem(KEY));if(Number.isFinite(v)&&v>0)width=clamp(v)}catch{/* preference only */}
 const apply=(w:number,save=true)=>{
  width=clamp(w);host.style.setProperty('--insp-width',width+'px');
  for(const h of Array.from(plots.querySelectorAll<HTMLElement>('.insp-handle')))h.setAttribute('aria-valuenow',String(width));
  if(save)try{localStorage.setItem(KEY,String(width))}catch{/* preference only */}
 };
 const handle=(card:HTMLElement)=>{
  const h=document.createElement('div');h.className='insp-handle';h.tabIndex=0;
  h.setAttribute('role','separator');h.setAttribute('aria-orientation','vertical');h.setAttribute('aria-label','調整圖表屬性窗格寬度');
  h.setAttribute('aria-valuemin',String(MIN));h.setAttribute('aria-valuemax',String(MAX));h.setAttribute('aria-valuenow',String(width));
  h.addEventListener('pointerdown',e=>{
   if(e.button!==0)return;e.preventDefault();
   const start=e.clientX,from=width;h.setPointerCapture(e.pointerId);host.classList.add('resizing-insp');
   const move=(ev:PointerEvent)=>apply(from-(ev.clientX-start));
   const up=()=>{h.removeEventListener('pointermove',move);host.classList.remove('resizing-insp')};
   h.addEventListener('pointermove',move);h.addEventListener('pointerup',up,{once:true});h.addEventListener('pointercancel',up,{once:true});
  });
  h.addEventListener('dblclick',()=>apply(DEFAULT));
  h.addEventListener('keydown',e=>{
   const step=e.shiftKey?64:16;
   if(e.key==='ArrowLeft'){e.preventDefault();apply(width+step)}
   else if(e.key==='ArrowRight'){e.preventDefault();apply(width-step)}
   else if(e.key==='Home'){e.preventDefault();apply(MAX)}
   else if(e.key==='End'){e.preventDefault();apply(MIN)}
  });
  card.append(h);
 };
 const mark=()=>{for(const card of Array.from(plots.querySelectorAll<HTMLElement>('.plot-card:not(.overview-tile)')))if(card.querySelector(':scope > .plot-inspector')&&!card.querySelector(':scope > .insp-handle'))handle(card)};
 new MutationObserver(mark).observe(plots,{childList:true});
 apply(width,false);mark();
}
