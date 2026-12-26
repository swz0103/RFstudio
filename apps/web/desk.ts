import type {RecentProject} from '../../packages/platform/recent-projects';
import {act,el,glyph,iconAct,press,refill} from './dom';
import type {BenchHost} from './host';
import {when} from './recent';

type Door='cal'|'chart'|'data'|'analysis'|'diagram';
/** One family: a navy glyph with one line weight and one solid part, on a white tile. */
const ICONS:readonly (readonly [Door,string,string])[]=[
 ['cal','校正板','<path d="M20 40h-7v16h7M76 40h7v16h-7"/><rect x="20" y="26" width="56" height="44" rx="7"/><path d="M20 48h17M59 48h17"/><rect class="solid" x="37" y="39" width="22" height="18" rx="4"/>'],
 ['chart','圖表','<path d="M18 18v53a7 7 0 0 0 7 7h53"/><path class="bold" d="M29 38c6-12 12-12 16 5 2 9 3 18 6 18s4-9 6-18c4-17 11-21 21-18"/>'],
 ['data','資料表','<rect x="17" y="20" width="62" height="56" rx="8"/><path class="solid" d="M17 28a8 8 0 0 1 8-8h46a8 8 0 0 1 8 8v9H17Z"/><path d="M17 56.500h62M38 37v39M58 37v39"/>'],
 ['analysis','分析','<circle cx="48" cy="48" r="32"/><path d="M16 48h64M80 48a16 16 0 1 0-32 0 16 16 0 1 0 32 0M80 48A32 32 0 0 1 48 16M80 48A32 32 0 0 0 48 80"/>'],
 ['diagram','方塊圖','<rect x="11" y="36" width="24" height="24" rx="5"/><path class="solid" d="M45 30v36l29-18z"/><path d="M35 48h10M74 48h11"/>'],
];
/** Desk: an icon and a name for each part of the workbench, and the projects used lately. */
export class DeskPage {
 readonly root=el('section','b-page b-desk');private readonly low=el('div','b-desk-low');private stored=false;private recent:RecentProject[]=[];private readonly pictures=new Map<string,string>();
 constructor(private readonly host:BenchHost,private readonly go:(page:Door)=>void,/** Back to the open project. */private readonly back:()=>void){
  const hero=el('div','b-hero',el('div','b-doors',...ICONS.map(([page,name,body])=>{const b=act('',()=>this.go(page),'b-door',name),art=el('span','b-door-tile');art.innerHTML=`<svg viewBox="0 0 96 96" aria-hidden="true">${body}</svg>`;b.append(art,el('span','',name));return b})));
  this.root.append(hero,this.low);
  host.hasStored().then(v=>{this.stored=v;this.update()},()=>{});void this.refresh();
 }
 /** Read the list again; called when the desk is shown and when a project was stored. */
 async refresh(){try{this.recent=await this.host.recent.list();this.update()}catch{/* the list is a convenience */}}
 update(){
  const empty=!this.host.sources().length&&!this.host.plots().length,links=el('div','b-desk-start',act('匯入量測檔',()=>press('file'),'b-primary'),act('開啟專案',()=>void this.host.project.open()),...(this.stored&&!this.recent.length?[act('繼續上次的工作',()=>void this.host.project.restore())]:[]),...(this.recent.length?[]:[act('示範資料',()=>void this.host.project.demo())]));
  if(!this.recent.length){this.low.className='b-desk-low bare';refill(this.low,...(empty?[links]:[]));return}
  this.low.className='b-desk-low';refill(this.low,el('div','b-desk-head',el('h2','','最近的專案'),links),el('div','b-recents',...this.recent.map(r=>this.card(r))));
 }
 private card(r:RecentProject){
  const open=act('',()=>{if(r.id===this.host.recent.current())this.back();else void this.host.recent.open(r)},'b-recent','打開 '+r.name),face=el('span','b-recent-face');
  // An image, not markup: a stored picture can never run anything.
  if(r.picture){const img=el('img');img.alt='';let url=this.pictures.get(r.picture);if(!url)this.pictures.set(r.picture,url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(r.picture));img.src=url;face.append(img)}else face.append(glyph('file'));
  open.append(face,el('span','b-recent-name',r.name),el('span','b-recent-when',r.id===this.host.recent.current()?'使用中':when(r.at)));
  return el('div','b-recent-box',open,iconAct('close','從清單移除 '+r.name,()=>void this.host.recent.forget(r.id).then(()=>this.refresh())));
 }
}
