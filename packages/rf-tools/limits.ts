import type {NetworkView} from '../model/network';
import {levelAt,levels} from './curve';
/** One line of a specification: |Sij| must stay below (max) or above (min) `db` from `from` to `to`. */
export interface Limit{readonly i:number;readonly j:number;readonly from:number;readonly to:number;readonly side:'max'|'min';readonly db:number}
/** `none` and `partial` both mean that the data cannot decide. `missing` is the first stretch without a trusted value;
 * `weak` counts the points inside the limit that take part with a larger error. */
export interface Verdict{readonly state:'pass'|'fail'|'partial'|'none';readonly worst?:number;readonly at?:number;readonly margin?:number;readonly missing?:readonly [number,number];readonly weak?:number}
/** The worst point of each limit. Only trusted values can fail a part, and only trusted values without a hole can pass it. */
export function judge(n:NetworkView,limits:readonly Limit[]):Verdict[]{
 return limits.map(l=>{
  if(!(l.to>=l.from)||!Number.isFinite(l.db))throw Error('每一條規格的結束頻率要大於開始頻率');
  if(l.i>=n.ports||l.j>=n.ports)return {state:'none'};
  const c=levels(n,l.i,l.j),inside=c.filter(p=>p.f>=l.from&&p.f<=l.to),weak=inside.filter(p=>p.weak).length;
  for(const f of [l.from,l.to]){const db=levelAt(c,f);if(db!==undefined)inside.push({f,db})}
  const missing=uncovered(c,l.from,l.to);if(!inside.length)return {state:'none',...(missing?{missing}:{})};
  const w=inside.reduce((a,b)=>(l.side==='max'?b.db>a.db:b.db<a.db)?b:a),margin=l.side==='max'?l.db-w.db:w.db-l.db;
  return {state:margin<0?'fail':missing?'partial':'pass',worst:w.db,at:w.f,margin,...(missing?{missing}:{}),...(weak?{weak}:{})};
 });
}
/** First stretch of a range without trusted data. Frequencies that differ in the last digit count as equal. */
function uncovered(c:ReturnType<typeof levels>,from:number,to:number):[number,number]|undefined{
 const near=1e-9*Math.max(1,to);if(!c.length)return [from,to];if(c[0].f>from+near)return [from,Math.min(to,c[0].f)];
 for(let k=1;k<c.length;k++)if(c[k].hole&&c[k].f>from&&c[k-1].f<to)return [Math.max(from,c[k-1].f),Math.min(to,c[k].f)];
 const last=c[c.length-1].f;return last<to-near?[Math.max(from,last),to]:undefined;
}
