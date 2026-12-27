import {el,glyph} from './dom';
/** Settings that belong together. Closed, only the name and what is set now are seen. */
export interface Section{readonly key:string;readonly name:string;readonly note?:string;readonly rows:readonly (Node|null)[]}
/** One section is open at a time, so the panel stays short however much can be set. */
export function sectionList(list:readonly Section[],open:string,turn:(key:string)=>void):HTMLElement{
 return el('div','b-secs',...list.map(s=>{
  const on=s.key===open,b=el('button','b-sec-head',el('span','b-sec-name',s.name),el('span','b-sec-note',on?'':s.note??''),glyph('M7 10l5 5 5-5'));b.type='button';b.setAttribute('aria-expanded',String(on));b.setAttribute('aria-label',s.name+'設定');b.onclick=()=>turn(on?'':s.key);
  return el('section','b-sec'+(on?' on':''),b,on?el('div','b-sec-body',...s.rows):null);
 }));
}
/** The section that has a field of that name, or else the one the name begins with. */
export const sectionWith=(list:readonly Section[],label:string)=>list.find(s=>s.rows.some(r=>r instanceof Element&&(r.getAttribute('aria-label')===label||r.querySelector(`[aria-label="${CSS.escape(label)}"]`))))?.key??list.find(s=>s.name.length>1&&label.startsWith(s.name))?.key;
