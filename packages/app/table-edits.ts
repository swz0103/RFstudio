import {fileOrder,type Dataset,type DatasetView,type ParsedView} from '../model/dataset';
import {EDIT_LIMITS,MAX_TEXT,type ColumnFormat,type SheetEdit,type TableEdits} from '../model/table-edit';
import {ownParsed} from '../model/parsed-ownership';
import {compileExpression,expressionNames,parseExpression,type Node} from '../analysis/expression';
import {cellRef,columnsRead,evaluateCell,letterIndex,parseCellFormula} from '../analysis/cell-formula';
export const emptyEdit=(sheet:number):SheetEdit=>({sheet,cells:[],masked:[],rows:0,columns:[],names:[]});
const isEmpty=(e:SheetEdit)=>!e.cells.length&&!e.masked.length&&!e.rows&&!e.columns.length&&!e.names.length&&!e.order&&!e.widths?.length&&!e.formats?.length&&!e.formulas?.length&&!e.texts?.length&&!e.units?.length&&!e.notes?.length&&!e.lines;
/** Spreadsheet column letters: 0 → A, 26 → AA. */
export function columnLetter(i:number):string{let s='';for(let n=i+1;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s}
/** Columns a formula reads, by letter or by [name]. */
function formulaColumns(formula:string,columns:readonly string[],own:number){
 const tree=parseExpression(formula.replace(/^\s*=/,'')),names=expressionNames(tree);
 const find=(name:string)=>{let k=columns.indexOf(name);if(k<0&&/^[A-Z]+$/.test(name))k=letterIndex(name);
  if(k<0||k>=columns.length)throw Error('沒有這一欄：'+name);if(k===own)throw Error('公式不能用到自己這一欄');return k};
 return {tree,uses:names.map(find),find};
}
const cellFormulas=(e:SheetEdit)=>e.formulas??[];
/** Most cells the ranges of all formulas together may visit. */
const VISITS=50_000_000;
const lined=new WeakMap<object,{base:DatasetView;value:DatasetView}>();
/** The sheet with rows put in or taken out, before any cell is changed. */
export function linedUp(base:DatasetView,lines:SheetEdit['lines']):DatasetView{
 if(!lines)return base;const known=lined.get(lines);if(known?.base===base)return known.value;
 const rows:(readonly (number|null)[])[]=[],from:number[]=[],empty=new Array<null>(base.columns.length).fill(null);
 for(const [first,count] of lines){if(first>=0&&first+count>base.rows.length)throw Error('資料列不存在');for(let i=0;i<count;i++){from.push(first<0?-1:first+i);rows.push(first<0?empty:base.rows[first+i])}}
 const value={...base,rows,...(base.texts?{texts:base.texts.map(x=>({...x,values:from.map(r=>r<0?null:x.values[r]??null)}))}:{})};lined.set(lines,{base,value});return value;
}
function applySheet(file:DatasetView,e:SheetEdit):Dataset{
 const t=linedUp(file,e.lines);
 const base=t.columns.length,columns=[...t.columns,...e.columns.map(c=>c.name)],width=columns.length,count=t.rows.length+e.rows,wordy=new Set(e.texts);
 if(count*width>2_000_000)throw Error('表格太大');
 const texts=[...(t.texts??[]).map(x=>({...x})),...[...wordy].map(id=>({id,name:'',before:id,values:[] as (string|null)[]}))].map(x=>({...x,values:Array.from({length:count},(_,r)=>x.values[r]??null)})),wordsOf=new Map(texts.map(x=>[x.id,x]));
 if([...wordy].some(c=>c>=width))throw Error('欄位不存在');
 for(const [c,name] of e.names){const w=c<0?wordsOf.get(c):undefined;if(w)w.name=name;else if(c<0||c>=width)throw Error('欄位不存在');else columns[c]=name}
 for(const x of texts)if(x.id>=0)x.name=columns[x.id];
 if(new Set([...columns,...texts.flatMap(x=>x.id<0?[x.name]:[])]).size!==width+texts.filter(x=>x.id<0).length)throw Error('欄名重複');
 const rows:(number|null)[][]=Array.from({length:count},(_,r)=>{const row=t.rows[r];return row?width===base?[...row]:[...row,...new Array<null>(width-base).fill(null)]:new Array<null>(width).fill(null)});
 for(const c of wordy)for(const row of rows)row[c]=null;
 const missing=(r:number,c:number)=>r>=count||c>=width||c<0&&!wordsOf.has(c);
 for(const [r,c,v] of e.cells){if(missing(r,c))throw Error('儲存格不存在');const w=wordsOf.get(c);if(w)w.values[r]=v===null?null:String(v);else if(typeof v==='string')throw Error('數字欄不能放文字');else rows[r][c]=v}
 for(const [r,c] of e.masked){if(missing(r,c))throw Error('儲存格不存在');const w=wordsOf.get(c);if(w)w.values[r]=null;else rows[r][c]=null}
 const formulas=e.columns.map((c,i)=>c.formula?{at:base+i,...formulaColumns(c.formula,columns,base+i)}:null).filter(f=>f!==null),state=new Map<number,'busy'|'done'>();
 const hidden=new Set(e.masked.map(([r,c])=>r+','+c)),wide=new Map(formulas.map(f=>[f.at,{...f,value:compileExpression(f.tree,f.find)}]));
 const single=new Map<string,{r:number;c:number;tree:Node}>();
 for(const [r,c,f] of cellFormulas(e)){if(missing(r,c)||c<0)throw Error('儲存格不存在');if(wordy.has(c)||wide.has(c))throw Error('這一欄不能放單格公式');single.set(r+','+c,{r,c,tree:parseCellFormula(f)})}
 if(single.size){
  // Cells are worked out one by one, each before what it is used in; a column formula is only run for the rows asked for.
  const find=(name:string)=>{let k=columns.indexOf(name);if(k<0&&/^[A-Za-z]{1,3}$/.test(name))k=letterIndex(name.toUpperCase());if(k<0||k>=width)throw Error('沒有這一欄：'+name);return k};
  const done=new Map<string,number|null>(),busy=new Set<string>();let visits=0;
  const at=(c:number,r:number):number|null=>{
   if(c<0||c>=width||r<0||r>=count)throw Error(`沒有 ${columnLetter(c)}${r+1} 這一格`);if(++visits>VISITS)throw Error('公式的範圍太大');if(wordy.has(c))return null;
   const key=r+','+c,one=single.get(key),column=wide.get(c);if(!one&&!column||hidden.has(key))return rows[r][c];
   const known=done.get(key);if(known!==undefined)return known;if(busy.has(key))throw Error('公式互相引用，算不出來');busy.add(key);let v:number|null;
   if(one)v=evaluateCell(one.tree,{at,find,names:columns,row:r});
   else{const slots:number[]=[];v=0;for(const u of column!.uses){const x=at(u,r);if(x===null){v=null;break}slots[u]=x}if(v!==null){v=column!.value(slots);if(!Number.isFinite(v))v=null}}
   busy.delete(key);done.set(key,v);return v;
  };
  try{for(const [key,{r,c}] of single)rows[r][c]=hidden.has(key)?null:at(c,r)}catch(x){if(x instanceof RangeError)throw Error('公式一格接一格太長，算不出來');throw x}
 }
 const run=(at:number)=>{const f=wide.get(at);if(!f||state.get(at)==='done')return;if(state.get(at)==='busy')throw Error('公式互相引用，算不出來');state.set(at,'busy');f.uses.forEach(run);
  const slots=new Float64Array(width);
  for(let r=0;r<count;r++){const row=rows[r];if(hidden.has(r+','+at)||f.uses.some(u=>row[u]===null)){row[at]=null;continue}for(const u of f.uses)slots[u]=row[u]!;const v=f.value(slots);row[at]=Number.isFinite(v)?v:null}
  state.set(at,'done')};
 formulas.forEach(f=>run(f.at));
 if(e.order?.some(c=>missing(0,c)&&count>0))throw Error('欄位不存在');
 return {...(t.name===undefined?{}:{name:t.name}),...(e.order?{shown:[...e.order]}:{}),...(texts.length?{texts}:{}),...(e.units?.length?{units:new Map(e.units)}:{}),...(e.notes?.length?{notes:new Map(e.notes)}:{}),sourceId:t.sourceId,columns,rows};
}
const applied=new WeakMap<TableEdits,{base:ParsedView;value:ParsedView}>();
/** The table as the rest of the application sees it. The same edits on the same file give the same object. */
export function applyTableEdits(base:ParsedView,edits:TableEdits|undefined):ParsedView{
 if(!edits?.length)return base;if(base.net)throw Error('S 參數檔不能直接改數值');
 const known=applied.get(edits);if(known&&known.base===base)return known.value;
 const sheets=base.sheets??[base.table],out=sheets.map((t,i)=>{const e=edits.find(e=>e.sheet===i);return e?applySheet(t,e):t as Dataset});
 if(edits.some(e=>e.sheet>=sheets.length))throw Error('工作表不存在');
 const value=ownParsed({net:undefined,table:out[0],...(base.sheets?{sheets:out}:{}),...(base.instrument?{instrument:{freqHz:Float64Array.from(base.instrument.freqHz),terms:Float64Array.from(base.instrument.terms),...(base.instrument.thru?{thru:Float64Array.from(base.instrument.thru)}:{})}}:{}),...(base.note===undefined?{}:{note:base.note})});applied.set(edits,{base,value});return value;
}
/** One change to one sheet, as a new list of edits. Nothing left means no edits at all. */
export function changeSheet(edits:TableEdits|undefined,sheet:number,change:(e:SheetEdit)=>SheetEdit):TableEdits|undefined{
 const next=change(edits?.find(e=>e.sheet===sheet)??emptyEdit(sheet)),rest=(edits??[]).filter(e=>e.sheet!==sheet),out=(isEmpty(next)?rest:[...rest,next]).sort((a,b)=>a.sheet-b.sheet);
 return out.length?out:undefined;
}
const same=(a:readonly [number,number,...unknown[]])=>a[0]+','+a[1];
const withFormulas=({formulas:_,...e}:SheetEdit,list:readonly (readonly [number,number,string])[]):SheetEdit=>list.length?{...e,formulas:list}:e;
/** Write cells; a value equal to the file's own is dropped from the record. A column without numbers takes words, and a
 * column whose words are all gone takes numbers again. */
export function setCells(base:DatasetView,e:SheetEdit,cells:readonly (readonly [number,number,number|string|null])[]):SheetEdit{
 const map=new Map(e.cells.map(c=>[same(c),c] as const)),coming=new Map(cells.map(c=>[same(c),c] as const)),texts=new Set(e.texts);let rows=e.rows;
 const formula=new Map(cellFormulas(e).map(c=>[same(c),c] as const));
 for(const [r,c] of cells){if(e.columns[c-base.columns.length]?.formula)throw Error('這一欄是公式算出來的，要改請改公式');rows=Math.max(rows,r+1-base.rows.length)}
 for(const c of new Set(cells.map(v=>v[1])))if(c>=0){
  const mine=cells.filter(v=>v[1]===c),word=mine.find(v=>typeof v[2]==='string'),left=(kind:'number'|'string')=>[...map.values()].some(v=>v[1]===c&&typeof v[2]===kind&&!coming.has(same(v)));
  if(word&&!texts.has(c)){
   if(left('number')||[...formula.values()].some(v=>v[1]===c&&!coming.has(same(v)))||c<base.columns.length&&base.rows.some((row,r)=>row[c]!==null&&!map.has(r+','+c)&&!coming.has(r+','+c)))throw Error(`「${String(word[2]).slice(0,20)}」不是數字；文字請寫在沒有數字的欄`);texts.add(c);
  }else if(!word&&texts.has(c)&&!left('string')&&mine.some(v=>typeof v[2]==='number'))texts.delete(c);
 }
 for(const [r,c,given] of cells){
  const words=c<0||texts.has(c),v=words&&typeof given==='number'?String(given):given,own=r>=base.rows.length?null:c<0?base.texts?.find(x=>x.id===c)?.values[r]??null:c<base.columns.length&&!words?base.rows[r][c]:null;
  if(typeof v==='string'&&(v.length>MAX_TEXT||/[\u0000-\u001f\u007f]/.test(v)))throw Error(`一格最多 ${MAX_TEXT} 個字，不能換行`);
  formula.delete(r+','+c);if(own===v||own===null&&v===null)map.delete(r+','+c);else map.set(r+','+c,[r,c,v]);
 }
 const {texts:_,...rest}=e;return withFormulas({...rest,...(texts.size?{texts:[...texts].sort((a,b)=>a-b)}:{}),rows,cells:[...map.values()]},[...formula.values()]);
}
/** Formulas for single cells, written with the letters the columns were made with. */
export function setCellFormulas(base:DatasetView,e:SheetEdit,list:readonly (readonly [number,number,string])[]):SheetEdit{
 for(const [,c] of list)if(e.columns[c-base.columns.length]?.formula)throw Error('這一欄是公式算出來的，要改請改公式');else if(c<0||e.texts?.includes(c))throw Error('文字欄不能放公式');
 const now=new Set(list.map(same)),rows=list.reduce((n,[r])=>Math.max(n,r+1-base.rows.length),e.rows);
 return withFormulas({...e,rows,cells:e.cells.filter(c=>!now.has(same(c)))},[...cellFormulas(e).filter(c=>!now.has(same(c))),...list]);
}
/** Columns from left to right. */
export const columnOrder=(base:DatasetView,e:SheetEdit|undefined):readonly number[]=>e?.order??[...fileOrder(base),...(e?.columns??[]).map((_,i)=>base.columns.length+i)];
const equalOrder=(a:readonly number[],b:readonly number[])=>a.length===b.length&&a.every((c,i)=>c===b[i]);
const ordered=(base:DatasetView,e:SheetEdit,order:readonly number[]):SheetEdit=>{const {order:_,...rest}=e;return equalOrder(order,columnOrder(base,rest))?rest:{...rest,order}};
/** New columns before place `at`, or at the right end. */
export function addColumns(base:DatasetView,e:SheetEdit,made:SheetEdit['columns'],at?:number):SheetEdit{
 const first=base.columns.length+e.columns.length,order=[...columnOrder(base,e)];order.splice(at??order.length,0,...made.map((_,i)=>first+i));return ordered(base,{...e,columns:[...e.columns,...made]},order);
}
export function moveColumn(base:DatasetView,e:SheetEdit,from:number,to:number):SheetEdit{const order=[...columnOrder(base,e)],[c]=order.splice(from,1);order.splice(to,0,c);return ordered(base,e,order)}
const reads=(formula:string,names:readonly string[])=>columnsRead(parseCellFormula(formula),names,n=>{const k=names.indexOf(n);return k>=0?k:letterIndex(n)});
/** Take columns away by their numbers. Those of the file, and those something still reads, are only put aside. */
export function dropColumns(base:DatasetView,e:SheetEdit,drop:ReadonlySet<number>,inUse:(c:number)=>boolean):SheetEdit{
 const left=columnOrder(base,e).filter(c=>!drop.has(c));if(!left.length)throw Error('至少要留一欄');let next=ordered(base,e,left);
 const names=[...base.columns,...e.columns.map(c=>c.name)];for(const [c,n] of e.names)names[c]=n;
 for(;;){const c=base.columns.length+next.columns.length-1;if(c<base.columns.length||columnOrder(base,next).includes(c)||inUse(c)||next.columns.some((q,i)=>q.formula&&i!==next.columns.length-1&&formulaColumns(q.formula,names,base.columns.length+i).uses.includes(c))||cellFormulas(next).some(v=>v[1]!==c&&reads(v[2],names).includes(c)))break;
  const order=[...columnOrder(base,next)];next=ordered(base,{...next,columns:next.columns.slice(0,-1),cells:next.cells.filter(v=>v[1]!==c),masked:next.masked.filter(v=>v[1]!==c),names:next.names.filter(v=>v[0]!==c),...(next.formulas?{formulas:next.formulas.filter(v=>v[1]!==c)}:{}),...(next.texts?{texts:next.texts.filter(v=>v!==c)}:{}),...(next.widths?{widths:next.widths.filter(v=>v[0]!==c)}:{}),...(next.formats?{formats:next.formats.filter(v=>v[0]!==c)}:{}),...(next.units?{units:next.units.filter(v=>v[0]!==c)}:{}),...(next.notes?{notes:next.notes.filter(v=>v[0]!==c)}:{})},order)}
 return next;
}
export const showAllColumns=(e:SheetEdit):SheetEdit=>{const {order:_,...rest}=e;return rest};
export function setWidth(e:SheetEdit,c:number,width:number|undefined):SheetEdit{const {widths,...rest}=e,list=[...(widths??[]).filter(w=>w[0]!==c),...(width===undefined?[]:[[c,Math.round(Math.max(30,Math.min(1000,width)))] as const])];return list.length?{...rest,widths:list}:rest}
/** How the numbers of these columns are written; without a format, up to seven digits. */
export function setFormat(e:SheetEdit,columns:readonly number[],format:ColumnFormat|undefined):SheetEdit{const {formats,...rest}=e,list=[...(formats??[]).filter(f=>!columns.includes(f[0])),...(format?columns.map(c=>[c,format] as const):[])];return list.length?{...rest,formats:list}:rest}
/** The unit of a column, or a remark about it; nothing takes it away. */
export function setHead(e:SheetEdit,kind:'units'|'notes',c:number,text:string):SheetEdit{const {[kind]:old,...rest}=e,list=[...(old??[]).filter(v=>v[0]!==c),...(text.trim()?[[c,text.trim()] as const]:[])];return list.length?{...rest,[kind]:list}:rest}
/** A formula is kept with the letters its columns were made with, and shown with the letters above them now. */
const TOKEN=/\[[^\]]*\]|\$?[A-Za-z]{1,3}\$?[1-9]\d*(?![\p{L}\w.])|\d[\w.]*|[\p{L}_][\p{L}\w]*/gu;
function letters(formula:string,names:readonly string[],to:(c:number,cell:boolean)=>string){
 return formula.replace(TOKEN,(t:string,at:number,all:string)=>{
  if(names.includes(t)||/^\s*\(/.test(all.slice(at+t.length)))return t;
  if(cellRef(t)){const m=/^(\$?)([A-Za-z]+)(\$?\d+)$/.exec(t)!;return m[1]+to(letterIndex(m[2].toUpperCase()),true)+m[3]}
  return /^[A-Z]+$/.test(t)?to(letterIndex(t),false):t});
}
export const formulaShown=(formula:string,names:readonly string[],order:readonly number[])=>letters(formula,names,(c,cell)=>{const at=order.indexOf(c);return at>=0?columnLetter(at):cell?columnLetter(c):`[${names[c]??columnLetter(c)}]`});
export const formulaKept=(formula:string,names:readonly string[],order:readonly number[])=>letters(formula,names,at=>{const c=order[at];if(c===undefined)throw Error('沒有這一欄：'+columnLetter(at));if(c<0)throw Error(`${columnLetter(at)} 是文字欄，不能計算`);return columnLetter(c)});
export interface MovedCell{readonly from:readonly [number,number];readonly to:readonly [number,number];readonly value:number|string|null;/** As it is kept, with the letters the columns were made with. */readonly formula?:string|undefined}
/** Cells put in another place, over what stood there. When they are moved, not copied, every formula that read them goes on reading them. */
export function moveCells(base:DatasetView,e:SheetEdit,cells:readonly MovedCell[],copy:boolean):SheetEdit{
 const key=(r:number,c:number)=>r+','+c,target=new Set(cells.map(c=>key(...c.to))),to=new Map(cells.map(c=>[key(...c.from),c.to]));
 let next=copy?e:setCells(base,e,cells.filter(c=>!target.has(key(...c.from))).map(c=>[c.from[0],c.from[1],null] as const));
 next=setCells(base,next,cells.filter(c=>c.formula===undefined).map(c=>[c.to[0],c.to[1],c.value] as const));
 const formulas=cells.flatMap(c=>c.formula===undefined?[]:[[c.to[0],c.to[1],c.formula] as const]);if(formulas.length)next=setCellFormulas(base,next,formulas);
 if(copy||!next.formulas)return next;
 const names=[...base.columns,...e.columns.map(c=>c.name)];for(const [c,n] of e.names)if(c>=0)names[c]=n;
 const place=(t:string)=>{const m=/^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(t),k=m&&to.get(key(Number(m[4])-1,letterIndex(m[2].toUpperCase())));return m&&k?m[1]+columnLetter(k[1])+m[3]+(k[0]+1):undefined};
 // The two ends of a range go together or not at all.
 const follow=(f:string)=>f.replace(/\[[^\]]*\]|(\$?[A-Za-z]{1,3}\$?[1-9]\d*)\s*:\s*(\$?[A-Za-z]{1,3}\$?[1-9]\d*)|(?<![\p{L}\w.$])\$?[A-Za-z]{1,3}\$?[1-9]\d*(?![\p{L}\w.]|\s*\()/gu,(t:string,a?:string,b?:string)=>{if(names.includes(t)||t[0]==='[')return t;if(a&&b){const p=place(a),q=place(b);return p&&q?p+':'+q:t}return place(t)??t});
 return {...next,formulas:next.formulas.map(([r,c,f])=>[r,c,follow(f)] as const)};
}
/** The same formula for a cell further down or to the right, as it is shown; what follows a $ stays. */
export function shiftFormula(formula:string,names:readonly string[],down:number,right:number):string{
 return formula.replace(TOKEN,(t:string,at:number,all:string)=>{if(names.includes(t)||!cellRef(t)||/^\s*\(/.test(all.slice(at+t.length)))return t;const m=/^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(t)!,c=letterIndex(m[2].toUpperCase())+(m[1]?0:right),r=Number(m[4])+(m[3]?0:down);if(c<0||r<1)throw Error('公式會指到表格外面');return m[1]+columnLetter(c)+m[3]+r});
}
/** Put `count` empty rows in before row `at`, or take that many away from there when it is negative. The sheet as it was
 * imported is needed here. What was written in a row goes with it, and formulas go on reading the same cells. */
export function changeRows(file:DatasetView,e:SheetEdit,at:number,count:number):SheetEdit{
 const own=linedUp(file,e.lines).rows.length,total=own+e.rows,gone=Math.max(0,-count),to=rowShift(at,count);
 if(gone&&gone>=total)throw Error('至少要留一列');if(count>0&&total+count>EDIT_LIMITS.rows+file.rows.length)throw Error('表格太大');
 const cells=e.cells.flatMap(([r,c,v])=>{const k=to(r);return k===null?[]:[[k,c,v] as const]}),masked=e.masked.flatMap(([r,c])=>{const k=to(r);return k===null?[]:[[k,c] as const]});
 const names=[...file.columns,...e.columns.map(c=>c.name)];for(const [c,n] of e.names)if(c>=0)names[c]=n;
 const formulas=cellFormulas(e).flatMap(([r,c,f])=>{const k=to(r);return k===null?[]:[[k,c,f.replace(TOKEN,(t:string,i:number,all:string)=>{
  if(names.includes(t)||!cellRef(t)||/^\s*\(/.test(all.slice(i+t.length)))return t;const m=/^(\$?[A-Za-z]+\$?)(\d+)$/.exec(t)!,row=to(Number(m[2])-1);if(row===null)throw Error(`${columnLetter(c)}${r+1} 的公式用到這一列，請先改公式`);return m[1]+(row+1)})] as const]});
 // Rows of the file are cut out of their stretch; rows below them are only counted.
 let line:[number,number][]=(e.lines??[[0,file.rows.length] as const]).filter(l=>l[1]>0).map(l=>[...l]),rows=e.rows;
 if(count>0){if(at>=own)rows+=count;else line=split(line,at).flatMap(([l,start])=>start===at?[[-1,count] as [number,number],l]:[l])}
 else{const cut=Math.max(0,Math.min(own,at+gone)-at);rows-=gone-cut;if(cut)line=split(line,at,at+cut).filter(([,start])=>start<at||start>=at+cut).map(([l])=>l)}
 const joined:[number,number][]=[];for(const l of line){const p=joined.at(-1);if(p&&(p[0]<0&&l[0]<0||p[0]>=0&&l[0]===p[0]+p[1]))p[1]+=l[1];else joined.push([...l])}
 const {lines:_,...rest}=e,whole=joined.length===1&&joined[0][0]===0&&joined[0][1]===file.rows.length||!file.rows.length&&!joined.length;
 return withFormulas({...rest,cells,masked,rows,...(whole?{}:{lines:joined})},formulas);
}
/** Where a row goes when rows are put in or taken out; null when it is taken out itself. */
export const rowShift=(at:number,count:number)=>(r:number):number|null=>r<at?r:count>=0?r+count:r<at-count?null:r+count;
/** Stretches cut at the given rows, each with the row it now starts at. */
function split(lines:readonly [number,number][],...cuts:number[]):[[number,number],number][]{
 const out:[[number,number],number][]=[];let y=0;
 for(const [first,count] of lines){let from=0;for(const c of [...cuts.map(v=>v-y).filter(v=>v>0&&v<count),count]){if(c>from)out.push([[first<0?-1:first+from,c-from],y+from]);from=c}y+=count}
 return out;
}
export function setMasked(e:SheetEdit,cells:readonly (readonly [number,number])[],on:boolean):SheetEdit{
 const map=new Map(e.masked.map(c=>[c[0]+','+c[1],c] as const));for(const c of cells){const k=c[0]+','+c[1];if(on)map.set(k,[c[0],c[1]]);else map.delete(k)}
 return {...e,masked:[...map.values()]};
}
/** Numbers copied from a spreadsheet: tab-separated, blank cells stay blank, thousands separators dropped. */
export function parseClipboard(text:string):{header:string[]|null;rows:(number|null)[][]}{return readClipboard(text,false) as {header:string[]|null;rows:(number|null)[][]}}
/** The same with words kept: a first line is the header when a column of numbers follows below one of its words. */
export function readClipboard(text:string,words=true):{header:string[]|null;rows:(number|string|null)[][]}{
 const lines=text.replace(/\r\n?/g,'\n').replace(/\n+$/,'').split('\n'),sep=lines.some(l=>l.includes('\t'))?'\t':lines.some(l=>l.includes(';'))?';':lines.length>1&&lines.every(l=>l.includes(','))?',':'\t';
 const cells=lines.map(l=>l.split(sep).map(c=>c.trim().replace(/^"(.*)"$/,'$1'))),width=Math.max(...cells.map(c=>c.length));
 const value=(c:string)=>{let t=c.replace(/−/g,'-');if(/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t))t=t.replace(/,/g,'');const percent=/%$/.test(t);if(percent)t=t.slice(0,-1).trim();return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(t)?Number(t)/(percent?100:1):NaN};
 const blank=(c:string)=>!c||/^(nan|n\/a|#n\/a|-+)$/i.test(c),wordy=Array.from({length:width},(_,i)=>words&&cells.slice(1).some(l=>!blank(l[i]??'')&&Number.isNaN(value(l[i]))));
 const header=cells.length>1&&cells[0].some((c,i)=>c&&Number.isNaN(value(c))&&!wordy[i])?Array.from({length:width},(_,i)=>cells[0][i]??''):null;
 const rows=(header?cells.slice(1):cells).map((l,r)=>Array.from({length:width},(_,i)=>{const c=l[i]??'';if(blank(c))return null;const v=value(c);if(!Number.isFinite(v)&&words)return c;if(!Number.isFinite(v))throw Error(`第 ${r+1+(header?1:0)} 列「${c.slice(0,20)}」不是數字`);return v}));
 return {header,rows};
}
