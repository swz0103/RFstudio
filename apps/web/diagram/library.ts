import {insertAssembly,captureAssembly,parseAssemblyLibrary,serializeAssemblyLibrary,type Assembly} from '../../../packages/rf-visio/assembly';
import {CABLE_NAMES,CABLE_WORDS} from '../../../packages/rf-visio/cable';
import {CABLES,type CableKind} from '../../../packages/rf-visio/drawing';
import {findSymbols,GROUPS,offered,spec,type SymbolGroup,type SymbolKind} from '../../../packages/rf-visio/symbols';
import {drawingBox,exportSvg} from '../../../packages/rf-visio/svg';
import {download} from '../browser/export';
import {openContextMenu} from '../menu';
import {act,el,entry,glyph,iconAct,refill} from '../dom';
import type {DiagramCanvas} from './canvas';
import {cableButton,partButton} from './parts';
import {problem,type DiagramStore} from './store';
/** Same place as the earlier editor used, so parts people saved there are still here. */
const OWN='rfstudio.visio.assembly-library.v1',OPEN='rf-diagram-groups';
/** Parts by subject, like the stencils of a drawing program: drag one out, or press it to continue the chain. */
export class PartLibrary{
 readonly root=el('div','bd-library');private readonly list=el('div','bd-groups');private readonly names=act('',()=>{},'b-flag','放元件時附上名稱');private query='';private open:Set<string>;private own:Assembly[]=[];
 constructor(private readonly store:DiagramStore,private readonly canvas:DiagramCanvas,close:()=>void,private readonly report:(t:string)=>void){
  const first=['儀器','接頭與線材','放大器'];let open:string[]=first;try{const v=JSON.parse(localStorage.getItem(OPEN)??'null') as unknown;if(Array.isArray(v))open=v.length&&!v.some(g=>g==='我的元件'||GROUPS.includes(g as SymbolGroup))?first:v.map(String)}catch{/* preference only */}this.open=new Set(open);
  try{const raw=localStorage.getItem(OWN);if(raw)this.own=parseAssemblyLibrary(raw).assemblies}catch{/* A damaged list must not stop the page. */}
  this.names.textContent='名稱';this.names.title='放元件時把名稱寫在下面';const names=()=>this.names.setAttribute('aria-pressed',String(canvas.names));names();this.names.onclick=()=>{canvas.setNames(!canvas.names);names()};
  const find=entry('搜尋元件','',()=>{});find.classList.add('b-find');find.placeholder='搜尋元件';find.type='search';find.oninput=()=>{this.query=find.value.trim();this.render()};
  this.root.append(el('div','b-panel-head',el('h2','','元件庫'),iconAct('close','收合元件庫',close)),el('div','bd-seek',find,this.names),this.list);this.render();
 }
 private part(kind:SymbolKind){return this.pulled(partButton(kind,()=>this.canvas.add(kind)),m=>this.canvas.bring(kind,m))}
 /** Pressed it is the tool that draws one; dragged it lies on the page, or in the ports it is let go on. */
 private cable(kind:CableKind){return this.pulled(this.mark(cableButton(kind,()=>this.canvas.lay(kind,true))),m=>this.canvas.bringCable(kind,m,()=>cableButton(kind,()=>{},false)))}
 private mark(b:HTMLButtonElement){b.setAttribute('aria-pressed',String(this.canvas.cable===b.dataset.cable));return b}
 /** Shows which cable is in hand. */
 showTool(){this.list.querySelectorAll<HTMLButtonElement>('[data-cable]').forEach(b=>this.mark(b))}
 private pulled(b:HTMLButtonElement,bring:(m:PointerEvent)=>void){
  b.onpointerdown=e=>{if(e.button||e.pointerType==='touch')return;const x=e.clientX,y=e.clientY,move=(m:PointerEvent)=>{if(Math.hypot(m.clientX-x,m.clientY-y)<5)return;off();b.addEventListener('click',c=>{c.stopImmediatePropagation();c.preventDefault()},{capture:true,once:true});bring(m)},off=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',off)};addEventListener('pointermove',move);addEventListener('pointerup',off)};
  b.ondragstart=e=>e.preventDefault();return b;
 }
 private toggle(g:string){if(this.open.has(g))this.open.delete(g);else this.open.add(g);try{localStorage.setItem(OPEN,JSON.stringify([...this.open]))}catch{/* preference only */}this.render()}
 private section(name:string,items:()=>HTMLElement[],count:number){
  const on=this.open.has(name),head=act('',()=>{this.toggle(name);this.list.querySelector<HTMLElement>(`[data-group="${name}"]`)?.focus()},'bd-group');head.dataset.group=name;head.setAttribute('aria-expanded',String(on));head.append(glyph('M9 6l6 6-6 6'),el('span','',name),el('small','',String(count)));
  return el('section','',head,on&&el('div','bd-parts',...items()));
 }
 render(){
  const top=this.list.scrollTop;
  if(this.query){const q=this.query.toLowerCase(),cables=CABLES.filter(k=>(CABLE_NAMES[k]+' '+CABLE_WORDS[k]).toLowerCase().includes(q)),found=findSymbols(q);refill(this.list,found.length+cables.length?el('div','bd-parts',...cables.map(k=>this.cable(k)),...found.map(k=>this.part(k))):el('p','b-note','找不到這個元件'));return}
  const of=(g:SymbolGroup)=>offered.filter(k=>spec(k).group===g),cables=(g:SymbolGroup)=>g==='接頭與線材'?CABLES:[];
  refill(this.list,...GROUPS.map(g=>this.section(g,()=>[...cables(g).map(k=>this.cable(k)),...of(g).map(k=>this.part(k))],of(g).length+cables(g).length)),this.section('我的元件',()=>[...this.own.map(a=>this.mine(a)),this.share()],this.own.length));this.list.scrollTop=top;
 }
 private mine(a:Assembly){
  const b=el('button','bd-part');b.type='button';b.title=a.name;b.setAttribute('aria-label',a.name);const face=el('span','bd-icon'),box=drawingBox(a.drawing,6);if(box)face.innerHTML=exportSvg(a.drawing,box);b.append(face,el('span','',a.name));
  b.onclick=()=>{const m=this.canvas.snapped(this.canvas.middle);try{const r=insertAssembly(this.store.drawing,a,this.store.id,m.x,m.y);this.store.commit(r.drawing,r.ids)}catch(e){this.report(problem(e))}};
  b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();openContextMenu([{label:'從我的元件移除',run:()=>{if(this.keep(this.own.filter(o=>o!==a)))this.render()}}],e.clientX,e.clientY,a.name)};return b;
 }
 /** Own parts travel to another computer or a colleague as one file. */
 private share(){
  const load=()=>{const i=el('input');i.type='file';i.accept='.rfparts,.json';i.onchange=async()=>{const f=i.files?.[0];if(!f)return;
   try{if(f.size>4_000_000)throw Error('檔案太大');const known=new Set(this.own.map(a=>JSON.stringify(a.drawing))),fresh=parseAssemblyLibrary(await f.text()).assemblies.filter(a=>!known.has(JSON.stringify(a.drawing))),names=new Set(this.own.map(a=>a.name)),added=fresh.map(a=>{let name=a.name,n=2;while(names.has(name))name=`${a.name.slice(0,56)} ${n++}`;names.add(name);return {...a,name}});
    if(!added.length)this.report('裡面的元件這裡都有了');else if(this.keep([...this.own,...added])){this.render();this.report(`已加入 ${added.length} 個元件`)}}
   catch(e){this.report('不能讀取這個元件檔：'+(/[\u4e00-\u9fff]/.test((e as Error).message)?(e as Error).message:'格式不對或檔案損壞'))}};i.click()};
  return el('div','bd-share',!this.own.length&&el('p','b-note','選取畫好的元件，按右鍵「加到我的元件」。'),el('div','b-actions',act('從檔案加入',load),this.own.length>0&&act('存成檔案',()=>download(new Blob([serializeAssemblyLibrary(this.own)],{type:'application/json'}),'我的元件.rfparts'))));
 }
 private keep(next:Assembly[]):boolean{try{localStorage.setItem(OWN,serializeAssemblyLibrary(next));this.own=next;return true}catch{this.report('不能儲存我的元件：瀏覽器空間不足或數量超過 64 個');return false}}
 /** Keep the chosen parts and the wires between them for later drawings. */
 save(){
  const s=this.store.shape,base=(s?.label.replace(/\s+/g,' ').trim()||'我的元件').slice(0,60);let name=base,n=2;while(this.own.some(a=>a.name===name))name=`${base} ${n++}`;
  try{const a=captureAssembly(this.store.drawing,this.store.ids,name);if(this.keep([...this.own,a])){this.open.add('我的元件');this.render();this.report(`已加到「我的元件」：${name}`)}}catch(e){this.report(problem(e))}
 }
}
