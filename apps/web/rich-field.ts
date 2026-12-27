import {textParts} from '../../packages/format/rich-text';
import {act,el,refill} from './dom';
type Field=HTMLInputElement|HTMLTextAreaElement;
/** What cannot be typed on a keyboard, and how each is written. */
const SIGNS=[['μ','\\mu '],['Ω','\\Omega '],['°','°'],['λ','\\lambda '],['Γ','\\Gamma '],['Δ','\\Delta '],['π','\\pi '],['ω','\\omega '],['±','±'],['∠','∠']] as const;
const LOOKS=[['B','\\b','粗體'],['I','\\i','斜體'],['x₂','_','下標'],['x²','^','上標']] as const;
/** A name as it will look, for lists and buttons. */
export function richNodes(text:string):HTMLElement[]{return textParts(text).map(p=>{const n=el(p.level===1?'sup':p.level===-1?'sub':'span','',p.text);if(p.bold)n.style.fontWeight='700';if(p.italic)n.style.fontStyle='italic';return n})}
const formatted=(text:string)=>{const parts=textParts(text);return parts.length>1||parts[0].text!==text||!!parts[0].bold||!!parts[0].italic};
/** Puts what is marked into bold, italic, lower or raised letters; pressed again it takes that back. With nothing marked,
 * bold and italic take the whole name, the others the last letter. */
function wrap(f:Field,sign:string){
 let a=f.selectionStart??0,z=f.selectionEnd??0;const open=sign+'{',v=f.value;
 if(a===z){if(sign[0]==='\\'){a=0;z=v.length}else{z=v.length;a=Math.max(0,z-1);if(v[a]==='}')return}}
 if(a===z){f.focus();return}const inside=v.slice(a,z);
 if(inside.startsWith(open)&&inside.endsWith('}')){f.setRangeText(inside.slice(open.length,-1),a,z,'select')}
 else if(v.slice(0,a).endsWith(open)&&v[z]==='}'){f.setRangeText(inside,a-open.length,z+1,'select')}
 else{f.setRangeText(open+inside+'}',a,z,'select');f.setSelectionRange(a+open.length,a+open.length+inside.length)}
 f.dispatchEvent(new Event('input',{bubbles:true}));f.focus();
}
/** Buttons that shape the text of a field, and a line that shows how it will look. */
export function textTools(f:Field):HTMLElement{
 const keep=(b:HTMLButtonElement)=>{b.tabIndex=-1;b.onmousedown=e=>e.preventDefault();return b},seen=el('div','b-rich-seen'),show=()=>{seen.hidden=!formatted(f.value);refill(seen,...richNodes(f.value))};f.addEventListener('input',show);show();
 return el('div','b-rich-tools',seen,el('div','b-rich-row',...LOOKS.map(([face,sign,name])=>keep(act(face,()=>wrap(f,sign),'b-rich-key'+(sign[0]==='\\'?' '+(face==='B'?'bold':'slant'):''),name)))),
  el('div','b-rich-row signs',...SIGNS.map(([face,text])=>keep(act(face,()=>{const a=f.selectionStart??f.value.length,z=f.selectionEnd??a;f.setRangeText(text,a,z,'end');f.dispatchEvent(new Event('input',{bubbles:true}));f.focus()},'b-rich-key','插入 '+face)))));
}
/** A field for a name: while it is in use its tools stand below it. */
export const richField=(f:Field):HTMLElement=>el('span','b-rich',f,textTools(f));
