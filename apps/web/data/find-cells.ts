import {act,el,entry,iconAct} from '../dom';
export interface Spot{readonly r:number;readonly c:number}
export interface FindOwner{
 /** Every cell of the table as it is read, or of the part that was chosen before. */cells(inside:boolean):Iterable<readonly [Spot,readonly string[]]>;
 show(at:Spot):void;/** Cells to be marked. */mark(all:readonly Spot[]):void;replace(at:readonly Spot[],change:(text:string)=>string):number;/** More than one cell is chosen. */chosen():boolean;leave():void;report(text:string):void}
/** Find and replace in a table: the found cell is chosen, all of them are coloured. */
export class FindCells{
 readonly root=el('div','b-find');private readonly query=entry('尋找','',()=>{});private readonly by=entry('取代成','',()=>{});private readonly count=el('span','b-note');private readonly whole:HTMLButtonElement;private readonly part:HTMLButtonElement;private hits:Spot[]=[];private at=-1;
 constructor(private readonly owner:FindOwner){
  const flag=(text:string)=>{const b=act(text,()=>{b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));this.again()},'b-flag');b.setAttribute('aria-pressed','false');return b};this.whole=flag('整格相同');this.part=flag('只找選取的');
  this.root.hidden=true;this.root.setAttribute('role','search');this.query.placeholder='尋找';this.by.placeholder='取代成';this.query.oninput=()=>this.again();
  this.query.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();this.go(e.shiftKey?-1:1)}};this.by.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();this.one()}};this.query.onblur=this.by.onblur=null;
  this.root.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();this.close()}e.stopPropagation()};
  this.root.append(this.query,this.count,iconAct('M6 15l6-6 6 6','上一個',()=>this.go(-1)),iconAct('M6 9l6 6 6-6','下一個',()=>this.go(1)),this.by,act('取代',()=>this.one()),act('全部取代',()=>this.all()),this.whole,this.part,iconAct('close','關閉尋找',()=>this.close()));
 }
 open(replace:boolean){if(this.root.hidden)this.part.setAttribute('aria-pressed',String(this.owner.chosen()));this.root.hidden=false;const f=replace&&this.query.value?this.by:this.query;f.focus();f.select();if(this.query.value)this.update()}
 private close(){this.root.hidden=true;this.hits=[];this.owner.mark([]);this.owner.leave()}
 private on(b:HTMLButtonElement){return b.getAttribute('aria-pressed')==='true'}
 private fits(text:string){const q=this.query.value.trim().replace(/−/g,'-').toLowerCase(),t=text.replace(/−/g,'-').toLowerCase();return !!q&&(this.on(this.whole)?t===q:t.includes(q))}
 /** The numbers changed, or what is looked for. */
 update(){
  if(this.root.hidden)return;this.hits=[];if(this.query.value.trim())for(const [at,texts] of this.owner.cells(this.on(this.part)))if(texts.some(t=>this.fits(t)))this.hits.push(at);
  this.at=Math.min(this.at,this.hits.length-1);this.owner.mark(this.hits);this.say();
 }
 private say(){this.count.textContent=!this.query.value.trim()?'':this.hits.length?`${Math.max(0,this.at)+1} / ${this.hits.length}`:'找不到'}
 private again(){this.at=-1;this.update();if(this.hits.length&&!this.on(this.part))this.go(1)}
 private go(by:number){const n=this.hits.length;if(!n){this.say();return}this.at=this.at<0?by>0?0:n-1:(this.at+by+n)%n;this.owner.show(this.hits[this.at]);this.say()}
 /** The new text of a cell. */
 private readonly changed=(text:string)=>{const q=this.query.value.trim().replace(/−/g,'-');return this.on(this.whole)?this.by.value:text.replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),()=>this.by.value)};
 private one(){if(!this.hits.length)return;if(this.at<0){this.go(1);return}const k=this.at;if(!this.owner.replace([this.hits[k]],this.changed))return;this.update();if(this.hits.length){this.at=k-1;this.go(1)}}
 private all(){if(!this.hits.length)return;const n=this.owner.replace(this.hits,this.changed);if(n)this.owner.report(`已取代 ${n} 格`);this.at=-1;this.update()}
}
