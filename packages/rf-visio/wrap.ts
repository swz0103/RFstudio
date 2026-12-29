/** Text that keeps to the width of its box. */
import {richSource,textParts,type Part} from '../format/rich-text';
import {defaultStyle,type Drawing,type Shape} from './drawing';
import {MM} from './symbols';
const WIDE=/[\u2e80-\uffef]/;
/** Close enough to place and pick text without a browser: full-width characters are one em, others about half. */
const letterWidth=(c:string)=>WIDE.test(c)?1:/[A-Z0-9mwMW@%]/.test(c)?.64:.52;
export const partsWidth=(parts:readonly Part[],size:number)=>parts.reduce((n,p)=>n+[...p.text].reduce((m,c)=>m+letterWidth(c),0)*(p.level?.72:1)*(p.bold?1.06:1),0)*size;
/** One line broken into as many as it takes. Words stay whole while they fit; marks such as 「。」 never start a line. */
export function wrapLine(text:string,room:number,size:number):string[]{
 const parts=textParts(text);if(!(room>0)||partsWidth(parts,size)<=room)return [text];
 type Piece=Part;const words:Piece[][]=[];let open=false;
 for(const p of parts)for(const t of p.text.match(/\s+|[\u2e80-\uffef]|[^\s\u2e80-\uffef]+/g)??[]){const piece={...p,text:t},glue=/^[，。、；：！？）」』】》]/.test(t),last=words[words.length-1];if(/^\s/.test(t)){if(last)last.push(piece);open=false}else if(last&&(open&&!WIDE.test(t)||glue))last.push(piece);else words.push([piece]);if(!/^\s/.test(t))open=!WIDE.test(t)}
 const lines:Piece[][]=[];let line:Piece[]=[],used=0;const bare=(w:readonly Piece[])=>{const l=[...w];while(l.length&&/^\s+$/.test(l[l.length-1].text))l.pop();return l},next=()=>{lines.push(line);line=[];used=0};
 for(const w of words){const own=partsWidth(bare(w),size);if(line.length&&used+own>room)next();
  if(own>room){for(const p of w)for(const c of p.text){const n=partsWidth([{...p,text:c}],size);if(line.length&&used+n>room&&!/\s/.test(c))next();line.push({...p,text:c});used+=n}}
  else{line.push(...w);used+=partsWidth(w,size)}}
 if(line.length)lines.push(line);return lines.map(l=>richSource(bare(l)));
}
const PLAIN=new Set(['annotation','block','rectangle','ellipse']);
/** The text of this thing stands inside it, so its width is that of the text. */
export const holdsText=(s:Shape)=>PLAIN.has(s.kind)&&!s.glyph&&!s.rings&&!s.bare&&(!s.caption?.side||s.caption.side==='inside');
export const textRoom=(s:Shape)=>s.width-(s.kind==='annotation'?0:s.kind==='ellipse'?s.width*.2:8);
export const textLines=(s:Shape):string[]=>!s.label?[]:s.label.split('\n').flatMap(t=>s.caption?.wrap&&holdsText(s)?wrapLine(t,textRoom(s),(s.style??defaultStyle).fontSize):[t]);
const tall=(n:number,s:Shape)=>Math.max(1,Math.ceil(n*(s.style??defaultStyle).fontSize*1.3/MM-1e-6))*MM;
/** After its width was pulled a text keeps to it; a text without a frame is as high as its lines. */
export function wrapPulled(before:Drawing,after:Drawing,ids:readonly string[]):Drawing{
 const old=new Map(before.shapes.map(s=>[s.id,s]));let any=false;
 const shapes=after.shapes.map(s=>{const o=old.get(s.id);if(!ids.includes(s.id)||!o||!s.label||!holdsText(s)||Math.abs(o.width-s.width)<.01)return s;any=true;const q:Shape={...s,caption:{...s.caption,wrap:true}};return s.kind==='annotation'&&Math.abs(o.height-s.height)<.01?{...q,height:tall(textLines(q).length,q)}:q});
 return any?{...after,shapes}:after;
}
/** After writing: a text without a frame takes the size of what it says, or grows downwards where its width was chosen; in a frame it breaks. */
export function fitWritten(d:Drawing,id:string):Drawing{
 return {...d,shapes:d.shapes.map(s=>{if(s.id!==id||!s.label||!holdsText(s)||s.locked)return s;const size=(s.style??defaultStyle).fontSize;
  if(s.kind!=='annotation')return s.caption?.wrap||Math.max(...s.label.split('\n').map(t=>partsWidth(textParts(t),size)))<=textRoom(s)?s:{...s,caption:{...s.caption,wrap:true}};
  if(s.caption?.wrap)return {...s,height:tall(textLines(s).length,s)};if(s.rotation)return s;
  const lines=s.label.split('\n'),width=Math.max(4,2*Math.ceil(Math.max(...lines.map(t=>partsWidth(textParts(t),size)))/MM/2))*MM,height=tall(lines.length,s),left=s.style?.textAlign==='left',right=s.style?.textAlign==='right';return {...s,width,height,x:left?s.x:right?s.x+s.width-width:s.x+(s.width-width)/2,y:s.y+(s.height-height)/2}})};
}
