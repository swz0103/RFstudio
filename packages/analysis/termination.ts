import type {NetworkView} from '../model/network';
import {add,div,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {sampleScattering} from '../rf-core/network-matrix';
/** S-parameters at any frequency inside the measurement. Between two samples the size follows a straight line in dB and the phase the shorter
 * way round; a value that is 0 in one of them follows the straight line of the complex numbers. For transistors this is better than
 * a straight line between the complex numbers: with every sample of two makers' tables left out once, the gain moves by 0.1 dB in the median
 * instead of 0.4 dB (docs/EVIDENCE.md). */
export function scatteringAt(n:NetworkView,hz:number):ComplexMatrix{
 const f=n.freqHz,last=f.length-1;if(!(hz>=f.at(0)!*(1-1e-9)&&hz<=f.at(last)!*(1+1e-9)))throw Error('S 參數沒有量到這個頻率');
 let lo=0,hi=last;while(hi-lo>1){const m=(lo+hi)>>1;if(f.at(m)!<=hz)lo=m;else hi=m}
 const at=[lo,hi].find(k=>Math.abs(f.at(k)!-hz)<=hz*1e-9);if(at!==undefined)return sampleScattering(n,at).value;
 const a=sampleScattering(n,lo).value,b=sampleScattering(n,hi).value,t=(hz-f.at(lo)!)/(f.at(hi)!-f.at(lo)!);
 return a.map((row,i)=>row.map((v,j)=>{
  const w=b[i][j],m=Math.hypot(v.re,v.im),q=Math.hypot(w.re,w.im);if(!m||!q)return add(scale(v,1-t),scale(w,t));
  const turn=div(w,v),p=Math.atan2(v.im,v.re)+t*Math.atan2(turn.im,turn.re),r=m**(1-t)*q**t;return {re:r*Math.cos(p),im:r*Math.sin(p)};
 }));
}
/** Reflection of a measured one-port at any frequency inside its range, seen from `z0`.
 * Between two samples it follows the straight line that joins them; outside the measurement there is no value. */
export function measuredTermination(n:NetworkView,hz:number,z0:number):Complex{
 if(n.ports!==1)throw Error('需要一埠檔');const f=n.freqHz,last=f.length-1;if(!(hz>=f.at(0)!&&hz<=f.at(last)!))throw Error('負載檔沒有量到這個頻率');
 let lo=0,hi=last;while(hi-lo>1){const m=(lo+hi)>>1;if(f.at(m)!<=hz)lo=m;else hi=m}
 const a=sampleScattering(n,lo),from=a.value[0][0],t=hi===lo?0:(hz-f.at(lo)!)/(f.at(hi)!-f.at(lo)!),g=t?add(scale(from,1-t),scale(sampleScattering(n,hi).value[0][0],t)):from,r=(z0-a.z0)/(z0+a.z0);
 return div(sub(g,{re:r,im:0}),sub({re:1,im:0},scale(g,r)));
}
/** Reflection at port 1 with `load` on port 2. */
export const inputReflection=(s:ComplexMatrix,load:Complex):Complex=>add(s[0][0],div(mul(mul(s[0][1],s[1][0]),load),sub({re:1,im:0},mul(s[1][1],load))));
