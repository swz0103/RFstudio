import type {Curve} from '../model/curve';
import type {Plot} from '../model/plot';
import {csvCell} from '../format/csv';
/** The picture of an analysis: its curves, the limits of its axis and the lines across it. */
export interface Figure{readonly curves:readonly Curve[];readonly range:readonly [number|undefined,number|undefined];readonly lines:readonly number[];readonly kind:Plot['kind']}
const unit=(label:string|undefined)=>/\(([^()]+)\)\s*$/.exec(label??'')?.[1]??'';
/** A curve with at least one point to see. */
export const drawn=(c:Curve)=>c.points.some(q=>Number.isFinite(q.x)&&Number.isFinite(q.y));
export const chartable=(f:Figure|undefined):boolean=>f?.kind==='xy'&&f.curves.some(drawn);
/** Curves that share their X values share one X column; the others bring their own.
 * A table cannot say that a value is doubtful, so such a cell stays empty. */
export function figureTable(curves:readonly Curve[]):{text:string;at:{x:number;y:number}[]}{
 const columns:{name:string;values:readonly number[]}[]=[],grids:{column:number;x:number[]}[]=[],taken=new Set<string>(),at:{x:number;y:number}[]=[];
 const put=(wish:string,values:readonly number[])=>{const base=wish.trim()||'數值',m=/^(.*?)(\s*\([^()]*\))?$/.exec(base)!;let name=base;for(let k=2;taken.has(name);k++)name=`${m[1]} ${k}${m[2]??''}`;taken.add(name);return columns.push({name,values})-1};
 for(const c of curves){
  const x=c.points.map(q=>q.x);let grid=grids.find(g=>g.x.length===x.length&&g.x.every((v,k)=>Object.is(v,x[k])));if(!grid)grids.push(grid={column:put(c.xLabel??curves.find(q=>q.xLabel)?.xLabel??'X',x),x});
  const u=unit(c.yLabel??curves.find(q=>q.yLabel&&q.axis===c.axis)?.yLabel);at.push({x:grid.column,y:put(c.name+(u&&!unit(c.name)?` (${u})`:''),c.points.map((q,k)=>c.doubt?.pale[k]?NaN:q.y))});
 }
 const rows=columns.reduce((n,c)=>Math.max(n,c.values.length),0),cell=(v:number|undefined)=>v!==undefined&&Number.isFinite(v)?String(v):'';
 return {text:[columns.map(c=>csvCell(c.name)).join(),...Array.from({length:rows},(_,k)=>columns.map(c=>cell(c.values[k])).join())].join('\n')+'\n',at};
}
