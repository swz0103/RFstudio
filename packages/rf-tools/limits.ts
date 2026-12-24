import type {NetworkView} from '../model/network';
import {levelAt,levels} from './curve';
/** One line of a specification: |Sij| must stay below (max) or above (min) `db` from `from` to `to`. */
export interface Limit{readonly i:number;readonly j:number;readonly from:number;readonly to:number;readonly side:'max'|'min';readonly db:number}
export interface Verdict{readonly state:'pass'|'fail'|'partial'|'none';readonly worst?:number;readonly at?:number;readonly margin?:number}
/** The worst point of each limit. A limit the sweep covers only in part can fail, but never pass. */
export function judge(n:NetworkView,limits:readonly Limit[]):Verdict[]{
 return limits.map(l=>{
  if(!(l.to>l.from)||!Number.isFinite(l.db))throw Error('每一條規格的結束頻率要大於開始頻率');
  if(l.i>=n.ports||l.j>=n.ports)return {state:'none'};
  const c=levels(n,l.i,l.j),inside=c.filter(p=>p.f>=l.from&&p.f<=l.to);
  for(const f of [l.from,l.to]){const db=levelAt(c,f);if(db!==undefined)inside.push({f,db})}
  if(!inside.length)return {state:'none'};
  const w=inside.reduce((a,b)=>(l.side==='max'?b.db>a.db:b.db<a.db)?b:a),margin=l.side==='max'?l.db-w.db:w.db-l.db,whole=c[0].f<=l.from&&c[c.length-1].f>=l.to;
  return {state:margin<0?'fail':whole?'pass':'partial',worst:w.db,at:w.f,margin};
 });
}
