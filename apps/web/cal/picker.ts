import type {Option} from '../../../packages/calibration/file-match';
import type {NetworkView} from '../../../packages/model/network';
import {act,el,glyph,iconAct,press,refill} from '../dom';
import type {BenchHost} from '../host';
import {closePopover,keepPopover,openPopover} from '../popover';
export interface PickerRow extends Option{readonly info:readonly string[];readonly part?:string|undefined;readonly used?:string|undefined;readonly net?:NetworkView|undefined}
export {closePopover as closePicker};
/** A long name breaks where its parts meet. */
const parted=(name:string)=>name.split(/(?<=[_\-\s])/).flatMap((t,i)=>i?[el('wbr'),t]:[t]);
/** File menu of one standard: free files first with the likely one on top, then files in use, then unusable ones with the reason. A file that is not wanted any more is taken out of the project here as well. */
export function openPicker(host:Pick<BenchHost,'sources'|'remove'>,from:HTMLElement,title:string,rows:()=>readonly PickerRow[],current:string,pick:(id:string)=>void,/** Several files: rows switch on and off, and the menu stays open. */several?:{readonly on:readonly string[];set(ids:readonly string[]):void},/** Other ways to give the numbers. */others:readonly (readonly [string,()=>void])[]=[],/** Called before new files are asked for here. */importing:()=>void=()=>{}){
 let on=[...several?.on??[]];const picked=(id:string)=>several?on.includes(id):id===current;
 const change=(ids:string[])=>{on=ids;several!.set(on);const top=body.scrollTop,at=(document.activeElement as HTMLElement|null)?.dataset.id;draw(find.value.trim().toLowerCase());body.scrollTop=top;if(at)body.querySelector<HTMLElement>(`[data-id="${CSS.escape(at)}"]`)?.focus({preventScroll:true})};
 const box=el('div','b-picker b-files-menu');box.setAttribute('role','listbox');box.setAttribute('aria-label',title);if(several)box.setAttribute('aria-multiselectable','true');
 let list=rows();const many=list.length>8,body=el('div','b-pick-body'),side=el('div','b-pick-side');
 const detail=(r:PickerRow|undefined)=>{refill(side,...(r?[el('b','',...parted(r.name)),...(r.reason?[el('p','b-pick-why',r.reason)]:r.info.map((t,i)=>el('p','',el('span','',['埠數','頻率','點數'][i]),el('span','',t)))),...(r.part?[el('p','',el('span','','取用'),el('span','',r.part.replace('用 ','')))]:[]),...(r.used?[el('p','',el('span','','已用在'),el('span','',r.used))]:[])]:[]))};
 const row=(r:PickerRow)=>{
  const b=act('',()=>{if(several){change(picked(r.id)?on.filter(v=>v!==r.id):[...on,r.id]);return}closePopover(true);pick(r.id)},'b-pick'+(picked(r.id)?' on':''));b.dataset.id=r.id;b.setAttribute('role','option');b.setAttribute('aria-selected',String(picked(r.id)));if(r.reason)b.setAttribute('aria-disabled','true');b.title=r.name;if(r.reason)b.onclick=null;
  const tick=el('span','b-pick-tick');if(picked(r.id))tick.append(glyph('tick'));
  const name=el('span','b-pick-name',...parted(r.name)),tag=r.best?el('span','b-pick-tag','建議'):null;
  b.append(tick,name,tag??'',el('span','b-pick-end',r.reason?r.info[0]??'':r.used??''));
  b.onmouseenter=b.onfocus=()=>detail(r);if(!known(r.id))return b;
  b.setAttribute('aria-keyshortcuts','Delete');b.onkeydown=e=>{if(e.key==='Delete'){e.preventDefault();e.stopPropagation();drop(r.id)}};const off=iconAct('close','移除 '+r.name,()=>drop(r.id));off.onmouseenter=()=>detail(r);return el('div','b-pick-line',b,off);
 };
 const known=(id:string)=>host.sources().some(s=>s.id===id);
 /** The menu stays for the next one, with the row after it in hand. */
 const drop=(id:string)=>{
  keepPopover(()=>host.remove(id));if(known(id))return;const all=Array.from(body.querySelectorAll<HTMLElement>('.b-pick')),i=all.findIndex(b=>b.dataset.id===id),next=(all[i+1]??all[i-1])?.dataset.id,top=body.scrollTop;
  list=list.filter(r=>r.id!==id);on=on.filter(v=>v!==id);draw(find.value.trim().toLowerCase());body.scrollTop=top;((next&&body.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`))||add).focus({preventScroll:true});
 };
 const draw=(query='')=>{
  const seen=list.filter(r=>r.name.toLowerCase().includes(query)),group=(name:string,part:readonly PickerRow[])=>part.length?[el('div','b-pick-group',name),...part.map(row)]:[];
  const free=seen.filter(r=>!r.reason&&(!r.used||picked(r.id))),used=seen.filter(r=>!r.reason&&r.used&&!picked(r.id)),bad=seen.filter(r=>r.reason);
  box.classList.toggle('plain',!several&&!list.some(r=>picked(r.id)));refill(body,...(seen.length?[...free.map(row),...group('已用在其他位置',used),...group('不能用在這裡',bad)]:[el('p','b-note',list.length?'找不到這個名字':'還沒有檔案')]));
  detail(seen.find(r=>picked(r.id))??free[0]);
 };
 const add=act('匯入檔案',()=>{closePopover();importing();press('file')},'b-link b-accent'),none=several?act('全選',()=>{const all=list.filter(r=>!r.reason&&!r.used).map(r=>r.id);change(all.every(id=>on.includes(id))?[]:[...new Set([...on,...all])])},'b-link'):current?act('清除',()=>{closePopover(true);pick('')},'b-link'):null;
 const find=el('input','b-input');find.type='search';find.placeholder='找檔案';find.setAttribute('aria-label','找檔案');find.oninput=()=>draw(find.value.trim().toLowerCase());
 box.append(el('div','b-pick-head',el('b','',title),none,...others.map(([t,run])=>act(t,()=>{closePopover();run()},'b-link b-accent')),add),many?find:'',el('div','b-pick-list',body,side));draw();
 openPopover(from,box,'.b-pick:not([aria-disabled])',()=>many?find:box.querySelector<HTMLElement>('.b-pick.on')??box.querySelector<HTMLElement>('.b-pick:not([aria-disabled])')??add);
}
/** The clickable field: a soft surface with the file name, or an invitation in blue. */
export function fileField(label:string,name:string|undefined,run:(b:HTMLButtonElement)=>void,optional=false,/** Name of the place, for files that are dropped on it. */place=''):HTMLElement{
 const b=act('',()=>run(b),'b-field'+(name?'':' empty')+(optional?' optional':''));b.setAttribute('aria-haspopup','listbox');b.setAttribute('aria-expanded','false');b.setAttribute('aria-label',`${label}：${name??'選檔案'}`);if(name)b.title=name;if(place)b.dataset.place=place;
 b.append(el('span','',name??'選檔案'),glyph('M7 10l5 5 5-5'));return el('div','b-slot',el('span','b-slot-label',label),b);
}
/** All of a card stands for the file fields on it: a press opens the nearest one, and a file dropped there goes into it. */
export function wholeCards(root:HTMLElement,cards:string){
 const field=(e:MouseEvent)=>{
  const t=e.target as Element,card=t.closest<HTMLElement>(cards);if(!card||!root.contains(card))return undefined;const own=t.closest<HTMLElement>('.b-field');if(own)return own;const all=Array.from(card.querySelectorAll<HTMLElement>('.b-field')),board=t.closest('.b-board')?.getBoundingClientRect();/* The picture of a board shows its first port at the left. */if(board&&all.length>1)return all[Math.max(0,Math.min(all.length-1,Math.floor((e.clientX-board.left)/board.width*all.length)))];let best:HTMLElement|undefined,far=Infinity;
  for(const f of all){const r=f.getBoundingClientRect(),d=Math.abs(e.clientX-r.left-r.width/2)*2+Math.abs(e.clientY-r.top-r.height/2);if(d<far){far=d;best=f}}return best};
 let lit:HTMLElement|undefined;const show=(f?:HTMLElement)=>{if(f===lit)return;lit?.classList.remove('near');lit=f;f?.classList.add('near')},busy=(e:Event)=>!!(e.target as Element).closest('button,input,select,label,a');
 root.addEventListener('pointermove',e=>show(e.pointerType==='mouse'&&!busy(e)?field(e):undefined));root.addEventListener('pointerleave',()=>show());
 root.addEventListener('click',e=>{if(!busy(e))field(e)?.click()});
 root.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))show(field(e))});root.addEventListener('dragleave',e=>{if(!root.contains(e.relatedTarget as Node|null))show()});
 return {/** Place that a dropped file is meant for. */at:(e:DragEvent):string|undefined=>{const f=field(e);show();return f?.dataset.place}};
}
