import {el,onResize,refill} from '../dom';
/** What the grid shows. Rows are the rows on screen, after sorting and filtering. */
export interface GridModel{
 readonly columns:readonly {readonly name:string;readonly letter:string;readonly mark?:string;readonly locked?:boolean}[];
 /** What is wrong with a row, beside its number; absent when nothing is wrong anywhere. `only`: just those rows are listed. */readonly status?:{text(r:number):string;tone(r:number):''|'warn'|'bad';readonly only:boolean;toggle():void}|undefined;
 readonly rows:number;readonly editable:boolean;
 rowName(r:number):string;value(r:number,c:number):number|null|undefined;state(r:number,c:number):''|'masked'|'edited';
}
export interface Range{readonly top:number;readonly left:number;readonly bottom:number;readonly right:number}
export interface GridEvents{
 selected():void;write(r:number,c:number,text:string):boolean;clear(range:Range):void;paste(r:number,c:number,text:string):void;
 menu(e:MouseEvent,column:number|null):void;pick(c:number,add:boolean):void;addColumn(from:HTMLElement):void}
const ROW=30;
export const show=(v:number|null|undefined)=>v===null||v===undefined||Number.isNaN(v)?'':Number.isFinite(v)?String(Number(v.toPrecision(7))).replace('-','−'):v>0?'∞':'−∞';
/** Spreadsheet surface: arrows, ranges, typing, copy and paste. Only the visible rows exist in the page. */
export class Grid{
 readonly root=el('div','b-table');private readonly head=el('tr');private readonly body=el('tbody');private readonly table=el('table');
 private model!:GridModel;private from=-1;private at={r:0,c:0};private end={r:0,c:0};private editor:HTMLInputElement|null=null;private dragging=false;private chosen=new Set<number>();
 constructor(private readonly events:GridEvents){
  const thead=el('thead','',this.head);this.table.append(thead,this.body);this.root.append(this.table);this.root.tabIndex=0;this.root.setAttribute('role','grid');this.root.setAttribute('aria-label','數值');
  this.root.onscroll=()=>this.fill();onResize(this.root,()=>{this.from=-1;if(this.model)this.fill()});
  this.root.onkeydown=e=>this.key(e);
  this.root.onpointerdown=e=>{const p=this.cellAt(e.target);if(!p||e.button===2&&this.inside(p.r,p.c))return;if((e.target as HTMLElement).closest('input'))return;e.preventDefault();this.commit();this.root.focus({preventScroll:true});if(e.shiftKey)this.end=p;else{this.at=p;this.end=p}this.dragging=e.button===0;this.paint();this.events.selected()};
  this.root.onpointermove=e=>{if(!this.dragging)return;const p=this.cellAt(document.elementFromPoint(e.clientX,e.clientY));if(p&&(p.r!==this.end.r||p.c!==this.end.c)){this.end=p;this.paint();this.events.selected()}};
  addEventListener('pointerup',()=>{this.dragging=false});
  this.root.ondblclick=e=>{if(this.cellAt(e.target))this.edit()};
  this.root.oncontextmenu=e=>{const p=this.cellAt(e.target);if(!p)return;e.preventDefault();e.stopPropagation();this.events.menu(e,null)};
  // Firefox sends copy and paste to the page, not to the focused table, so both are taken at the top.
  const here=()=>!this.editor&&this.root.contains(document.activeElement);
  document.addEventListener('copy',e=>{if(!here())return;e.preventDefault();e.stopPropagation();e.clipboardData?.setData('text/plain',this.text())},true);
  document.addEventListener('paste',e=>{if(!here())return;e.preventDefault();e.stopPropagation();this.events.paste(this.range.top,this.range.left,e.clipboardData?.getData('text/plain')??'')},true);
 }
 get range():Range{const {at:a,end:b}=this;return {top:Math.min(a.r,b.r),bottom:Math.max(a.r,b.r),left:Math.min(a.c,b.c),right:Math.max(a.c,b.c)}}
 get active(){return this.at}
 /** One row past the end is offered for typing, as in any spreadsheet. */
 private get last(){return this.model.rows-(this.model.editable?0:1)}
 private inside(r:number,c:number){const q=this.range;return r>=q.top&&r<=q.bottom&&c>=q.left&&c<=q.right}
 private cellAt(t:EventTarget|null){const td=(t as Element|null)?.closest?.('td[data-c]') as HTMLElement|null;return td&&this.root.contains(td)?{r:Number(td.dataset.r),c:Number(td.dataset.c)}:null}
 /** Tab-separated, at full precision, so that another program receives the numbers themselves. */
 text(q:Range=this.range):string{const m=this.model,out:string[]=[];for(let r=q.top;r<=Math.min(q.bottom,m.rows-1);r++){const line:string[]=[];for(let c=q.left;c<=q.right;c++){const v=m.value(r,c);line.push(v===null||v===undefined||!Number.isFinite(v)?'':String(v))}out.push(line.join('\t'))}return out.join('\n')}
 update(model:GridModel,chosen:ReadonlySet<number>,keep:boolean){
  this.model=model;this.chosen=new Set(chosen);this.stopEdit();const clamp=(p:{r:number;c:number})=>keep?{r:Math.max(0,Math.min(this.last,p.r)),c:Math.max(0,Math.min(model.columns.length-1,p.c))}:{r:0,c:0};this.at=clamp(this.at);this.end=clamp(this.end);
  this.table.setAttribute('aria-rowcount',String(model.rows+1));
  const s=model.status,flag=s?el('th','b-state'):null;if(s&&flag){const b=el('button','b-link',s.only?'狀態　篩選':'狀態');b.type='button';b.title=s.only?'全部列出':'只看有問題的列';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(s.only));b.onclick=()=>s.toggle();flag.append(b)}
  refill(this.head,el('th','b-rownum'),flag??'',...model.columns.map((c,i)=>{
   const th=el('th'),b=el('button','b-link',el('span','b-letter',c.letter+(c.mark?'　'+c.mark:'')),el('span','',c.name));th.scope='col';b.type='button';b.title=c.name;b.setAttribute('aria-label',c.name);b.setAttribute('aria-pressed',String(this.chosen.has(i)));b.onclick=()=>this.events.pick(i,true);
   th.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();this.events.menu(e,i)};
   const more=el('button','b-link b-col-more','⋯');more.type='button';more.setAttribute('aria-label','欄位動作：'+c.name);more.onclick=e=>this.events.menu(e,i);th.append(b,more);return th}));
  if(model.editable){const th=el('th','b-col-add'),b=el('button','b-link','＋');b.type='button';b.setAttribute('aria-label','新增一欄');b.title='新增一欄';b.onclick=()=>this.events.addColumn(b);th.append(b);this.head.append(th)}
  this.from=-1;if(!keep){this.root.scrollTop=0;this.root.scrollLeft=0}this.fill();
 }
 private fill(){
  const m=this.model;if(!m)return;const box=this.root,first=Math.max(0,Math.floor(box.scrollTop/ROW)-10),count=Math.ceil((box.clientHeight||900)/ROW)+20;if(first===this.from||this.editor)return;this.from=first;
  const total=this.last+1,stop=Math.min(total,first+count),out:HTMLElement[]=[],pad=(h:number)=>{const t=el('tr','b-pad');t.style.height=h+'px';return t};out.push(pad(first*ROW));
  for(let r=first;r<stop;r++){const tr=el('tr');tr.append(el('td','b-rownum',r<m.rows?m.rowName(r):''));if(m.status)tr.append(el('td',('b-state '+(r<m.rows?m.status.tone(r):'')).trim(),r<m.rows?m.status.text(r):''));for(let c=0;c<m.columns.length;c++){const td=el('td','',r<m.rows?show(m.value(r,c)):'');td.dataset.r=String(r);td.dataset.c=String(c);tr.append(td)}out.push(tr)}
  out.push(pad((total-stop)*ROW));refill(this.body,...out);this.paint();
 }
 private cell(r:number,c:number){return this.body.querySelector<HTMLElement>(`td[data-r="${r}"][data-c="${c}"]`)}
 private paint(){
  const m=this.model,q=this.range,many=q.top!==q.bottom||q.left!==q.right;
  for(const td of Array.from(this.body.querySelectorAll<HTMLElement>('td[data-c]'))){const r=Number(td.dataset.r),c=Number(td.dataset.c),s=r<m.rows?m.state(r,c):'',cls=[this.chosen.has(c)?'on':'',s,many&&this.inside(r,c)?'in':'',r===this.at.r&&c===this.at.c?'at':'',m.columns[c].locked?'locked':''].filter(Boolean).join(' ');if(td.className!==cls)td.className=cls}
 }
 select(r:number,c:number,extend=false){
  const p={r:Math.max(0,Math.min(this.last,r)),c:Math.max(0,Math.min(this.model.columns.length-1,c))};if(extend)this.end=p;else{this.at=p;this.end=p}
  const box=this.root,y=p.r*ROW,view=box.clientHeight-46;if(y<box.scrollTop)box.scrollTop=y;else if(y+ROW>box.scrollTop+view)box.scrollTop=y+ROW-view;
  this.fill();this.paint();const td=this.cell(p.r,p.c);if(td){const l=td.offsetLeft,w=td.offsetWidth;if(l-52<box.scrollLeft)box.scrollLeft=l-52;else if(l+w>box.scrollLeft+box.clientWidth)box.scrollLeft=l+w-box.clientWidth}
  this.events.selected();
 }
 selectColumn(c:number){this.at={r:0,c};this.end={r:Math.max(0,this.model.rows-1),c};this.paint();this.events.selected()}
 private key(e:KeyboardEvent){
  if(this.editor||(e.target as HTMLElement).closest('button'))return;const {r,c}=this.end,cmd=e.ctrlKey||e.metaKey,page=Math.max(1,Math.floor(this.root.clientHeight/ROW)-3);
  const go=(y:number,x:number)=>{e.preventDefault();this.select(y,x,e.shiftKey)};
  switch(e.key){
   case 'ArrowUp':return go(cmd?0:r-1,c);case 'ArrowDown':return go(cmd?this.model.rows-1:r+1,c);case 'ArrowLeft':return go(r,cmd?0:c-1);case 'ArrowRight':return go(r,cmd?this.model.columns.length-1:c+1);
   case 'PageUp':return go(r-page,c);case 'PageDown':return go(r+page,c);case 'Home':return go(cmd?0:r,0);case 'End':return go(cmd?this.model.rows-1:r,this.model.columns.length-1);
   case 'Enter':case 'F2':e.preventDefault();this.edit();return;
   case 'Delete':case 'Backspace':e.preventDefault();this.events.clear(this.range);return;
   case 'a':if(cmd){e.preventDefault();this.at={r:0,c:0};this.end={r:Math.max(0,this.model.rows-1),c:this.model.columns.length-1};this.paint();this.events.selected()}return;
  }
  if(!cmd&&!e.altKey&&e.key.length===1&&/[-−+.\d]/.test(e.key)){e.preventDefault();this.edit(e.key)}
 }
 edit(start?:string){
  const {r,c}=this.at;if(!this.model.editable){this.events.write(r,c,'');return}
  this.select(r,c);const td=this.cell(r,c);if(!td)return;const v=r<this.model.rows?this.model.value(r,c):null,i=el('input','b-cell-edit');i.value=start??(v===null||v===undefined?'':String(v));i.setAttribute('aria-label','儲存格');i.inputMode='decimal';i.spellcheck=false;
  this.editor=i;refill(td,i);i.focus();if(start===undefined)i.select();
  i.onkeydown=e=>{e.stopPropagation();const move=(dr:number,dc:number)=>{e.preventDefault();if(this.commit()){this.select(r+dr,c+dc);this.root.focus({preventScroll:true})}};
   if(e.key==='Enter')move(e.shiftKey?-1:1,0);else if(e.key==='Tab')move(0,e.shiftKey?-1:1);else if(e.key==='ArrowDown')move(1,0);else if(e.key==='ArrowUp')move(-1,0);else if(e.key==='Escape'){e.preventDefault();this.stopEdit();this.redraw();this.root.focus({preventScroll:true})}};
  i.onblur=()=>{if(this.editor===i)this.commit()};
 }
 private stopEdit(){this.editor=null}
 private redraw(){this.from=-1;this.fill()}
 /** False keeps the field open: what was typed is not a number. */
 private commit():boolean{const i=this.editor;if(!i)return true;const {r,c}=this.at,old=r<this.model.rows?this.model.value(r,c):null,same=i.value.trim()===(old===null||old===undefined?'':String(old));this.editor=null;
  if(same){this.redraw();return true}if(this.events.write(r,c,i.value)){this.redraw();return true}if(i.isConnected){this.editor=i;i.classList.add('bad');i.focus()}else this.redraw();return false}
}
