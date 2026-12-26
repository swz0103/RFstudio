/** The same operation on many files: one line of numbers for each, and one table with all the curves it made. */
import {runCurve,type CurveAnswer,type CurveOp,type CurveSettings,type NamedCurve} from './curve-tool';
export interface BatchLine{readonly id:string;readonly name:string;readonly answer?:CurveAnswer;readonly why:string}
type Cell=string|number|null;
export interface BatchTable{readonly columns:string[];readonly rows:Cell[][]}
/** `like` is the curve on screen; a file whose columns are called differently is left out with the reason. */
export function runBatch(op:CurveOp,files:readonly {readonly id:string;readonly name:string;readonly curve:NamedCurve|string}[],like:NamedCurve,b:NamedCurve|undefined,s:CurveSettings,from=NaN,to=NaN):BatchLine[]{
 return files.map(({id,name,curve})=>{
  if(typeof curve==='string')return {id,name,why:curve};if(curve.x!==like.x||curve.y!==like.y)return {id,name,why:'欄位不同'};
  try{return {id,name,answer:runCurve(op,curve,b,s,from,to),why:''}}catch(e){const t=(e as Error).message;return {id,name,why:/[\u4e00-\u9fff]/.test(t)?t:'算不出來'}}
 });
}
const titled=(name:string,unit:string)=>name+(unit?` (${unit})`:'');
/** The numbers worth reading, one row for each file. */
export function batchValues(lines:readonly BatchLine[]):BatchTable{
 const heads:string[]=[];for(const l of lines)for(const [n,,u] of l.answer?.values??[])if(!heads.includes(titled(n,u)))heads.push(titled(n,u));
 return {columns:['檔案',...heads],rows:lines.map(l=>[l.name,...heads.map(h=>{const v=l.answer?.values.find(([n,,u])=>titled(n,u)===h)?.[1];return v!==undefined&&Number.isFinite(v)?v:null})])};
}
/** Every row of every answer, such as all the peaks, behind the name of its file. */
export function batchRows(lines:readonly BatchLine[]):BatchTable{
 const first=lines.find(l=>l.answer)?.answer;return {columns:['檔案',...(first?.table.columns??[])],rows:lines.flatMap(l=>l.answer?.table.rows.map(r=>[l.name,...r])??[])};
}
/** What the operation made of each file, side by side. Files measured at the same X share its column. */
export function batchCurves(lines:readonly BatchLine[],input:NamedCurve):BatchTable&{readonly rows:(number|null)[][];readonly pairs:[number,number][];readonly y:string}{
 const made=lines.flatMap(l=>{const c=l.answer?.curves.at(-1);return c&&c.points.length?[{name:l.name,c}]:[]});if(!made.length)throw Error('沒有可以畫的結果');
 const used=new Set<string>(),unique=(n:string)=>{let t=n,k=2;while(used.has(t))t=`${n} ${k++}`;used.add(t);return t},x=made[0].c.x??input.x,columns:string[]=[],data:(number|null)[][]=[],pairs:[number,number][]=[],value=(v:number)=>Number.isFinite(v)?v:null;
 const known:{points:readonly {x:number}[];at:number}[]=[];
 for(const {name,c} of made){
  let own=known.find(k=>k.points.length===c.points.length&&k.points.every((p,i)=>p.x===c.points[i].x));
  if(!own){own={points:c.points,at:columns.length};known.push(own);columns.push(unique(x));data.push(c.points.map(p=>value(p.x)))}
  pairs.push([own.at,columns.length]);columns.push(unique(name));data.push(c.points.map(p=>value(p.y)));
 }
 const count=data.reduce((n,d)=>Math.max(n,d.length),0);return {columns,rows:Array.from({length:count},(_,r)=>data.map(d=>d[r]??null)),pairs,y:made[0].c.y??input.y};
}
