import {index,type NetworkView} from '../model/network';
import {akaike,closestLoads,closestReflects,closestThru,type Candidate} from './kit-closest';
import type {KitKind,KitModel} from './kit-fit';
/** Mean reflection of a resistance five times the reference or a fifth of it, the same limits as for the impedance of a thru. A file
 * that reflects more than that is an open, a short, or a port with nothing on it, and the closest numbers would be hundreds to many
 * thousands of ohms. Loads on real boards reach 0.4 on the average up to 50 GHz. */
const REFLECTS=2/3;
/** Mean size of the reflection at a port. */
function reflection(n:NetworkView,port:number,lo=0,hi=Infinity):number{
 let sum=0,count=0;for(let k=0;k<n.freqHz.length;k++){const f=n.freqHz.at(k)!,at=index(n,k,port,port);if(f>0&&f>=lo&&f<=hi){sum+=Math.hypot(n.data.at(at)!,n.data.at(at+1)!);count++}}return sum/count;
}
/** The port of a two-port reading that the load was on, where only one of the two can be. */
export const loadPort=(n:NetworkView):number=>reflection(n,0)>REFLECTS&&reflection(n,1)<=REFLECTS?1:0;
/** Part of the accepted difference that is close enough on the average: a closer model is no gain (docs/DERIVATIONS.md). The criterion alone
 * described the errors of the measurement itself: a line of 16 ohms with -1.5 pF behind it for an open up to 6 GHz, to come from 0.0007
 * to 0.0006. Now the same open has 50 ohms and one coefficient. */
const ENOUGH=.1;
/** The first model that is close enough. They begin with the fewest numbers, and for a load with those that the table of an instrument can
 * hold. Where none is, the one with the lowest criterion. */
function chosen(fits:readonly Candidate[],enough:number):KitModel{
 const able=fits.map(q=>({...q,score:akaike(q.fit.rmsError,2*q.fit.points,q.free)})).filter(q=>q.score<Infinity);if(!able.length)throw Error('這段頻率的點不夠算出參數');
 return (able.find(q=>q.fit.rmsError<=enough)??able.reduce((a,b)=>b.score<a.score?b:a)).fit;
}
/** Parameters of a calibration standard: the closest ones by least squares, with as many numbers as the data ask for. They come back
 * also when they do not fit: the largest difference says so. `together`: what an open or a short turns at low frequencies, in ps. A line of
 * impedance Z1 and delay T in front of a capacitance has T/Z1 + C0 there, and in front of an inductance T·Z1 + L0. Delay, impedance and
 * coefficient lean on each other: of the closest numbers of the same measured open to 6, 18 and 40 GHz the delay is 15 to 24 ps, and this
 * sum 18.9 ps each time. */
export function extractKit(n:NetworkView,kind:KitKind,lo:number,hi:number,limit:number):{readonly fit:KitModel;readonly together:number|null}{
 const points=Array.from(n.freqHz).filter(f=>f>0&&f>=lo&&f<=hi).length;if(points<4)throw Error('這段頻率不到 4 個點');
 if(kind==='thru')return {fit:closestThru(n,lo,hi,limit),together:null};
 if(kind==='load'){
  const mean=reflection(n,0,lo,hi);if(mean>REFLECTS)throw Error(`反射平均 ${mean.toFixed(2)}，匹配應該接近 0。可能選錯檔案、沒接好，或量在另一埠`);
  return {fit:chosen(closestLoads(n,lo,hi,limit),ENOUGH*limit),together:null};
 }
 const fit=chosen(closestReflects(n,kind,lo,hi,limit,ENOUGH*limit),ENOUGH*limit),z=fit.referenceZ0,{delayPs,offsetZ0}=fit.offset;
 return {fit,together:kind==='open'?delayPs*z/offsetZ0+1e12*fit.parametersSI.C0*z:delayPs*offsetZ0/z+1e12*fit.parametersSI.L0/z};
}
/** What the difference between model and standard does to a corrected result, where the other standards are right. An error e_i of
 * standard i changes the reflection G of a device by e_i (G - G_j)(G - G_k) / ((G_i - G_j)(G_i - G_k)): U. Stumper, Adv. Radio Sci. 1,
 * 2003, pp. 1-8, 10.5194/ars-1-1-2003, eqs. 18 and 20 for a device of one port. With an ideal short, open and load in the other places: */
export function misfitCost(kind:KitKind,largest:number):{/** largest error of a device that is matched, */readonly matched:number;/** and of one that reflects everything. */readonly reflecting:number}|null{
 return kind==='thru'?null:kind==='load'?{matched:largest,reflecting:2*largest}:{matched:0,reflecting:largest};
}
