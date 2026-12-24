import {index,type NetworkView} from '../model/network';
export interface Level{readonly f:number;readonly db:number}
/** |Sij| in dB over frequency; masked and exactly zero samples are left out. */
export function levels(n:NetworkView,i:number,j:number):Level[]{
 const out:Level[]=[];for(let k=0;k<n.freqHz.length;k++){const a=index(n,k,i,j),m=Math.hypot(n.data.at(a)!,n.data.at(a+1)!);if(n.mask.at(a/2)&&m>0)out.push({f:n.freqHz.at(k)!,db:20*Math.log10(m)})}
 return out;
}
/** Linear interpolation in dB, only inside the measured range. */
export function levelAt(c:readonly Level[],f:number):number|undefined{
 if(!c.length||f<c[0].f||f>c[c.length-1].f)return undefined;
 let hi=c.findIndex(p=>p.f>=f);if(c[hi].f===f)return c[hi].db;const a=c[hi-1],b=c[hi];return a.db+(b.db-a.db)*(f-a.f)/(b.f-a.f);
}
/** Frequency where the curve crosses `level` between two neighbours. */
export const cross=(a:Level,b:Level,level:number):number=>a.f+(b.f-a.f)*(level-a.db)/(b.db-a.db);
