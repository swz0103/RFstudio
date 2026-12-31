/** One menu surface for the whole workbench: opens beside its field, closes on Escape, Tab or a click elsewhere.
 * A field inside an open box may open another one on top of it. */
interface Level{box:HTMLElement;from:HTMLElement}
const open:Level[]=[];
/** The field itself, or the one that took its place when the panel was drawn anew. */
const field=(from:HTMLElement)=>{if(from.isConnected)return from;const {place}=from.dataset,name=from.getAttribute('aria-label'),at=place?`[data-place="${CSS.escape(place)}"]`:name&&`[aria-label="${CSS.escape(name)}"]`;return at&&(document.querySelector('#bench dialog[open]')??document.getElementById('bench'))?.querySelector<HTMLElement>(at)||from};
let held=false;
/** The boxes stay open while `work` draws the page behind them anew. */
export function keepPopover(work:()=>void){held=true;try{work()}finally{held=false}}
/** Closes the box on top. */
export function closePopover(focus=false){if(held)return;const top=open.pop();if(!top)return;const at=document.activeElement;/* What was typed counts. Firefox says nothing when a field in use is taken away. */if(at instanceof HTMLElement&&top.box.contains(at))at.blur();top.box.remove();const from=field(top.from);from.setAttribute('aria-expanded','false');if(focus)from.focus()}
const closeDownTo=(keep:(l:Level)=>boolean)=>{while(!held&&open.length&&!keep(open.at(-1)!))closePopover()};
document.addEventListener('pointerdown',e=>{const t=e.target as Node;closeDownTo(l=>l.box.contains(t)||l.from.contains(t)||field(l.from).contains(t))});
// Escape closes the box on top wherever the keyboard is.
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||!open.length||open.at(-1)!.box.contains(e.target as Node))return;e.preventDefault();e.stopImmediatePropagation();closePopover(true)},true);
addEventListener('resize',()=>closeDownTo(()=>false));
/** Shows `box` at `from`; pressing the same field again closes it. `items` are the rows the arrow keys walk. */
export function openPopover(from:HTMLElement,box:HTMLElement,items:string,first:()=>HTMLElement|null|undefined,right=false):boolean{
 if(open.some(l=>field(l.from)===from)){closeDownTo(l=>field(l.from)===from);closePopover();return false}closeDownTo(l=>l.box.contains(from));
 const level:Level={box,from},below0=()=>open.slice(open.indexOf(level)+1);
 box.onkeydown=e=>{const all=Array.from(box.querySelectorAll<HTMLElement>(items)),i=all.indexOf(document.activeElement as HTMLElement);
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePopover(true)}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();all[(i+(e.key==='ArrowDown'?1:-1)+all.length)%all.length]?.focus()}else if(e.key==='Home'||e.key==='End'){if((e.target as HTMLElement).matches('input'))return;e.preventDefault();all.at(e.key==='Home'?0:-1)?.focus()}};
 box.addEventListener('focusout',e=>{const to=e.relatedTarget as Node|null;if(to&&!box.contains(to)&&open.includes(level)&&!below0().some(l=>l.box.contains(to))){closeDownTo(l=>l===level);closePopover()}});
 (from.closest('dialog')??from.closest('#bench')??document.body).append(box);open.push(level);from.setAttribute('aria-expanded','true');
 const r=from.getBoundingClientRect(),w=box.offsetWidth,h=box.offsetHeight,below=r.bottom+6,above=r.top-h-6;
 box.style.left=Math.max(8,Math.min(innerWidth-w-8,right?r.right-w:r.left))+'px';box.style.top=(below+h<innerHeight-8?below:above>8?above:Math.max(8,innerHeight-h-8))+'px';
 first()?.focus({preventScroll:true});return true;
}
