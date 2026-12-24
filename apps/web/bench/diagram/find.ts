import {findText,replaceText,type TextHit} from '../../../../packages/rf-visio/text';
import {shapeBounds} from '../../../../packages/rf-visio/drawing';
import {caption,wireLabelPlace} from '../../../../packages/rf-visio/svg';
import {wirePieces} from '../../../../packages/rf-visio/smart-route';
import {act,el,entry,iconAct} from '../dom';
import type {DiagramCanvas} from './canvas';
import {problem,type DiagramStore} from './store';
/** Find and replace over all pages; the found text is shown and chosen on the drawing. */
export class FindBar{
 readonly root=el('div','bd-find');private readonly query=entry('尋找','',()=>{});private readonly by=entry('取代成','',()=>{});private readonly count=el('span','b-note');private at=-1;
 constructor(private readonly store:DiagramStore,private readonly canvas:DiagramCanvas,private readonly report:(t:string)=>void){
  this.root.hidden=true;this.root.setAttribute('role','search');this.query.placeholder='尋找';this.by.placeholder='取代成';this.query.oninput=()=>{this.at=-1;this.go(1)};
  this.query.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();this.go(e.shiftKey?-1:1)}};this.by.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();this.one()}};
  this.root.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();this.show(false)}e.stopPropagation()};
  this.root.append(this.query,this.count,iconAct('M6 15l6-6 6 6','上一個',()=>this.go(-1)),iconAct('M6 9l6 6 6-6','下一個',()=>this.go(1)),this.by,act('取代',()=>this.one()),act('全部取代',()=>this.all()),iconAct('close','關閉尋找',()=>this.show(false)));
 }
 show(on:boolean){this.root.hidden=!on;if(on){this.query.focus();this.query.select();this.update()}else this.canvas.root.querySelector<SVGElement>('svg')?.focus()}
 private hits():{page:string;hit:TextHit}[]{return this.store.pages.flatMap(p=>findText(p.drawing,this.query.value).map(hit=>({page:p.id,hit})))}
 update(){if(this.root.hidden)return;const n=this.hits().length;this.count.textContent=!this.query.value?'':n?`${Math.max(0,Math.min(this.at,n-1))+1} / ${n}`:'找不到'}
 private go(by:number){
  const all=this.hits();if(!all.length){this.at=-1;this.update();return}this.at=((this.at<0?by>0?-1:0:this.at)+by+all.length)%all.length;const {page,hit}=all[this.at];this.store.open(page);
  if(hit.kind==='shape'){this.store.chosen=new Set([hit.id]);this.store.wire='';const s=this.store.drawing.shapes.find(s=>s.id===hit.id)!,b=shapeBounds(s),c=caption(s).box;this.canvas.paint();this.canvas.reveal({x:Math.min(b.x,c.x),y:Math.min(b.y,c.y),width:Math.max(b.x+b.width,c.x+c.width)-Math.min(b.x,c.x),height:Math.max(b.y+b.height,c.y+c.height)-Math.min(b.y,c.y)})}
  else{this.store.chosen=new Set();this.store.wire=hit.id;const p=wireLabelPlace(wirePieces(this.store.drawing,this.store.connector!));this.canvas.paint();this.canvas.reveal({x:p.x-40,y:p.y-20,width:80,height:40})}
  this.update();
 }
 private one(){
  const all=this.hits(),now=all[Math.max(0,this.at)];if(!now)return;this.store.open(now.page);try{const r=replaceText(this.store.drawing,this.query.value,this.by.value,now.hit);if(!r.count)this.report('這個物件鎖定了；先解除鎖定');else this.store.commit(r.drawing);const next=this.hits();this.at=next.length?Math.min(this.at,next.length-1)-1:-1;this.go(1)}catch(e){this.report(problem(e))}
 }
 private all(){
  let count=0;try{const pages=this.store.pages.map(p=>{const r=replaceText(p.drawing,this.query.value,this.by.value);count+=r.count;return r.count?{...p,drawing:r.drawing}:p});if(count)this.store.replaceAll(pages);this.at=-1;this.report(count?`已取代 ${count} 處`:'沒有可以取代的文字')}catch(e){this.report(problem(e))}this.update();
 }
}
