import {gapBetween,index,usable,WEAK,type NetworkView} from '../model/network';
/** `hole`: something is missing between this point and the one before it. `weak`: usable, with a larger error. */
export interface Level{readonly f:number;readonly db:number;readonly hole?:boolean;readonly weak?:boolean}
/** |Sij| in dB over frequency, only where the value can be trusted. A value of exactly zero is −∞ dB, not a missing one. */
export function levels(n:NetworkView,i:number,j:number):Level[]{
 const out:Level[]=[];let hole=false,before=-1;
 for(let k=0;k<n.freqHz.length;k++){
  const f=n.freqHz.at(k)!;if(!usable(n,k,i,j)){hole=true;continue}
  const a=index(n,k,i,j);if(before>=0&&gapBetween(n,before,f))hole=true;
  out.push({f,db:20*Math.log10(Math.hypot(n.data.at(a)!,n.data.at(a+1)!)),...(hole&&out.length?{hole}:{}),...(n.quality?.at(k)===WEAK?{weak:true}:{})});hole=false;before=f;
 }
 return out;
}
const size=(db:number)=>10**(db/20);
/** Between two neighbours in dB, or in magnitude next to an exact zero, which has no dB. */
const between=(a:Level,b:Level,f:number)=>{const t=(f-a.f)/(b.f-a.f);return Number.isFinite(a.db)&&Number.isFinite(b.db)?a.db+(b.db-a.db)*t:20*Math.log10(size(a.db)+(size(b.db)-size(a.db))*t)};
/** The level between the samples, only inside the measured range and never across a hole. */
export function levelAt(c:readonly Level[],f:number):number|undefined{
 if(!c.length||f<c[0].f||f>c[c.length-1].f)return undefined;
 const hi=c.findIndex(p=>p.f>=f);if(c[hi].f===f)return c[hi].db;return c[hi].hole?undefined:between(c[hi-1],c[hi],f);
}
/** Frequency where the curve crosses `level` between two neighbours. */
export const cross=(a:Level,b:Level,level:number):number=>a.f+(b.f-a.f)*(Number.isFinite(a.db)&&Number.isFinite(b.db)?(level-a.db)/(b.db-a.db):(size(level)-size(a.db))/(size(b.db)-size(a.db)));
/** Largest and smallest level; a spread over the arguments of a function would fail on a long sweep. */
export const highest=(c:readonly Level[]):number=>c.reduce((m,p)=>Math.max(m,p.db),-Infinity);
export const lowest=(c:readonly Level[]):number=>c.reduce((m,p)=>Math.min(m,p.db),Infinity);
