import type {RecentProject} from '../../../packages/platform/recent-projects';
import {act,el,glyph,iconAct,press} from './dom';
import type {BenchHost} from './host';
import {when} from './recent';

type Door='cal'|'chart'|'data'|'analysis'|'diagram';
/** One family: every icon fills the same 72-unit square, with fine ink outlines, a pale blue body and one strong blue accent. */
const ICONS:readonly (readonly [Door,string,string])[]=[
 ['cal','校正板','<path d="M19 40h-8v16h8M77 40h8v16h-8"/><rect class="tint" x="19" y="23" width="58" height="50" rx="8"/><path class="soft" d="M20 39h56M20 57h56"/><path class="hue" d="M20 48h20M56 48h20"/><rect class="solid" x="39" y="41" width="18" height="14" rx="3"/><g class="hole"><circle cx="28" cy="31" r="2.300"/><circle cx="68" cy="31" r="2.300"/><circle cx="28" cy="65" r="2.300"/><circle cx="68" cy="65" r="2.300"/></g>'],
 ['chart','圖表','<path class="tint none" d="M14 47C20 30 28 27 34 34 41 42 42 62 47 62S54 40 61 31C67 24 76 23 84 27V82H22a8 8 0 0 1-8-8Z"/><path class="soft" d="M14 36h70M14 59h70"/><path d="M14 14v60a8 8 0 0 0 8 8h62"/><path class="hue" d="M14 47C20 30 28 27 34 34 41 42 42 62 47 62S54 40 61 31C67 24 76 23 84 27"/><circle class="solid ring" cx="47" cy="62" r="4.500"/>'],
 ['data','資料表','<rect class="paper" x="13" y="16" width="70" height="64" rx="9"/><path class="tint none" d="M13.750 34V25a8.250 8.250 0 0 1 8.250-8.250h52a8.250 8.250 0 0 1 8.250 8.250v9Z"/><path class="soft" d="M14 49.300h68M14 64.600h68M36.300 34v45M59.600 34v45"/><path d="M13 34h70"/><rect class="solid" x="39.500" y="52.500" width="17" height="9" rx="2"/><path class="hue" d="M22 25h11M43 25h10M66 25h9"/>'],
 ['analysis','分析','<circle class="tint" cx="48" cy="48" r="36"/><path class="soft" d="M12 48h72M84 48a18 18 0 1 0-36 0 18 18 0 1 0 36 0M84 48a26 26 0 1 0-52 0 26 26 0 1 0 52 0M84 48A36 36 0 0 1 48 12M84 48A36 36 0 0 0 48 84"/><circle cx="48" cy="48" r="36"/><path class="hue" d="M31 70C17 55 20 33 38 27c13-4 24 5 22 16"/><circle class="solid ring" cx="60" cy="43" r="4.500"/>'],
 ['diagram','方塊圖','<path d="M40 30h13M26 44v16a8 8 0 0 0 8 8h19"/><rect class="tint" x="12" y="16" width="28" height="28" rx="7"/><path class="hue" d="M19 30c2.300-6 4.700-6 7 0s4.700 6 7 0"/><path class="solid tri" d="M55 17v26l27-13z"/><circle class="paper" cx="68" cy="68" r="15"/><path d="M62.700 62.700l10.600 10.600M73.300 62.700 62.700 73.300"/>'],
];
/** Waves going out from the upper right, as in the logo. */
const WAVES=`<svg class="b-waves" viewBox="0 0 1440 560" preserveAspectRatio="xMaxYMin slice" aria-hidden="true"><defs><radialGradient id="desk-glow" gradientUnits="userSpaceOnUse" cx="1330" cy="-40" r="1250"><stop offset="0" stop-color="#6fb0ff" stop-opacity=".62"/><stop offset=".45" stop-color="#4a8fee" stop-opacity=".32"/><stop offset="1" stop-color="#4a8fee" stop-opacity="0"/></radialGradient></defs>${Array.from({length:17},(_,i)=>`<circle cx="1330" cy="-40" r="${150+i*(46+i*1.6)}"/>`).join('')}</svg>`;
/** Desk: an icon and a name for each part of the workbench, and the projects used lately. */
export class DeskPage {
 readonly root=el('section','b-page b-desk');private readonly low=el('div','b-desk-low');private stored=false;private recent:RecentProject[]=[];private readonly pictures=new Map<string,string>();
 constructor(private readonly host:BenchHost,private readonly go:(page:Door)=>void){
  const hero=el('div','b-hero');hero.innerHTML=WAVES;
  hero.append(el('div','b-doors',...ICONS.map(([page,name,body])=>{const b=act('',()=>go(page),'b-door',name),art=el('span');art.innerHTML=`<svg viewBox="0 0 96 96" aria-hidden="true">${body}</svg>`;b.append(art.firstElementChild!,el('span','',name));return b})));
  this.root.append(hero,this.low);
  host.hasStored().then(v=>{this.stored=v;this.update()},()=>{});void this.refresh();
 }
 /** Read the list again; called when the desk is shown and when a project was stored. */
 async refresh(){try{this.recent=await this.host.recent.list();this.update()}catch{/* the list is a convenience */}}
 update(){
  const empty=!this.host.sources().length&&!this.host.plots().length,links=el('div','b-desk-start',act('匯入量測檔',()=>press('file'),'b-primary'),act('開啟專案',()=>press('openFile')),...(this.stored&&!this.recent.length?[act('繼續上次的工作',()=>press('restoreWorkspace'))]:[]),...(this.recent.length?[]:[act('示範資料',()=>press('demo'))]));
  if(!this.recent.length){this.low.className='b-desk-low bare';this.low.replaceChildren(...(empty?[links]:[]));return}
  this.low.className='b-desk-low';this.low.replaceChildren(el('div','b-desk-head',el('h2','','最近的專案'),links),el('div','b-recents',...this.recent.map(r=>this.card(r))));
 }
 private card(r:RecentProject){
  const open=act('',()=>{if(r.id===this.host.recent.current())this.go('chart');else void this.host.recent.open(r).then(ok=>{if(ok)this.go('chart')})},'b-recent','打開 '+r.name),face=el('span','b-recent-face');
  // An image, not markup: a stored picture can never run anything.
  if(r.picture){const img=el('img');img.alt='';let url=this.pictures.get(r.picture);if(!url)this.pictures.set(r.picture,url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(r.picture));img.src=url;face.append(img)}else face.append(glyph('file'));
  open.append(face,el('span','b-recent-name',r.name),el('span','b-recent-when',r.id===this.host.recent.current()?'使用中':when(r.at)));
  return el('div','b-recent-box',open,iconAct('close','從清單移除 '+r.name,()=>void this.host.recent.forget(r.id).then(()=>this.refresh())));
 }
}
