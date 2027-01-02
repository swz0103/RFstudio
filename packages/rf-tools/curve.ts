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
/** The level between the samples along a curve that bends with them and never leaves the range of its two neighbours: the
 * cubic of F. N. Fritsch, R. E. Carlson, SIAM J. Numer. Anal. 17(2), 1980, 10.1137/0717021, with the slopes of F. N. Fritsch,
 * J. Butland, SIAM J. Sci. Stat. Comput. 5(2), 1984, 10.1137/0905021 (the harmonic mean of the two slopes beside a sample, with
 * weights 2h₂ + h₁ and h₂ + 2h₁; nought where they differ in sign). Next to a hole, an end of the sweep or an exact zero it is the
 * straight line of `levelAt`. */
export function bentAt(c:readonly Level[],f:number):number|undefined{
 const straight=levelAt(c,f);if(straight===undefined)return undefined;const k=c.findIndex(p=>p.f>=f);if(c[k].f===f||k<2||k>c.length-2||c[k-1].hole||c[k+1].hole)return straight;
 const x=[c[k-2].f,c[k-1].f,c[k].f,c[k+1].f],y=[c[k-2].db,c[k-1].db,c[k].db,c[k+1].db];if(!y.every(Number.isFinite))return straight;
 const h=[x[1]-x[0],x[2]-x[1],x[3]-x[2]],d=h.map((w,i)=>(y[i+1]-y[i])/w),slope=(i:number)=>{const a=d[i-1],b=d[i];if(!(a*b>0))return 0;const w1=2*h[i]+h[i-1],w2=h[i]+2*h[i-1];return (w1+w2)/(w1/a+w2/b)};
 const t=(f-x[1])/h[1],t2=t*t,t3=t2*t;return (2*t3-3*t2+1)*y[1]+(t3-2*t2+t)*h[1]*slope(1)+(3*t2-2*t3)*y[2]+(t3-t2)*h[1]*slope(2);
}
/** Frequency where the curve crosses `level` between two neighbours. */
export const cross=(a:Level,b:Level,level:number):number=>a.f+(b.f-a.f)*(Number.isFinite(a.db)&&Number.isFinite(b.db)?(level-a.db)/(b.db-a.db):(size(level)-size(a.db))/(size(b.db)-size(a.db)));
/** Largest and smallest level; a spread over the arguments of a function would fail on a long sweep. */
export const highest=(c:readonly Level[]):number=>c.reduce((m,p)=>Math.max(m,p.db),-Infinity);
export const lowest=(c:readonly Level[]):number=>c.reduce((m,p)=>Math.min(m,p.db),Infinity);
