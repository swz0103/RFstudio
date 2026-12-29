import {el} from '../dom';
import {drag} from '../frame/panes';
import type {BenchHost} from '../host';
import {openContextMenu} from '../menu';
/** A curve in the list is pulled to another place among the others, and has a menu. Later curves are drawn over earlier ones. */
export function orderable(host:BenchHost,plotId:string,id:string,at:number,row:HTMLElement,list:HTMLElement,/** Chooses it and says all that are chosen. */choose:()=>string[]){
 const put=(to:number)=>{if(to!==at)host.dispatch({type:'trace-order',plotId,traceId:id,to})},count=()=>list.querySelectorAll('.b-curve').length;
 row.addEventListener('pointerdown',e=>{
  if(e.button||e.pointerType==='touch')return;const y=e.clientY;let line:HTMLElement|undefined,to=at;
  drag(e,m=>{if(!line){if(Math.abs(m.clientY-y)<5)return;line=el('i','b-curve-gap');list.append(line);row.classList.add('lifted')}
   const rows=Array.from(list.querySelectorAll<HTMLElement>('.b-curve')),before=rows.findIndex(r=>{const b=r.getBoundingClientRect();return m.clientY<b.top+b.height/2}),n=before<0?rows.length:before,edge=n<rows.length?rows[n].offsetTop:rows[n-1].offsetTop+rows[n-1].offsetHeight;line.style.top=edge-1+'px';to=n>at?n-1:n},
   m=>{if(!line)return;line.remove();row.classList.remove('lifted');addEventListener('click',q=>{q.stopPropagation();q.preventDefault()},{capture:true,once:true});setTimeout(()=>dispatchEvent(new Event('click')),0);if(m.type==='pointerup')put(to)});
 });
 row.addEventListener('contextmenu',e=>{
  e.preventDefault();e.stopPropagation();const all=choose(),rest=all.filter(q=>q!==id),n=host.plots().find(p=>p.id===plotId)?.traces.find(t=>t.id===id);if(!n)return;
  openContextMenu([...(rest.length?[]:[{label:'移到最上面（畫在最底）',disabled:at===0,run:()=>put(0)},{label:'往上移',disabled:at===0,run:()=>put(at-1)},{label:'往下移',disabled:at===count()-1,run:()=>put(at+1)},{label:'移到最下面（畫在最前）',disabled:at===count()-1,run:()=>put(count()-1)},'-' as const]),
   {label:n.hidden?'顯示':'隱藏',run:()=>{host.dispatch({type:'trace-edit',plotId,traceId:id,also:rest,patch:{hidden:!n.hidden}})}},{label:rest.length?`移除這 ${all.length} 條`:'移除',run:()=>{host.dispatch({type:'trace-remove',plotId,traceId:id,also:rest})}}],e.clientX,e.clientY,'曲線');
 });
}
