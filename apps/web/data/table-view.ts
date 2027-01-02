import {icon} from '../frame/icons';
import {cellOf,columnName,listed,listedAll,type DatasetView,type ParsedView} from '../../../packages/model/dataset';
import type {Source} from '../../../packages/model/source';
import {EDIT_LIMITS,type ColumnFormat,type SheetEdit,type TableEdits} from '../../../packages/model/table-edit';
import {addColumns,changeRows,changeSheet,linedUp,rowShift,columnLetter,columnOrder,dropColumns,formulaKept,formulaShown,moveCells,moveColumn,type MovedCell,readClipboard,setCellFormulas,setCells,shiftFormula,setHead,setMasked,setFormat,setWidth,showAllColumns} from '../../../packages/app/table-edits';
import {forOneCell,parseCellFormula} from '../../../packages/analysis/cell-formula';
import {suggestedBins} from '../../../packages/chart/extras';
import {csvCell} from '../../../packages/format/csv';
import {openContextMenu,type MenuItem} from '../menu';
import {FindCells,type Spot} from './find-cells';
import {formulaHelp} from './formula-help';
import {Grid,show,written,type GridModel,type Range} from './grid';
import {summary,visibleRows,type RowView} from './view';
import type {Group} from '../frame/ribbon';
import type {Pane} from '../frame/windows';
import {act,choice,el,entry,refill} from '../dom';
import {amount,row} from '../style-buttons';
import {columnTrace,describe,followed,guessedColumns,networkTrace,newPlot,plotFile,shortName,type NewTrace} from '../files';
import type {Plot} from '../../../packages/model/plot';
import {DOUBTFUL,WEAK} from '../../../packages/model/network';
import {closePopover,openPopover} from '../popover';
import type {BenchHost} from '../host';

