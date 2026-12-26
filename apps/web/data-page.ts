import type {DatasetView,ParsedView} from '../../packages/model/dataset';
import type {Source} from '../../packages/model/source';
import {EDIT_LIMITS,type SheetEdit,type TableEdits} from '../../packages/model/table-edit';
import {changeSheet,columnLetter,parseClipboard,setCells,setMasked} from '../../packages/app/table-edits';
import {suggestedBins} from '../../packages/chart/extras';
import {csvCell} from '../../packages/format/csv';
import {openContextMenu,type MenuItem} from './menu';
import {Grid,show,type GridModel,type Range} from './data/grid';
import {summary,visibleRows,type RowView} from './data/view';
import {act,choice,el,entry,press,refill} from './dom';
import {FileList,columnTrace,describe,guessedColumns,networkTrace,newPlot,plotFile,shortName} from './files';
import {DOUBTFUL,WEAK} from '../../packages/model/network';
import {closePopover,openPopover} from './popover';
import type {BenchHost} from './host';

type Format='db'|'angle'|'complex';
interface Column {name:string;value:(row:number)=>number|null|undefined;plot?:string}
function networkColumns(d:ParsedView,format:Format):{list:Column[];rows:number}{
 const n=d.net!,list:Column[]=[{name:'頻率 (GHz)',value:r=>n.freqHz.at(r)!/1e9}];
 for(let i=0;i<n.ports;i++)for(let j=0;j<n.ports;j++){
  const at=(r:number)=>r*n.ports*n.ports+i*n.ports+j,ok=(r:number)=>!!n.mask.at(at(r)),re=(r:number)=>ok(r)?n.data.at(2*at(r))!:null,im=(r:number)=>ok(r)?n.data.at(2*at(r)+1)!:null,name=`S${i+1}${n.ports>9?',':''}${j+1}`,plot=`${i},${j}`;
  const db=(r:number)=>ok(r)?20*Math.log10(Math.hypot(re(r)!,im(r)!)):null,deg=(r:number)=>ok(r)?Math.atan2(im(r)!,re(r)!)*180/Math.PI:null;
  if(format==='complex')list.push({name:name+' 實部',value:re,plot},{name:name+' 虛部',value:im,plot});
  else{list.push({name:name+' (dB)',value:db,plot});if(format==='angle')list.push({name:name+' (°)',value:deg,plot})}
 }
 return {list,rows:n.freqHz.length};
}
/** One value of a file: its row, and the parameter `i,j` or the column it belongs to. */
export interface TablePlace{readonly row:number;readonly param:string;readonly sheet:number;readonly x:number}
/** Data page: the numbers of one file, worked on like a spreadsheet. Changes are kept beside the file. */
export class DataPage {
 readonly root=el('section','b-page b-data');private readonly files:FileList;private readonly body=el('div','b-table-area');
 private readonly head=el('div','b-table-head');private readonly strip=el('div','b-fx');private readonly hint=el('p','b-note b-hint','第一列就是數據，所以欄名是暫定的；全部列都保留。');private readonly grid:Grid;
 private format:Format='db';private sheet=0;private x=0;private chosen:number[]=[];private shown='?';private view:RowView={filters:[]};private rows:number[]|null=null;private list:Column[]=[];
 constructor(private readonly host:BenchHost,private readonly chart:()=>void,private readonly curve:(file:string)=>void,/** Mark one value in a chart. */private readonly mark:(id:string,at:TablePlace)=>void){
  this.files=new FileList(host,()=>this.reset());
  this.grid=new Grid({selected:()=>this.line(),write:(r,c,text)=>this.write(r,c,text),clear:q=>this.clear(q),paste:(r,c,text)=>this.paste(r,c,text),menu:(e,c)=>c===null?this.cellMenu(e):this.columnMenu(e,c),pick:c=>{this.chosen=this.chosen.includes(c)?this.chosen.filter(v=>v!==c):[...this.chosen,c];this.table(true)},addColumn:b=>this.formula(b)});
  this.root.append(el('aside','b-drawer left',el('div','b-panel-head',el('h2','','資料')),this.files.root),this.body);
  document.addEventListener('paste',e=>{if(!this.root.getClientRects().length||this.table0()||(e.target as Element).closest('input,textarea'))return;const t=e.clipboardData?.getData('text/plain');if(t){e.preventDefault();void this.fresh(t)}});
 }
 open(id:string){this.files.select(id);this.reset()}
 /** Go to one value, listed or not. */
 reveal(id:string,at:TablePlace){
  this.files.select(id);this.reset();this.sheet=at.sheet;this.x=at.x;this.table();const c=this.host.parsed(id)?.net?this.list.findIndex(q=>q.plot===at.param):Number(at.param);this.grid.select(at.row,Math.max(0,c));this.grid.root.focus({preventScroll:true});
 }
 /** Only the rows with something wrong. */private issues=false;
 private states:string[]=[];
 private reset(){this.issues=false;this.sheet=0;this.x=0;this.chosen=[];this.view={filters:[]};this.table()}
 private get source():Source|undefined{return this.host.sources().find(s=>s.id===this.files.selected)}
 /** The sheet on screen with the user's changes, and the same sheet as it was imported. */
 private table0():{s:Source;now:DatasetView;base:DatasetView;edit:SheetEdit|undefined}|undefined{
  const s=this.source,d=s&&this.host.parsed(s.id),o=s&&this.host.original(s.id);if(!s||!d||!o||d.net||o.net)return undefined;
  return {s,now:d.sheets?.[this.sheet]??d.table,base:o.sheets?.[this.sheet]??o.table,edit:s.edits?.find(e=>e.sheet===this.sheet)};
 }
 private change(action:string,make:(e:SheetEdit,base:DatasetView)=>SheetEdit):boolean{
  const t=this.table0();if(!t){this.host.report('S 參數檔的數值不能直接改；按「轉成表格」會另存一份可以改的');return false}
  let next:TableEdits|undefined;try{next=changeSheet(t.s.edits,this.sheet,e=>make(e,t.base))}catch(e){this.host.report((e as Error).message);return false}
  const refused=this.host.editTables(new Map([[t.s.id,next]]),action);if(refused){this.host.report(refused);return false}this.host.report(action);return true;
 }
 private row(r:number){return this.rows?this.rows[r]??(this.table0()?.now.rows.length??0)+r-this.rows.length:r}
 private write(r:number,c:number,text:string):boolean{
  const t=text.trim();if(!t)return this.table0()?this.clear({top:r,bottom:r,left:c,right:c}):this.change('',e=>e);
  let v:number|null;try{const q=parseClipboard(t).rows;v=q.length===1&&q[0].length===1?q[0][0]:NaN}catch{v=NaN}
  if(v!==null&&Number.isNaN(v)){this.host.report(`「${t.slice(0,20)}」不是數字`);return false}
  return this.change('改數值',(e,base)=>setCells(base,e,[[this.row(r),c,v]]));
 }
 private *cells(q:Range):Generator<[number,number]>{const n=this.table0()?.now.rows.length??0;for(let r=q.top;r<=q.bottom;r++){const y=this.row(r);if(y<n)for(let c=q.left;c<=q.right;c++)yield [y,c]}}
 private clear(q:Range):boolean{return this.change('清除數值',(e,base)=>setCells(base,e,[...this.cells(q)].map(([r,c])=>[r,c,null] as const)))}
 private mask(q:Range,on:boolean){this.change(on?'遮蔽':'取消遮蔽',e=>setMasked(e,[...this.cells(q)].filter(([,c])=>c!==this.x||q.left===q.right),on))}
 private paste(r:number,c:number,text:string){
  if(!text.trim())return;let p:ReturnType<typeof parseClipboard>;try{p=parseClipboard(text)}catch(e){this.host.report((e as Error).message);return}
  if(p.rows.length*p.rows[0].length>EDIT_LIMITS.cells){void this.fresh(text);return}
  this.change(`貼上 ${p.rows.length} 列`,(e,base)=>{
   const width=c+p.rows[0].length,have=base.columns.length+e.columns.length,names=new Set([...base.columns,...e.columns.map(q=>q.name),...e.names.map(n=>n[1])]);let k=have;
   const extra=Array.from({length:Math.max(0,width-have)},()=>{let name='';do name='欄 '+(++k);while(names.has(name));names.add(name);return {name}});
   let next:SheetEdit={...e,columns:[...e.columns,...extra]};
   if(p.header&&r===0){const own=p.header.map((h,i)=>[c+i,h] as const).filter(([,h])=>h&&!names.has(h));next={...next,names:[...next.names.filter(([i])=>!own.some(([j])=>j===i)),...own]}}
   return setCells(base,next,p.rows.flatMap((row,i)=>row.map((v,j)=>[this.row(r+i),c+j,v] as const)));
  });
 }
 /** A table that starts from the clipboard, or from nothing. */
 private async fresh(text?:string){
  let csv:string,name:string;
  if(text===undefined){const used=new Set(this.host.sources().flatMap(s=>{const d=this.host.original(s.id);return d?.table&&d.table.columns.join()==='X,Y'?[d.table.rows.length]:[]}));let n=20;while(used.has(n))n++;csv='X,Y\n'+',\n'.repeat(n);name=used.size?`新表格 ${used.size+1}.csv`:'新表格.csv'}
  else{let p:ReturnType<typeof parseClipboard>;try{p=parseClipboard(text)}catch(e){this.host.report((e as Error).message);return}
   const seen=new Set<string>(),head=p.rows[0].map((_,i)=>{let h=p.header?.[i]||'欄 '+(i+1),k=2;const own=h;while(seen.has(h))h=`${own} ${k++}`;seen.add(h);return h});csv=[head.map(csvCell).join(),...p.rows.map(r=>r.map(v=>v===null?'':String(v)).join())].join('\n')+'\n';name='貼上的數據.csv'}
  const id=await this.host.addFile(name,csv);if(id)this.open(id);
 }
 private async convert(){
  const s=this.source,d=s&&this.host.parsed(s.id);if(!s||!d?.net)return;const {list,rows}=networkColumns(d,this.format),cell=(v:number|null|undefined)=>v===null||v===undefined||!Number.isFinite(v)?'':String(v);
  const bad=(r:number)=>d.net!.quality?.at(r)===DOUBTFUL,lost=Array.from({length:rows},(_,r)=>r).filter(bad).length;
  // A table cannot say that a value is doubtful, so such a row keeps only its frequency.
  const lines=[list.map(c=>csvCell(c.name)).join()];for(let r=0;r<rows;r++)lines.push(list.map((c,k)=>k&&bad(r)?'':cell(c.value(r))).join());const id=await this.host.addFile(shortName(s)+' 表格.csv',lines.join('\n')+'\n');if(id){this.open(id);if(lost)this.host.report(`${lost} 個不可信的頻率留空`)}
 }
 private plot(kind:'line'|'bars'|'histogram'|'error'|'map'='line'){
  const host=this.host,s=this.source,d=s&&host.parsed(s.id);if(!s||!d)return;
  if(!this.chosen.length&&kind==='line'&&!this.x){if(plotFile(host,s))this.chart();return}
  const p=newPlot(host,'xy',shortName(s)),t=this.table0()?.now;
  if(d.net){for(const k of new Set(this.chosen.map(c=>this.list[c].plot!))){const [i,j]=k.split(',').map(Number);p.traces.push(networkTrace(host,p,s,i,j))}}
  else if(t){
   const ys=this.chosen.length?this.chosen:t.columns.map((_,i)=>i).filter(i=>i!==this.x).slice(0,kind==='line'?3:kind==='bars'?1:2),make=(y:number)=>columnTrace(host,p,s,this.sheet,this.x,y,t.columns[y]);
   if((kind==='error'||kind==='map')&&ys.length!==2){host.report(kind==='map'?'色圖請選兩欄：先點 Y，再點要用顏色表示的數值':'誤差圖請選兩欄：先點數值，再點誤差');return}
   if(kind==='error')p.traces.push({...make(ys[0]),display:'both',error:{from:'column',column:ys[1],show:'bars'}});
   else if(kind==='map')p.traces.push({...make(ys[0]),name:t.columns[ys[1]],map:{z:ys[1],show:'heat',colors:'viridis'}});
   else for(const y of ys)p.traces.push({...make(y),...(kind==='bars'?{display:'bars' as const}:kind==='histogram'?{bins:suggestedBins(t.rows.map(r=>r[y]))}:{})});
  }
  if(p.traces.length&&host.dispatch({type:'add',plot:p},p.id))this.chart();
 }
 private popover(from:HTMLElement,title:string,...rows:HTMLElement[]){const box=el('div','b-picker b-ask',el('b','',title),...rows);openPopover(from,box,'input,button',()=>box.querySelector('input'))}
 private ask(from:HTMLElement,title:string,value:string,hint:string,done:(v:string)=>boolean){
  const i=el('input','b-input');i.value=value;i.placeholder=hint;i.setAttribute('aria-label',title);const go=()=>{if(done(i.value.trim()))closePopover(true)};i.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go()}});this.popover(from,title,i,act('確定',go,'b-primary'));
 }
 /** New column, blank or computed; `at` edits the formula of one that exists. */
 private formula(from:HTMLElement,at?:number){
  const t=this.table0();if(!t)return;const own=at===undefined?undefined:t.edit?.columns[at-t.base.columns.length],field=(label:string,value:string,hint:string)=>{const i=el('input','b-input');i.value=value;i.placeholder=hint;i.setAttribute('aria-label',label);i.spellcheck=false;return i};
  const name=field('欄名',own?t.now.columns[at!]:'','欄名'),f=field('公式',own?.formula??'','例如 20*log10(B)，空白就是空欄');
  const go=()=>{const text=f.value.trim().replace(/^=\s*/,''),label=name.value.trim()||`欄 ${(at??t.now.columns.length)+1}`,column={name:label,...(text?{formula:text}:{})};
   const ok=this.change(own?'改公式':'新增一欄',(e,base)=>{const k=at===undefined?-1:at-base.columns.length;return {...e,columns:k<0?[...e.columns,column]:e.columns.map((c,i)=>i===k?column:c),names:e.names.filter(([i])=>i!==at),cells:text&&at!==undefined?e.cells.filter(c=>c[1]!==at):e.cells}});if(ok)closePopover(true)};
  for(const i of [name,f])i.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go()}});
  this.popover(from,own?'改公式':'新增一欄',name,f,el('p','b-note','欄用上方字母 A、B、C。可用 sqrt、log10、ln、exp、sin、abs、min、max'),act('確定',go,'b-primary'));f.focus();
 }
 private columnMenu(e:MouseEvent,c:number){
  const t=this.table0(),from=(e.currentTarget as HTMLElement).closest('th')?.querySelector('button')??this.grid.root,box=from.getBoundingClientRect(),name=this.list[c].name,sorted=this.view.sort?.column===c?this.view.sort:undefined,filter=this.view.filters.find(f=>f.column===c);
  const order=(sort:RowView['sort'])=>{this.view={...this.view,sort};this.table(true,true)},items:MenuItem[]=[{label:'選整欄',run:()=>this.grid.selectColumn(c)}];
  if(t){
   items.push({label:'當作 X 軸',checked:this.x===c,run:()=>{this.x=c;this.chosen=this.chosen.filter(v=>v!==c);this.table(true)}},'-',
    {label:'由小到大',checked:!!sorted&&!sorted.down,run:()=>order(sorted&&!sorted.down?undefined:{column:c,down:false})},{label:'由大到小',checked:!!sorted?.down,run:()=>order(sorted?.down?undefined:{column:c,down:true})},
    {label:filter?`篩選：${filter.text}`:'篩選',run:()=>this.ask(from,`只看「${name}」符合的列`,filter?.text??'','> 3、< -10 或 1..5',v=>{const old=this.view;this.view={...old,filters:[...old.filters.filter(f=>f.column!==c),...(v?[{column:c,text:v}]:[])]};try{this.table(true,true);return true}catch(x){this.view=old;this.table(true,true);this.host.report((x as Error).message);return false}})},'-',
    {label:'改欄名',run:()=>this.ask(from,'欄名',name,'欄名',v=>!!v&&this.change('改欄名',(q,base)=>{const k=c-base.columns.length;return k<0?{...q,names:[...q.names.filter(([i])=>i!==c),...(base.columns[c]===v?[]:[[c,v] as const])]}:{...q,names:q.names.filter(([i])=>i!==c),columns:q.columns.map((m,i)=>i===k?{...m,name:v}:m)}}))});
   if(c>=t.base.columns.length){items.push({label:'改公式',run:()=>this.formula(from,c)});if(c===t.now.columns.length-1)items.push({label:'移除這一欄',run:()=>{this.chosen=this.chosen.filter(v=>v!==c);if(this.x===c)this.x=0;this.change('移除一欄',q=>({...q,columns:q.columns.slice(0,-1),cells:q.cells.filter(v=>v[1]!==c),masked:q.masked.filter(v=>v[1]!==c),names:q.names.filter(([i])=>i!==c)}))}})}
  }
  openContextMenu(items,box.left,box.bottom+4,'欄位');
 }
 private cellMenu(e:MouseEvent){
  const q=this.grid.range,t=this.table0(),any=t?.edit?.masked.some(([r,c])=>{const k=this.rows?this.rows.indexOf(r):r;return k>=q.top&&k<=q.bottom&&c>=q.left&&c<=q.right});
  const {r:row,c:col}=this.grid.active,param=t?String(col):this.list[col]?.plot,id=this.files.selected,seen=row<(this.rows?.length??this.count())&&param!==undefined&&(!t||col!==this.x);
  openContextMenu([...(seen?[{label:'在圖上看這一點',run:()=>this.mark(id,{row:this.row(row),param:param!,sheet:this.sheet,x:this.x})},'-' as const]:[]),{label:'複製',shortcut:'Ctrl+C',run:()=>void navigator.clipboard?.writeText(this.grid.text(q)).catch(()=>this.host.report('請用 Ctrl+C 複製'))},
   ...(t?[{label:'貼上',shortcut:'Ctrl+V',run:()=>void navigator.clipboard?.readText().then(v=>this.paste(q.top,q.left,v)).catch(()=>this.host.report('請用 Ctrl+V 貼上'))},'-' as const,{label:'遮蔽壞點',run:()=>this.mask(q,true)},...(any?[{label:'取消遮蔽',run:()=>this.mask(q,false)}]:[]),{label:'清除',shortcut:'Delete',run:()=>{this.clear(q)}},
    ...(t.edit?[{label:'回到原始數值',run:()=>{const own=new Set([...this.cells(q)].map(String));this.change('回到原始數值',v=>({...v,cells:v.cells.filter(([r,c])=>!own.has(r+','+c)),masked:v.masked.filter(([r,c])=>!own.has(r+','+c))}))}}]:[])]:[])],e.clientX,e.clientY,'儲存格');
 }
 /** Formula line: what is selected on the left, what it adds up to on the right. */
 private line(){
  const t=this.table0(),q=this.grid.range,{r,c}=this.grid.active,n=this.rows?.length??this.count(),many=q.top!==q.bottom||q.left!==q.right,formula=t?.edit?.columns[c-t.base.columns.length]?.formula,y=this.row(r),masked=t?.edit?.masked.some(v=>v[0]===y&&v[1]===c);
  const v=r<n?this.value(y,c):null,text=formula?'='+formula:v===null||v===undefined?'':String(v),fx=entry('內容',text,s=>{if(formula){const f=s.trim().replace(/^=\s*/,'');if(!f||!this.change('改公式',e=>({...e,columns:e.columns.map((m,i)=>i===c-t!.base.columns.length?{...m,formula:f}:m)})))this.line()}else if(!this.write(r,c,s))this.line()});if(!t)fx.readOnly=true;
  const out=el('div','b-fx-sum');
  if(many){const all=function*(this:DataPage){for(let i=q.top;i<=Math.min(q.bottom,n-1);i++)for(let j=q.left;j<=q.right;j++){const k=this.row(i);if(!this.hidden(k,j))yield this.value(k,j)}}.call(this),s=(q.bottom-q.top+1)*(q.right-q.left+1)<=1_000_000?summary(all):null;if(s)for(const [k,w] of [['個數',String(s.count)],['平均',show(s.mean)],['標準差',show(s.sd)],['最小',show(s.min)],['最大',show(s.max)]])out.append(el('span','',k),el('b','',w))}
  else if(masked)out.append(el('span','','已遮蔽，不進圖表與計算'));
  if(this.rows)out.append(el('span','',`列出 ${this.rows.length} / ${this.count()} 列`),...(t&&this.view.filters.length?[act('遮蔽沒列出的',()=>{const keep=new Set(this.rows);this.change('遮蔽沒列出的列',e=>setMasked(e,t.now.rows.flatMap((_,i)=>keep.has(i)?[]:t.now.columns.flatMap((_,j)=>j===this.x?[]:[[i,j] as const])),true))},'b-link b-blue')]:[]),act(this.view.filters.length||this.issues?'全部列出':'原本順序',()=>{this.issues=false;this.view={filters:[]};this.table(true,true)},'b-link b-blue'));
  refill(this.strip,el('span','b-fx-at',columnLetter(c)+(y+1)),fx,out);
 }
 private count(){const t=this.table0(),s=this.source,d=s&&this.host.parsed(s.id);return t?t.now.rows.length:d?.net?.freqHz.length??0}
 private maskedSet=new Set<string>();private editedSet=new Set<string>();private hidden(r:number,c:number){return this.maskedSet.has(r+','+c)}
 /** A masked point keeps showing the number it hides. */
 private value(r:number,c:number):number|null|undefined{const t=this.table0Cache;if(!t)return this.list[c].value(r);if(!this.maskedSet.has(r+','+c))return t.now.rows[r]?.[c];const e=t.edit?.cells.find(v=>v[0]===r&&v[1]===c);return e?e[2]:t.base.rows[r]?.[c]}
 private table0Cache:ReturnType<DataPage['table0']>;
 update(){this.files.render();const key=this.files.selected+fingerprint(this.host);if(key!==this.shown){const same=this.shown.startsWith(this.files.selected);this.shown=key;this.table(same)}}
 /** Per row what is wrong with it, or nothing at all when every row is fine. */
 private states0(d:ParsedView,total:number):string[]{
  const n=d.net,w=n?n.ports**2:0,lost=new Set([...this.maskedSet].map(k=>Number(k.split(',')[0]))),out=Array.from({length:total},(_,r)=>{if(!n)return lost.has(r)?'有遮蔽':'';const q=n.quality?.at(r);if(q===DOUBTFUL)return '不可信';for(let k=0;k<w;k++)if(!n.mask.at(r*w+k))return '缺值';return q===WEAK?'誤差較大':''});
  return out.some(Boolean)?out:[];
 }
 private table(keep=false,reorder=false){
  const host=this.host,s=this.source,d=s&&host.parsed(s.id);
  if(!s||!d){this.table0Cache=undefined;refill(this.body,el('div','b-empty',el('h2','','把量測檔拖到這裡'),el('p','','S1P 到 S16P、CSV、TXT、XLSX，或直接貼上試算表的數據'),el('div','b-actions',act('匯入量測檔',()=>press('file'),'b-primary'),act('空白表格',()=>void this.fresh()),act('示範資料',()=>void this.host.project.demo()))));return}
  const t=this.table0Cache=this.table0();this.maskedSet=new Set(t?.edit?.masked.map(([r,c])=>r+','+c));this.editedSet=new Set(t?.edit?.cells.map(([r,c])=>r+','+c));
  if(d.net)this.list=networkColumns(d,this.format).list;else this.list=t!.now.columns.map((name,i)=>({name,value:r=>t!.now.rows[r]?.[i]}));
  const width=this.list.length;this.chosen=this.chosen.filter(c=>c<width);if(this.x>=width)this.x=0;this.view.filters=this.view.filters.filter(f=>f.column<width);if(this.view.sort&&this.view.sort.column>=width)delete this.view.sort;
  // Typing a number does not make its row jump away; the order is worked out again only when asked for.
  const total=this.count();this.states=this.states0(d,total);if(!this.states.length)this.issues=false;if(!t)this.rows=null;else if(!this.view.sort&&!this.view.filters.length)this.rows=null;else if(reorder||!keep||!this.rows)this.rows=visibleRows(t.now,this.view);else{const seen=this.rows.filter(r=>r<total),known=this.known;for(let r=known;r<total;r++)seen.push(r);this.rows=seen}
  this.known=total;if(this.issues)this.rows=(this.rows??this.states.map((_,r)=>r)).filter(r=>this.states[r]);
  const right=el('div','b-actions');
  if(d.net)right.append(choice('數值格式',[['db','幅度 dB'],['angle','幅度與相位'],['complex','實部與虛部']] as const,this.format,v=>{this.format=v;this.chosen=[];this.table()}),act('轉成表格',()=>void this.convert()));
  if(d.sheets&&d.sheets.length>1)right.append(choice('工作表',d.sheets.map((q,i)=>[String(i),q.name??'工作表 '+(i+1)] as const),String(this.sheet),v=>{this.sheet=Number(v);this.x=0;this.chosen=[];this.view={filters:[]};this.table()}));
  right.append(act('曲線運算',()=>this.curve(s.id)));
  if(!d.net)right.append(act('其他圖',e=>{const r=(e.currentTarget as HTMLElement).getBoundingClientRect();openContextMenu([{label:'長條圖',run:()=>this.plot('bars')},{label:'分布圖',run:()=>this.plot('histogram')},{label:'誤差圖',run:()=>this.plot('error')},{label:'色圖',run:()=>this.plot('map')}],r.left,r.bottom+6,'其他圖')}));
  right.append(act(this.chosen.length?`畫 ${this.chosen.length} 欄`:'畫成圖表',()=>this.plot(),'b-primary'));
  const e=t?.edit,parts=e?[e.cells.length?`改了 ${e.cells.length} 格`:'',e.masked.length?`遮蔽 ${e.masked.length} 點`:'',e.columns.length?`加了 ${e.columns.length} 欄`:''].filter(Boolean):[];
  refill(this.head,el('div','',el('h1','',shortName(s)),el('p','',describe(host,s)+(parts.length?'　'+parts.join('　'):''),parts.length?act('回到原始檔',()=>{this.change('回到原始檔',v=>({...v,cells:[],masked:[],rows:0,columns:[],names:[]}))},'b-link b-blue b-back'):null)),right);
  const model:GridModel={editable:!!t,rows:this.rows?.length??total,status:this.states.length?{text:r=>this.states[this.row(r)]||'正常',tone:r=>{const s=this.states[this.row(r)];return !s?'':s==='不可信'?'bad':'warn'},only:this.issues,toggle:()=>{this.issues=!this.issues;this.table(false,true)}}:undefined,columns:this.list.map((c,i)=>({name:c.name,letter:columnLetter(i),mark:t&&i===this.x?'X':this.view.filters.some(f=>f.column===i)?'篩選':this.view.sort?.column===i?(this.view.sort.down?'↓':'↑'):undefined,locked:!!t?.edit?.columns[i-t.base.columns.length]?.formula})),
   rowName:r=>String(this.row(r)+1),value:(r,c)=>this.value(this.row(r),c),state:(r,c)=>{const k=this.row(r)+','+c;return this.maskedSet.has(k)?'masked':this.editedSet.has(k)?'edited':''}};
  this.hint.hidden=!t||!guessedColumns(t.now.columns);
  if(this.grid.root.parentElement!==this.body)refill(this.body,this.head,this.strip,this.hint,this.grid.root);
  this.grid.update(model,new Set(this.chosen),keep);this.line();
 }
 private known=0;
}
const editIds=new WeakMap<object,number>();let editCount=0;
const editId=(e:TableEdits|undefined)=>{if(!e)return '';let k=editIds.get(e);if(!k)editIds.set(e,k=++editCount);return '#'+k};
const fingerprint=(h:BenchHost)=>h.sources().map(s=>s.id+(s.alias??'')+editId(s.edits)).join();
