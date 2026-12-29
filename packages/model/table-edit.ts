/** `fixed`: digits after the point; `digits`: digits altogether; `sci`: a power of ten. */
export interface ColumnFormat{readonly style:'fixed'|'digits'|'sci';readonly digits:number}
export const validFormat=(f:unknown):f is ColumnFormat=>{const q=f as ColumnFormat|null;return !!q&&['fixed','digits','sci'].includes(q.style)&&Number.isInteger(q.digits)&&q.digits>=(q.style==='digits'?1:0)&&q.digits<=15};
/** What the user changed in one sheet. The imported file itself is never rewritten: these changes are
 * laid over it each time it is read, so any of them can be taken back. */
export interface SheetEdit{
 readonly sheet:number;
 /** [row, column, new value]; null empties the cell. Words only stand in a column of words. */
 readonly cells:readonly (readonly [number,number,number|string|null])[];
 /** [row, column, formula] of single cells. */
 readonly formulas?:readonly (readonly [number,number,string])[];
 /** Numbered columns that hold words. */
 readonly texts?:readonly number[];
 /** [row, column] of points kept in the table but left out of charts, fits and calculations. */
 readonly masked:readonly (readonly [number,number])[];
 /** The file's own rows from top to bottom, as [first row, how many]; a first row of -1 stands for new empty rows.
  * Everything else here counts the rows after this. */
 readonly lines?:readonly (readonly [number,number])[];
 /** Rows added below the file's own. */
 readonly rows:number;
 /** Columns added to the right; with a formula the numbers follow the other columns. */
 readonly columns:readonly {readonly name:string;readonly formula?:string}[];
 readonly names:readonly (readonly [number,string])[];
 /** Columns as they stand from left to right; one that is missing was taken away. Everywhere else a column keeps
  * the number it was made with, so charts and formulas never lose it. */
 readonly order?:readonly number[];
 /** [column, width] in pixels. */
 readonly widths?:readonly (readonly [number,number])[];
 /** [column, how its numbers are written]. The numbers themselves stay as they are. */
 readonly formats?:readonly (readonly [number,ColumnFormat])[];
 /** [column, unit], and [column, remark]. A unit is written behind the name wherever the column is drawn. */
 readonly units?:readonly (readonly [number,string])[];
 readonly notes?:readonly (readonly [number,string])[];
}
export type TableEdits=readonly SheetEdit[];
export const EDIT_LIMITS={cells:50_000,rows:200_000,columns:64,total:60_000} as const;
const validName=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=120&&!/[\u0000-\u001f\u007f]/.test(v);
/** Longest text of a cell. */
export const MAX_TEXT=500;
const words=(v:unknown)=>typeof v==='string'&&!!v&&v.length<=MAX_TEXT&&!/[\u0000-\u001f\u007f]/.test(v),column=(v:unknown)=>Number.isSafeInteger(v)&&(v as number)>=-1000&&(v as number)<100_000;
const index=(v:unknown,limit:number)=>Number.isSafeInteger(v)&&(v as number)>=0&&(v as number)<limit;
export function validateTableEdits(raw:unknown):TableEdits{
 const fail=():never=>{throw Error('表格修改紀錄格式錯誤')};
 if(!Array.isArray(raw)||raw.length>256)return fail();const seen=new Set<number>();
 for(const e of raw as Partial<SheetEdit>[]){
  if(!e||!index(e.sheet,256)||seen.has(e.sheet!)||!Array.isArray(e.cells)||!Array.isArray(e.masked)||!Array.isArray(e.columns)||!Array.isArray(e.names)||!index(e.rows,EDIT_LIMITS.rows+1))return fail();
  seen.add(e.sheet!);
  if(e.formulas!==undefined&&!Array.isArray(e.formulas)||e.texts!==undefined&&(!Array.isArray(e.texts)||e.texts.some(c=>!index(c,100_000))||new Set(e.texts).size!==e.texts.length))return fail();
  if(e.cells.length+e.masked.length+(e.formulas?.length??0)>EDIT_LIMITS.cells)throw Error('修改的儲存格太多；請改用貼上成新表格');
  if(e.lines!==undefined&&(!Array.isArray(e.lines)||e.lines.length>EDIT_LIMITS.cells||e.lines.some(l=>!Array.isArray(l)||l.length!==2||!Number.isSafeInteger(l[0])||l[0]<-1||l[0]>2_000_000||!index(l[1]-1,2_000_000))||e.lines.reduce((n,l)=>n+(l[0]<0?l[1]:0),0)>EDIT_LIMITS.rows))return fail();
  if(e.columns.length>EDIT_LIMITS.columns)throw Error(`最多新增 ${EDIT_LIMITS.columns} 欄`);
  const place=(c:unknown):c is [number,number,...unknown[]]=>Array.isArray(c)&&index(c[0],2_000_000)&&column(c[1]);
  const key=new Set<string>();for(const c of e.cells){if(!place(c)||c.length!==3||c[2]!==null&&!Number.isFinite(c[2])&&!(words(c[2])&&(c[1]<0||e.texts?.includes(c[1])))||key.has(c[0]+','+c[1]))return fail();key.add(c[0]+','+c[1])}
  for(const c of e.formulas??[]){if(!place(c)||c[1]<0||c.length!==3||typeof c[2]!=='string'||!c[2].trim()||c[2].length>400||key.has(c[0]+','+c[1]))return fail();key.add(c[0]+','+c[1])}
  key.clear();for(const c of e.masked){if(!place(c)||c[1]<0||c.length!==2||key.has(c[0]+','+c[1]))return fail();key.add(c[0]+','+c[1])}
  for(const c of e.columns)if(!c||!validName(c.name)||c.formula!==undefined&&(typeof c.formula!=='string'||!c.formula.trim()||c.formula.length>400))return fail();
  if(e.order!==undefined&&(!Array.isArray(e.order)||e.order.some(c=>!column(c))||new Set(e.order).size!==e.order.length))return fail();
  if(e.widths!==undefined&&(!Array.isArray(e.widths)||e.widths.some(w=>!Array.isArray(w)||w.length!==2||!column(w[0])||!(w[1]>=30&&w[1]<=1000))||new Set(e.widths.map(w=>w[0])).size!==e.widths.length))return fail();
  if(e.formats!==undefined&&(!Array.isArray(e.formats)||e.formats.some(f=>!Array.isArray(f)||f.length!==2||!column(f[0])||!validFormat(f[1]))||new Set(e.formats.map(f=>f[0])).size!==e.formats.length))return fail();
  for(const list of [e.units,e.notes])if(list!==undefined&&(!Array.isArray(list)||list.some(n=>!Array.isArray(n)||n.length!==2||!column(n[0])||!validName(n[1]))||new Set(list.map(n=>n[0])).size!==list.length))return fail();
  const named=new Set<number>();for(const n of e.names){if(!Array.isArray(n)||n.length!==2||!column(n[0])||!validName(n[1])||named.has(n[0]))return fail();named.add(n[0])}
 }
 return raw as TableEdits;
}
export const editSize=(edits:TableEdits|undefined)=>edits?.reduce((n,e)=>n+e.cells.length+e.masked.length+(e.formulas?.length??0),0)??0;
