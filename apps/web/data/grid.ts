import {el,onResize,refill} from '../dom';
import {drag} from '../frame/panes';
import {icon} from '../frame/icons';
import type {ColumnFormat} from '../../../packages/model/table-edit';
/** What the grid shows. Rows are the rows on screen, after sorting and filtering. */
export interface GridModel{
 readonly columns:readonly {readonly name:string;readonly letter:string;readonly mark?:string|undefined;readonly locked?:boolean;/** Holds words, which start at the left. */readonly words?:boolean;readonly width?:number|undefined;readonly format?:ColumnFormat|undefined}[];
 /** What is wrong with a row, beside its number; absent when nothing is wrong anywhere. `only`: just those rows are listed. */readonly status?:{text(r:number):string;tone(r:number):''|'warn'|'bad';readonly only:boolean;toggle():void}|undefined;
 readonly rows:number;/** Its columns can be changed; without this the first change makes a copy that can. */readonly editable:boolean;
 rowName(r:number):string;value(r:number,c:number):number|string|null|undefined;/** What is typed to get the cell, when that is not its value: a formula. */source?(r:number,c:number):string|undefined;state(r:number,c:number):''|'masked'|'edited';
}
export interface Range{readonly top:number;readonly left:number;readonly bottom:number;readonly right:number}
export interface GridEvents{
 selected():void;write(r:number,c:number,text:string):boolean;clear(range:Range):void;paste(r:number,c:number,text:string):void;
 menu(e:MouseEvent,column:number|null):void;/** Whole columns were chosen; none after a press on a cell. */pick(columns:ReadonlySet<number>):void;
 addColumn():void;addRow():void;/** Empty rows before row `at`. */insertRows(at:number,count:number):void;dropRows(from:number,to:number):void;rowMenu(e:MouseEvent):void;insertColumn(at:number):void;dropColumns(from:number,to:number):void;moveColumn(from:number,to:number):void;rename(c:number,name:string):boolean;resize(c:number,width:number|undefined):void;
 /** Copy the first row, or the first column, of the range over the rest. */fill(range:Range,down:boolean):void;/** Carry on what stands in `from` over the rest of `to`; `other` counts up where copying is usual, and the other way round. */series(from:Range,to:Range,other:boolean):void;filter(c:number):void}
