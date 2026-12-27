import {textParts} from '../../packages/format/rich-text';
import {act,el,refill} from './dom';
type Field=HTMLInputElement|HTMLTextAreaElement;
/** What cannot be typed on a keyboard, and how each is written. */
const SIGNS=[['μ','\\mu '],['Ω','\\Omega '],['°','°'],['λ','\\lambda '],['Γ','\\Gamma '],['Δ','\\Delta '],['π','\\pi '],['ω','\\omega '],['±','±'],['∠','∠']] as const;
const LOOKS=[['B','\\b','粗體','Ctrl B'],['I','\\i','斜體','Ctrl I'],['x₂','_','下標','Ctrl ='],['x²','^','上標','Ctrl Shift =']] as const;
/** A name as it will look, for lists and buttons. */
export function richNodes(text:string):HTMLElement[]{return textParts(text).map(p=>{const n=el(p.level===1?'sup':p.level===-1?'sub':'span','',p.text);if(p.bold)n.style.fontWeight='700';if(p.italic)n.style.fontStyle='italic';return n})}
export const formatted=(text:string)=>{const parts=textParts(text);return parts.length>1||parts[0].text!==text||!!parts[0].bold||!!parts[0].italic};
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
/** Ends the run the caret stands in, or starts a new one: what is typed next looks that way until the keys are pressed again. */
function toggle(f:Field,sign:string){
 const at=f.selectionStart??0,v=f.value,open=sign+'{';if(at!==f.selectionEnd){wrap(f,sign);return}
 const from=v.lastIndexOf(open,at),shut=from<0?-1:v.indexOf('}',at);
 if(shut>=0&&!/[{}]/.test(v.slice(from+open.length,shut))&&from+open.length<=at){if(shut===from+open.length)f.setRangeText('',from,shut+1,'end');else f.setSelectionRange(shut+1,shut+1)}
 else{f.setRangeText(open+'}',at,at,'end');f.setSelectionRange(at+open.length,at+open.length)}
 f.dispatchEvent(new Event('input',{bubbles:true}));
}
/** The keys of Word while a text is typed. They are taken before the browser can zoom or open its bookmarks. */
export function textKeys(f:Field){
 f.addEventListener('keydown',e=>{const k=e as KeyboardEvent;if(!(k.ctrlKey||k.metaKey)||k.altKey||k.isComposing)return;const key=k.key.toLowerCase(),sign=k.code==='Equal'||key==='='||key==='+'?k.shiftKey?'^':'_':k.shiftKey?'':key==='b'?'\\b':key==='i'?'\\i':'';if(!sign)return;k.preventDefault();k.stopImmediatePropagation();toggle(f,sign)});
}
/** Buttons that shape the text of a field, and a line that shows how it will look. */
export function textTools(f:Field):HTMLElement{
 const keep=(b:HTMLButtonElement)=>{b.tabIndex=-1;b.onmousedown=e=>e.preventDefault();return b},seen=el('div','b-rich-seen'),show=()=>{seen.hidden=!formatted(f.value);refill(seen,...richNodes(f.value))};f.addEventListener('input',show);show();textKeys(f);
 return el('div','b-rich-tools',seen,el('div','b-rich-row',...LOOKS.map(([face,sign,name,keys])=>{const b=keep(act(face,()=>wrap(f,sign),'b-rich-key'+(sign[0]==='\\'?' '+(face==='B'?'bold':'slant'):''),name));b.title=name+'　'+keys;return b})),
  el('div','b-rich-row signs',...SIGNS.map(([face,text])=>keep(act(face,()=>{const a=f.selectionStart??f.value.length,z=f.selectionEnd??a;f.setRangeText(text,a,z,'end');f.dispatchEvent(new Event('input',{bubbles:true}));f.focus()},'b-rich-key','插入 '+face)))));
}
/** A field for a name: while it is in use its tools stand below it. */
export const richField=(f:Field):HTMLElement=>el('span','b-rich',f,textTools(f));
