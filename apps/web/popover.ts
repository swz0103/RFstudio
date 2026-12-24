/** One menu surface for the whole workbench: opens beside its field, closes on Escape, Tab or a click elsewhere. */
let open:{box:HTMLElement;from:HTMLElement}|null=null;
export function closePopover(focus=false){if(!open)return;const {box,from}=open;open=null;box.remove();from.setAttribute('aria-expanded','false');if(focus)from.focus()}
document.addEventListener('pointerdown',e=>{if(open&&!open.box.contains(e.target as Node)&&!open.from.contains(e.target as Node))closePopover()});
addEventListener('resize',()=>closePopover());
/** Shows `box` at `from`; pressing the same field again closes it. `items` are the rows the arrow keys walk. */
export function openPopover(from:HTMLElement,box:HTMLElement,items:string,first:()=>HTMLElement|null|undefined,right=false):boolean{
 if(open?.from===from){closePopover();return false}closePopover();
 box.onkeydown=e=>{const all=Array.from(box.querySelectorAll<HTMLElement>(items)),i=all.indexOf(document.activeElement as HTMLElement);
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePopover(true)}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();all[(i+(e.key==='ArrowDown'?1:-1)+all.length)%all.length]?.focus()}else if(e.key==='Home'||e.key==='End'){if((e.target as HTMLElement).matches('input'))return;e.preventDefault();all.at(e.key==='Home'?0:-1)?.focus()}};
 box.addEventListener('focusout',e=>{if(e.relatedTarget&&!box.contains(e.relatedTarget as Node)&&open?.box===box)closePopover()});
 (from.closest('#bench')??document.body).append(box);open={box,from};from.setAttribute('aria-expanded','true');
 const r=from.getBoundingClientRect(),w=box.offsetWidth,h=box.offsetHeight,below=r.bottom+6,above=r.top-h-6;
 box.style.left=Math.max(8,Math.min(innerWidth-w-8,right?r.right-w:r.left))+'px';box.style.top=(below+h<innerHeight-8?below:above>8?above:Math.max(8,innerHeight-h-8))+'px';
 first()?.focus({preventScroll:true});return true;
}
