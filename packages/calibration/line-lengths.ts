import type {Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {CLEAR,expectation,toldApart} from '../rf-core/propagation';
import {lineDelay} from './line-delay';
/** Most frequencies that the lengths are worked out from, evenly spread: one number per line needs no more. Our own choice, docs/DERIVATIONS.md. */
const MOST=600;
export interface ShownLengths{readonly lengths:readonly number[];/** Metres per second, in the same metres. */readonly speed:number}
/** The lengths of the lines as the lines themselves show them. Only the first one, which sets the plane, and the metre are
 * taken from what somebody typed: all lengths together stay as near to the typed ones as one factor can bring them.
 *
 * All lines together set the transmission of a multiline calibration, so a wrong length would go into every result. But
 * the phase of each line comes out of the calibration without its length (J. A. Reynoso-Hernández, IEEE Microw. Wireless Compon.
 * Lett. 12(10), 395-397, 2002, 10.1109/LMWC.2002.804572). One length
 * per line follows from it as the straight line through the phases over the phase constant, by ordinary least squares.
 * The start is the delay of each line, from the eigenvalues of TRL, which need no length either. */
export function shownLengths(q:{readonly hz:ArrayLike<number>;readonly lengths:readonly number[];readonly speed:number;
 /** Line `i` at frequency `k`, free of the switch terms. */readonly line:(i:number,k:number)=>ComplexMatrix|undefined;
 readonly solve:(k:number,lengths:readonly number[],expectedPerM:Complex)=>{readonly gammaPerM:Complex;/** Phase of each line over the first. */readonly turned:readonly number[]}}):ShownLengths{
 const {hz,lengths}=q,base=lengths[0],typed=lengths.map(l=>l-base),known:ShownLengths={lengths,speed:q.speed};
 const delays=lengths.map((_,i)=>i?lineDelay(hz,k=>q.line(0,k),k=>q.line(i,k),typed[i]/q.speed):0);
 /** Times this, the values come nearest to the typed lengths. */
 const metres=(x:readonly number[])=>x.reduce((s,v,i)=>s+v*typed[i],0)/x.reduce((s,v)=>s+v*v,0);
 const all=delays.every((t):t is number=>t!==undefined)?delays:undefined,speed=all?metres(all):NaN;
 const start=all&&speed>0&&Number.isFinite(speed)?{lengths:all.map(t=>base+t*speed),speed}:known;
 const expected=expectation(start.speed),step=Math.max(1,Math.ceil(hz.length/MOST)),sum=lengths.map(()=>0);let weight=0;
 for(let k=0;k<hz.length;k+=step){
  if(!(hz[k]>0))continue;let r;try{r=q.solve(k,start.lengths,expected.at(hz[k]))}catch{continue}
  expected.learn(hz[k],r.gammaPerM,start.lengths);const beta=r.gammaPerM.im;if(toldApart(beta,start.lengths)<CLEAR)continue;
  r.turned.forEach((t,i)=>{sum[i]+=beta*t});weight+=beta*beta;
 }
 if(!weight)return start;const found=sum.map(s=>s/weight),scale=metres(found);return scale>0&&Number.isFinite(scale)?{lengths:found.map(l=>base+l*scale),speed:start.speed*scale}:start;
}
