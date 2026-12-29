import {richSource,textParts,type Part} from '../../packages/format/rich-text';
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
 f.addEventListener('keydown',e=>{const k=e as KeyboardEvent;const way=wayOf(k);if(!way)return;const sign={bold:'\\b',italic:'\\i',subscript:'_',superscript:'^'}[way];k.preventDefault();k.stopImmediatePropagation();toggle(f,sign)});
}
/** Buttons that shape the text of a field, and a line that shows how it will look. */
export function textTools(f:Field):HTMLElement{
 const keep=(b:HTMLButtonElement)=>{b.tabIndex=-1;b.onmousedown=e=>e.preventDefault();return b},seen=el('div','b-rich-seen'),show=()=>{seen.hidden=!formatted(f.value);refill(seen,...richNodes(f.value))};f.addEventListener('input',show);show();textKeys(f);
 return el('div','b-rich-tools',seen,el('div','b-rich-row',...LOOKS.map(([face,sign,name,keys])=>{const b=keep(act(face,()=>wrap(f,sign),'b-rich-key'+(sign[0]==='\\'?' '+(face==='B'?'bold':'slant'):''),name));b.title=name+'　'+keys;return b})),
  el('div','b-rich-row signs',...SIGNS.map(([face,text])=>keep(act(face,()=>{const a=f.selectionStart??f.value.length,z=f.selectionEnd??a;f.setRangeText(text,a,z,'end');f.dispatchEvent(new Event('input',{bubbles:true}));f.focus()},'b-rich-key','插入 '+face)))));
}
type Way='bold'|'italic'|'subscript'|'superscript';
/** Text that is seen as it will be printed while it is typed. `value` is its written form. */
export type RichBox=HTMLElement&{value:string};
/** The kit of the browser: it knows undo, input methods and every kind of selection. */
const run=(what:string,by?:string)=>{document.execCommand('styleWithCSS',false,'false');return document.execCommand(what,false,by)};
const styled=(text:string):Node[]=>text.split('\n').flatMap((line,i)=>[...(i?[document.createElement('br')]:[]),...(line?textParts(line).map(p=>{let n:Node=document.createTextNode(p.text);const put=(tag:'b'|'i'|'sub'|'sup')=>{const o=el(tag);o.append(n);n=o};if(p.level)put(p.level>0?'sup':'sub');if(p.italic)put('i');if(p.bold)put('b');return n}):[])]);
function written(box:HTMLElement):string{
 const lines:Part[][]=[[]],next=()=>lines.push([]),walk=(n:Node,look:Omit<Part,'text'>)=>{
  if(n instanceof Text){n.data.replace(/\u200b/g,'').replace(/\u00a0/g,' ').split('\n').forEach((t,i)=>{if(i)next();const l=lines[lines.length-1],a=l[l.length-1];if(!t)return;if(a&&a.level===look.level&&!!a.bold===!!look.bold&&!!a.italic===!!look.italic)l[l.length-1]={...a,text:a.text+t};else l.push({...look,text:t})});return}
  if(!(n instanceof HTMLElement))return;if(n.tagName==='BR'){next();return}if((n.tagName==='DIV'||n.tagName==='P')&&n.previousSibling&&n.previousSibling.nodeName!=='BR')next();
  const t=n.tagName,s=n.style,bold=s.fontWeight?/bold|[6-9]00/.test(s.fontWeight):t==='B'||t==='STRONG'||look.bold,italic=s.fontStyle?s.fontStyle==='italic':t==='I'||t==='EM'||look.italic,at=t==='SUB'||s.verticalAlign==='sub'?-1:t==='SUP'||s.verticalAlign==='super'?1:look.level;for(const c of Array.from(n.childNodes))walk(c,{level:at,...(bold?{bold:true}:{}),...(italic?{italic:true}:{})})};
 for(const c of Array.from(box.childNodes))walk(c,{level:0});return lines.map(richSource).join('\n');
}
export const pickAll=(box:HTMLElement)=>getSelection()?.selectAllChildren(box);
export function richBox(label:string,text:string,lines=true):RichBox{
 const box=Object.defineProperty(el('div','b-rich-box'),'value',{get:()=>written(box),set:(t:string)=>box.replaceChildren(...styled(t))}) as HTMLElement as RichBox;box.contentEditable='true';box.spellcheck=false;box.setAttribute('role','textbox');box.setAttribute('aria-label',label);if(lines)box.setAttribute('aria-multiline','true');box.value=text;
 box.addEventListener('keydown',e=>{const way=wayOf(e);if(way){e.preventDefault();e.stopImmediatePropagation();shapeText(way,false)}else if(/^(Arrow|Home|End|Page|Backspace|Delete)/.test(e.key))asked=null;else if(e.key==='Enter'&&e.shiftKey&&!lines)e.preventDefault()});
 box.addEventListener('pointerdown',()=>{asked=null});box.addEventListener('input',e=>{const i=e as InputEvent;if(i.inputType==='insertText'&&!i.isComposing)asAsked(box,i.data)});box.addEventListener('compositionend',e=>asAsked(box,e.data));
 box.addEventListener('paste',e=>{e.preventDefault();e.stopPropagation();const t=(e.clipboardData?.getData('text/plain')??'').replace(/\r/g,'').replace(/\n+$/,'');run('insertText',lines?t:t.replace(/\n/g,' '))});box.addEventListener('copy',e=>e.stopPropagation());box.addEventListener('cut',e=>e.stopPropagation());box.addEventListener('drop',e=>e.preventDefault());return box;
}
/** The box somebody is typing in, if any. */
export const typingBox=():HTMLElement|null=>{const a=document.activeElement;return a instanceof HTMLElement&&a.matches('.b-rich-box')?a:null};
/** Shapes what is marked, or what is typed next; subscripts and superscripts take the last letter when nothing is marked and asked by a button. */
export function shapeText(way:Way,last=true){const s=getSelection(),box=typingBox();if(last&&s?.isCollapsed&&(way==='subscript'||way==='superscript')&&!document.queryCommandState(way))s.modify('extend','backward','character');
 if(!s?.isCollapsed||!box){asked=null;run(way);return}const next:Record<Way,boolean>=asked?.box===box?{...asked.look}:lookNow();next[way]=!next[way];if(next[way]&&way==='subscript')next.superscript=false;if(next[way]&&way==='superscript')next.subscript=false;run(way);asked={box,look:next}}
