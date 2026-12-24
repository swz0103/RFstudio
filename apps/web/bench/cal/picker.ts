import type {Option} from '../../../../packages/calibration/file-match';
import {act,el,glyph,press} from '../dom';
export interface PickerRow extends Option{readonly info:string;readonly note?:string|undefined}
let open:{box:HTMLElement;from:HTMLElement}|null=null;
export function closePicker(focus=false){if(!open)return;const {box,from}=open;open=null;box.remove();from.setAttribute('aria-expanded','false');if(focus)from.focus()}
document.addEventListener('pointerdown',e=>{if(open&&!open.box.contains(e.target as Node)&&!open.from.contains(e.target as Node))closePicker()});
/** File menu of one standard: name, ports, range and points of every file, the likely one first. */
export function openPicker(from:HTMLElement,title:string,rows:()=>readonly PickerRow[],current:string,pick:(id:string)=>void){
 if(open?.from===from){closePicker();return}closePicker();
 const box=el('div','b-picker');box.setAttribute('role','listbox');box.setAttribute('aria-label',title);
 const list=rows(),many=list.length>8;
 const draw=(query='')=>{
  const items=list.filter(r=>r.name.toLowerCase().includes(query)).map(r=>{
   const b=act('',()=>{closePicker(true);pick(r.id)},'b-pick'+(r.id===current?' on':''));b.setAttribute('role','option');b.setAttribute('aria-selected',String(r.id===current));b.disabled=!!r.reason;b.title=r.name;
   b.append(el('span','b-pick-name',r.name),r.best?el('span','b-pick-tag','建議'):'',el('span','b-pick-info',r.reason??r.info+(r.note?'　'+r.note:'')));return b;
  });
  box.querySelector('.b-pick-list')?.remove();const l=el('div','b-pick-list',...(items.length?items:[el('p','b-note',list.length?'找不到這個名字':'還沒有檔案')]));box.insertBefore(l,foot);
 };
 const foot=el('div','b-pick-foot',act('匯入檔案',()=>{closePicker();press('file')},'b-link b-blue'),current?act('不選',()=>{closePicker(true);pick('')},'b-link'):'');
 const find=el('input','b-input');find.type='search';find.placeholder='找檔案';find.setAttribute('aria-label','找檔案');find.oninput=()=>draw(find.value.trim().toLowerCase());
 box.append(el('div','b-pick-title',title),many?find:'',foot);draw();
 box.onkeydown=e=>{const all=Array.from(box.querySelectorAll<HTMLButtonElement>('.b-pick:not(:disabled)')),i=all.indexOf(document.activeElement as HTMLButtonElement);
  if(e.key==='Escape'){e.stopPropagation();closePicker(true)}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();all[(i+(e.key==='ArrowDown'?1:-1)+all.length)%all.length]?.focus()}else if(e.key==='Tab')closePicker()};
 (from.closest('#bench')??document.body).append(box);open={box,from};from.setAttribute('aria-expanded','true');
 const r=from.getBoundingClientRect(),w=box.offsetWidth,h=box.offsetHeight;
 box.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left))+'px';box.style.top=(r.bottom+6+h<innerHeight-8?r.bottom+6:Math.max(8,r.top-h-6>8?r.top-h-6:innerHeight-h-8))+'px';
 (many?find:box.querySelector<HTMLElement>('.b-pick.on:not(:disabled)')??box.querySelector<HTMLElement>('.b-pick:not(:disabled)')??foot.querySelector('button'))?.focus();
}
/** The clickable field: a soft surface with the file name, or an invitation in blue. */
export function fileField(label:string,name:string|undefined,run:(b:HTMLButtonElement)=>void,optional=false):HTMLElement{
 const b=act('',()=>run(b),'b-field'+(name?'':' empty')+(optional?' optional':''));b.setAttribute('aria-haspopup','listbox');b.setAttribute('aria-expanded','false');b.setAttribute('aria-label',`${label}：${name??'選檔案'}`);if(name)b.title=name;
 b.append(el('span','',name??'選檔案'),glyph('M7 10l5 5 5-5'));return el('div','b-slot',el('span','b-slot-label',label),b);
}
