import type {RecentProject} from '../../../packages/platform/recent-projects';
import {act,el,iconAct,press,refill} from '../dom';
import type {BenchHost} from '../host';
import {pageOf} from '../landing';
import {openContextMenu} from '../menu';
import {when} from '../recent';
import type {AnalysisPart} from '../analysis';
import {icon} from './icons';
import {startPicture} from './start-pictures';
/** Where work can begin. */
export type Start='diagram'|'xy'|'smith'|'table'|'cal'|'demo';
const STARTS:readonly (readonly [Start,string,string])[]=[['diagram','方塊圖','receiver'],['xy','直角座標','xy'],['smith','史密斯圖','smith'],['table','空白表格','table'],['cal','校正','cal'],['demo','示範資料','demo']];
/** What a project was last worked on, as a picture and a name. */
const KINDS={cal:['cal','校正'],chart:['chart','曲線圖'],analysis:['analysis','計算'],diagram:['diagram','方塊圖']} as const;
/** First page: what can be started, the tools by what they are for, and the projects used lately. It does not ask for files. */
export class HomePage{
 readonly root=el('section','b-page w-home');private readonly list=el('div','w-lst');private stored=false;private recent:RecentProject[]=[];private shape='';
 constructor(private readonly host:BenchHost,/** Back to the open project. */private readonly back:()=>void,start:(what:Start)=>void,about:()=>void,/** The calculations, when the program has them. */private readonly calculations?:{readonly groups:AnalysisPart['groups'];open(name:string):void}){
  const p=host.project,item=(i:string,text:string,run:()=>void)=>{const b=act('',run,'w-do');b.append(icon(i),el('span','',text));return b},tile=([what,text,pic]:typeof STARTS[number])=>{const b=act('',()=>start(what),'w-start');b.append(el('span','',startPicture(pic)),text);return b};
  const side=el('aside','',item('open','開啟專案',()=>void p.open()),item('imp','匯入檔案',()=>press('file')),el('hr'),item('save','儲存',()=>void p.write()),item('copy','另存新檔',()=>void p.write(true)),el('hr'),item('key','關於',about));
  const c=this.calculations,tools=c&&el('section','',el('h2','','計算工具'),el('div','w-tools',...c.groups.map(([name,list])=>el('div','',el('h3','',name),...list.map(t=>act(t,()=>c.open(t),'w-tool'))))));
  this.list.setAttribute('role','list');this.list.setAttribute('aria-label','最近的專案');this.list.onkeydown=e=>this.key(e);
  this.root.append(side,el('div','w-mid',el('h2','','開始新的'),el('div','w-starts',...STARTS.map(tile)),el('div',tools?'w-two':'',...(tools?[tools]:[]),el('section','',el('h2','','最近的專案'),this.list))));
  host.hasStored().then(v=>{this.stored=v;this.shape='';this.update()},()=>{});void this.refresh();
 }
 /** Read the list again; called when the page is shown and when a project was stored. */
 async refresh(){try{this.recent=await this.host.recent.list();this.update()}catch{/* the list is a convenience */}}
 update(){
  const now=this.host.recent.current(),shape=JSON.stringify([now,this.stored,this.recent.map(r=>[r.id,r.at,r.name,pageOf(r.id)])]);if(shape===this.shape)return;this.shape=shape;
  const held=document.activeElement instanceof HTMLElement&&this.list.contains(document.activeElement)?document.activeElement.closest<HTMLElement>('.w-item')?.dataset.id:undefined;
  if(this.recent.length)refill(this.list,...this.recent.map(r=>this.row(r)));
  else refill(this.list,el('p','b-note','還沒有專案'),...(this.stored?[act('繼續上次的工作',()=>void this.host.project.restore(),'b-link b-accent')]:[]));
  if(held)this.list.querySelector<HTMLElement>(`[data-id="${CSS.escape(held)}"] .w-open`)?.focus();
 }
 private open(r:RecentProject){if(r.id===this.host.recent.current())this.back();else void this.host.recent.open(r)}
 private forget(r:RecentProject){void this.host.recent.forget(r.id).then(()=>this.refresh())}
 private row(r:RecentProject){
  const at=pageOf(r.id)??'chart',kind=KINDS[at==='analysis'&&!this.calculations?'chart':at],open=act('',()=>this.open(r),'w-open'),n=el('div','w-item',open,iconAct('close','從清單移除 '+r.name,()=>this.forget(r)));n.dataset.id=r.id;n.setAttribute('role','listitem');
  open.append(icon(kind[0]),el('span','',el('b','',r.name),el('small','',kind[1])),el('time','',r.id===this.host.recent.current()?'使用中':when(r.at)));open.title=r.name;
  n.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();openContextMenu([{label:'開啟',shortcut:'Enter',run:()=>this.open(r)},'-',{label:'從清單移除',shortcut:'Del',run:()=>this.forget(r)}],e.clientX,e.clientY,r.name)};return n;
 }
 private key(e:KeyboardEvent){
  const rows=Array.from(this.list.querySelectorAll<HTMLElement>('.w-open')),i=rows.indexOf(e.target as HTMLElement),r=this.recent[i];if(!r)return;
  if(e.key==='Delete'){e.preventDefault();this.forget(r)}
  else{const to=e.key==='ArrowDown'?i+1:e.key==='ArrowUp'?i-1:e.key==='Home'?0:e.key==='End'?rows.length-1:-1,n=rows[to];if(!n||to===i)return;e.preventDefault();n.focus()}
 }
}
