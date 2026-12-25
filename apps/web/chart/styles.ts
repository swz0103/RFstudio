import {applyStyle,captureStyle,StyleLibrary} from '../../../packages/model/style-library';
import type {Plot} from '../../../packages/model/plot';
import {wearLooks} from '../../../packages/model/trace-style';
import {act,el,iconAct,refill} from '../dom';
import type {BenchHost} from '../host';
import {closePopover,openPopover} from '../popover';
const MEMORY='rf-studio-styles',names={xy:'直角座標圖',smith:'史密斯圖',polar:'極座標圖'};
let library:StyleLibrary|undefined;
/** The user's own looks, kept in this browser. */
function own():StyleLibrary{if(!library){library=new StyleLibrary();try{library.replace(localStorage.getItem(MEMORY)??'')}catch{library=new StyleLibrary()}}return library}
function keep(){try{localStorage.setItem(MEMORY,own().encode())}catch{/* lasts until the page closes */}}
/** Give one chart's look to others of its kind; their data, ranges and names stay. With `curves` the lines look alike too. */
function give(host:BenchHost,to:readonly Plot[],style:ReturnType<typeof captureStyle>,tidy:boolean|undefined,curves?:Plot['traces']){const ids=new Set(to.map(p=>p.id));return host.dispatch({type:'replace',plots:host.plots().map(p=>ids.has(p.id)?{...p,...(curves?{traces:wearLooks(p.traces,curves)}:{}),settings:{...applyStyle(p,style),...(tidy===undefined?{}:{tidy})}}:p)})}
export function openStyles(host:BenchHost,p:Plot,from:HTMLElement){
 const box=el('div','b-picker b-ask b-styles'),others=host.plots().filter(q=>q.id!==p.id&&q.kind===p.kind);
 // The box changes height, so it is placed anew.
 const again=()=>{closePopover();openStyles(host,p,from)},draw=()=>{
  const mine=own().entries.filter(e=>e.kind===p.kind),name=el('input','b-input');name.placeholder='取個名字';name.maxLength=64;name.setAttribute('aria-label','樣式名稱');
  const save=()=>{const n=name.value.trim();if(!n)return;try{if(mine.some(e=>e.name.toLowerCase()===n.toLowerCase()))own().remove(p.kind,n);own().add(captureStyle(p,n));keep();host.report(`已存成「${n}」`);again()}catch(e){host.report((e as Error).message)}};name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save()}};
  refill(box,el('b','',mine.length?'我的樣式':'還沒有存過樣式'),...mine.map(e=>el('div','b-style-line',act(e.name,()=>{closePopover(true);if(give(host,[p],e,p.kind==='xy'?true:undefined))host.report(`已套用「${e.name}」`)},'b-pick'),iconAct('close',`刪除樣式 ${e.name}`,()=>{own().remove(e.kind,e.name);keep();again()}))),
   el('div','b-style-save',name,act('存目前的樣式',save)),...(others.length?[act(`其他 ${others.length} 張${names[p.kind]}也用這個樣式`,()=>{closePopover(true);if(give(host,others,captureStyle(p,'x'),p.settings?.tidy,p.traces))host.report(`已套用到 ${others.length} 張圖`)})]:[]));
 };
 draw();openPopover(from,box,'button,input',()=>box.querySelector<HTMLElement>('.b-pick')??box.querySelector('input'));
}
