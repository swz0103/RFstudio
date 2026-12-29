import {colorField} from '../colors';
import {boxTools,pickAll,richBox} from '../rich-field';
/** A field that opens where the text stands on the chart. Enter or a press elsewhere keeps what was typed, Escape does not. */
export function typeHere(root:HTMLElement,at:{x:number;y:number},label:string,value:string,hint:string,set:(v:string)=>void,wide=240){
 const box=root.getBoundingClientRect(),i=richBox(label,value,false),old=i.value,done=(keep:boolean)=>{if(gone)return;const v=i.value.trim();close();if(keep&&v!==old)set(v)};
 i.classList.add('b-note-entry');i.dataset.hint=hint;const left=Math.max(4,Math.min(box.width-wide-10,at.x-box.left)),top=Math.max(4,Math.min(box.height-34,at.y-box.top)),bar=boxTools(i);i.style.cssText=`min-width:${wide}px;left:${left}px;top:${top}px`;
 bar.classList.add('b-note-signs');bar.style.left=left+'px';let gone=false;const close=()=>{if(gone)return;gone=true;i.remove();bar.remove()};i.addEventListener('blur',()=>done(true));
 i.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'&&!e.isComposing){e.preventDefault();done(true)}else if(e.key==='Escape')done(false)});root.append(i,bar);
 // Below the field, or above it where the window ends.
 bar.style.top=(top+38+bar.offsetHeight<box.height?top+38:Math.max(4,top-bar.offsetHeight-6))+'px';i.focus({preventScroll:true});pickAll(i);
}
let holder:HTMLInputElement|undefined;
/** The table of colours at a place on the page. */
export function colorHere(x:number,y:number,label:string,value:string,set:(v:string)=>void){
 holder?.remove();const i=holder=colorField(label,value,set);i.style.cssText=`position:fixed;left:${x}px;top:${y}px;width:1px;height:1px;min-width:0;min-height:0;padding:0;border:0;opacity:0;pointer-events:none`;document.getElementById('bench')!.append(i);i.click();
}
/** The curves that were pressed stand out until something else is pressed. */
export function showPicked(svg:SVGSVGElement,curves:readonly number[],part?:Element|null){
 for(const n of Array.from(svg.querySelectorAll('.b-pick-halo')))n.remove();for(const n of Array.from(svg.querySelectorAll('.b-part-on')))n.classList.remove('b-part-on');part?.classList.add('b-part-on');
 for(const curve of curves)for(const g of Array.from(svg.querySelectorAll<SVGGElement>(`[data-plot-curve="${curve}"]`))){if(g.closest('[data-legend]'))continue;const c=g.cloneNode(true) as SVGGElement;c.removeAttribute('data-plot-curve');for(const n of Array.from(c.querySelectorAll('*')))for(const a of Array.from(n.attributes))if(a.name.startsWith('data-'))n.removeAttribute(a.name);for(const n of Array.from(c.querySelectorAll('[data-marker],text')))n.remove();c.setAttribute('class','b-pick-halo');g.before(c)}
}