type Format='db'|'angle'|'complex';
interface Column {/** Its number in the data. */at:number;name:string;value:(row:number)=>number|string|null|undefined;plot?:string}
function networkColumns(d:ParsedView,format:Format):{list:Column[];rows:number}{
 const n=d.net!,list:Column[]=[{at:0,name:'頻率 (GHz)',value:r=>n.freqHz.at(r)!/1e9}];
 for(let i=0;i<n.ports;i++)for(let j=0;j<n.ports;j++){
  const at=(r:number)=>r*n.ports*n.ports+i*n.ports+j,ok=(r:number)=>!!n.mask.at(at(r)),re=(r:number)=>ok(r)?n.data.at(2*at(r))!:null,im=(r:number)=>ok(r)?n.data.at(2*at(r)+1)!:null,name=`S${i+1}${n.ports>9?',':''}${j+1}`,plot=`${i},${j}`;
  const db=(r:number)=>ok(r)?20*Math.log10(Math.hypot(re(r)!,im(r)!)):null,deg=(r:number)=>ok(r)?Math.atan2(im(r)!,re(r)!)*180/Math.PI:null;
  if(format==='complex')list.push({at:list.length,name:name+' 實部',value:re,plot},{at:list.length+1,name:name+' 虛部',value:im,plot});
  else{list.push({at:list.length,name:name+' (dB)',value:db,plot});if(format==='angle')list.push({at:list.length,name:name+' (°)',value:deg,plot})}
 }
 return {list,rows:n.freqHz.length};
}
/** One value of a file: its row, and the parameter `i,j` or the column it belongs to. */
export interface TablePlace{readonly row:number;readonly param:string;readonly sheet:number;readonly x:number}
/** What the page around a table does for it. */
export interface TableOwner{/** Selection or content changed. */changed():void;open(id:string):TableView;plotted():void;/** Opens the tool for curves, when the program has it. */curve?(file:string):void;mark(id:string,at:TablePlace):void;/** A column pulled out of `own` onto a chart. */lift(e:PointerEvent,label:string,make:(p:Plot)=>NewTrace[],own:HTMLElement):void}
/** Turns text or an empty sheet into a file of the project. */
export async function freshTable(host:BenchHost,text?:string):Promise<string|undefined>{
 let csv:string,name:string;
 if(text===undefined){const used=new Set(host.sources().flatMap(s=>{const d=host.original(s.id);return d?.table&&d.table.columns.join()==='A,B'?[d.table.rows.length]:[]}));let n=20;while(used.has(n))n++;csv='A,B\n'+',\n'.repeat(n);name=used.size?`新表格 ${used.size+1}.csv`:'新表格.csv'}
 else{let p:ReturnType<typeof readClipboard>;try{p=readClipboard(text)}catch(e){host.report((e as Error).message);return undefined}
  const seen=new Set<string>(),head=p.rows[0].map((_,i)=>{let h=p.header?.[i]||'欄 '+(i+1),k=2;const own=h;while(seen.has(h))h=`${own} ${k++}`;seen.add(h);return h});csv=[head.map(csvCell).join(),...p.rows.map(r=>r.map(v=>v===null?'':typeof v==='number'?String(v):csvCell(v)).join())].join('\n')+'\n';name='貼上的數據.csv'}
 return host.addFile(name,csv);
}
/** The numbers of one file in a window, worked on like a spreadsheet. Changes are kept beside the file. */
export class TableView implements Pane{
 readonly root=el('div','b-table-area');readonly icon='data';readonly facts=el('div','w-facts');private readonly strip=el('div','b-fx');private readonly hint=el('p','b-note b-hint','第一列就是數據，所以欄名是暫定的；全部列都保留。');private readonly sums=el('div','b-fx-sum');private readonly grid:Grid;
 private format:Format='db';private sheet=0;private x=0;private chosen:number[]=[];private shown='';private view:RowView={filters:[]};private rows:number[]|null=null;private list:Column[]=[];
 constructor(private readonly host:BenchHost,readonly id:string,private readonly owner:TableOwner){
  this.grid=new Grid({selected:()=>this.line(),write:(r,c,text)=>this.write(r,c,text),beyond:(r,c,text)=>this.beyond(r,c,text),clear:q=>this.clear(q),move:(q,to,copy)=>this.move(q,to,copy),formula:()=>{const i=this.strip.querySelector('input');return document.activeElement===i?i:null},lift:(e,c)=>this.lift(e,c),say:t=>this.host.report(t),find:r=>this.find(r),paste:(r,c,text)=>this.paste(r,c,text),menu:(e,c)=>c===null?this.cellMenu(e):this.columnMenu(e,c),pick:c=>{this.chosen=[...c]},
   addColumn:()=>this.add(),addRow:()=>this.addRows(),insertRows:(r,n)=>this.addRows(r,n),dropRows:(a,b)=>this.dropRows(a,b),rowMenu:e=>this.rowMenu(e),insertColumn:c=>this.add(c),dropColumns:(a,b)=>this.drop(a,b),moveColumn:(a,b)=>{this.change('移動欄位',(e,base)=>moveColumn(base,e,a,b))},rename:(c,v,line)=>line==='name'?this.rename(c,v):this.change(line==='unit'?'改單位':'改註解',e=>setHead(e,line==='unit'?'units':'notes',this.at(c),v)),resize:(c,w)=>{this.change('調整欄寬',e=>setWidth(e,this.list[c].at,w),true)},fill:(q,down)=>this.fill(q,down),series:(q,to,other)=>this.series(q,to,other),filter:c=>this.filter(c)});
  this.root.append(this.strip,this.finder.root,this.hint,this.grid.root);this.facts.append(el('span'),this.sums);
 }
 title(){const s=this.source;return s?shortName(s):''}
 fit(){if(!this.shown)this.update()}
 dispose(){this.grid.dispose()}
 focus(){this.grid.root.focus({preventScroll:true})}
 /** Go to one value, listed or not. */
 reveal(at:TablePlace){
  this.issues=false;this.view={filters:[]};this.chosen=[];this.sheet=at.sheet;this.x=at.x;this.table();const c=this.host.parsed(this.id)?.net?this.list.findIndex(q=>q.plot===at.param):this.list.findIndex(q=>q.at===Number(at.param));this.grid.select(at.row,Math.max(0,c));this.focus();
 }
 /** Only the rows with something wrong. */private issues=false;
 private states:string[]=[];
 private get source():Source|undefined{return this.host.sources().find(s=>s.id===this.id)}
 /** The sheet on screen with the user's changes, and the same sheet as it was imported. */
 private table0():{s:Source;now:DatasetView;file:DatasetView;base:DatasetView;edit:SheetEdit|undefined}|undefined{
  const s=this.source,d=s&&this.host.parsed(s.id),o=s&&this.host.original(s.id);if(!s||!d||!o||d.net||o.net)return undefined;
  const file=o.sheets?.[this.sheet]??o.table,edit=s.edits?.find(e=>e.sheet===this.sheet);return {s,now:d.sheets?.[this.sheet]??d.table,file,base:linedUp(file,edit?.lines),edit};
 }
 private change(action:string,make:(e:SheetEdit,base:DatasetView)=>SheetEdit,quiet=false,moved?:(r:number)=>number|null):boolean{
  const t=this.table0();if(!t){void this.copy(v=>v.change(action,make,quiet,moved));return true}
  let next:TableEdits|undefined;try{next=changeSheet(t.s.edits,this.sheet,e=>make(e,t.base))}catch(e){this.host.report((e as Error).message);return false}
  const refused=this.host.editTables(new Map([[t.s.id,next]]),action,moved&&{source:t.s.id,sheet:this.sheet,to:moved});if(refused){this.host.report(refused);return false}if(!quiet)this.host.report(action,true);return true;
 }
 /** A measured file stays as it is: the first change makes a table of it and goes on there. */
 private async copy(work:(v:TableView)=>void){const at=this.grid.active,{view,rows}=this,v=await this.convert();if(!v)return;if(rows){v.view=structuredClone(view);v.rows=[...rows];v.known=v.count();v.table(true)}v.grid.select(at.r,at.c);v.focus();work(v);this.host.report('原始檔不變，改的是另存的表格「'+v.title()+'」')}
 private row(r:number){return this.rows?this.rows[r]??this.count()+r-this.rows.length:r}
 private write(r:number,c:number,text:string):boolean{
  const t=text.trim();if(!t)return this.clear([{top:r,bottom:r,left:c,right:c}]);if(t.startsWith('='))return this.setFormula(r,c,t);
  const q=readClipboard(t).rows,v=q.length===1&&q[0].length===1&&q[0][0]!==null?q[0][0]:t;
  return this.change('改數值',(e,base)=>setCells(base,e,[[this.row(r),this.at(c),v]]));
 }
 /** The edit with enough columns to reach column `c`; the new ones are named by their number. */
 private wide(base:DatasetView,e:SheetEdit,c:number):SheetEdit{
  const names=this.names(base,e),used=new Set([...names,...this.wordNames(base,e).values()]);let k=names.length;
  const extra=Array.from({length:Math.max(0,c+1-columnOrder(base,e).length)},()=>{let name='';do name='欄 '+(++k);while(used.has(name));used.add(name);return {name}});return extra.length?addColumns(base,e,extra):e;
 }
 /** Writes past the last column or row; what lies between stays empty. */
 private beyond(r:number,c:number,text:string):boolean{
  const run=(v:TableView):boolean=>{const f=text.trim().startsWith('='),q=f?null:readClipboard(text.trim()).rows,one=q?.length===1&&q[0].length===1&&q[0][0]!==null?q[0][0]:text.trim();
   const ok=f?(c<v.list.length||v.change('新增欄位',(e,base)=>v.wide(base,e,c),true))&&(v.update(),v.setFormula(r,c,text)):v.change('輸入數值',(e,base)=>{const next=v.wide(base,e,c);return setCells(base,next,[[v.row(r),columnOrder(base,next)[c],one]])});v.update();return ok};
  if(this.table0())return run(this);void this.copy(v=>{if(run(v))v.grid.select(r,c)});return true;
 }
 private *cells(q:Range):Generator<[number,number]>{const n=this.count();for(let r=q.top;r<=q.bottom;r++){const y=this.row(r);if(y<n) for(let c=q.left;c<=Math.min(q.right,this.list.length-1);c++)yield [y,this.at(c)]}}
 private at(c:number){return this.list[c].at}
 private fill(q:Range,down:boolean){
  const top=down&&q.top===q.bottom?q.top-1:q.top,left=!down&&q.left===q.right?q.left-1:q.left;if(top<0||left<0)return;const out:(readonly [number,number,number|string|null])[]=[],formulas:(readonly [number,number,string])[]=[];
  this.change(down?'向下填滿':'向右填滿',(e,base)=>{const names=this.names(base,e),order=columnOrder(base,e);
   for(let r=down?top+1:q.top;r<=q.bottom;r++)for(let c=down?q.left:left+1;c<=q.right;c++){const from:[number,number]=[this.row(down?top:r),this.at(down?c:left)],to:[number,number]=[this.row(r),this.at(c)],own=this.cellFormula(...from);
    if(own===undefined)out.push([...to,this.value(...from)??null]);else formulas.push([...to,formulaKept(shiftFormula(own,names,to[0]-from[0],down?0:c-left),names,order)])}
   const next=out.length?setCells(base,e,out):e;return formulas.length?setCellFormulas(base,next,formulas):next});
 }
 /** Carry on over `to` what stands in `q`: two or more even steps go on, a single number, words and anything else repeat, formulas move along. */
 private series(q:Range,to:Range,other:boolean){
  const out:(readonly [number,number,number|string|null])[]=[],formulas:(readonly [number,number,string])[]=[],upright=to.top!==q.top||to.bottom!==q.bottom,[a,b,lo,hi]=upright?[q.top,q.bottom,to.top,to.bottom]:[q.left,q.right,to.left,to.right],n=b-a+1;
  const ok=this.change('填滿',(e,base)=>{const names=this.names(base,e),order=columnOrder(base,e);
   for(let k=upright?q.left:q.top;k<=(upright?q.right:q.bottom);k++){
    const cell=(i:number):[number,number]=>upright?[this.row(i),this.at(k)]:[this.row(k),this.at(i)],own=Array.from({length:n},(_,i)=>this.value(...cell(a+i))??null),kept=Array.from({length:n},(_,i)=>this.cellFormula(...cell(a+i)));
    const numbers=own.every((v):v is number=>typeof v==='number'&&Number.isFinite(v))&&!kept.some(Boolean),step=!numbers?0:n>1?(own[n-1] as number-(own[0] as number))/(n-1):1,size=numbers?Math.max(...own.map(v=>Math.abs(v as number)),Math.abs(step)):0,even=numbers&&own.every((v,i)=>Math.abs((v as number)-(own[0] as number)-step*i)<=size*1e-9),counts=even&&(n>1?!other:other);
    for(let i=lo;i<=hi;i++){if(i>=a&&i<=b)continue;const d=i-a,at=((d%n)+n)%n,f=kept[at],where=cell(i);if(f!==undefined)formulas.push([...where,formulaKept(shiftFormula(f,names,upright?where[0]-cell(a+at)[0]:0,upright?0:d-at),names,order)]);else out.push([...where,counts?Number(((own[0] as number)+step*d).toPrecision(12)):own[at]])}
   }
   const next=out.length?setCells(base,e,out):e;return formulas.length?setCellFormulas(base,next,formulas):next});
  if(ok&&this.table0())this.grid.choose(to);
 }
 private all(q:readonly Range[]):[number,number][]{return [...new Map(q.flatMap(k=>[...this.cells(k)]).map(p=>[p.join(),p] as const)).values()]}
 private clear(q:readonly Range[]):boolean{const list=this.all(q);return !list.length||this.change('清除數值',(e,base)=>setCells(base,e,list.map(([r,c])=>[r,c,null] as const)))}
 /** Cells pulled elsewhere, or copied there with Ctrl held. A copied formula reads the cells beside its new place, a moved one the same as before. */
 private move(q:Range,to:Range,copy:boolean){
  const dy=to.top-q.top,dx=to.left-q.left,run=(v:TableView)=>{if(v.change(copy?'複製儲存格':'搬移儲存格',(e,base)=>{const names=v.names(base,e),order=columnOrder(base,e),list:MovedCell[]=[];
   for(let r=q.top;r<=q.bottom;r++)for(let c=q.left;c<=q.right;c++){const from:[number,number]=[v.row(r),v.at(c)],at:[number,number]=[v.row(r+dy),v.at(c+dx)],shown=v.cellFormula(...from);list.push({from,to:at,value:v.value(...from)??null,formula:shown===undefined?undefined:formulaKept(copy?shiftFormula(shown,names,at[0]-from[0],dx):shown,names,order)})}
   return moveCells(base,e,list,copy)}))v.grid.choose(to)};
  if(this.table0())run(this);else void this.copy(run);
 }
 /** A column on its way to a chart; the others that are chosen come along. */
 private lift(e:PointerEvent,c:number){
  const s=this.source,d=s&&this.host.parsed(s.id);if(!s||!d)return;const many=this.chosen.includes(c)&&this.chosen.length>1?this.chosen:[c],list=many.map(k=>this.list[k]).filter(q=>q&&(d.net?!!q.plot:q.at!==this.x&&!this.wordy(q.at)));if(!list.length)return;
  const net=!!d.net,t=this.table0()?.now,sheet=this.sheet,x=this.x;this.owner.lift(e,list.length>1?`${list.length} 欄`:list[0].name,p=>{const others=p.traces.some(o=>o.sourceId!==s.id),tail=others?' '+shortName(s):'';if(net)return [...new Set(list.map(q=>q.plot!))].map(k=>{const [i,j]=k.split(',').map(Number);return networkTrace(this.host,p,s,i,j)});return t?list.map(q=>columnTrace(this.host,p,s,sheet,x,q.at,t.columns[q.at]+tail)):[]},this.root.closest<HTMLElement>('.w-win')??this.root);
 }
 private readonly finder=new FindCells({chosen:()=>this.grid.ranges.length>1||this.grid.range.top!==this.grid.range.bottom,leave:()=>this.focus(),report:t=>this.host.report(t),show:p=>this.grid.select(p.r,p.c),mark:all=>this.grid.mark(all),
  cells:inside=>this.readable(inside?this.kept??=this.grid.ranges:undefined),replace:(at,make)=>this.replace(at,make)});
 private kept:readonly Range[]|undefined;
 find(replace:boolean){this.kept=undefined;this.finder.open(replace)}
 private *readable(only?:readonly Range[]):Generator<readonly [Spot,readonly string[]]>{
  const n=this.rows?.length??this.count(),forms=new Map(this.table0()?.edit?.formats),cells=(only??[{top:0,left:0,bottom:n-1,right:this.list.length-1}]);
  for(const q of cells)for(let r=q.top;r<=Math.min(q.bottom,n-1);r++)for(let c=q.left;c<=Math.min(q.right,this.list.length-1);c++){const v=this.value(this.row(r),this.at(c));if(v===null||v===undefined||v==='')continue;const f=this.cellFormula(this.row(r),this.at(c));yield [{r,c},[...(f===undefined?[String(v)]:['='+f]),written(v,forms.get(this.at(c)))]]}
 }
 private replace(at:readonly Spot[],make:(text:string)=>string):number{
  if(!this.table0()){void this.copy(v=>{v.replace(at,make)});return 0}
  const out:(readonly [number,number,number|string|null])[]=[],formulas:(readonly [number,number,string])[]=[];let left=0;
  const ok=this.change('取代',(e,base)=>{const names=this.names(base,e),order=columnOrder(base,e),form=new Map(e.formats);
   for(const {r,c} of at){const y=this.row(r),k=this.at(c);if(e.columns[k-base.columns.length]?.formula){left++;continue}const f=this.cellFormula(y,k),v=this.value(y,k),old=f===undefined?String(v??''):'='+f;let next=make(old);if(next===old&&f===undefined)next=make(written(v,form.get(k)).replace(/−/g,'-'));if(next===old)continue;
    if(next.trim().startsWith('='))formulas.push([y,k,formulaKept(next.trim().slice(1),names,order)]);else{const q=readClipboard(next.trim()||' ').rows[0]?.[0]??null;out.push([y,k,next.trim()?q??next.trim():null])}}
   const cells=out.length?setCells(base,e,out):e;return formulas.length?setCellFormulas(base,cells,formulas):cells},true);
  if(left)this.host.report(`${left} 格在公式欄裡，沒有取代`);return ok?out.length+formulas.length:0;
 }
 private mask(q:readonly Range[],on:boolean){const one=q.every(k=>k.left===k.right),list=this.all(q).filter(([,c])=>!this.wordy(c)&&(c!==this.x||one));if(!list.length)return;this.change(on?'遮蔽':'取消遮蔽',e=>setMasked(e,list,on))}
 private paste(r:number,c:number,text:string){
  if(!text.trim())return;let p:ReturnType<typeof readClipboard>;try{p=readClipboard(text)}catch(e){this.host.report((e as Error).message);return}
  if(p.rows.length*p.rows[0].length>EDIT_LIMITS.cells){void freshTable(this.host,text).then(id=>id&&this.owner.open(id));return}
  const rowsAt=p.rows.map((_,i)=>this.row(r+i));
  this.change(`貼上 ${p.rows.length} 列`,(e,base)=>{
   let next=this.wide(base,e,c+p.rows[0].length-1);const used=new Set([...this.names(base,next),...this.wordNames(base,next).values()]), order=columnOrder(base,next);
   if(p.header&&r===0){const own=p.header.map((h,i)=>[order[c+i],h] as const).filter(([,h])=>h&&!used.has(h));next={...next,names:[...next.names.filter(([i])=>!own.some(([j])=>j===i)),...own]}}
   return setCells(base,next,p.rows.flatMap((row,i)=>row.map((v,j)=>[rowsAt[i],order[c+j],v] as const)));
  });
 }
 private names(base:DatasetView,e:SheetEdit){const out=[...base.columns,...e.columns.map(q=>q.name)];for(const [i,n] of e.names)if(i>=0)out[i]=n;return out}
 private wordNames(base:DatasetView,e:SheetEdit){return new Map((base.texts??[]).map(x=>[x.id,e.names.find(([i])=>i===x.id)?.[1]??x.name] as const))}
 private wordy(c:number){return !!this.table0Cache?.now.texts?.some(x=>x.id===c)}
 /** A new empty column, at the right end or before column `at`; its name is ready to be typed. */
 private add(at?:number){
  let where=0;const run=(v:TableView)=>{const ok=v.change(at===undefined?'新增一欄':'插入一欄',(e,base)=>{const used=new Set([...v.names(base,e),...v.wordNames(base,e).values()]);let k=used.size+1;while(used.has('欄 '+k))k++;where=at??columnOrder(base,e).length;return addColumns(base,e,[{name:'欄 '+k}],at)});if(ok){v.update();v.grid.select(0,where);v.grid.rename(where)}};
  if(this.table0())run(this);else void this.copy(run);
 }
 /** Empty rows before row `at` of the list, or below the last one. */
 private addRows(at?:number,count=1){
  const run=(v:TableView)=>{const total=v.count(),y=at===undefined?total:v.row(at);if(v.change(count>1?`加入 ${count} 列`:'加入一列',(e)=>changeRows(v.table0()!.file,e,y,count),false,rowShift(y,count))){v.update();v.grid.select(at??v.count()-1,0)}};
  if(this.table0())run(this);else void this.copy(run);
 }
 private dropRows(a:number,b:number){
  const run=(v:TableView)=>{const list=[...new Set(Array.from({length:b-a+1},(_,i)=>v.row(a+i)))].filter(r=>r<v.count()).sort((x,y)=>y-x);if(!list.length)return;
   // Rows next to each other go at once, from the bottom up.
   const runs:[number,number][]=[];for(const r of list){const l=runs.at(-1);if(l&&l[0]===r+1){l[0]=r;l[1]++}else runs.push([r,1])}
   v.change(list.length>1?`刪除 ${list.length} 列`:'刪除一列',e=>runs.reduce((q,[r,n])=>changeRows(v.table0()!.file,q,r,-n),e),false,r=>runs.reduce<number|null>((k,[at,n])=>k===null?null:rowShift(at,-n)(k),r))};
  if(this.table0())run(this);else void this.copy(run);
 }
 private drop(a:number,b:number){
  const list=this.list.slice(a,b+1).map(c=>c.at);if(!list.length)return;const run=(v:TableView)=>{if(list.includes(v.x)&&v.list.length>list.length)v.x=v.list.find(c=>!list.includes(c.at))!.at;const used=(c:number)=>v.host.plots().some(p=>p.traces.some(t=>t.sourceId===v.id&&t.mode.startsWith(`table:${v.sheet}:`)&&(Number(t.param)===c||Number(t.mode.split(':')[2])===c||t.error?.from==='column'&&t.error.column===c||t.map?.z===c)));
   v.change(list.length>1?`刪除 ${list.length} 欄`:'刪除一欄',(e,base)=>dropColumns(base,e,new Set(list),used))};if(this.table0())run(this);else void this.copy(run);
 }
 private rename(c:number,v:string):boolean{const k=this.at(c);return this.change('改欄名',(q,base)=>{const n=k-base.columns.length;if(this.names(base,q).some((m,i)=>m===v&&i!==k)||[...this.wordNames(base,q)].some(([i,m])=>m===v&&i!==k))throw Error('已經有「'+v+'」這一欄');return n<0?{...q,names:[...q.names.filter(([i])=>i!==k),...(columnName(base,k)===v?[]:[[k,v] as const])]}:{...q,names:q.names.filter(([i])=>i!==k),columns:q.columns.map((m,i)=>i===n?{...m,name:v}:m)}})}
 /** `=B2/B$1` belongs to its cell. `=B*2`, without any row number, makes the whole column follow it when the user added that column. */
 private setFormula(r:number,c:number,text:string):boolean{
  const k=this.at(c),f=text.trim().replace(/^=\s*/,'');if(!f)return false;
  const t=this.table0();let one=true;if(t)try{one=forOneCell(parseCellFormula(f),t.now.columns)}catch(x){this.host.report((x as Error).message);return false}
  if(one)return this.change('單格公式',(e,base)=>setCellFormulas(base,e,[[this.row(r),k,formulaKept(f,this.names(base,e),columnOrder(base,e))]]));
  return this.change('公式欄',(e,base)=>{const n=k-base.columns.length;if(n<0)throw Error('檔案原有的欄不能整欄改成公式；請先新增一欄，或加上列號只算這一格');const formula=formulaKept(f,this.names(base,e),columnOrder(base,e));return {...e,columns:e.columns.map((m,i)=>i===n?{...m,formula}:m),...without(e,k)}});
 }
 private cellFormula(r:number,k:number):string|undefined{const t=this.table0Cache,f=t?.edit?.formulas?.find(v=>v[0]===r&&v[1]===k)?.[2];return f&&t?formulaShown(f,t.now.columns,columnOrder(t.base,t.edit)):undefined}
 private shownFormula(k:number):string|undefined{const t=this.table0(),f=t?.edit?.columns[k-t.base.columns.length]?.formula;return f&&t?formulaShown(f,t.now.columns,columnOrder(t.base,t.edit)):undefined}
 async convert():Promise<TableView|undefined>{
  const s=this.source,d=s&&this.host.parsed(s.id);if(!s||!d?.net)return undefined;const {list,rows}=networkColumns(d,this.format),cell=(v:number|string|null|undefined)=>typeof v!=='number'||!Number.isFinite(v)?'':String(v);
  const bad=(r:number)=>d.net!.quality?.at(r)===DOUBTFUL,lost=Array.from({length:rows},(_,r)=>r).filter(bad).length;
  // A table cannot say that a value is doubtful, so such a row keeps only its frequency.
  const lines=[list.map(c=>csvCell(c.name)).join()];for(let r=0;r<rows;r++)lines.push(list.map((c,k)=>k&&bad(r)?'':cell(c.value(r))).join());const id=await this.host.addFile(shortName(s)+' 表格.csv',lines.join('\n')+'\n');if(!id)return undefined;const v=this.owner.open(id);if(lost)this.host.report(`${lost} 個不可信的頻率留空`);return v;
 }
 plot(kind:'line'|'bars'|'histogram'|'error'|'map'='line'){
  const host=this.host,s=this.source,d=s&&host.parsed(s.id);if(!s||!d)return;
  const picked=this.chosen.map(c=>this.list[c]).filter(c=>c&&(d.net?!!c.plot:c.at!==this.x&&!this.wordy(c.at)));
  if(!picked.length&&kind==='line'&&(d.net||!this.x&&!this.sheet)){if(plotFile(host,s))this.owner.plotted();return}
  const p=newPlot(host,'xy',shortName(s)),t=this.table0()?.now;
  if(d.net){for(const k of new Set(picked.map(c=>c.plot!))){const [i,j]=k.split(',').map(Number);p.traces.push(networkTrace(host,p,s,i,j))}}
  else if(t){
   const ys=picked.length?picked.map(c=>c.at):listed(t).filter(i=>i!==this.x).slice(0,kind==='line'?3:kind==='bars'?1:2),make=(y:number)=>{const {axis,...one}=columnTrace(host,p,s,this.sheet,this.x,y,t.columns[y]);return axis&&kind==='line'?{...one,axis}:one};
   if((kind==='error'||kind==='map')&&ys.length!==2){host.report(kind==='map'?'色圖要兩欄：先點 Y 欄，按住 Ctrl 再點要用顏色表示的欄':'誤差圖要兩欄：先點數值欄，按住 Ctrl 再點誤差欄');return}
   if(kind==='error')p.traces.push({...make(ys[0]),display:'both',error:{from:'column',column:ys[1],show:'bars'}});
   else if(kind==='map')p.traces.push({...make(ys[0]),name:t.columns[ys[1]],map:{z:ys[1],show:'heat',colors:'viridis'}});
   else for(const y of ys)p.traces.push({...make(y),...(kind==='bars'?{display:'bars' as const}:kind==='histogram'?{bins:suggestedBins(t.rows.map(r=>r[y]))}:{})});
  }
  if(p.traces.length&&host.dispatch({type:'add',plot:p},p.id))this.owner.plotted();
 }
 private popover(from:HTMLElement,title:string,...rows:HTMLElement[]){const box=el('div','b-picker b-ask',el('b','',title),...rows);openPopover(from,box,'input,button',()=>box.querySelector('input'))}
 private ask(from:HTMLElement,title:string,value:string,hint:string,done:(v:string)=>boolean){
  const i=el('input','b-input');i.value=value;i.placeholder=hint;i.setAttribute('aria-label',title);const go=()=>{if(done(i.value.trim()))closePopover(true)};i.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go()}});this.popover(from,title,i,act('確定',go,'b-primary'));
 }
