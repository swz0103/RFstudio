import {sweepTolerance} from '../model/frequency-grid';
import type {NetworkView} from '../model/network';
import {studentFactor} from '../rf-core/student';
import {levelAt,levels} from './curve';
/** One line of a specification: |Sij| must stay below (max) or above (min) `db` from `from` to `to`. */
export interface Limit{readonly i:number;readonly j:number;readonly from:number;readonly to:number;readonly side:'max'|'min';readonly db:number}
/** `none` and `partial` both mean that the data cannot decide. `near-pass` and `near-fail` are on that side of the limit, but by less than
 * the expanded uncertainty U of the reading: the guard band w = U of ILAC-G8:09/2019, 4.2.3 (JCGM 106:2012, 8.3.2). `missing` is the first stretch without a trusted value;
 * `weak` counts the points inside the limit that take part with a larger error. */
export interface Verdict{readonly state:'pass'|'near-pass'|'near-fail'|'fail'|'partial'|'none';/** Expanded uncertainty at the worst point, in dB. */readonly uncertainty?:number;readonly worst?:number;readonly at?:number;readonly margin?:number;readonly missing?:readonly [number,number];readonly weak?:number}
/** Expanded uncertainty in dB of one reading at a frequency. */
export type Uncertainty=(l:Limit,hz:number)=>number|undefined;
/** The worst point of each limit. Only trusted values can fail a part, and only trusted values without a hole can pass it. Without an
 * uncertainty the reading alone decides (simple acceptance, JCGM 106:2012, 8.2). When there should be one but not at the worst point,
 * the data cannot decide. */
export function judge(n:NetworkView,limits:readonly Limit[],uncertainty?:Uncertainty):Verdict[]{
 return limits.map(l=>{
  if(!(l.to>=l.from)||!Number.isFinite(l.db))throw Error('每一條規格的結束頻率要大於開始頻率');
  if(l.i>=n.ports||l.j>=n.ports)return {state:'none'};
  const c=levels(n,l.i,l.j),inside=c.filter(p=>p.f>=l.from&&p.f<=l.to),weak=inside.filter(p=>p.weak).length;
  for(const f of [l.from,l.to]){const db=levelAt(c,f);if(db!==undefined)inside.push({f,db})}
  const missing=uncovered(c,l.from,l.to);if(!inside.length)return {state:'none',...(missing?{missing}:{})};
  const w=inside.reduce((a,b)=>(l.side==='max'?b.db>a.db:b.db<a.db)?b:a),margin=l.side==='max'?l.db-w.db:w.db-l.db;
  const U=uncertainty?.(l,w.f),unsure=!!uncertainty&&!(U!==undefined&&U>=0);
  return {state:unsure?'partial':margin<0?margin>-(U??0)?'near-fail':'fail':missing?'partial':margin<(U??0)?'near-pass':'pass',worst:w.db,at:w.f,margin,...(U===undefined?{}:{uncertainty:U}),...(missing?{missing}:{}),...(weak?{weak}:{})};
 });
}
/** First stretch of a range without trusted data. An end of the sweep that is written with fewer digits still reaches the limit. */
function uncovered(c:ReturnType<typeof levels>,from:number,to:number):[number,number]|undefined{
 if(!c.length)return [from,to];const hz=c.map(q=>q.f);if(c[0].f>from+sweepTolerance(hz,0))return [from,Math.min(to,c[0].f)];
 for(let k=1;k<c.length;k++)if(c[k].hole&&c[k].f>from&&c[k-1].f<to)return [Math.max(from,c[k-1].f),Math.min(to,c[k].f)];
 const last=c[c.length-1].f;return last<to-sweepTolerance(hz,c.length-1)?[Math.max(from,last),to]:undefined;
}
/** Worst answer of several limits or files; undefined when there is none. */
export function worstOf(all:readonly Verdict['state'][]):Verdict['state']|undefined{
 return !all.length?undefined:all.includes('fail')?'fail':all.some(s=>s==='partial'||s==='none')?'partial':(['near-fail','near-pass'] as const).find(s=>all.includes(s))??'pass';
}
/** U from repeated measurements of the same part: the standard deviation of one reading over the files, times Student's factor for 95.45 %
 * (JCGM 100:2008, 4.2.2 and G.3.2). What the repeats share, such as the calibration, is not in it. */
export function repeatability(files:readonly NetworkView[]):Uncertainty{
 const kept=new Map<string,ReturnType<typeof levels>[]>();
 return (l,hz)=>{
  const name=l.i+','+l.j;let all=kept.get(name);if(!all)kept.set(name,all=files.filter(n=>l.i<n.ports&&l.j<n.ports).map(n=>levels(n,l.i,l.j)));
  const v=all.map(c=>levelAt(c,hz)),n=v.length;if(n<2||n<files.length||!v.every((x):x is number=>x!==undefined&&Number.isFinite(x)))return undefined;
  const mean=v.reduce((a,b)=>a+b,0)/n;return studentFactor(n-1)*Math.sqrt(v.reduce((a,b)=>a+(b-mean)**2,0)/(n-1));
 };
}
