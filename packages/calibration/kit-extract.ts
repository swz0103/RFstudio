import type {NetworkView} from '../model/network';
import {fitAutomaticKit,phaseDelaySeed} from './automatic-kit-fit';
import type {KitKind} from './kit-fit';
import {kitIdentifiability,refineReflectionLeastSquares} from './kit-identifiability';
/** Below this rms a better fit says nothing about a real one-port reading. */
const FLOOR=1e-4;
/** Parameters of a calibration standard with as few coefficients as the data asks for. Delay and C0 / L0 can
 * trade against higher coefficients with almost no change of the curve, so a coefficient is added only when
 * it removes a real part of the remaining error. */
export function extractKit(n:NetworkView,kind:KitKind,lo:number,hi:number,limit:number){
 const points=Array.from(n.freqHz).filter(f=>f>0&&f>=lo&&f<=hi).length;if(points<4)throw Error('這段頻率不到 4 個點');
 if(kind==='open'||kind==='short'){
  const hint=phaseDelaySeed(n,kind,lo,hi),orders=[0,1,2,3].filter(o=>2*points>o+3);
  const fits=hint===null?[]:orders.flatMap(order=>{try{const fit=refineReflectionLeastSquares(n,kind,order,hint,lo,hi,limit);return fit?[{order,fit}]:[]}catch{return []}});
  const least=Math.min(...fits.map(f=>f.fit.rmsError)),best=fits.find(f=>f.fit.rmsError<=Math.max(FLOOR,1.05*least))??{order:0,fit:fitAutomaticKit(n,kind,0,lo,hi,limit).best};
  return {fit:best.fit,apart:kitIdentifiability(n,best.fit,best.order)};
 }
 return {fit:fitAutomaticKit(n,kind,0,lo,hi,limit).best,apart:null};
}
