/** Formulas of single cells, as in a spreadsheet: `=B2/B$1`, `=AVERAGE(B1:B20)`. A bare column letter is the value of
 * that column in the same row. An empty cell makes a sum blank and is passed over by a function that takes a range. */
import {applyFunction,parseExpression,type Node} from './expression';
export interface CellRef{readonly column:string;readonly row:number}
const REF=/^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})$/;
export function cellRef(name:string):CellRef|undefined{const m=REF.exec(name);return m?{column:m[1].toUpperCase(),row:Number(m[2])-1}:undefined}
export const letterIndex=(letters:string)=>[...letters].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
export const parseCellFormula=(source:string):Node=>parseExpression(source.replace(/^\s*=/,''),true);
const inside=(n:Node):readonly Node[]=>n.t==='u'?[n.a]:n.t==='b'?[n.a,n.b]:n.t==='f'||n.t==='g'?n.args:[];
/** Whether a formula belongs to its one cell: it names a cell or a range, or nothing at all. */
export function forOneCell(tree:Node,names:readonly string[]):boolean{
 let cell=false,column=false;const walk=(n:Node)=>{if(n.t==='r'||n.t==='g')cell=true;else if(n.t==='v'){if(!names.includes(n.name)&&cellRef(n.name))cell=true;else column=true}inside(n).forEach(walk)};walk(tree);return cell||!column;
}
/** Every column the formula reads, as index; `find` knows the columns by name or letter. */
export function columnsRead(tree:Node,names:readonly string[],find:(name:string)=>number):number[]{
 const out=new Set<number>(),walk=(n:Node)=>{if(n.t==='r'){const a=letterIndex(n.a.column),b=letterIndex(n.b.column);for(let c=Math.min(a,b);c<=Math.max(a,b);c++)out.add(c)}else if(n.t==='v'){const r=names.includes(n.name)?undefined:cellRef(n.name);out.add(r?letterIndex(r.column):find(n.name))}inside(n).forEach(walk)};walk(tree);return [...out];
}
export interface CellReader{
 /** Value of a cell; null when it is empty. */at(column:number,row:number):number|null;
 /** Column of a name or bare letter. */find(name:string):number;readonly names:readonly string[];readonly row:number;
}
const sd=(v:readonly number[])=>{const m=v.reduce((a,b)=>a+b,0)/v.length;return Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/(v.length-1))};
const GATHER:Record<string,(v:number[])=>number>={sum:v=>v.reduce((a,b)=>a+b,0),average:v=>v.reduce((a,b)=>a+b,0)/v.length,count:v=>v.length,min:v=>v.reduce((a,b)=>Math.min(a,b),Infinity),max:v=>v.reduce((a,b)=>Math.max(a,b),-Infinity),stdev:sd,
 median:v=>{const s=[...v].sort((a,b)=>a-b),k=s.length>>1;return s.length%2?s[k]:(s[k-1]+s[k])/2}};
export function evaluateCell(n:Node,read:CellReader):number|null{
 const go=(q:Node):number|null=>{
  switch(q.t){
   case 'n':return q.v;
   case 'v':{const r=read.names.includes(q.name)?undefined:cellRef(q.name);return r?read.at(letterIndex(r.column),r.row):read.at(read.find(q.name),read.row)}
   case 'r':throw Error('範圍要放在 SUM、AVERAGE、MIN、MAX、COUNT、STDEV、MEDIAN 裡');
   case 'u':{const a=go(q.a);return a===null?null:-a}
   case 'b':{const a=go(q.a),b=go(q.b);if(a===null||b===null)return null;switch(q.op){case '+':return a+b;case '-':return a-b;case '*':return a*b;case '/':return a/b;case '^':return a**b}}
   case 'f':{const v=q.args.map(go);return v.some(x=>x===null)?null:applyFunction(q.name,v as number[])}
   case 'g':{const v:number[]=[];for(const a of q.args){if(a.t!=='r'){const x=go(a);if(x!==null)v.push(x);continue}
     const c0=letterIndex(a.a.column),c1=letterIndex(a.b.column);for(let r=Math.min(a.a.row,a.b.row);r<=Math.max(a.a.row,a.b.row);r++)for(let c=Math.min(c0,c1);c<=Math.max(c0,c1);c++){const x=read.at(c,r);if(x!==null)v.push(x)}}
    return q.name==='count'||q.name==='sum'||v.length?GATHER[q.name](v):null}
  }
 };
 const v=go(n);return v===null||!Number.isFinite(v)?null:v;
}
