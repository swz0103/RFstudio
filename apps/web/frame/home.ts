import type {RecentProject} from '../../../packages/platform/recent-projects';
import {act,el,press,refill} from '../dom';
import {dropPlace} from '../drop-place';
import type {BenchHost} from '../host';
import {openContextMenu} from '../menu';
import {thumbnail,when} from '../recent';
import {icon} from './icons';
/** File page: what can be done with projects, those used lately, and a look at the one chosen. One press looks, two open. */
export class HomePage{
 readonly root=el('section','b-page w-home');private readonly side=el('aside','');private readonly list=el('div','w-lst');private readonly head=el('h2','','最近');private readonly look=el('div','w-pre');private stored=false;private recent:RecentProject[]=[];private chosen='';private shape='';private readonly pictures=new Map<string,string>();
 constructor(private readonly host:BenchHost,/** Back to the open project. */private readonly back:()=>void,blank:()=>void,draw:()=>void,about:()=>void){
  const p=host.project,item=(i:string,text:string,run:()=>void)=>{const b=act('',run,'w-do');b.append(icon(i),el('span','',text));return b};
  this.side.append(item('open','開啟專案',()=>void p.open()),item('imp','匯入量測檔',()=>press('file')),item('data','新增空白表格',blank),item('diagram','畫方塊圖',draw),item('demo','示範資料',()=>void p.demo()),el('hr'),item('save','儲存',()=>void p.write()),item('copy','另存新檔',()=>void p.write(true)),el('hr'),item('key','關於',about));
  this.list.setAttribute('role','listbox');this.list.setAttribute('aria-label','最近的專案');this.list.onkeydown=e=>this.key(e);
  this.root.append(this.side,el('div','w-mid',this.head,this.list),this.look);
  host.hasStored().then(v=>{this.stored=v;this.shape='';this.update()},()=>{});void this.refresh();
 }
 /** Read the list again; called when the page is shown and when a project was stored. */
 async refresh(){try{this.recent=await this.host.recent.list();this.update()}catch{/* the list is a convenience */}}
 update(){
  const now=this.host.recent.current(),shape=JSON.stringify([now,this.stored,this.recent.map(r=>[r.id,r.at,r.name,r.picture?.length])]);if(shape===this.shape)return;this.shape=shape;
  if(!this.recent.some(r=>r.id===this.chosen))this.chosen=this.recent[0]?.id??'';
  const some=this.recent.length>0;this.head.hidden=!some;this.list.classList.toggle('none',!some);if(some)this.list.setAttribute('role','listbox');else this.list.removeAttribute('role');
  if(some)refill(this.list,...this.recent.map(r=>this.row(r)));
  else refill(this.list,dropPlace('把量測檔或專案檔拖到這裡','S 參數、CSV、XLSX 都可以',this.stored?act('繼續上次的工作',()=>void this.host.project.restore(),'b-link b-blue'):null,act('看示範',()=>void this.host.project.demo(),'b-link b-blue'),act('選量測檔',()=>press('file'),'b-primary')));
  this.preview();
 }
 private open(r:RecentProject){if(r.id===this.host.recent.current())this.back();else void this.host.recent.open(r)}
 private forget(r:RecentProject){void this.host.recent.forget(r.id).then(()=>this.refresh())}
 private pick(r:RecentProject){this.chosen=r.id;for(const b of Array.from(this.list.children) as HTMLElement[]){const on=b.dataset.id===r.id;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1}this.preview()}
 private picture(r:RecentProject,small=false):Node{
  if(!r.picture)return el('span','w-nop',icon('file'));
  // An image, not markup: a stored picture can never run anything.
  const img=el('img'),svg=small?thumbnail(r.picture):r.picture;img.alt='';let url=this.pictures.get(svg);if(!url)this.pictures.set(svg,url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg));img.src=url;return img;
 }
 private time(r:RecentProject){return r.id===this.host.recent.current()?'使用中':when(r.at)}
 private row(r:RecentProject){
  const on=r.id===this.chosen,b=act('',()=>this.pick(r),'w-item'+(on?' on':''));b.dataset.id=r.id;b.setAttribute('role','option');b.setAttribute('aria-label',r.name);b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;b.title='點一下預覽，連按兩下開啟';
  b.append(el('span','th',this.picture(r,true)),el('b','',r.name),el('time','',this.time(r)));b.ondblclick=()=>this.open(r);
  b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();this.pick(r);openContextMenu([{label:'開啟',shortcut:'Enter',run:()=>this.open(r)},'-',{label:'從清單移除',shortcut:'Del',run:()=>this.forget(r)}],e.clientX,e.clientY,r.name)};return b;
 }
 private key(e:KeyboardEvent){
  const i=this.recent.findIndex(r=>r.id===this.chosen),r=this.recent[i];if(!r)return;
  if(e.key==='Enter'){e.preventDefault();this.open(r)}else if(e.key==='Delete'){e.preventDefault();this.forget(r)}
  else{const to=e.key==='ArrowDown'?i+1:e.key==='ArrowUp'?i-1:e.key==='Home'?0:e.key==='End'?this.recent.length-1:-1,n=this.recent[to];if(!n||to===i)return;e.preventDefault();this.pick(n);(this.list.children[to] as HTMLElement).focus()}
 }
 private preview(){
  const r=this.recent.find(q=>q.id===this.chosen);this.look.hidden=!r;if(!r)return;
  refill(this.look,el('div','pic',this.picture(r)),el('div','a',el('div','',el('b','',r.name),el('time','',this.time(r))),act('開啟',()=>this.open(r),'b-primary')),act('從清單移除',()=>this.forget(r)));
 }
}