private readonly formats=new Map<string,ColumnFormat>();
 /** How many digits are shown. A measurement keeps this with the window, a table with the project. */
 private digits(columns:number[],from:HTMLElement){
  const t=this.table0(),at=columns.map(c=>this.at(c)),names=columns.map(c=>this.list[c].name),now=()=>t?this.table0()?.edit?.formats?.find(f=>f[0]===at[0])?.[1]:this.formats.get(names[0]);
  const set=(f:ColumnFormat|undefined)=>{if(t)this.change('數字格式',e=>setFormat(e,at,f),true);else{for(const n of names)if(f)this.formats.set(n,f);else this.formats.delete(n);this.table()}};
  const box=el('div','b-picker b-look'),draw=()=>{const f=now();refill(box,row('寫法',choice('數字寫法',[['','自動'],['fixed','固定小數'],['digits','有效位數'],['sci','科學記號']] as ['' |ColumnFormat['style'],string][],f?.style??'',v=>{set(v?{style:v,digits:f?.digits??(v==='digits'?5:3)}:undefined);draw()})),...(f?[row(f.style==='digits'?'共幾位':'小數位數',amount('數字位數',f.digits,f.style==='digits'?1:0,15,v=>{set({style:f.style,digits:Math.round(v)});draw()},w=>this.host.report(w)))]:[]))};
  box.setAttribute('role','dialog');box.setAttribute('aria-label','數字格式');draw();openPopover(from,box,'select,input,button',()=>box.querySelector('select'));
 }
