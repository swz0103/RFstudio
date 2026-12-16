import type {DatasetView} from '../model/dataset';
export type WorksheetOp='add'|'sub'|'mul'|'div';
export interface WorksheetFormula {a:number;b:number;op:WorksheetOp;scale:number;offset:number;name:string}
const symbols={add:'+',sub:'−',mul:'×',div:'÷'} as const;
/** Structured formulas only; no eval, no source mutation. Missing/undefined samples remain blank. */
export function deriveWorksheet(t:DatasetView,q:WorksheetFormula){
 const {a,b,op,scale,offset}=q;
 if(![a,b].every(i=>Number.isSafeInteger(i)&&i>=0&&i<t.columns.length)||!Object.prototype.hasOwnProperty.call(symbols,op)||![scale,offset].every(Number.isFinite))throw Error('無效欄位公式');
 const name=q.name.trim();if(!name||name.length>80||/[\r\n]/.test(name))throw Error('請輸入有效衍生欄名');
 const label=name+' ['+scale+' × (Col '+(a+1)+' '+symbols[op]+' Col '+(b+1)+') + '+offset+']';
 if(t.columns.includes(label))throw Error('欄名已存在');
 if((t.rows.length+1)*(t.columns.length+1)>2_000_000)throw Error('衍生資料超出表格大小限制');
 let missing=0;const rows=t.rows.map(row=>{
  const x=row[a],y=row[b];let z:number|null=null;
  if(x!=null&&y!=null&&Number.isFinite(x)&&Number.isFinite(y)&&!(op==='div'&&y===0)){
   const v=scale*(op==='add'?x+y:op==='sub'?x-y:op==='mul'?x*y:x/y)+offset;if(Number.isFinite(v))z=v;
  }
  if(z===null)missing++;return [...row,z];
 });
 return {columns:[...t.columns,label],rows,missing};
}
export function worksheetCsv(t:ReturnType<typeof deriveWorksheet>){
 const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
 return [t.columns.map(quote).join(','),...t.rows.map(row=>row.map(v=>v==null||!Number.isFinite(v)?'':String(v)).join(','))].join('\r\n')+'\r\n';
}
