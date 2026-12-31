import {el,onResize,refill} from '../dom';
import {drag} from '../frame/panes';
import {icon} from '../frame/icons';
import {formulaHelp} from './formula-help';
import type {ColumnFormat} from '../../../packages/model/table-edit';
/** What the grid shows. Rows are the rows on screen, after sorting and filtering. */
export interface GridModel{
 readonly columns:readonly {readonly name:string;readonly letter:string;readonly mark?:string|undefined;readonly locked?:boolean;/** Holds words, which start at the left. */readonly words?:boolean;readonly unit?:string|undefined;readonly note?:string|undefined;readonly width?:number|undefined;readonly format?:ColumnFormat|undefined}[];
 /** What is wrong with a row, beside its number; absent when nothing is wrong anywhere. `only`: just those rows are listed. */readonly status?:{text(r:number):string;tone(r:number):''|'warn'|'bad';readonly only:boolean;toggle():void}|undefined;
 /** The column that stays in sight, when the rest is scrolled sideways. */readonly still?:number|undefined;/** Lines for units and remarks stand under the names. */readonly extra?:boolean|undefined;
 readonly rows:number;/** Its columns can be changed; without this the first change makes a copy that can. */readonly editable:boolean;
 rowName(r:number):string;value(r:number,c:number):number|string|null|undefined;/** What is typed to get the cell, when that is not its value: a formula. */source?(r:number,c:number):string|undefined;state(r:number,c:number):''|'masked'|'edited';
}
export interface Range{readonly top:number;readonly left:number;readonly bottom:number;readonly right:number}
export interface GridEvents{
 selected():void;write(r:number,c:number,text:string):boolean;/** The same for a cell that is not there yet. */beyond(r:number,c:number,text:string):boolean;clear(ranges:readonly Range[]):void;/** Cells were pulled by the edge of what is chosen. */move(from:Range,to:Range,copy:boolean):void;/** The field of the formula line, when a formula is written there. */formula():HTMLInputElement|null;/** A column is pulled by its head; it may be let go over a chart. */lift(e:PointerEvent,column:number):void;/** Why something cannot be done. */say(text:string):void;find(replace:boolean):void;paste(r:number,c:number,text:string):void;
 menu(e:MouseEvent,column:number|null):void;/** Whole columns were chosen; none after a press on a cell. */pick(columns:ReadonlySet<number>):void;
 addColumn():void;addRow():void;/** Empty rows before row `at`. */insertRows(at:number,count:number):void;dropRows(from:number,to:number):void;rowMenu(e:MouseEvent):void;insertColumn(at:number):void;dropColumns(from:number,to:number):void;moveColumn(from:number,to:number):void;rename(c:number,name:string,line:HeadLine):boolean;resize(c:number,width:number|undefined):void;
 /** Copy the first row, or the first column, of the range over the rest. */fill(range:Range,down:boolean):void;/** Carry on what stands in `from` over the rest of `to`; `other` counts up where copying is usual, and the other way round. */series(from:Range,to:Range,other:boolean):void;filter(c:number):void}
