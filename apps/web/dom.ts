import {clearNumber,commaDoubt} from '../../packages/model/typed-number';
import {closePopover,openPopover} from './popover';
type Child=Node|string|null|undefined|false;
export function el<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',...children:Child[]):HTMLElementTagNameMap[K]{
 const n=document.createElement(tag);if(cls)n.className=cls;
 for(const c of children)if(c)n.append(c);
 return n;
}
/** A plain text button. `label` overrides the accessible name when the text alone is unclear. */
export function act(text:string,run:(e:MouseEvent)=>void,cls='b-link',label?:string):HTMLButtonElement{
 const b=el('button',cls,text);b.type='button';b.onclick=run;if(label){b.setAttribute('aria-label',label);b.title=label}return b;
}
export function byId<T extends HTMLElement>(id:string):T{const n=document.getElementById(id);if(!n)throw Error('介面結構不完整：'+id);return n as T}
/** Ask for a file. */
export function press(id:'file'|'legacy'){byId(id).click()}
export function choice<T extends string>(label:string,options:readonly (readonly [T,string])[],value:string,change:(v:T)=>void):HTMLSelectElement{
 const s=el('select','b-select');s.setAttribute('aria-label',label);
 for(const [v,t] of options){const o=el('option','',t);o.value=v;s.append(o)}
 s.value=value;s.onchange=()=>change(s.value as T);
 // The browser draws its own list in its own style, so a mouse or key opens ours; on a touch screen the native one is better.
 let touch=false;const list=()=>{
  const box=el('div','b-picker b-choice-menu');box.setAttribute('role','listbox');box.setAttribute('aria-label',label);
  for(const o of Array.from(s.options)){const b=act('',()=>{const same=s.value===o.value;closePopover(true);if(!same){s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}))}},'b-pick'+(o.selected?' on':'')),tick=el('span','b-pick-tick');if(o.selected)tick.append(glyph('tick'));b.setAttribute('role','option');b.setAttribute('aria-selected',String(o.selected));b.append(tick,el('span','b-pick-name',o.text));box.append(b)}
  box.style.minWidth=Math.max(120,s.offsetWidth)+'px';openPopover(s,box,'.b-pick',()=>box.querySelector<HTMLElement>('.on')??box.querySelector('button'),true);
 };
 s.onpointerdown=e=>{touch=e.pointerType==='touch'};s.onmousedown=e=>{if(touch||e.button)return;e.preventDefault();list()};
 s.onkeydown=e=>{if(e.key==='Enter'||e.key===' '||e.altKey&&e.key==='ArrowDown'){e.preventDefault();list()}};
 return s;
}
/** Text entry that commits on Enter or blur, and only when the text really changed. `defaultValue` holds the committed text. */
export function entry(label:string,value:string,commit:(v:string)=>void,numeric=false):HTMLInputElement{
 const i=el('input','b-input');i.setAttribute('aria-label',label);i.defaultValue=i.value=value;i.spellcheck=false;if(numeric)i.inputMode='decimal';
 // A number with two readings is asked back (main.ts says why); one with a decimal comma is shown with a point.
 const done=()=>{if(i.value===i.defaultValue)return;const why=numeric?commaDoubt(i.value):undefined;if(why){i.value=i.defaultValue;i.dispatchEvent(new CustomEvent('doubt',{bubbles:true,detail:why}));return}
  if(numeric)i.value=clearNumber(i.value);i.defaultValue=i.value;commit(i.value)};
 i.onblur=done;i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(i.value!==i.defaultValue)i.blur()}else if(e.key==='Escape'){i.value=i.defaultValue;i.blur()}};
 return i;
}
/** Redraw a part of the page. The field in use there stays in use: its text, caret and focus move to the new field of the same name;
 *  some browsers would otherwise commit it in the middle of the redraw, others would drop it. */
export function refill(box:Element,...children:(Node|string)[]):void{
 const now=document.activeElement,field=now instanceof HTMLInputElement&&now.classList.contains('b-input')&&box.contains(now)?now:null;
 if(!field){box.replaceChildren(...children);return}
 const text=field.value,typing=text!==field.defaultValue,from=field.selectionStart,to=field.selectionEnd,name=field.getAttribute('aria-label');
 const EVENTS=['change','blur','focusout'],hush=(e:Event)=>{if(e.target===field)e.stopImmediatePropagation()};
 for(const e of EVENTS)addEventListener(e,hush,true);
 try{box.replaceChildren(...children)}finally{for(const e of EVENTS)removeEventListener(e,hush,true)}
 const next=Array.from(box.querySelectorAll<HTMLInputElement>('input.b-input')).find(i=>i.getAttribute('aria-label')===name);
 if(next){if(typing)next.value=text;next.focus({preventScroll:true});next.setSelectionRange(from,to)}
}
const GLYPH:Record<string,string>={
 undo:'M9 7H4V2M4 7a9 9 0 1 1-1 7',redo:'M15 7h5V2M20 7a9 9 0 1 0 1 7',
 fit:'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',box:'M4 4h4M12 4h4M20 4v4M20 12v4M4 8v4M4 16v4h4M12 20h4M14 14l7 3-3 1-1 3z',
 close:'M6 6l12 12M18 6L6 18',pin:'M4 5h16v14H4zM14.500 5v14',tick:'M5 12.500l4.500 4.500L19 7.500',minus:'M6 12h12',full:'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',small:'M19 11h-6V5M13 11l7-7M5 13h6v6M11 13l-7 7',plus:'M12 5v14M5 12h14',file:'M6 3h8l4 4v14H6zM9 14l2-3 2 4 2-3',more:'M6 12h.01M12 12h.01M18 12h.01',
};
export function glyph(name:keyof typeof GLYPH|string):SVGSVGElement{
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.classList.add('b-glyph');
 const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',GLYPH[name]??name);s.append(p);return s;
}
/** A picture drawn as SVG text, with its description for a screen reader. */
export function picture(box:HTMLElement,svg:string,words:string):void{box.innerHTML=svg;const s=box.querySelector('svg');s?.setAttribute('role','img');s?.setAttribute('aria-label',words)}
export function iconAct(name:string,label:string,run:(e:MouseEvent)=>void):HTMLButtonElement{const b=act('',run,'b-icon',label);b.append(glyph(name));return b}
/** Runs `work` after the element has changed size, in the next frame: drawing inside the notice itself makes WebKit report a loop. */
export function onResize(e:Element,work:()=>void){new ResizeObserver(()=>requestAnimationFrame(work)).observe(e)}