const WAYS=['bold','italic','subscript','superscript'] as const,lookNow=():Record<Way,boolean>=>({bold:document.queryCommandState('bold'),italic:document.queryCommandState('italic'),subscript:document.queryCommandState('subscript'),superscript:document.queryCommandState('superscript')});
/** How the letters typed next were asked to look. Firefox forgets a look that was put off as soon as another one is put on. */
let asked:{readonly box:HTMLElement;readonly look:Record<Way,boolean>}|null=null;
function asAsked(box:HTMLElement,typed:string|null){
 const want=asked;asked=null;if(want?.box!==box||!typed)return;const now=lookNow(),wrong=WAYS.filter(w=>now[w]!==want.look[w]),s=getSelection();if(!wrong.length||!s)return;
 for(const _ of typed)s.modify('extend','backward','character');for(const w of wrong)if(document.queryCommandState(w)!==want.look[w])run(w);s.collapseToEnd();
}
const wayOf=(k:KeyboardEvent):Way|undefined=>{if(!(k.ctrlKey||k.metaKey)||k.altKey||k.isComposing)return undefined;const key=k.key.toLowerCase();return k.code==='Equal'||key==='='||key==='+'?k.shiftKey?'superscript':'subscript':k.shiftKey?undefined:key==='b'?'bold':key==='i'?'italic':undefined};
/** One row of buttons for a rich box; those in use are pressed in. */
export function boxTools(box:RichBox):HTMLElement{
 const keep=(b:HTMLButtonElement)=>{b.tabIndex=-1;b.onmousedown=e=>e.preventDefault();return b},ways=['bold','italic','subscript','superscript'] as const,keys=LOOKS.map(([face,,name,press],i)=>{const b=keep(act(face,()=>{shapeText(ways[i]);show()},'b-rich-key'+(i<2?' '+(i?'slant':'bold'):''),name));b.title=name+'　'+press;return b});
 const show=()=>{if(!box.isConnected){document.removeEventListener('selectionchange',show);return}if(typingBox()===box)keys.forEach((b,i)=>b.setAttribute('aria-pressed',String(document.queryCommandState(ways[i]))))};document.addEventListener('selectionchange',show);box.addEventListener('keyup',show);
 return el('div','b-box-tools',...keys,el('i'),...SIGNS.map(([face])=>keep(act(face,()=>run('insertText',face),'b-rich-key','插入 '+face))));
}
/** A field for a name: while it is in use its tools stand below it. */
export const richField=(f:Field):HTMLElement=>el('span','b-rich',f,textTools(f));