/** The three lines of a head that can be typed over. */
export type HeadLine='name'|'unit'|'note';
const LINES={name:'欄名',unit:'單位',note:'註解'} as const;
const ROW=24,NUMBER=46,STATE=84,ADD=38;
/** A number as its column writes it. */
export function written(v:number|string|null|undefined,f?:ColumnFormat):string{if(!f||typeof v!=='number'||!Number.isFinite(v))return show(v);const t=f.style==='fixed'?Math.abs(v)<1e21?v.toFixed(f.digits):String(v):f.style==='sci'?v.toExponential(f.digits).replace('e+','e'):String(Number(v.toPrecision(f.digits)));return t.replace(/-/g,'−')}
export const show=(v:number|string|null|undefined)=>typeof v==='string'?v:v===null||v===undefined||Number.isNaN(v)?'':Number.isFinite(v)?String(Number(v.toPrecision(7))).replace('-','−'):v>0?'∞':'−∞';
const long=(t:string)=>[...t].reduce((n,c)=>n+(c.charCodeAt(0)>255?13:7.3),0);
/** Say what a part is to a screen reader. The cells stand in a table inside a scrolling box, so the browser cannot tell by itself. */
function as<T extends HTMLElement>(role:string,first:T,...more:HTMLElement[]):T{for(const n of [first,...more])n.setAttribute('role',role);return first}
let grids=0;
/** Spreadsheet surface: arrows, ranges, typing, copy and paste, and columns worked on by their heads. Only the visible rows exist in the page. */
export class Grid{
 private readonly name='cell-at-'+ ++grids;readonly root=el('div','b-table');private readonly head=el('tr');private readonly body=el('tbody');private readonly table=el('table');private readonly cols=el('colgroup');private readonly blank=el('div','b-blank');private readonly blankHead=el('div','b-blank-head');private readonly dot=el('i','b-fill-dot');private readonly reach=el('div','b-fill-reach');private readonly stop=new AbortController();
 private model!:GridModel;private from=-1;private at={r:0,c:0};private end={r:0,c:0};private editor:HTMLInputElement|null=null;private dragging=false;private chosen=new Set<number>();
 /** Stretches chosen besides the present one, with Ctrl. */private more:Range[]=[];private readonly sides=(['top','right','bottom','left'] as const).map(k=>el('i','b-sel-side '+k));private pointed:{input:HTMLInputElement;from:number;text:string;at:{r:number;c:number};end:{r:number;c:number}}|null=null;
 private get high(){return this.model.extra?80:38}
 constructor(private readonly events:GridEvents){
  const thead=el('thead','',this.head),{signal}=this.stop;this.table.append(this.cols,thead,this.body);this.dot.title='拖曳往下或往旁邊填滿，連按兩下填到最後一列';this.dot.onpointerdown=e=>this.pullFill(e);this.root.append(this.blank,this.blankHead,this.table,this.dot,...this.sides);for(const s of this.sides)s.onpointerdown=e=>this.pullMove(e);this.root.tabIndex=0;this.root.setAttribute('role','grid');this.root.setAttribute('aria-label','數值');this.root.setAttribute('aria-multiselectable','true');as('presentation',this.table,this.cols);as('rowgroup',thead,this.body);as('row',this.head);for(const q of [this.blank,this.blankHead,this.dot,this.reach,...this.sides])q.setAttribute('aria-hidden','true');
  this.root.onscroll=()=>{this.fill();if(this.model?.still!==undefined)this.corner()};onResize(this.root,()=>{this.from=-1;if(this.model){this.fill();this.cover()}});
  this.root.onkeydown=e=>this.key(e);
  this.root.onpointerdown=e=>{const row=(e.target as Element).closest<HTMLElement>('td.b-rownum[data-row]');if((e.target as Element).closest('.b-plus'))return;if(row&&!e.button){e.preventDefault();if(!this.commit())return;this.root.focus({preventScroll:true});const r=Number(row.dataset.row),c=this.model.columns.length-1;if(!e.shiftKey)this.at={r,c:0};else this.at={r:this.at.r,c:0};this.end={r,c};this.whole(new Set());return}
   if(e.target===this.dot)return;const far=this.spotAt(e);if(far){if(e.button)return;e.preventDefault();if(!this.commit())return;this.root.focus({preventScroll:true});this.goTo(far.r,far.c);return}const p=this.cellAt(e.target);if(!p||e.button===2&&this.inside(p.r,p.c))return;if((e.target as HTMLElement).closest('input'))return;e.preventDefault();if(!e.button&&this.point(p,e.shiftKey)){this.dragging=true;return}if(!this.commit())return;this.root.focus({preventScroll:true});
   const more=!e.button&&(e.ctrlKey||e.metaKey)&&!e.shiftKey,again=more?this.more.findIndex(q=>q.top===p.r&&q.bottom===p.r&&q.left===p.c&&q.right===p.c):-1;if(again>=0){this.more.splice(again,1);this.whole(new Set(),true);return}
   if(more)this.more.push(this.range);if(e.shiftKey)this.end=p;else{this.at=p;this.end=p}this.dragging=e.button===0;this.whole(new Set(),more||e.shiftKey)};
  this.root.onpointermove=e=>{if(!this.dragging)return;const p=this.cellAt(document.elementFromPoint(e.clientX,e.clientY));if(p&&this.pointed){this.point(p,true);return}if(p&&(p.r!==this.end.r||p.c!==this.end.c)){this.end=p;this.paint();this.events.selected()}};
  addEventListener('pointerup',()=>{this.dragging=false},{signal});
  this.dot.ondblclick=e=>{e.stopPropagation();const q=this.range,end=this.model.rows-1;if(q.bottom<end)this.events.series(q,{...q,bottom:end},false)};
  this.root.ondblclick=e=>{if(this.cellAt(e.target)||this.spot)this.edit()};
  this.root.oncontextmenu=e=>{const row=(e.target as Element).closest<HTMLElement>('td.b-rownum[data-row]');if(row&&Number(row.dataset.row)<this.model.rows){e.preventDefault();e.stopPropagation();const r=Number(row.dataset.row),q=this.range;if(!(this.rowsChosen&&r>=q.top&&r<=q.bottom)){this.at={r,c:0};this.end={r,c:this.model.columns.length-1};this.whole(new Set())}this.events.rowMenu(e);return}const p=this.cellAt(e.target);if(!p)return;e.preventDefault();e.stopPropagation();this.events.menu(e,null)};
  // Firefox sends copy and paste to the page, not to the focused table, so both are taken at the top.
  const here=()=>!this.editor&&this.root.contains(document.activeElement);
  const copy=(cut:boolean)=>(e:ClipboardEvent)=>{if(!here())return;e.preventDefault();e.stopPropagation();if(this.spot)return;e.clipboardData?.setData('text/plain',this.text());if(cut)this.events.clear(this.ranges)};
  document.addEventListener('copy',copy(false),{capture:true,signal});document.addEventListener('cut',copy(true),{capture:true,signal});
  document.addEventListener('paste',e=>{if(!here())return;e.preventDefault();e.stopPropagation();const to=this.spot??{r:this.range.top,c:this.range.left};this.events.paste(to.r,to.c,e.clipboardData?.getData('text/plain')??'')},{capture:true,signal});
 }
 dispose(){this.stop.abort()}
 choose(q:Range){this.at={r:q.top,c:q.left};this.end={r:q.bottom,c:q.right};this.fill();this.whole(new Set())}
 get range():Range{const {at:a,end:b}=this;return {top:Math.min(a.r,b.r),bottom:Math.max(a.r,b.r),left:Math.min(a.c,b.c),right:Math.max(a.c,b.c)}}
 /** Everything that is chosen, the present stretch last. */
 get ranges():readonly Range[]{return [...this.more,this.range]}
 get active(){return this.at}
 get extra(){return !!this.model?.extra}
 private hits=new Set<string>();
 /** A cell past the last column or row, where typing makes the columns and rows up to it. */
 private spot:{r:number;c:number}|null=null;private readonly ghost=el('div','b-far');
 get beyond(){return this.spot}
 private leave(){if(!this.spot)return;this.spot=null;this.ghost.remove();this.root.classList.remove('far')}
 /** Where the empty columns start that are only painted. */
 private get edge(){return parseFloat(this.table.style.width)||0}
 private farPlace(r:number,c:number){const n=this.model.columns.length;return c<n?this.place({top:r,bottom:r,left:c,right:c}):{x:this.edge+(c-n)*108,y:this.high+r*ROW,w:108,h:ROW}}
 private spotAt(e:MouseEvent):{r:number;c:number}|null{
  const t=e.target as Element,n=this.model?.columns.length;if(!n||t.closest('td,th,button,input,i'))return null;const box=this.root.getBoundingClientRect(),x=e.clientX-box.left+this.root.scrollLeft,down=e.clientY-box.top-this.high;if(down<0||e.clientX-box.left<NUMBER||e.clientX-box.left>this.root.clientWidth||e.clientY-box.top>this.root.clientHeight)return null;
  const r=Math.floor((down+this.root.scrollTop)/ROW);if(x>=this.edge-ADD)return {r,c:n+Math.max(0,Math.floor((x-this.edge)/108))};let c=0;for(let w=NUMBER+(this.model.status?STATE:0)+this.widthOf(0);c<n-1&&x>=w;)w+=this.widthOf(++c);return {r,c};
 }
 /** Choose a cell that may not be there yet. */
 private goTo(r:number,c:number){
  r=Math.max(0,r);c=Math.max(0,c);if(c<this.model.columns.length&&r<=this.last){this.select(r,c);return}
  this.whole(new Set());this.spot={r,c};this.root.classList.add('far');const p=this.farPlace(r,c),box=this.root;Object.assign(this.ghost.style,{left:p.x+'px',top:p.y+'px',width:p.w+'px',height:p.h+'px'});box.append(this.ghost);this.dot.hidden=true;for(const s of this.sides)s.hidden=true;this.cover();
  if(p.x+p.w>box.scrollLeft+box.clientWidth)box.scrollLeft=p.x+p.w-box.clientWidth;if(p.y+p.h>box.scrollTop+box.clientHeight)box.scrollTop=p.y+p.h-box.clientHeight;this.events.selected();
 }
 /** Tab walks along a row; Enter then goes on in the next row, below the cell where the walk began. */
 private walk:{c:number;at:string}|null=null;
 private here(){const p=this.spot??this.at;return p.r+','+p.c}
 private along(from:{r:number;c:number},step:number,typed:boolean):boolean{
  const c=from.c+step,start=this.walk?.at===from.r+','+from.c?this.walk.c:from.c;if(c<0||c>=this.model.columns.length&&!typed)return false;this.goTo(from.r,c);this.walk={c:Math.min(start,c),at:this.here()};return true;
 }
 private down(from:{r:number;c:number},step:number){const c=step>0&&this.walk?.at===from.r+','+from.c?this.walk.c:from.c;this.walk=null;if(this.spot||c>=this.model.columns.length)this.goTo(from.r+step,c);else this.select(from.r+step,c)}
 /** Cells that were found. */
 mark(all:readonly {r:number;c:number}[]){this.hits=new Set(all.map(p=>p.r+','+p.c));if(this.model)this.paint()}
 /** Whole rows are chosen, and not simply everything. */
 private get rowsChosen(){const q=this.range;return this.model.columns.length>1&&q.left===0&&q.right===this.model.columns.length-1&&!(q.top===0&&q.bottom>=this.model.rows-1)}
 /** One row past the end is offered for typing, as in any spreadsheet. */
 private get last(){return this.model.rows-(this.model.editable?0:1)}
 private inside(r:number,c:number){return this.within(this.range,r,c)||this.more.some(q=>this.within(q,r,c))}
 private within(q:Range,r:number,c:number){return r>=q.top&&r<=q.bottom&&c>=q.left&&c<=q.right}
 private cellAt(t:EventTarget|null){const td=(t as Element|null)?.closest?.('td[data-c]') as HTMLElement|null;return td&&this.root.contains(td)?{r:Number(td.dataset.r),c:Number(td.dataset.c)}:null}
 /** Tab-separated, at full precision, so that another program receives the numbers themselves. */
 text():string{
  const all=this.ranges;if(all.length===1)return this.block(all[0]).join('\n');
  const rows=all.every(q=>q.top===all[0].top&&q.bottom===all[0].bottom),columns=all.every(q=>q.left===all[0].left&&q.right===all[0].right);
  if(!rows&&!columns){this.events.say('分開選的格子要同樣幾列或同樣幾欄才能一起複製；只複製了最後選的一塊');return this.block(this.range).join('\n')}
  if(!rows)return [...all].sort((a,b)=>a.top-b.top).flatMap(q=>this.block(q)).join('\n');
  const parts=[...all].sort((a,b)=>a.left-b.left).map(q=>this.block(q));return parts[0].map((_,i)=>parts.map(p=>p[i]).join('\t')).join('\n');
 }
 private block(q:Range):string[]{const m=this.model,out:string[]=[];for(let r=q.top;r<=Math.min(q.bottom,m.rows-1);r++){const line:string[]=[];for(let c=q.left;c<=q.right;c++){const v=m.value(r,c);line.push(v===null||v===undefined||typeof v==='number'&&!Number.isFinite(v)?'':String(v))}out.push(line.join('\t'))}return out}
 private widthOf(i:number){const c=this.model.columns[i];return c.width??Math.max(108,Math.min(200,Math.round(long(c.name)+36)))}
 private measure(){const m=this.model,all=[NUMBER,...(m.status?[STATE]:[]),...m.columns.map((_,i)=>this.widthOf(i)),ADD];this.cols.replaceChildren(...all.map(w=>{const c=el('col');c.style.width=w+'px';return c}));this.table.style.width=all.reduce((a,b)=>a+b,0)+'px'}
 /** Empty cells up to the edges of the window, as wide and high as the room that is left, so that nothing scrolls because of them. */
 private cover(){
  let w=0;const edges=Array.from(this.cols.children,q=>w+=parseFloat((q as HTMLElement).style.width)).slice(1,40);const box=this.root,s=this.blank.style;s.width=s.height='0';this.blankHead.style.width='0';
  const p=this.spot&&this.farPlace(this.spot.r,this.spot.c);s.width=Math.max(w,box.clientWidth,p?p.x+p.w:0)+'px';this.root.style.setProperty('--head',this.high+'px');s.height=Math.max(this.high+(this.last+1)*ROW,box.clientHeight,p?p.y+p.h:0)+'px';s.setProperty('--from',w+'px');s.setProperty('--lines',`linear-gradient(90deg,#eceef0 0 ${NUMBER-1}px,#cdd2d7 ${NUMBER-1}px ${NUMBER}px,${edges.map(x=>`transparent 0 ${x-1}px,#e1e4e8 0 ${x}px,`).join('')}transparent 0)`);this.blankHead.style.width=s.width;
 }
 update(model:GridModel,chosen:ReadonlySet<number>,keep:boolean){
  this.model=model;this.chosen=new Set(chosen);this.stopEdit();this.leave();const clamp=(p:{r:number;c:number})=>keep?{r:Math.max(0,Math.min(this.last,p.r)),c:Math.max(0,Math.min(model.columns.length-1,p.c))}:{r:0,c:0};this.at=clamp(this.at);this.end=clamp(this.end);
  this.root.setAttribute('aria-rowcount',String(model.rows+1));this.root.setAttribute('aria-colcount',String(model.columns.length+1));this.measure();
  const s=model.status,flag=s?el('th','b-state'):null;if(s&&flag){const b=el('button','b-link',s.only?'狀態　篩選':'狀態');b.type='button';b.title=s.only?'全部列出':'只看有問題的列';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(s.only));b.onclick=()=>s.toggle();flag.append(b)}
  const all=el('th','b-rownum',...(model.extra?[el('span','b-head-line','單位'),el('span','b-head-line','註解')]:[])),pick=el('button','b-link');pick.type='button';pick.title='全選 (Ctrl+A)';pick.setAttribute('aria-label','全選');pick.onclick=()=>{this.all();this.root.focus({preventScroll:true})};all.prepend(pick);
  const add=el('th','b-col-add'),plus=el('button','b-plus',icon('plus'));plus.type='button';plus.setAttribute('aria-label','新增一欄');plus.title='新增一欄';plus.onclick=()=>this.events.addColumn();add.append(plus);
  as('columnheader',all,add,...(flag?[flag]:[]));refill(this.head,all,flag??'',...model.columns.map((c,i)=>this.title(c,i)),add);
  this.from=-1;if(!keep){this.root.scrollTop=0;this.root.scrollLeft=0}this.fill();this.cover();
 }
 /** The head of a column: press to choose it, two presses to rename, pull to move, pull its edge for the width. */
 private title(c:GridModel['columns'][number],i:number):HTMLElement{
  const th=as('columnheader',el('th')),b=el('button','b-link',el('span','b-letter',c.letter+(c.mark?'　'+c.mark:'')),' ',el('span','b-col-name',c.name));th.dataset.h=String(i);if(i===this.model.still)th.classList.add('still');b.type='button';b.title=c.name+'\n連按兩下改名；拖曳換位置，拖到圖上就畫出來';b.setAttribute('aria-pressed',String(this.chosen.has(i)));
  b.onclick=e=>{if(e.detail>1)return;const next=e.ctrlKey||e.metaKey?new Set(this.chosen):new Set<number>();if(e.shiftKey)for(let k=Math.min(this.at.c,i);k<=Math.max(this.at.c,i);k++)next.add(k);else if(next.has(i))next.delete(i);else next.add(i);const bottom=Math.max(0,this.model.rows-1),strip=(c:number):Range=>({top:0,bottom,left:c,right:c}),last=next.has(i)?i:[...next].at(-1)??i;this.root.focus({preventScroll:true});if(e.shiftKey)this.at={r:0,c:this.at.c};else this.at={r:0,c:last};this.end={r:bottom,c:last};this.more=e.shiftKey?[]:[...next].filter(c=>c!==last).map(strip);this.whole(next,true)};
  b.ondblclick=()=>this.rename(i);
  b.onpointerdown=e=>{if(e.button)return;if(this.pointColumn(i)){e.preventDefault();return}this.events.lift(e,i);const x=e.clientX,box=this.root;let to=i,moved=false,out=false;const line=el('i','b-col-drop');drag(e,m=>{const r=box.getBoundingClientRect();out=m.clientX<r.left||m.clientX>r.right||m.clientY<r.top-30||m.clientY>r.bottom;if(out){moved=true;line.remove();return}if(!moved&&Math.abs(m.clientX-x)<6)return;moved=true;const heads=Array.from(this.head.querySelectorAll<HTMLElement>('th[data-h]'));to=heads.filter(h=>{const r=h.getBoundingClientRect();return m.clientX>r.left+r.width/2}).length;const h=heads[Math.min(to,heads.length-1)];line.style.left=(to<heads.length?h.offsetLeft:h.offsetLeft+h.offsetWidth)-1+'px';if(!line.isConnected)this.root.append(line)},()=>{line.remove();if(!moved)return;addEventListener('click',q=>{q.stopPropagation();q.preventDefault()},{capture:true,once:true});setTimeout(()=>dispatchEvent(new Event('click')),0);const at=to>i?to-1:to;if(at!==i&&!out)this.events.moveColumn(i,at)})};
  th.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();this.events.menu(e,i)};
  th.append(b);const more=el('button','b-link b-col-more','⋯');more.type='button';more.setAttribute('aria-label','欄位動作：'+c.name);more.onclick=e=>this.events.menu(e,i);
  const edge=el('i','b-col-edge');edge.title='拖曳調整欄寬，連按兩下自動';edge.onpointerdown=e=>{if(e.button)return;e.stopPropagation();const x=e.clientX,w=this.widthOf(i),k=1+(this.model.status?1:0)+i;let now=w;drag(e,m=>{now=Math.max(40,Math.min(900,w+m.clientX-x));(this.cols.children[k] as HTMLElement).style.width=now+'px';const sum=Array.from(this.cols.children).reduce((a,q)=>a+parseFloat((q as HTMLElement).style.width),0);this.table.style.width=sum+'px';this.cover()},()=>{if(now!==w)this.events.resize(i,now)})};edge.ondblclick=e=>{e.stopPropagation();this.events.resize(i,undefined)};
  if(this.model.extra)for(const k of ['unit','note'] as const){const line=el('span','b-head-line',c[k]??'');line.title=(c[k]?c[k]+'\n':'')+`連按兩下改${LINES[k]}`;line.dataset.line=k;line.ondblclick=()=>this.rename(i,k);th.append(line)}
  th.append(more,edge);return th;
 }
 /** Type a new name in the head itself. */
 rename(i:number,line:HeadLine='name'){
  const th=this.head.querySelector<HTMLElement>(`th[data-h="${i}"]`);if(!th)return;const old=this.model.columns[i][line]??'',t=el('input','b-cell-edit b-head-edit '+line);t.value=old;t.setAttribute('aria-label',LINES[line]);th.append(t);t.focus();t.select();let done=false;
  const end=(ok:boolean)=>{if(done)return;const v=t.value.trim();if(ok&&(v||line!=='name')&&v!==old){done=true;if(!this.events.rename(i,v,line)){done=false;t.classList.add('bad');t.focus();return}}done=true;t.remove();this.root.focus({preventScroll:true})};t.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();end(true)}else if(e.key==='Escape')end(false)};t.onblur=()=>end(true);
 }
 private whole(next:Set<number>,keep=false){this.leave();if(!keep)this.more=[];const same=next.size===this.chosen.size&&[...next].every(c=>this.chosen.has(c));this.chosen=next;for(const th of Array.from(this.head.querySelectorAll<HTMLElement>('th[data-h]')))th.querySelector('button')!.setAttribute('aria-pressed',String(next.has(Number(th.dataset.h))));this.paint();if(!same)this.events.pick(next);this.events.selected()}
 private fill(){
  const m=this.model;if(!m)return;const box=this.root,first=Math.max(0,Math.floor(box.scrollTop/ROW)-10),count=Math.ceil((box.clientHeight||900)/ROW)+20;if(first===this.from)return;this.from=first;
  const total=this.last+1,stop=Math.min(total,first+count),out:HTMLElement[]=[],pad=(h:number)=>{const t=el('tr','b-pad');t.setAttribute('aria-hidden','true');t.style.height=h+'px';return t};out.push(pad(first*ROW));
  for(let r=first;r<stop;r++){const tr=as('row',el('tr')),n=as('rowheader',el('td','b-rownum',r<m.rows?m.rowName(r):''));tr.setAttribute('aria-rowindex',String(r+2));n.dataset.row=String(r);if(r===m.rows){const b=el('button','b-plus',icon('plus'));b.type='button';b.setAttribute('aria-label','新增一列');b.title='新增一列';b.onclick=()=>this.events.addRow();n.classList.add('add');n.append(b)}tr.append(n);if(m.status)tr.append(as('gridcell',el('td',('b-state '+(r<m.rows?m.status.tone(r):'')).trim(),r<m.rows?m.status.text(r):'')));for(let c=0;c<m.columns.length;c++){const td=as('gridcell',el('td',c===m.still?'still':'',r<m.rows?written(m.value(r,c),m.columns[c].format):''));td.dataset.r=String(r);td.dataset.c=String(c);tr.append(td)}out.push(tr)}
  out.push(pad((total-stop)*ROW));refill(this.body,...out);this.paint();
 }
 private cell(r:number,c:number){return this.body.querySelector<HTMLElement>(`td[data-r="${r}"][data-c="${c}"]`)}
 private paint(){
  const m=this.model,q=this.range,here=this.cell(this.at.r,this.at.c);for(const n of Array.from(this.body.querySelectorAll('[id]')))n.removeAttribute('id');if(here){here.id=this.name;this.root.setAttribute('aria-activedescendant',here.id)}else this.root.removeAttribute('aria-activedescendant');const many=q.top!==q.bottom||q.left!==q.right||this.more.length>0;
  for(const td of Array.from(this.body.querySelectorAll<HTMLElement>('td[data-c]'))){const r=Number(td.dataset.r),c=Number(td.dataset.c),s=r<m.rows?m.state(r,c):'',cls=[c===m.still?'still':'',this.chosen.has(c)?'on':'',s,many&&this.inside(r,c)?'in':'',r===this.at.r&&c===this.at.c?'at':'',m.columns[c].locked?'locked':'',m.columns[c].words?'words':'',this.hits.size&&this.hits.has(r+','+c)?'hit':''].filter(Boolean).join(' ');if(td.className!==cls)td.className=cls;const on=String(this.chosen.has(c)||this.inside(r,c));if(td.getAttribute('aria-selected')!==on)td.setAttribute('aria-selected',on)}
  this.corner();
 }
 /** The small square at the end of what is chosen. */
 private corner(){
  const q=this.range;this.frame(q);const td=this.editor||this.more.length||q.top>=this.model.rows?null:this.cell(Math.min(q.bottom,this.model.rows-1),q.right);this.dot.hidden=!td||!this.model.editable;if(!td)return;this.dot.classList.toggle('still',q.right===this.model.still);this.dot.style.left=td.offsetLeft+td.offsetWidth+'px';this.dot.style.top=td.offsetTop+td.offsetHeight+'px';
 }
 /** Where a stretch of cells stands in the scrolled table. */
 private place(q:Range):{x:number;y:number;w:number;h:number}{
  const m=this.model,left=(c:number)=>{let x=NUMBER+(m.status?STATE:0);for(let i=0;i<c;i++)x+=this.widthOf(i);return c===m.still?Math.max(x,this.root.scrollLeft+NUMBER):x},x=left(q.left);return {x,y:this.high+q.top*ROW,w:left(q.right)+this.widthOf(q.right)-x,h:(q.bottom-q.top+1)*ROW};
 }
 private outline(q:Range|null){const n=this.reach;if(!q){n.remove();return}const p=this.place(q);Object.assign(n.style,{left:p.x+'px',top:p.y+'px',width:p.w+'px',height:p.h+'px'});if(!n.isConnected)this.root.append(n)}
 /** The edges of what is chosen, by which it is moved. */
 private frame(q:Range){
  const off=!!this.editor||this.more.length>0||!this.model.editable||q.top>=this.model.rows||this.chosen.size>0;for(const s of this.sides)s.hidden=off;if(off)return;
  const p=this.place({...q,bottom:Math.min(q.bottom,this.model.rows-1)}),put=(k:number,x:number,y:number,w:number,h:number)=>Object.assign(this.sides[k].style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
  put(0,p.x,p.y-2,p.w,5);put(1,p.x+p.w-3,p.y,5,Math.max(0,p.h-6));put(2,p.x,p.y+p.h-3,Math.max(0,p.w-7),5);put(3,p.x-2,p.y,5,p.h);
 }
 /** Follow the pointer over the cells. Held at the edge, the table goes on under it. */
 private track(e:PointerEvent,step:(p:{r:number;c:number},m:PointerEvent)=>void,done:(m:PointerEvent)=>void){
  const box=this.root;let last=e;box.focus({preventScroll:true});
  const follow=()=>{const r=box.getBoundingClientRect(),x=Math.max(r.left+NUMBER+2,Math.min(r.left+box.clientWidth-2,last.clientX)),y=Math.max(r.top+this.high+2,Math.min(r.top+box.clientHeight-2,last.clientY)),p=this.cellAt(document.elementsFromPoint(x,y).find(n=>n.matches('td[data-c]'))??null);if(p)step(p,last)};
  const roll=setInterval(()=>{const r=box.getBoundingClientRect(),dy=last.clientY>r.top+box.clientHeight-14?ROW:last.clientY<r.top+this.high+6?-ROW:0,dx=last.clientX>r.left+box.clientWidth-14?40:last.clientX<r.left+NUMBER+6?-40:0;if(!dx&&!dy||last===e)return;box.scrollTop+=dy;box.scrollLeft+=dx;this.fill();follow()},60);
  drag(e,m=>{last=m;box.classList.add('pulling');follow()},m=>{clearInterval(roll);box.classList.remove('pulling');this.outline(null);done(m)});
 }
 /** Pull the square: the cells it passes carry on the numbers, upright or level, whichever way it went further. */
 private pullFill(e:PointerEvent){
  if(e.button)return;e.stopPropagation();const from=this.range,q={...from,bottom:Math.min(from.bottom,this.model.rows-1)};let to:Range=q,other=e.ctrlKey;
  this.track(e,(p,m)=>{other=m.ctrlKey;const row=Math.min(p.r,this.last),down=Math.max(0,row-q.bottom,q.top-row),side=Math.max(0,p.c-q.right,q.left-p.c);to=!down&&!side?q:down*ROW>=side*108?row>q.bottom?{...q,bottom:row}:{...q,top:row}:p.c>q.right?{...q,right:p.c}:{...q,left:p.c};this.outline(to)},m=>{if(m.type==='pointerup'&&to!==q)this.events.series(q,to,other)});
 }
 /** Pull an edge: what is chosen goes to where it is let go, or a copy of it with Ctrl. */
 private pullMove(e:PointerEvent){
  if(e.button)return;e.stopPropagation();const from=this.range,q={...from,bottom:Math.min(from.bottom,this.model.rows-1)},grab=this.cellAt(document.elementsFromPoint(e.clientX,e.clientY).find(n=>n.matches('td[data-c]'))??null)??this.at,dy=Math.max(q.top,Math.min(q.bottom,grab.r))-q.top,dx=Math.max(q.left,Math.min(q.right,grab.c))-q.left,wide=q.right-q.left,tall=q.bottom-q.top;let to:Range=q;
  this.track(e,p=>{const top=Math.max(0,p.r-dy),left=Math.max(0,Math.min(this.model.columns.length-1-wide,p.c-dx));to={top,left,bottom:top+tall,right:left+wide};this.outline(to)},m=>{if(m.type==='pointerup'&&(to.top!==q.top||to.left!==q.left))this.events.move(q,to,m.ctrlKey||m.metaKey)});
 }
 // ---- a cell pressed while a formula is written puts its name there
 private get writing(){const i=this.editor??this.events.formula();return i&&/^\s*=/.test(i.value)?i:null}
 /** True when the press belongs to the formula. */
 private point(p:{r:number;c:number},extend:boolean):boolean{
  const i=this.writing;if(!i||p.r>=this.model.rows)return false;const old=this.pointed?.input===i&&i.selectionStart===this.pointed.from+this.pointed.text.length&&i.value.startsWith(this.pointed.text,this.pointed.from)?this.pointed:null;
  const from=old?old.from:i.selectionStart??i.value.length,end=old?old.from+old.text.length:i.selectionEnd??from;if(!old&&!/[=(,+\-*/^:]\s*$/.test(i.value.slice(0,from))){this.pointed=null;return false}
  const at=extend&&old?old.at:p,name=(q:{r:number;c:number})=>this.model.columns[q.c].letter+this.model.rowName(q.r),q={top:Math.min(at.r,p.r),bottom:Math.max(at.r,p.r),left:Math.min(at.c,p.c),right:Math.max(at.c,p.c)},one=at.r===p.r&&at.c===p.c;
  this.put(i,from,end,one?name(p):name({r:q.top,c:q.left})+':'+name({r:q.bottom,c:q.right}));this.pointed!.at=at;this.pointed!.end=p;this.outline(q);return true;
 }
 private put(input:HTMLInputElement,from:number,end:number,text:string){
  input.setRangeText(text,from,end,'end');this.pointed={input,from,text,at:{r:0,c:0},end:{r:0,c:0}};input.dispatchEvent(new Event('input'));input.addEventListener('blur',()=>{this.outline(null);this.pointed=null},{once:true});
 }
 /** The head of a column: its letter, or all of its cells inside a function such as SUM. */
 private pointColumn(c:number):boolean{
  const i=this.writing;if(!i)return false;const k=i.selectionStart??0,left=i.value.slice(0,k);if(!/[=(,+\-*/^]\s*$/.test(left))return false;const letter=this.model.columns[c].letter;
  this.put(i,k,i.selectionEnd??k,/(sum|average|mean|count|min|max|stdev|median)\(\s*$/i.test(left)?`${letter}1:${letter}${this.model.rows}`:letter);this.pointed=null;this.outline({top:0,bottom:this.model.rows-1,left:c,right:c});return true;
 }
 select(r:number,c:number,extend=false){
  const p={r:Math.max(0,Math.min(this.last,r)),c:Math.max(0,Math.min(this.model.columns.length-1,c))};if(extend)this.end=p;else{this.at=p;this.end=p}
  const box=this.root,y=p.r*ROW,view=box.clientHeight-this.high-8;if(y<box.scrollTop)box.scrollTop=y;else if(y+ROW>box.scrollTop+view)box.scrollTop=y+ROW-view;
  this.fill();const td=this.cell(p.r,p.c);if(td){const l=td.offsetLeft,w=td.offsetWidth;const near=this.model.still===undefined||p.c===this.model.still?NUMBER:NUMBER+this.widthOf(this.model.still);if(p.c===this.model.still){/* always in sight */}else if(l-near<box.scrollLeft)box.scrollLeft=l-near;else if(l+w>box.scrollLeft+box.clientWidth)box.scrollLeft=l+w-box.clientWidth}
  this.whole(new Set(),extend);
 }
 selectColumn(c:number){this.at={r:0,c};this.end={r:Math.max(0,this.model.rows-1),c};this.whole(new Set([c]))}
 private all(){this.at={r:0,c:0};this.end={r:Math.max(0,this.model.rows-1),c:this.model.columns.length-1};this.whole(new Set())}
 private key(e:KeyboardEvent){
  if(this.editor||(e.target as HTMLElement).closest('button,input'))return;if(this.spot&&this.farKey(e,this.spot))return;const {r,c}=this.end,cmd=e.ctrlKey||e.metaKey,page=Math.max(1,Math.floor(this.root.clientHeight/ROW)-3),q=this.range;
  const go=(y:number,x:number)=>{e.preventDefault();this.select(y,x,e.shiftKey)},done=()=>{e.preventDefault();e.stopPropagation()};
  switch(e.key){
   case 'ArrowUp':return go(cmd?0:r-1,c);case 'ArrowDown':return go(cmd?this.model.rows-1:r+1,c);case 'ArrowLeft':return go(r,cmd?0:c-1);case 'ArrowRight':return go(r,cmd?this.model.columns.length-1:c+1);
   case 'PageUp':return go(r-page,c);case 'PageDown':return go(r+page,c);case 'Home':this.root.scrollLeft=0;return go(cmd?0:r,0);case 'End':return go(cmd?this.model.rows-1:r,this.model.columns.length-1);
   case 'Tab':if(this.along(this.at,e.shiftKey?-1:1,false))e.preventDefault();return;
   case 'Enter':e.preventDefault();this.down(this.at,e.shiftKey?-1:1);return;case 'F2':e.preventDefault();this.edit();return;
   case 'Delete':case 'Backspace':e.preventDefault();this.events.clear(this.ranges);return;
   case ' ':if(cmd&&e.shiftKey){done();this.all()}else if(cmd){done();const set=new Set<number>();for(let k=q.left;k<=q.right;k++)set.add(k);this.at={r:0,c:q.left};this.end={r:Math.max(0,this.model.rows-1),c:q.right};this.whole(set)}else if(e.shiftKey){done();this.at={r:q.top,c:0};this.end={r:q.bottom,c:this.model.columns.length-1};this.whole(new Set())}return;
  }
  if(cmd&&!e.altKey){const k=e.key.toLowerCase();
   if(k==='a'){done();this.all()}else if(k==='d'){done();this.events.fill(q,true)}else if(k==='r'){done();this.events.fill(q,false)}
   else if(k==='-'){done();if(this.rowsChosen)this.events.dropRows(q.top,q.bottom);else this.events.dropColumns(q.left,q.right)}else if((k==='+'||k==='=')&&e.shiftKey||e.code==='NumpadAdd'){done();if(this.rowsChosen)this.events.insertRows(q.top,q.bottom-q.top+1);else this.events.insertColumn(q.left)}else if((k==='f'||k==='h')&&!e.shiftKey){done();this.events.find(k==='h')}else if(k==='l'&&e.shiftKey){done();this.events.filter(this.at.c)}return}
  if(!cmd&&!e.altKey&&(e.key.length===1&&e.key!==' ')){e.preventDefault();this.edit(e.key)}
  // An input method goes on composing in the field that opens.
  else if(e.key==='Process')this.edit('');
 }
 /** Keys on a cell that is not there yet. False: the same as anywhere else. */
 private farKey(e:KeyboardEvent,{r,c}:{r:number;c:number}):boolean{
  const step=({ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]} as Record<string,[number,number]>)[e.key],plain=!e.ctrlKey&&!e.metaKey&&!e.altKey;
  if(step&&plain){e.preventDefault();this.goTo(r+step[0],c+step[1]);return true}
  if(e.key==='Enter'){e.preventDefault();this.down({r,c},e.shiftKey?-1:1);return true}if(e.key==='Tab'){if(e.shiftKey){e.preventDefault();this.along({r,c},-1,true)}return true}
  if(e.key==='Escape'){e.preventDefault();this.select(this.at.r,this.at.c);return true}if(e.key==='F2'||e.key==='Process'){if(e.key==='F2')e.preventDefault();this.edit('');return true}
  if(plain&&e.key.length===1&&e.key!==' '){e.preventDefault();this.edit(e.key);return true}return e.key==='Delete'||e.key==='Backspace'||plain&&e.key===' '||(e.ctrlKey||e.metaKey)&&/^[dr\-+=l]$/i.test(e.key);
 }
 /** The field stands over its cell and grows with the text, so the table can be scrolled under it. */
 edit(start?:string){
  const far=!!this.spot,{r,c}=this.spot??this.at,wordy=()=>!!this.model.columns[c]?.words;
  if(!far)this.select(r,c);const i=el('input','b-cell-edit');i.value=start??(far?'':this.typed(r,c));i.setAttribute('aria-label','儲存格');i.inputMode=wordy()?'text':'decimal';i.spellcheck=false;
  this.editor=i;this.corner();const grow=()=>{const p=this.farPlace(r,c),words=wordy()||/^\s*=/.test(i.value);i.classList.toggle('words',words);Object.assign(i.style,{left:p.x+'px',top:p.y+'px',width:Math.max(p.w,Math.min(520,long(i.value)+26))+'px'})};i.addEventListener('input',()=>{i.classList.remove('bad');grow()});grow();this.root.append(i);formulaHelp(i);i.focus({preventScroll:true});if(start===undefined)i.select();
  const way:Record<string,[number,number]>={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
  i.onkeydown=e=>{e.stopPropagation();const move=(dr:number,dc:number,arrow=false)=>{e.preventDefault();if(this.commit()){if(dc){if(!this.along({r,c},dc,true))this.select(r,c)}else if(arrow)this.goTo(r+dr,c);else this.down({r,c},dr);this.root.focus({preventScroll:true})}},step=way[e.key];
   // In a formula the arrows walk over the cells it is to read.
   if(step&&this.writing&&!e.ctrlKey&&!e.altKey){const from=this.pointed?.input===i&&i.selectionStart===this.pointed.from+this.pointed.text.length?this.pointed.end:{r,c},to={r:Math.max(0,Math.min(this.model.rows-1,from.r+step[0])),c:Math.max(0,Math.min(this.model.columns.length-1,from.c+step[1]))};if(this.point(to,e.shiftKey)){e.preventDefault();return}}
   if(e.key==='Enter')move(e.shiftKey?-1:1,0);else if(e.key==='Tab')move(0,e.shiftKey?-1:1);else if(e.key==='ArrowDown')move(1,0,true);else if(e.key==='ArrowUp')move(-1,0,true);else if(e.key==='Escape'){e.preventDefault();this.stopEdit();this.redraw();this.root.focus({preventScroll:true})}};
  i.onblur=()=>{if(this.editor===i)this.commit()};
 }
 /** The text that stands for a cell when it is edited. */
 private typed(r:number,c:number){if(r>=this.model.rows)return '';const own=this.model.source?.(r,c);if(own!==undefined)return own;const v=this.model.value(r,c);return v===null||v===undefined?'':String(v)}
 private stopEdit(){const i=this.editor;this.editor=null;this.pointed=null;this.outline(null);i?.remove()}
 private redraw(){this.from=-1;this.fill()}
 /** False keeps the field open: what was typed does not fit the cell. */
 private commit():boolean{const i=this.editor;if(!i)return true;const far=this.spot,{r,c}=far??this.at,same=i.value.trim()===(far?'':this.typed(r,c));if(same){this.stopEdit();this.redraw();return true}
  this.editor=null;this.outline(null);if(far?this.events.beyond(r,c,i.value):this.events.write(r,c,i.value)){this.pointed=null;i.remove();this.redraw();return true}if(i.isConnected){this.editor=i;i.classList.add('bad');i.focus()}else this.redraw();return false}
}
