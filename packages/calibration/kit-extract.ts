import {index,type NetworkView} from '../model/network';
import {fitAutomaticKit,phaseDelaySeed} from './automatic-kit-fit';
import {evaluateKitModel,fitReflectionKit,type KitKind} from './kit-fit';
import {kitIdentifiability,refineReflectionLeastSquares} from './kit-identifiability';
/** Below this rms a better fit says nothing about a real one-port reading. */
const FLOOR=1e-4;
/** A line. With long cables still in the reading, the search over the whole range can end at an impedance no line has;
 * a lower part of the range then gives the delay, and the difference is still taken over the whole range. */
function line(n:NetworkView,lo:number,hi:number,limit:number){
 const z=n.z0[0].re,real=(q:{offset:{offsetZ0:number}})=>q.offset.offsetZ0>z/5&&q.offset.offsetZ0<5*z,whole=fitAutomaticKit(n,'thru',0,lo,hi,limit).best;if(real(whole))return whole;
 for(const part of [2,4,8,16]){let low;try{low=fitAutomaticKit(n,'thru',0,lo,lo+(hi-lo)/part,limit).best}catch{break}if(real(low))return evaluateKitModel(n,'thru',low.offset,{},lo,hi,limit)}
 throw Error('這個檔案不像一段線');
}
/** A load reflects next to nothing. A file that reflects most of what it gets is an open, a short, or a port with nothing on it:
 * the numbers would be hundreds to many thousands of ohms, and no load has those. */
const REFLECTS=2/3;
/** Mean size of the reflection at a port. */
function reflection(n:NetworkView,port:number,lo=0,hi=Infinity):number{
 let sum=0,count=0;for(let k=0;k<n.freqHz.length;k++){const f=n.freqHz.at(k)!,at=index(n,k,port,port);if(f>0&&f>=lo&&f<=hi){sum+=Math.hypot(n.data.at(at)!,n.data.at(at+1)!);count++}}return sum/count;
}
/** The port of a two-port reading that the load was on, where only one of the two can be. */
export const loadPort=(n:NetworkView):number=>reflection(n,0)>REFLECTS&&reflection(n,1)<=REFLECTS?1:0;
function load(n:NetworkView,lo:number,hi:number,limit:number){
 const mean=reflection(n,0,lo,hi);
 if(mean>REFLECTS)throw Error(`反射平均 ${mean.toFixed(2)}，匹配應該接近 0。可能選錯檔案、沒接好，或量在另一埠`);
 const best=fitAutomaticKit(n,'load',0,lo,hi,limit).best;if(best.accepted)return best;
 // Nothing constant behind a line explains it: then the plain mean, if that is closer on the whole.
 try{const plain=fitReflectionKit(n,'load',{delayPs:0,lossGohmPerS:0,offsetZ0:n.z0[0].re},0,lo,hi,limit);if(plain.rmsError<best.rmsError)return plain}catch{/* the fit above stays */}
 return best;
}
/** Parameters of a calibration standard with as few coefficients as the data asks for. Delay and C0 / L0 can
 * trade against higher coefficients with almost no change of the curve, so a coefficient is added only when
 * it removes a real part of the remaining error. The closest parameters come back also when they do not fit: the
 * largest difference says so. */
export function extractKit(n:NetworkView,kind:KitKind,lo:number,hi:number,limit:number){
 const points=Array.from(n.freqHz).filter(f=>f>0&&f>=lo&&f<=hi).length;if(points<4)throw Error('這段頻率不到 4 個點');
 if(kind==='open'||kind==='short'){
  const hint=phaseDelaySeed(n,kind,lo,hi),orders=[0,1,2,3].filter(o=>2*points>o+3);
  const fits=hint===null?[]:orders.flatMap(order=>{try{const fit=refineReflectionLeastSquares(n,kind,order,hint,lo,hi,limit);return fit?[{order,fit}]:[]}catch{return []}});
  const least=Math.min(...fits.map(f=>f.fit.rmsError)),best=fits.find(f=>f.fit.rmsError<=Math.max(FLOOR,1.05*least))??{order:0,fit:fitAutomaticKit(n,kind,0,lo,hi,limit).best};
  return {fit:best.fit,apart:kitIdentifiability(n,best.fit,best.order)};
 }
 return {fit:(kind==='thru'?line:load)(n,lo,hi,limit),apart:null};
}