/** Put a formula on the column at `c`, or on a new one beside it when that column came with the file. */
 formula(c=this.grid.active.c){
  const t=this.table0();if(!t){void this.copy(v=>v.formula(c));return}const k=this.at(c),own=t.edit?.columns[k-t.base.columns.length],from=this.headAt(c),field=(label:string,value:string,hint:string)=>{const i=el('input','b-input');i.value=value;i.placeholder=hint;i.setAttribute('aria-label',label);i.spellcheck=false;return i};
  const name=field('欄名',own?t.now.columns[k]:'','欄名'),f=field('公式',this.shownFormula(k)??'','例如 20*log10(B)，空白就是空欄');
  const go=()=>{const text=f.value.trim().replace(/^=\s*/,''),label=name.value.trim()||`欄 ${t.now.columns.length+(own?0:1)}`,ok=this.change(own?'改公式':'新增一欄',(e,base)=>{const formula=text?formulaKept(text,this.names(base,e),columnOrder(base,e)):'',column={name:label,...(formula?{formula}:{})};
    return own?{...e,columns:e.columns.map((q,i)=>i===k-base.columns.length?column:q),names:e.names.filter(([i])=>i!==k),...(text?without(e,k):{})}:addColumns(base,e,[column])});if(ok)closePopover(true)};
  for(const i of [name,f])i.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go()}});
  formulaHelp(f,true);this.popover(from,own?'這一欄的公式':'新增一欄',name,f,el('p','b-note','欄用上方字母 A、B、C。可用 sqrt、log10、ln、exp、sin、abs、min、max'),act('確定',go,'b-primary'));f.focus();
 }
 private headAt(c:number){return this.grid.root.querySelector<HTMLElement>(`th[data-h="${c}"] button`)??this.grid.root}
 filter(c=this.grid.active.c){
  const k=this.at(c),old0=this.view.filters.find(f=>f.column===k);
  this.ask(this.headAt(c),`只看「${this.list[c].name}」符合的列`,old0?.text??'',this.wordy(k)?'包含的文字':'> 3、< -10 或 1..5',v=>{const old=this.view;this.view={...old,filters:[...old.filters.filter(f=>f.column!==k),...(v?[{column:k,text:v}]:[])]};try{this.table(true,true);return true}catch(x){this.view=old;this.table(true,true);this.host.report((x as Error).message);return false}});
 }
 sort(down:boolean,c=this.grid.active.c){const k=this.at(c),now=this.view.sort;this.view={...this.view,sort:now?.column===k&&now.down===down?undefined:{column:k,down}} as RowView;this.table(true,true)}
 private columnMenu(e:MouseEvent,c:number){
  const t=this.table0(),from=this.headAt(c),box=from.getBoundingClientRect(),k=this.at(c),sorted=this.view.sort?.column===k?this.view.sort:undefined,filter=this.view.filters.find(f=>f.column===k),many=this.chosen.includes(c)&&this.chosen.length>1?this.chosen:[c],a=Math.min(...many),b=Math.max(...many);void e;
  const items:MenuItem[]=[{label:'選整欄',shortcut:'Ctrl 空白',run:()=>this.grid.selectColumn(c)},{label:'改欄名',run:()=>this.grid.rename(c)},...(t?[{label:'填單位與註解',run:()=>{this.heads=true;this.table(true);this.grid.rename(c,'unit')}}]:[]),...(t&&!this.wordy(k)?[{label:'當作 X 軸',checked:this.x===k,run:()=>{this.x=k;this.table(true)}}]:[]),{label:k>=(t?.base.columns.length??1e9)?'公式':'用公式新增一欄',run:()=>this.formula(c)},'-',
   {label:'在左邊插入一欄',shortcut:'Ctrl Shift +',run:()=>this.add(c)},{label:'在右邊插入一欄',run:()=>this.add(c+1)},{label:'往左移',disabled:!c,run:()=>{this.change('移動欄位',(q,base)=>moveColumn(base,q,c,c-1))}},{label:'往右移',disabled:c===this.list.length-1,run:()=>{this.change('移動欄位',(q,base)=>moveColumn(base,q,c,c+1))}},{label:many.length>1?`刪除這 ${many.length} 欄`:'刪除這一欄',shortcut:'Ctrl −',disabled:this.list.length<2,run:()=>this.drop(a,b)}];
  if(t?.edit?.order&&t.edit.order.length<t.base.columns.length+t.edit.columns.length)items.push({label:'找回刪掉的欄',run:()=>{this.change('找回刪掉的欄',showAllColumns)}});
  items.push('-',{label:'由小到大',checked:!!sorted&&!sorted.down,run:()=>this.sort(false,c)},{label:'由大到小',checked:!!sorted?.down,run:()=>this.sort(true,c)},{label:filter?`篩選：${filter.text}`:'篩選',shortcut:'Ctrl Shift L',run:()=>this.filter(c)});
  const numbers=many.filter(i=>!t||!this.wordy(this.at(i)));if(numbers.length)items.splice(3,0,{label:'數字格式',run:()=>this.digits(numbers,from)});
  openContextMenu(items,box.left,box.bottom+4,'欄位');
 }
 private rowItems():MenuItem[]{const q=this.grid.range,n=q.bottom-q.top+1,many=n>1?` ${n} 列`:'一列',end=Math.min(q.bottom+1,this.rows?.length??this.count());return [{label:`在上方插入${many}`,run:()=>this.addRows(q.top,n)},{label:`在下方插入${many}`,run:()=>this.addRows(end,n)},{label:n>1?`刪除這 ${n} 列`:'刪除這一列',run:()=>this.dropRows(q.top,q.bottom)}]}
 private rowMenu(e:MouseEvent){const q=this.grid.range;openContextMenu([...this.rowItems(),'-',{label:'遮蔽整列',run:()=>this.mask([q],true)},{label:'清除內容',shortcut:'Del',run:()=>{this.clear([q])}}],e.clientX,e.clientY,'列')}
 private cellMenu(e:MouseEvent){
  const q=this.grid.range,all=this.grid.ranges,t=this.table0(),any=t?.edit?.masked.some(([r,c])=>{const k=this.rows?this.rows.indexOf(r):r;return all.some(q=>k>=q.top&&k<=q.bottom&&this.list.slice(q.left,q.right+1).some(v=>v.at===c))});
  const {r:row,c:col}=this.grid.active,param=t?String(this.at(col)):this.list[col]?.plot,id=this.id,seen=row<(this.rows?.length??this.count())&&param!==undefined&&(!t||this.at(col)!==this.x&&!this.wordy(this.at(col)));
  openContextMenu([...(seen?[{label:'在圖上看這一點',run:()=>this.owner.mark(id,{row:this.row(row),param:param!,sheet:this.sheet,x:this.x})},'-' as const]:[]),{label:'複製',shortcut:'Ctrl C',run:()=>void navigator.clipboard?.writeText(this.grid.text()).catch(()=>this.host.report('請用 Ctrl+C 複製'))},
   ...(t?[{label:'貼上',shortcut:'Ctrl V',run:()=>void navigator.clipboard?.readText().then(v=>this.paste(q.top,q.left,v)).catch(()=>this.host.report('請用 Ctrl+V 貼上'))},'-' as const,{label:'遮蔽壞點',run:()=>this.mask(all,true)},...(any?[{label:'取消遮蔽',run:()=>this.mask(all,false)}]:[]),{label:'清除',shortcut:'Del',run:()=>{this.clear(all)}},{label:'向下填滿',shortcut:'Ctrl D',run:()=>this.fill(q,true)},'-' as const,...this.rowItems(),
    ...(t.edit?[{label:'回到原始數值',run:()=>{const own=new Set(this.all(all).map(String));this.change('回到原始數值',v=>({...v,cells:v.cells.filter(([r,c])=>!own.has(r+','+c)),masked:v.masked.filter(([r,c])=>!own.has(r+','+c)),...(v.formulas?{formulas:v.formulas.filter(([r,c])=>!own.has(r+','+c))}:{})}))}}]:[])]:[])],e.clientX,e.clientY,'儲存格');
 }
 /** Formula line: what is selected. What it adds up to stands in the status row. */
 private line(){
  const far=this.grid.beyond;if(far){this.sums.replaceChildren();this.facts.classList.remove('sum');refill(this.strip,el('span','b-fx-at',columnLetter(far.c)+(far.r+1)),el('i','b-fx-sign','fx'),entry('內容','',s=>{if(s.trim())this.beyond(far.r,far.c,s)}));return}
  const t=this.table0(),q=this.grid.range,ranges=this.grid.ranges,{r,c}=this.grid.active,k=this.list[c]?.at??0,n=this.rows?.length??this.count(),many=ranges.length>1||q.top!==q.bottom||q.left!==q.right,formula=this.shownFormula(k),y=this.row(r),masked=t?.edit?.masked.some(v=>v[0]===y&&v[1]===k);
  const one=r<n?this.cellFormula(y,k):undefined,v=r<n?this.value(y,k):null,text=formula?'='+formula:one?'='+one:v===null||v===undefined?'':String(v),fx=entry('內容',text,s=>{const f=formula&&s.trim()&&!s.trim().startsWith('=')?'='+s:s;if(formula&&!s.trim()?!this.change('改公式',(e,base)=>({...e,columns:e.columns.map((m,i)=>i===k-base.columns.length?{name:m.name}:m)})):!this.write(r,c,f))this.line()});formulaHelp(fx);
  const out=this.sums;out.replaceChildren();
  if(many){const size=ranges.reduce((k,q)=>k+(q.bottom-q.top+1)*(q.right-q.left+1),0),seen=new Set<string>(),all=function*(this:TableView){for(const q of ranges)for(let i=q.top;i<=Math.min(q.bottom,n-1);i++)for(let j=q.left;j<=Math.min(q.right,this.list.length-1);j++){if(ranges.length>1){const k=i+','+j;if(seen.has(k))continue;seen.add(k)}const row=this.row(i),at=this.at(j);if(!this.hidden(row,at))yield this.value(row,at)}}.call(this),s=size<=1_000_000?summary(all):null;if(s)for(const [name,w] of [['個數',String(s.count)],['合計',show(s.mean*s.count)],['平均',show(s.mean)],['標準差',show(s.sd)],['最小',show(s.min)],['最大',show(s.max)]])out.append(el('span','',name),el('b','',w))}
  else if(masked)out.append(el('span','','已遮蔽，不進曲線圖與計算'));
  const extra:HTMLElement[]=[];if(this.rows)extra.push(el('span','b-fx-rows',`列出 ${this.rows.length} / ${this.count()} 列`),...(t&&this.view.filters.length?[act('遮蔽沒列出的',()=>{const keep=new Set(this.rows);this.change('遮蔽沒列出的列',e=>setMasked(e,t.now.rows.flatMap((_,i)=>keep.has(i)?[]:t.now.columns.flatMap((_,j)=>j===this.x?[]:[[i,j] as const])),true))},'b-link b-accent')]:[]),act(this.view.filters.length||this.issues?'全部列出':'原本順序',()=>{this.issues=false;this.view={filters:[]};this.table(true,true)},'b-link b-accent'));
  refill(this.strip,el('span','b-fx-at',columnLetter(c)+(y+1)),el('i','b-fx-sign','fx'),fx,...extra);this.facts.classList.toggle('sum',!!out.childElementCount);this.owner.changed();
 }
 private count(){const t=this.table0(),s=this.source,d=s&&this.host.parsed(s.id);return t?t.now.rows.length:d?.net?.freqHz.length??0}
 private maskedSet=new Set<string>();private editedSet=new Set<string>();private hidden(r:number,c:number){return this.maskedSet.has(r+','+c)}
 /** A masked point keeps showing the number it hides. */
 private value(r:number,c:number):number|string|null|undefined{const t=this.table0Cache;if(!t)return this.list.find(q=>q.at===c)?.value(r);if(!this.maskedSet.has(r+','+c))return cellOf(t.now,r,c);const e=t.edit?.cells.find(v=>v[0]===r&&v[1]===c);return e?e[2]:cellOf(t.base,r,c)}
 private table0Cache:ReturnType<TableView['table0']>;
 update(){const s=this.source;if(!s||!this.root.isConnected)return;const key='.'+editId(this.host.parsed(s.id));if(key!==this.shown){const same=!!this.shown;this.shown=key;this.table(same)}}
 /** Per row what is wrong with it, or nothing at all when every row is fine. */
 private states0(d:ParsedView,total:number):string[]{
  const n=d.net,w=n?n.ports**2:0,lost=new Set([...this.maskedSet].map(k=>Number(k.split(',')[0]))),out=Array.from({length:total},(_,r)=>{if(!n)return lost.has(r)?'有遮蔽':'';const q=n.quality?.at(r);if(q===DOUBTFUL)return '不可信';for(let k=0;k<w;k++)if(!n.mask.at(r*w+k))return '缺值';return q===WEAK?'誤差較大':''});
  return out.some(Boolean)?out:[];
 }
 private table(keep=false,reorder=false){
  const host=this.host,s=this.source,d=s&&host.parsed(s.id);if(!s||!d)return;this.shown='.'+editId(d);
  const t=this.table0Cache=this.table0();this.maskedSet=new Set(t?.edit?.masked.map(([r,c])=>r+','+c));this.editedSet=new Set([...(t?.edit?.cells??[]),...(t?.edit?.formulas??[])].map(([r,c])=>r+','+c));
  if(d.net)this.list=networkColumns(d,this.format).list;else this.list=listedAll(t!.now).map(i=>({at:i,name:columnName(t!.now,i),value:r=>cellOf(t!.now,r,i)}));
  const has=new Set(this.list.map(c=>c.at));this.chosen=this.chosen.filter(c=>c<this.list.length);if(!has.has(this.x)||this.wordy(this.x))this.x=(t&&listed(t.now)[0])??this.list[0].at;this.view.filters=this.view.filters.filter(f=>has.has(f.column));if(this.view.sort&&!has.has(this.view.sort.column))delete this.view.sort;
  // Typing a number does not make its row jump away; the order is worked out again only when asked for.
  const total=this.count();this.states=this.states0(d,total);if(!this.states.length)this.issues=false;if(!this.view.sort&&!this.view.filters.length)this.rows=null;else if(reorder||!keep||!this.rows)this.rows=visibleRows(t?.now??this.plain(total),this.view);else{const seen=this.rows.filter(r=>r<total),known=this.known;for(let r=known;r<total;r++)seen.push(r);this.rows=seen}
  this.known=total;if(this.issues)this.rows=(this.rows??this.states.map((_,r)=>r)).filter(r=>this.states[r]);
  const e=t?.edit,parts=e?[e.cells.length?`改了 ${e.cells.length} 格`:'',e.formulas?.length?`${e.formulas.length} 格公式`:'',e.masked.length?`遮蔽 ${e.masked.length} 點`:'',e.columns.length?`加了 ${e.columns.length} 欄`:'',e.rows||e.lines?'改過列數':''].filter(Boolean):[];
  this.facts.firstElementChild!.textContent=describe(host,s)+followed(host,s)+(parts.length?'　'+parts.join('　'):'');const wide=new Map(e?.widths),form=new Map(e?.formats);
  const model:GridModel={editable:true,still:this.list.length>2?Math.max(0,this.list.findIndex(c=>c.at===this.x)):undefined,extra:!!t&&(this.heads??(!!e?.units?.length||!!e?.notes?.length)),rows:this.rows?.length??total,status:this.states.length?{text:r=>this.states[this.row(r)]||'正常',tone:r=>{const s=this.states[this.row(r)];return !s?'':s==='不可信'?'bad':'warn'},only:this.issues,toggle:()=>{this.issues=!this.issues;this.table(false,true)}}:undefined,columns:this.list.map((c,i)=>({name:c.name,unit:t?.now.units?.get(c.at),note:t?.now.notes?.get(c.at),letter:columnLetter(i),width:wide.get(c.at),format:t?form.get(c.at):this.formats.get(c.name),mark:t&&c.at===this.x?'X':this.view.filters.some(f=>f.column===c.at)?'篩選':this.view.sort?.column===c.at?(this.view.sort.down?'↓':'↑'):undefined,locked:!!t?.edit?.columns[c.at-t.base.columns.length]?.formula,words:this.wordy(c.at)})),
   rowName:r=>String(this.row(r)+1),value:(r,c)=>this.value(this.row(r),this.at(c)),source:(r,c)=>{const f=this.cellFormula(this.row(r),this.at(c));return f===undefined?undefined:'='+f},state:(r,c)=>{const k=this.row(r)+','+this.at(c);return this.maskedSet.has(k)?'masked':this.editedSet.has(k)?'edited':''}};
  this.hint.hidden=!t||!guessedColumns(t.now.columns);
  this.grid.update(model,new Set(this.chosen),keep);this.finder.update();this.line();
 }
 /** Lines for units and remarks, when the user asked for them or put them away. */private heads:boolean|undefined;
 private known=0;
 /** The columns of a measurement that decide the order, as a table. */
 private plain(total:number):DatasetView{const used=this.list.filter(c=>c.at===this.view.sort?.column||this.view.filters.some(f=>f.column===c.at));return {sourceId:this.id,columns:this.list.map(c=>c.name),rows:Array.from({length:total},(_,r)=>{const row:(number|null)[]=[];for(const c of used){const v=c.value(r);row[c.at]=typeof v==='number'?v:null}return row})}}
 private get edited(){return !!this.table0()?.edit}
 /** What the ribbon offers for a table. */
 tools():Group[]{
  const s=this.source,d=s&&this.host.parsed(s.id);if(!s||!d)return [];const net=!!d.net,sheets=d.sheets&&d.sheets.length>1?d.sheets:undefined,n=this.chosen.length;
  const fields=net?[{kind:'pick' as const,label:'數值格式',options:[['db','幅度 dB'],['angle','幅度與相位'],['complex','實部與虛部']] as const,value:this.format,wide:108,run:(v:string)=>{this.format=v as Format;this.chosen=[];this.view={filters:[]};this.table()}}]:sheets?[{kind:'pick' as const,label:'工作表',options:sheets.map((q,i)=>[String(i),q.name??'工作表 '+(i+1)] as const),value:String(this.sheet),wide:108,run:(v:string)=>{this.sheet=Number(v);this.x=0;this.chosen=[];this.view={filters:[]};this.table()}}]:[];
  return [{name:'欄位',tools:[{icon:'addcol',text:'新增欄',run:()=>this.add()},{icon:'inscol',text:'插入欄',small:true,key:'Ctrl Shift +',run:()=>this.add(this.grid.active.c)},{icon:'delcol',text:'刪除欄',small:true,key:'Ctrl −',off:this.list.length<2&&'至少要留一欄',run:()=>{const q=this.grid.range;this.drop(q.left,q.right)}},{icon:'fx',text:'公式',run:()=>this.formula()}]},
   {name:'列',tools:[{icon:'addrow',text:'新增列',run:()=>this.addRows()},{icon:'insrow',text:'插入列',small:true,run:()=>{const q=this.grid.range;this.addRows(q.top,q.bottom-q.top+1>=this.count()?1:q.bottom-q.top+1)}},{icon:'delrow',text:'刪除列',small:true,off:this.count()<2&&'至少要留一列',run:()=>{const q=this.grid.range;this.dropRows(q.top,q.bottom)}}]},
   {name:'整理',tools:[{icon:'sort',text:'排序',run:from=>{const r=from.getBoundingClientRect();openContextMenu([{label:'由小到大',run:()=>this.sort(false)},{label:'由大到小',run:()=>this.sort(true)}],r.left,r.bottom+4,'排序')}},{icon:'filter',text:'篩選',key:'Ctrl Shift L',run:()=>this.filter()},{icon:'find',text:'尋找取代',small:true,key:'Ctrl F',run:()=>this.find(false)},...(net?[]:[{icon:'form',text:'單位與註解',small:true,on:this.grid.extra,run:()=>{this.heads=!this.grid.extra;this.table(true)}}]),...(net?[{icon:'list',text:'轉成表格',small:true,run:()=>void this.convert()}]:[{icon:'undo',text:'回到原始檔',small:true,off:!this.edited&&'還沒有改過',run:()=>{this.change('回到原始檔',v=>({sheet:v.sheet,cells:[],masked:[],rows:0,columns:[],names:[]}))}}])]},
   ...(fields.length?[{name:'顯示',rows:[fields,[]] as const}]:[]),
   {name:'畫圖',tools:[{icon:'chart',text:n?`畫 ${n} 欄`:'畫成曲線圖',key:'F11',main:true,run:()=>this.plot()},...(net?[]:[{icon:'bars',text:'其他圖',small:true,run:(from:HTMLElement)=>{const r=from.getBoundingClientRect();openContextMenu([{label:'長條圖',icon:icon('bars'),run:()=>this.plot('bars')},{label:'分布圖',icon:icon('spread'),run:()=>this.plot('histogram')},{label:'誤差圖',icon:icon('errors'),run:()=>this.plot('error')},{label:'色圖',icon:icon('heat'),run:()=>this.plot('map')}],r.left,r.bottom+4,'其他圖')}}]),...(this.owner.curve?[{icon:'analysis',text:'曲線處理',small:true,run:()=>this.owner.curve?.(s.id)}]:[])]}];
 }
}
/** An edit without anything written into a column, for when a formula takes it over. */
const without=(e:SheetEdit,k:number)=>({cells:e.cells.filter(v=>v[1]!==k),...(e.formulas?{formulas:e.formulas.filter(v=>v[1]!==k)}:{}),...(e.texts?{texts:e.texts.filter(v=>v!==k)}:{})});
const editIds=new WeakMap<object,number>();let editCount=0;
const editId=(e:object|undefined)=>{if(!e)return '';let k=editIds.get(e);if(!k)editIds.set(e,k=++editCount);return '#'+k};
