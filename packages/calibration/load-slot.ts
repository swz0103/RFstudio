import {magnitude,type Complex} from '../rf-core/complex';
import {solveOnePort} from './one-port';
/** A test port has no source of power behind it, so the source match that comes out of a short, a load and an open is below 1. With the
 * load file in the place of the short or the open it is 3 on an ideal analyser, and 2.4 to 3.4 on five measured ports (0.04 to 0.40
 * when every file is in its place). A short and an open that change places only change the sign of all results, and are not seen here. */
export interface LoadSlot{/** Middle value of the source match over the sweep, as the files are. */readonly match:number;/** Which file must be the load so that the port gives no power back: 0 short, 1 load, 2 open; nothing when none does. */readonly load?:0|1|2|undefined}
/** Frequencies that are looked at, for the time it takes: our own, the middle value moves by less than 0.01 of 3 from all 401 points of a file (docs/DERIVATIONS.md, 6). */
const MOST=200;
const middle=(v:readonly number[])=>{const a=[...v].sort((x,y)=>x-y);return a.length?a[a.length>>1]:NaN};
/** known and read give short, load and open at a frequency; `count` frequencies, of which at most `MOST` are looked at. */
export function loadSlot(count:number,known:(i:number)=>readonly Complex[],read:(i:number)=>readonly Complex[]):LoadSlot|undefined{
 const step=Math.max(1,Math.ceil(count/MOST)),sample=Array.from({length:Math.ceil(count/step)},(_,k)=>k*step).flatMap(i=>{try{return [{g:known(i),m:read(i)}]}catch{return []}});
 const match=(order:readonly number[])=>middle(sample.flatMap(({g,m})=>{try{return [magnitude(solveOnePort(g,order.map(k=>m[k])).terms.sourceMatch)]}catch{return []}}));
 const now=match([0,1,2]);if(!(now>=1))return undefined;
 // The load in the place of the short and the other way round, and the same with the open.
 const other=([0,2] as const).map(k=>({load:k,match:match(k?[0,2,1]:[1,0,2])})).filter(q=>q.match<1).sort((a,b)=>a.match-b.match)[0];
 return {match:now,load:other?.load};
}
