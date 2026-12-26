import type {Dataset,DatasetView,ParsedView} from '../model/dataset';
import type {SheetEdit,TableEdits} from '../model/table-edit';
import {ownParsed} from '../model/parsed-ownership';
import {compileExpression,expressionNames,parseExpression} from '../analysis/expression';
export const emptyEdit=(sheet:number):SheetEdit=>({sheet,cells:[],masked:[],rows:0,columns:[],names:[]});
const isEmpty=(e:SheetEdit)=>!e.cells.length&&!e.masked.length&&!e.rows&&!e.columns.length&&!e.names.length&&!e.order&&!e.widths?.length;
/** Spreadsheet column letters: 0 → A, 26 → AA. */
export function columnLetter(i:number):string{let s='';for(let n=i+1;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s}
/** Columns a formula reads, by letter or by [name]. */
function formulaColumns(formula:string,columns:readonly string[],own:number){
 const tree=parseExpression(formula.replace(/^\s*=/,'')),names=expressionNames(tree);
 const find=(name:string)=>{let k=columns.indexOf(name);if(k<0&&/^[A-Z]+$/.test(name))k=[...name].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
  if(k<0||k>=columns.length)throw Error('沒有這一欄：'+name);if(k===own)throw Error('公式不能用到自己這一欄');return k};
 return {tree,uses:names.map(find),find};
}
function applySheet(t:DatasetView,e:SheetEdit):Dataset{
 const base=t.columns.length,columns=[...t.columns,...e.columns.map(c=>c.name)],width=columns.length,count=t.rows.length+e.rows;
 if(count*width>2_000_000)throw Error('表格太大');
 for(const [c,name] of e.names){if(c>=width)throw Error('欄位不存在');columns[c]=name}
 if(new Set(columns).size!==width)throw Error('欄名重複');
 const rows:(number|null)[][]=Array.from({length:count},(_,r)=>{const row=t.rows[r];return row?width===base?[...row]:[...row,...new Array<null>(width-base).fill(null)]:new Array<null>(width).fill(null)});
 for(const [r,c,v] of e.cells){if(r>=count||c>=width)throw Error('儲存格不存在');rows[r][c]=v}
 for(const [r,c] of e.masked){if(r>=count||c>=width)throw Error('儲存格不存在');rows[r][c]=null}
 const formulas=e.columns.map((c,i)=>c.formula?{at:base+i,...formulaColumns(c.formula,columns,base+i)}:null).filter(f=>f!==null),state=new Map<number,'busy'|'done'>();
 const hidden=new Set(e.masked.map(([r,c])=>r+','+c));
 const run=(at:number)=>{const f=formulas.find(f=>f.at===at);if(!f||state.get(at)==='done')return;if(state.get(at)==='busy')throw Error('公式互相引用，算不出來');state.set(at,'busy');f.uses.forEach(run);
  const value=compileExpression(f.tree,f.find),slots=new Float64Array(width);
  for(let r=0;r<count;r++){const row=rows[r];if(hidden.has(r+','+at)||f.uses.some(u=>row[u]===null)){row[at]=null;continue}for(const u of f.uses)slots[u]=row[u]!;const v=value(slots);row[at]=Number.isFinite(v)?v:null}
  state.set(at,'done')};
 formulas.forEach(f=>run(f.at));
 if(e.order?.some(c=>c>=width))throw Error('欄位不存在');
 return {...(t.name===undefined?{}:{name:t.name}),...(e.order?{shown:[...e.order]}:{}),sourceId:t.sourceId,columns,rows};
}
const applied=new WeakMap<TableEdits,{base:ParsedView;value:ParsedView}>();
/** The table as the rest of the application sees it. The same edits on the same file give the same object. */
export function applyTableEdits(base:ParsedView,edits:TableEdits|undefined):ParsedView{
 if(!edits?.length)return base;if(base.net)throw Error('S 參數檔不能直接改數值');
 const known=applied.get(edits);if(known&&known.base===base)return known.value;
 const sheets=base.sheets??[base.table],out=sheets.map((t,i)=>{const e=edits.find(e=>e.sheet===i);return e?applySheet(t,e):t as Dataset});
 if(edits.some(e=>e.sheet>=sheets.length))throw Error('工作表不存在');
 const value=ownParsed({net:undefined,table:out[0],...(base.sheets?{sheets:out}:{}),...(base.note===undefined?{}:{note:base.note})});applied.set(edits,{base,value});return value;
}
/** One change to one sheet, as a new list of edits. Nothing left means no edits at all. */
export function changeSheet(edits:TableEdits|undefined,sheet:number,change:(e:SheetEdit)=>SheetEdit):TableEdits|undefined{
 const next=change(edits?.find(e=>e.sheet===sheet)??emptyEdit(sheet)),rest=(edits??[]).filter(e=>e.sheet!==sheet),out=(isEmpty(next)?rest:[...rest,next]).sort((a,b)=>a.sheet-b.sheet);
 return out.length?out:undefined;
}
/** Write cells; a value equal to the file's own is dropped from the record. */
export function setCells(base:DatasetView,e:SheetEdit,cells:readonly (readonly [number,number,number|null])[]):SheetEdit{
 const map=new Map(e.cells.map(c=>[c[0]+','+c[1],c] as const));let rows=e.rows;
 for(const [r,c,v] of cells){
  if(e.columns[c-base.columns.length]?.formula)throw Error('這一欄是公式算出來的，要改請改公式');
  rows=Math.max(rows,r+1-base.rows.length);const own=r<base.rows.length&&c<base.columns.length?base.rows[r][c]:null;
  if(own===v||own===null&&v===null)map.delete(r+','+c);else map.set(r+','+c,[r,c,v]);
 }
 return {...e,rows,cells:[...map.values()]};
}
/** Numbers of the columns from left to right. */
export const columnOrder=(base:DatasetView,e:SheetEdit|undefined):readonly number[]=>e?.order??Array.from({length:base.columns.length+(e?.columns.length??0)},(_,i)=>i);
const ordered=(base:DatasetView,e:SheetEdit,order:readonly number[]):SheetEdit=>{const {order:_,...rest}=e;return order.length===base.columns.length+e.columns.length&&order.every((c,i)=>c===i)?rest:{...rest,order}};
/** New columns before place `at`, or at the right end. */
export function addColumns(base:DatasetView,e:SheetEdit,made:SheetEdit['columns'],at?:number):SheetEdit{
 const first=base.columns.length+e.columns.length,order=[...columnOrder(base,e)];order.splice(at??order.length,0,...made.map((_,i)=>first+i));return ordered(base,{...e,columns:[...e.columns,...made]},order);
}
export function moveColumn(base:DatasetView,e:SheetEdit,from:number,to:number):SheetEdit{const order=[...columnOrder(base,e)],[c]=order.splice(from,1);order.splice(to,0,c);return ordered(base,e,order)}
/** Take columns away by their numbers. Those of the file, and those something still reads, are only put aside. */
export function dropColumns(base:DatasetView,e:SheetEdit,drop:ReadonlySet<number>,inUse:(c:number)=>boolean):SheetEdit{
 const left=columnOrder(base,e).filter(c=>!drop.has(c));if(!left.length)throw Error('至少要留一欄');let next=ordered(base,e,left);
 const names=[...base.columns,...e.columns.map(c=>c.name)];for(const [c,n] of e.names)names[c]=n;
 for(;;){const c=base.columns.length+next.columns.length-1;if(c<base.columns.length||columnOrder(base,next).includes(c)||inUse(c)||next.columns.some((q,i)=>q.formula&&i!==next.columns.length-1&&formulaColumns(q.formula,names,base.columns.length+i).uses.includes(c)))break;
  const order=[...columnOrder(base,next)];next=ordered(base,{...next,columns:next.columns.slice(0,-1),cells:next.cells.filter(v=>v[1]!==c),masked:next.masked.filter(v=>v[1]!==c),names:next.names.filter(v=>v[0]!==c),...(next.widths?{widths:next.widths.filter(v=>v[0]!==c)}:{})},order)}
 return next;
}
export const showAllColumns=(e:SheetEdit):SheetEdit=>{const {order:_,...rest}=e;return rest};
export function setWidth(e:SheetEdit,c:number,width:number|undefined):SheetEdit{const {widths,...rest}=e,list=[...(widths??[]).filter(w=>w[0]!==c),...(width===undefined?[]:[[c,Math.round(Math.max(30,Math.min(1000,width)))] as const])];return list.length?{...rest,widths:list}:rest}
/** A formula is kept with the letters its columns were made with, and shown with the letters above them now. */
function letters(formula:string,names:readonly string[],to:(c:number)=>string){
 return formula.replace(/\[[^\]]*\]|\d[\w.]*|[\p{L}_][\p{L}\w]*/gu,(t:string,at:number,all:string)=>!/^[A-Z]+$/.test(t)||names.includes(t)||/^\s*\(/.test(all.slice(at+t.length))?t:to([...t].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1));
}
export const formulaShown=(formula:string,names:readonly string[],order:readonly number[])=>letters(formula,names,c=>{const at=order.indexOf(c);return at<0?`[${names[c]??columnLetter(c)}]`:columnLetter(at)});
export const formulaKept=(formula:string,names:readonly string[],order:readonly number[])=>letters(formula,names,at=>{const c=order[at];if(c===undefined)throw Error('沒有這一欄：'+columnLetter(at));return columnLetter(c)});
export function setMasked(e:SheetEdit,cells:readonly (readonly [number,number])[],on:boolean):SheetEdit{
 const map=new Map(e.masked.map(c=>[c[0]+','+c[1],c] as const));for(const c of cells){const k=c[0]+','+c[1];if(on)map.set(k,[c[0],c[1]]);else map.delete(k)}
 return {...e,masked:[...map.values()]};
}
/** Numbers copied from a spreadsheet: tab-separated, blank cells stay blank, thousands separators dropped. */
export function parseClipboard(text:string):{header:string[]|null;rows:(number|null)[][]}{
 const lines=text.replace(/\r\n?/g,'\n').replace(/\n+$/,'').split('\n'),sep=lines.some(l=>l.includes('\t'))?'\t':lines.some(l=>l.includes(';'))?';':lines.length>1&&lines.every(l=>l.includes(','))?',':'\t';
 const cells=lines.map(l=>l.split(sep).map(c=>c.trim().replace(/^"(.*)"$/,'$1'))),width=Math.max(...cells.map(c=>c.length));
 const value=(c:string)=>{let t=c.replace(/−/g,'-');if(/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t))t=t.replace(/,/g,'');const percent=/%$/.test(t);if(percent)t=t.slice(0,-1).trim();return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(t)?Number(t)/(percent?100:1):NaN};
 const header=cells.length>1&&cells[0].some(c=>c&&Number.isNaN(value(c)))?Array.from({length:width},(_,i)=>cells[0][i]??''):null;
 const rows=(header?cells.slice(1):cells).map((l,r)=>Array.from({length:width},(_,i)=>{const c=l[i]??'';if(!c||/^(nan|n\/a|#n\/a|-+)$/i.test(c))return null;const v=value(c);if(!Number.isFinite(v))throw Error(`第 ${r+1+(header?1:0)} 列「${c.slice(0,20)}」不是數字`);return v}));
 return {header,rows};
}