const HEAD=38;const ROW=24,NUMBER=46,STATE=84,ADD=38;
/** A number as its column writes it. */
export function written(v:number|string|null|undefined,f?:ColumnFormat):string{if(!f||typeof v!=='number'||!Number.isFinite(v))return show(v);const t=f.style==='fixed'?Math.abs(v)<1e21?v.toFixed(f.digits):String(v):f.style==='sci'?v.toExponential(f.digits).replace('e+','e'):String(Number(v.toPrecision(f.digits)));return t.replace(/-/g,'−')}
export const show=(v:number|string|null|undefined)=>typeof v==='string'?v:v===null||v===undefined||Number.isNaN(v)?'':Number.isFinite(v)?String(Number(v.toPrecision(7))).replace('-','−'):v>0?'∞':'−∞';
const long=(t:string)=>[...t].reduce((n,c)=>n+(c.charCodeAt(0)>255?13:7.3),0);
/** Spreadsheet surface: arrows, ranges, typing, copy and paste, and columns worked on by their heads. Only the visible rows exist in the page. */
export class Grid{
 readonly root=el('div','b-table');private readonly head=el('tr');private readonly body=el('tbody');private readonly table=el('table');private readonly cols=el('colgroup');private readonly blank=el('div','b-blank');private readonly blankHead=el('div','b-blank-head');private readonly dot=el('i','b-fill-dot');private readonly reach=el('div','b-fill-reach');private readonly stop=new AbortController();
 private model!:GridModel;private from=-1;private at={r:0,c:0};private end={r:0,c:0};private editor:HTMLInputElement|null=null;private dragging=false;private chosen=new Set<number>();
 constructor(private readonly events:GridEvents){
  const thead=el('thead','',this.head),{signal}=this.stop;this.table.append(this.cols,thead,this.body);this.dot.title='拖曳往下或往旁邊填滿，連按兩下填到最後一列';this.dot.onpointerdown=e=>this.pullFill(e);this.root.append(this.blank,this.blankHead,this.table,this.dot);this.root.tabIndex=0;this.root.setAttribute('role','grid');this.root.setAttribute('aria-label','數值');
  this.root.onscroll=()=>this.fill();onResize(this.root,()=>{this.from=-1;if(this.model){this.fill();this.cover()}});
  this.root.onkeydown=e=>this.key(e);
  this.root.onpointerdown=e=>{const row=(e.target as Element).closest<HTMLElement>('td.b-rownum[data-row]');if((e.target as Element).closest('.b-plus'))return;if(row&&!e.button){e.preventDefault();this.commit();this.root.focus({preventScroll:true});const r=Number(row.dataset.row),c=this.model.columns.length-1;if(!e.shiftKey)this.at={r,c:0};else this.at={r:this.at.r,c:0};this.end={r,c};this.whole(new Set());return}
   if(e.target===this.dot)return;const p=this.cellAt(e.target);if(!p||e.button===2&&this.inside(p.r,p.c))return;if((e.target as HTMLElement).closest('input'))return;e.preventDefault();this.commit();this.root.focus({preventScroll:true});if(e.shiftKey)this.end=p;else{this.at=p;this.end=p}this.dragging=e.button===0;this.whole(new Set())};
  this.root.onpointermove=e=>{if(!this.dragging)return;const p=this.cellAt(document.elementFromPoint(e.clientX,e.clientY));if(p&&(p.r!==this.end.r||p.c!==this.end.c)){this.end=p;this.paint();this.events.selected()}};
  addEventListener('pointerup',()=>{this.dragging=false},{signal});
  this.dot.ondblclick=e=>{e.stopPropagation();const q=this.range,end=this.model.rows-1;if(q.bottom<end)this.events.series(q,{...q,bottom:end},false)};
  this.root.ondblclick=e=>{if(this.cellAt(e.target))this.edit()};
  this.root.oncontextmenu=e=>{const row=(e.target as Element).closest<HTMLElement>('td.b-rownum[data-row]');if(row&&Number(row.dataset.row)<this.model.rows){e.preventDefault();e.stopPropagation();const r=Number(row.dataset.row),q=this.range;if(!(this.rowsChosen&&r>=q.top&&r<=q.bottom)){this.at={r,c:0};this.end={r,c:this.model.columns.length-1};this.whole(new Set())}this.events.rowMenu(e);return}const p=this.cellAt(e.target);if(!p)return;e.preventDefault();e.stopPropagation();this.events.menu(e,null)};
  // Firefox sends copy and paste to the page, not to the focused table, so both are taken at the top.
  const here=()=>!this.editor&&this.root.contains(document.activeElement);
  const copy=(cut:boolean)=>(e:ClipboardEvent)=>{if(!here())return;e.preventDefault();e.stopPropagation();e.clipboardData?.setData('text/plain',this.text());if(cut)this.events.clear(this.range)};
  document.addEventListener('copy',copy(false),{capture:true,signal});document.addEventListener('cut',copy(true),{capture:true,signal});
  document.addEventListener('paste',e=>{if(!here())return;e.preventDefault();e.stopPropagation();this.events.paste(this.range.top,this.range.left,e.clipboardData?.getData('text/plain')??'')},{capture:true,signal});
 }
 dispose(){this.stop.abort()}
 choose(q:Range){this.at={r:q.top,c:q.left};this.end={r:q.bottom,c:q.right};this.fill();this.whole(new Set())}
 get range():Range{const {at:a,end:b}=this;return {top:Math.min(a.r,b.r),bottom:Math.max(a.r,b.r),left:Math.min(a.c,b.c),right:Math.max(a.c,b.c)}}
 get active(){return this.at}
 /** Whole rows are chosen, and not simply everything. */
 private get rowsChosen(){const q=this.range;return this.model.columns.length>1&&q.left===0&&q.right===this.model.columns.length-1&&!(q.top===0&&q.bottom>=this.model.rows-1)}
 /** One row past the end is offered for typing, as in any spreadsheet. */
 private get last(){return this.model.rows-(this.model.editable?0:1)}
 private inside(r:number,c:number){const q=this.range;return r>=q.top&&r<=q.bottom&&c>=q.left&&c<=q.right}
 private cellAt(t:EventTarget|null){const td=(t as Element|null)?.closest?.('td[data-c]') as HTMLElement|null;return td&&this.root.contains(td)?{r:Number(td.dataset.r),c:Number(td.dataset.c)}:null}
 /** Tab-separated, at full precision, so that another program receives the numbers themselves. */
 text(q:Range=this.range):string{const m=this.model,out:string[]=[];for(let r=q.top;r<=Math.min(q.bottom,m.rows-1);r++){const line:string[]=[];for(let c=q.left;c<=q.right;c++){const v=m.value(r,c);line.push(v===null||v===undefined||typeof v==='number'&&!Number.isFinite(v)?'':String(v))}out.push(line.join('\t'))}return out.join('\n')}
 private widthOf(i:number){const c=this.model.columns[i];return c.width??Math.max(108,Math.min(200,Math.round(long(c.name)+36)))}
 private measure(){const m=this.model,all=[NUMBER,...(m.status?[STATE]:[]),...m.columns.map((_,i)=>this.widthOf(i)),ADD];this.cols.replaceChildren(...all.map(w=>{const c=el('col');c.style.width=w+'px';return c}));this.table.style.width=all.reduce((a,b)=>a+b,0)+'px'}
 /** Empty cells up to the edges of the window, as wide and high as the room that is left, so that nothing scrolls because of them. */
 private cover(){
  let w=0;const edges=Array.from(this.cols.children,q=>w+=parseFloat((q as HTMLElement).style.width)).slice(1,40);const box=this.root,s=this.blank.style;s.width=s.height='0';this.blankHead.style.width='0';
  s.width=Math.max(w,box.clientWidth)+'px';s.height=Math.max(HEAD+(this.last+1)*ROW,box.clientHeight)+'px';s.setProperty('--from',w+'px');s.setProperty('--lines',`linear-gradient(90deg,#eceef0 0 ${NUMBER-1}px,#cdd2d7 ${NUMBER-1}px ${NUMBER}px,${edges.map(x=>`transparent 0 ${x-1}px,#e1e4e8 0 ${x}px,`).join('')}transparent 0)`);this.blankHead.style.width=box.clientWidth+'px';
 }
 update(model:GridModel,chosen:ReadonlySet<number>,keep:boolean){
  this.model=model;this.chosen=new Set(chosen);this.stopEdit();const clamp=(p:{r:number;c:number})=>keep?{r:Math.max(0,Math.min(this.last,p.r)),c:Math.max(0,Math.min(model.columns.length-1,p.c))}:{r:0,c:0};this.at=clamp(this.at);this.end=clamp(this.end);
  this.table.setAttribute('aria-rowcount',String(model.rows+1));this.measure();
  const s=model.status,flag=s?el('th','b-state'):null;if(s&&flag){const b=el('button','b-link',s.only?'狀態　篩選':'狀態');b.type='button';b.title=s.only?'全部列出':'只看有問題的列';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(s.only));b.onclick=()=>s.toggle();flag.append(b)}
  const all=el('th','b-rownum'),pick=el('button','b-link');pick.type='button';pick.title='全選 (Ctrl+A)';pick.setAttribute('aria-label','全選');pick.onclick=()=>{this.all();this.root.focus({preventScroll:true})};all.append(pick);
  const add=el('th','b-col-add'),plus=el('button','b-plus',icon('plus'));plus.type='button';plus.setAttribute('aria-label','新增一欄');plus.title='新增一欄';plus.onclick=()=>this.events.addColumn();add.append(plus);
  refill(this.head,all,flag??'',...model.columns.map((c,i)=>this.title(c,i)),add);
  this.from=-1;if(!keep){this.root.scrollTop=0;this.root.scrollLeft=0}this.fill();this.cover();
 }
 /** The head of a column: press to choose it, two presses to rename, pull to move, pull its edge for the width. */
 private title(c:GridModel['columns'][number],i:number):HTMLElement{
  const th=el('th'),b=el('button','b-link',el('span','b-letter',c.letter+(c.mark?'　'+c.mark:'')),el('span','b-col-name',c.name));th.scope='col';th.dataset.h=String(i);b.type='button';b.title=c.name+'\n連按兩下改名，拖曳移動';b.setAttribute('aria-label',c.name);b.setAttribute('aria-pressed',String(this.chosen.has(i)));
  b.onclick=e=>{if(e.detail>1)return;const next=e.ctrlKey||e.metaKey?new Set(this.chosen):new Set<number>();if(e.shiftKey)for(let k=Math.min(this.at.c,i);k<=Math.max(this.at.c,i);k++)next.add(k);else if(next.has(i))next.delete(i);else next.add(i);if(!e.shiftKey)this.at={r:0,c:i};else this.at={r:0,c:this.at.c};this.end={r:Math.max(0,this.model.rows-1),c:i};this.root.focus({preventScroll:true});this.whole(next)};
  b.ondblclick=()=>this.rename(i);
  b.onpointerdown=e=>{if(e.button)return;const x=e.clientX;let to=i,moved=false;const line=el('i','b-col-drop');drag(e,m=>{if(!moved&&Math.abs(m.clientX-x)<6)return;moved=true;const heads=Array.from(this.head.querySelectorAll<HTMLElement>('th[data-h]'));to=heads.filter(h=>{const r=h.getBoundingClientRect();return m.clientX>r.left+r.width/2}).length;const h=heads[Math.min(to,heads.length-1)];line.style.left=(to<heads.length?h.offsetLeft:h.offsetLeft+h.offsetWidth)-1+'px';if(!line.isConnected)this.root.append(line)},()=>{line.remove();if(!moved)return;addEventListener('click',q=>{q.stopPropagation();q.preventDefault()},{capture:true,once:true});setTimeout(()=>dispatchEvent(new Event('click')),0);const at=to>i?to-1:to;if(at!==i)this.events.moveColumn(i,at)})};
  th.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();this.events.menu(e,i)};
  const more=el('button','b-link b-col-more','⋯');more.type='button';more.setAttribute('aria-label','欄位動作：'+c.name);more.onclick=e=>this.events.menu(e,i);
  const edge=el('i','b-col-edge');edge.title='拖曳調整欄寬，連按兩下自動';edge.onpointerdown=e=>{if(e.button)return;e.stopPropagation();const x=e.clientX,w=this.widthOf(i),k=1+(this.model.status?1:0)+i;let now=w;drag(e,m=>{now=Math.max(40,Math.min(900,w+m.clientX-x));(this.cols.children[k] as HTMLElement).style.width=now+'px';const sum=Array.from(this.cols.children).reduce((a,q)=>a+parseFloat((q as HTMLElement).style.width),0);this.table.style.width=sum+'px';this.cover()},()=>{if(now!==w)this.events.resize(i,now)})};edge.ondblclick=e=>{e.stopPropagation();this.events.resize(i,undefined)};
  th.append(b,more,edge);return th;
 }
 /** Type a new name in the head itself. */
 rename(i:number){
  const th=this.head.querySelector<HTMLElement>(`th[data-h="${i}"]`);if(!th)return;const old=this.model.columns[i].name,t=el('input','b-cell-edit b-head-edit');t.value=old;t.setAttribute('aria-label','欄名');th.append(t);t.focus();t.select();let done=false;
  const end=(ok:boolean)=>{if(done)return;const v=t.value.trim();if(ok&&v&&v!==old){done=true;if(!this.events.rename(i,v)){done=false;t.classList.add('bad');t.focus();return}}done=true;t.remove();this.root.focus({preventScroll:true})};t.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();end(true)}else if(e.key==='Escape')end(false)};t.onblur=()=>end(true);
 }
 private whole(next:Set<number>){const same=next.size===this.chosen.size&&[...next].every(c=>this.chosen.has(c));this.chosen=next;for(const th of Array.from(this.head.querySelectorAll<HTMLElement>('th[data-h]')))th.querySelector('button')!.setAttribute('aria-pressed',String(next.has(Number(th.dataset.h))));this.paint();if(!same)this.events.pick(next);this.events.selected()}
 private fill(){
  const m=this.model;if(!m)return;const box=this.root,first=Math.max(0,Math.floor(box.scrollTop/ROW)-10),count=Math.ceil((box.clientHeight||900)/ROW)+20;if(first===this.from||this.editor)return;this.from=first;
  const total=this.last+1,stop=Math.min(total,first+count),out:HTMLElement[]=[],pad=(h:number)=>{const t=el('tr','b-pad');t.style.height=h+'px';return t};out.push(pad(first*ROW));
  for(let r=first;r<stop;r++){const tr=el('tr'),n=el('td','b-rownum',r<m.rows?m.rowName(r):'');n.dataset.row=String(r);if(r===m.rows){const b=el('button','b-plus',icon('plus'));b.type='button';b.setAttribute('aria-label','新增一列');b.title='新增一列';b.onclick=()=>this.events.addRow();n.classList.add('add');n.append(b)}tr.append(n);if(m.status)tr.append(el('td',('b-state '+(r<m.rows?m.status.tone(r):'')).trim(),r<m.rows?m.status.text(r):''));for(let c=0;c<m.columns.length;c++){const td=el('td','',r<m.rows?written(m.value(r,c),m.columns[c].format):'');td.dataset.r=String(r);td.dataset.c=String(c);tr.append(td)}out.push(tr)}
  out.push(pad((total-stop)*ROW));refill(this.body,...out);this.paint();
 }
 private cell(r:number,c:number){return this.body.querySelector<HTMLElement>(`td[data-r="${r}"][data-c="${c}"]`)}
 private paint(){
  const m=this.model,q=this.range,many=q.top!==q.bottom||q.left!==q.right;
  for(const td of Array.from(this.body.querySelectorAll<HTMLElement>('td[data-c]'))){const r=Number(td.dataset.r),c=Number(td.dataset.c),s=r<m.rows?m.state(r,c):'',cls=[this.chosen.has(c)?'on':'',s,many&&this.inside(r,c)?'in':'',r===this.at.r&&c===this.at.c?'at':'',m.columns[c].locked?'locked':'',m.columns[c].words?'words':''].filter(Boolean).join(' ');if(td.className!==cls)td.className=cls}
  this.corner();
 }
 /** The small square at the end of what is chosen. */
 private corner(){
  const q=this.range,td=this.editor||q.top>=this.model.rows?null:this.cell(Math.min(q.bottom,this.model.rows-1),q.right);this.dot.hidden=!td||!this.model.editable;if(!td)return;this.dot.style.left=td.offsetLeft+td.offsetWidth+'px';this.dot.style.top=td.offsetTop+td.offsetHeight+'px';
 }
 /** Pull the square: the cells it passes carry on the numbers, upright or level, whichever way it went further. */
 private pullFill(e:PointerEvent){
  if(e.button)return;e.stopPropagation();const from=this.range,q={...from,bottom:Math.min(from.bottom,this.model.rows-1)},box=this.root;let to:Range=q,last=e,other=e.ctrlKey;box.focus({preventScroll:true});
  const show=()=>{const a=this.cell(Math.max(to.top,this.from),to.left),b=this.cell(to.bottom,to.right)??Array.from(this.body.querySelectorAll<HTMLElement>(`td[data-c="${to.right}"]`)).at(-1);if(!a||!b)return;Object.assign(this.reach.style,{left:a.offsetLeft+'px',top:a.offsetTop+'px',width:b.offsetLeft+b.offsetWidth-a.offsetLeft+'px',height:b.offsetTop+b.offsetHeight-a.offsetTop+'px'});if(!this.reach.isConnected)box.append(this.reach)};
  const follow=()=>{
   const r=box.getBoundingClientRect(),x=Math.max(r.left+NUMBER+2,Math.min(r.left+box.clientWidth-2,last.clientX)),y=Math.max(r.top+HEAD+2,Math.min(r.top+box.clientHeight-2,last.clientY)),p=this.cellAt(document.elementsFromPoint(x,y).find(n=>n.matches('td[data-c]'))??null);if(!p)return;
   const row=Math.min(p.r,this.last),down=Math.max(0,row-q.bottom,q.top-row),side=Math.max(0,p.c-q.right,q.left-p.c);to=!down&&!side?q:down*ROW>=side*108?row>q.bottom?{...q,bottom:row}:{...q,top:row}:p.c>q.right?{...q,right:p.c}:{...q,left:p.c};show();
  };
  // Held at the edge, the table goes on under it.
  const roll=setInterval(()=>{const r=box.getBoundingClientRect(),dy=last.clientY>r.top+box.clientHeight-14?ROW:last.clientY<r.top+HEAD+6?-ROW:0,dx=last.clientX>r.left+box.clientWidth-14?40:last.clientX<r.left+NUMBER+6?-40:0;if(!dx&&!dy||last===e)return;box.scrollTop+=dy;box.scrollLeft+=dx;this.fill();follow()},60);
  drag(e,m=>{last=m;other=m.ctrlKey;follow()},m=>{clearInterval(roll);this.reach.remove();if(m.type==='pointerup'&&to!==q)this.events.series(q,to,other)});
 }
 select(r:number,c:number,extend=false){
  const p={r:Math.max(0,Math.min(this.last,r)),c:Math.max(0,Math.min(this.model.columns.length-1,c))};if(extend)this.end=p;else{this.at=p;this.end=p}
  const box=this.root,y=p.r*ROW,view=box.clientHeight-46;if(y<box.scrollTop)box.scrollTop=y;else if(y+ROW>box.scrollTop+view)box.scrollTop=y+ROW-view;
  this.fill();const td=this.cell(p.r,p.c);if(td){const l=td.offsetLeft,w=td.offsetWidth;if(l-NUMBER<box.scrollLeft)box.scrollLeft=l-NUMBER;else if(l+w>box.scrollLeft+box.clientWidth)box.scrollLeft=l+w-box.clientWidth}
  this.whole(new Set());
 }
 selectColumn(c:number){this.at={r:0,c};this.end={r:Math.max(0,this.model.rows-1),c};this.whole(new Set([c]))}
 private all(){this.at={r:0,c:0};this.end={r:Math.max(0,this.model.rows-1),c:this.model.columns.length-1};this.whole(new Set())}
 private key(e:KeyboardEvent){
  if(this.editor||(e.target as HTMLElement).closest('button,input'))return;const {r,c}=this.end,cmd=e.ctrlKey||e.metaKey,page=Math.max(1,Math.floor(this.root.clientHeight/ROW)-3),q=this.range;
  const go=(y:number,x:number)=>{e.preventDefault();this.select(y,x,e.shiftKey)},done=()=>{e.preventDefault();e.stopPropagation()};
  switch(e.key){
   case 'ArrowUp':return go(cmd?0:r-1,c);case 'ArrowDown':return go(cmd?this.model.rows-1:r+1,c);case 'ArrowLeft':return go(r,cmd?0:c-1);case 'ArrowRight':return go(r,cmd?this.model.columns.length-1:c+1);
   case 'PageUp':return go(r-page,c);case 'PageDown':return go(r+page,c);case 'Home':return go(cmd?0:r,0);case 'End':return go(cmd?this.model.rows-1:r,this.model.columns.length-1);
   case 'Tab':{const at=this.at.c+(e.shiftKey?-1:1);if(at<0||at>=this.model.columns.length)return;e.preventDefault();this.select(this.at.r,at);return}
   case 'Enter':e.preventDefault();this.select(this.at.r+(e.shiftKey?-1:1),this.at.c);return;case 'F2':e.preventDefault();this.edit();return;
   case 'Delete':case 'Backspace':e.preventDefault();this.events.clear(this.range);return;
   case ' ':if(cmd&&e.shiftKey){done();this.all()}else if(cmd){done();const set=new Set<number>();for(let k=q.left;k<=q.right;k++)set.add(k);this.at={r:0,c:q.left};this.end={r:Math.max(0,this.model.rows-1),c:q.right};this.whole(set)}else if(e.shiftKey){done();this.at={r:q.top,c:0};this.end={r:q.bottom,c:this.model.columns.length-1};this.whole(new Set())}return;
  }
  if(cmd&&!e.altKey){const k=e.key.toLowerCase();
   if(k==='a'){done();this.all()}else if(k==='d'){done();this.events.fill(q,true)}else if(k==='r'){done();this.events.fill(q,false)}
   else if(k==='-'){done();if(this.rowsChosen)this.events.dropRows(q.top,q.bottom);else this.events.dropColumns(q.left,q.right)}else if((k==='+'||k==='=')&&e.shiftKey||e.code==='NumpadAdd'){done();if(this.rowsChosen)this.events.insertRows(q.top,q.bottom-q.top+1);else this.events.insertColumn(q.left)}else if(k==='l'&&e.shiftKey){done();this.events.filter(this.at.c)}return}
  if(!cmd&&!e.altKey&&(e.key.length===1&&e.key!==' ')){e.preventDefault();this.edit(e.key)}
  // An input method goes on composing in the field that opens.
  else if(e.key==='Process')this.edit('');
 }
 edit(start?:string){
  const {r,c}=this.at;
  this.select(r,c);const td=this.cell(r,c);if(!td)return;const i=el('input','b-cell-edit');i.value=start??this.typed(r,c);i.setAttribute('aria-label','儲存格');i.inputMode=this.model.columns[c].words?'text':'decimal';i.spellcheck=false;
  this.dot.hidden=true;this.editor=i;refill(td,i);i.focus();if(start===undefined)i.select();
  i.onkeydown=e=>{e.stopPropagation();const move=(dr:number,dc:number)=>{e.preventDefault();if(this.commit()){this.select(r+dr,c+dc);this.root.focus({preventScroll:true})}};
   if(e.key==='Enter')move(e.shiftKey?-1:1,0);else if(e.key==='Tab')move(0,e.shiftKey?-1:1);else if(e.key==='ArrowDown')move(1,0);else if(e.key==='ArrowUp')move(-1,0);else if(e.key==='Escape'){e.preventDefault();this.stopEdit();this.redraw();this.root.focus({preventScroll:true})}};
  i.onblur=()=>{if(this.editor===i)this.commit()};
 }
 /** The text that stands for a cell when it is edited. */
 private typed(r:number,c:number){if(r>=this.model.rows)return '';const own=this.model.source?.(r,c);if(own!==undefined)return own;const v=this.model.value(r,c);return v===null||v===undefined?'':String(v)}
 private stopEdit(){this.editor=null}
 private redraw(){this.from=-1;this.fill()}
 /** False keeps the field open: what was typed does not fit the cell. */
 private commit():boolean{const i=this.editor;if(!i)return true;const {r,c}=this.at,same=i.value.trim()===this.typed(r,c);this.editor=null;
  if(same){this.redraw();return true}if(this.events.write(r,c,i.value)){this.redraw();return true}if(i.isConnected){this.editor=i;i.classList.add('bad');i.focus()}else this.redraw();return false}
}
