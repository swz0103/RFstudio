import type {NetworkView} from '../model/network';
import {fitAutomaticKit,phaseDelaySeed} from './automatic-kit-fit';
import {evaluateKitModel,type KitKind} from './kit-fit';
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
 return {fit:kind==='thru'?line(n,lo,hi,limit):fitAutomaticKit(n,kind,0,lo,hi,limit).best,apart:null};
}
