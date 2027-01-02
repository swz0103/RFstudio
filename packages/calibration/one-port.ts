import {type Complex,assertComplex,add,sub,mul,div,magnitude} from '../rf-core/complex';
import {solveComplexMatrix} from '../rf-core/matrix';
import {sampleScattering} from '../rf-core/network-matrix';
import type {NetworkView} from '../model/network';
const ONE:Complex={re:1,im:0};
/* Limits of arithmetic, our own (docs/DERIVATIONS.md, 6): a term or a divisor this small next to what it is taken from has lost the digits that a file holds, and
 * put back in place the terms have to give the readings. They only refuse. On the public readings nothing comes near them, and ten times more or less changes nothing. */
const SMALL=1e-12,BACK=1e-10;
/** Most frequencies of one calibration, for the time and the memory it takes. */
const POINTS=50000;
export interface OnePortTerms{directivity:Complex;sourceMatch:Complex;reflectionTracking:Complex}
export interface OnePortSolution{terms:OnePortTerms;reciprocalCondition:number;relativeResidual:number}
/** m = d + t Γ/(1-s Γ). Exactly three known, not necessarily ideal standards.
 * Linear system [1, Γ, mΓ] [d, t-ds, s]^T = m.
 * No interpolation, default ideal substitution or pseudoinverse. */
export function solveOnePort(known:readonly Complex[],measured:readonly Complex[]):OnePortSolution{
 if(known.length!==3||measured.length!==3)throw Error('SOL 需要三組已知及實測標準');
 const a=known.map((g,i)=>{assertComplex(g);assertComplex(measured[i]);return [ONE,g,mul(measured[i],g)];});
 const q=solveComplexMatrix(a,measured.map(m=>[m]));
 const d=q.value[0][0],b=q.value[1][0],s=q.value[2][0],t=add(b,mul(d,s));
 const terms={directivity:d,sourceMatch:s,reflectionTracking:t};
 if(magnitude(t)<=SMALL)throw Error('反射追蹤過小，校正無法可靠反算');
 for(let i=0;i<3;i++){
  const estimate=embedOnePort(known[i],terms);
  if(magnitude(sub(estimate,measured[i]))>BACK*Math.max(1,magnitude(measured[i])))throw Error('標準件前向殘差超限');
 }
 return {terms,reciprocalCondition:q.reciprocalCondition,relativeResidual:q.relativeResidual};
}
function checkedDiv(a:Complex,b:Complex,scale:number){if(magnitude(b)<=SMALL*Math.max(1,scale))throw Error('一埠校正分母近奇異');return div(a,b);}
export function embedOnePort(g:Complex,e:OnePortTerms):Complex{
 const sg=mul(e.sourceMatch,g);
 return add(e.directivity,checkedDiv(mul(e.reflectionTracking,g),sub(ONE,sg),magnitude(sg)));
}
export function correctOnePort(m:Complex,e:OnePortTerms):Complex{
 const q=sub(m,e.directivity),v=mul(e.sourceMatch,q);
 return checkedDiv(q,add(e.reflectionTracking,v),Math.max(magnitude(e.reflectionTracking),magnitude(v)));
}
export type OnePortRow={index:number;frequencyHz:number;status:'ok';solution:OnePortSolution;corrected:Complex}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
/** Exact-grid, same-reference one-port calibration of a separate DUT.
 * Failed rows retain original frequency/index and never receive synthetic values. */
export function* calibrateOnePort(known:readonly NetworkView[],measured:readonly NetworkView[],dut:NetworkView):Generator<OnePortRow>{
 if(known.length!==3||measured.length!==3)throw Error('SOL 需要三組標準');
 const networks=[...known,...measured,dut],count=dut.freqHz.length,z=dut.z0[0]?.re;
 if(!count||count>POINTS)throw Error('SOL 頻點容量須介於 1–50000');
 for(const n of networks){
  if(n.ports!==1||n.waveDef!=='power'||n.z0.length!==1||!Number.isFinite(z)||z<=0||n.z0[0].re!==z||n.z0[0].im!==0||n.freqHz.length!==count||n.data.length!==2*count||n.mask.length!==count)throw Error('SOL 需要相同正實數參考阻抗與一埠頻率網格');
 }
 let previous=-Infinity;
 for(let k=0;k<count;k++){
  const f=dut.freqHz.at(k)!;
  if(!Number.isFinite(f)||f<0||f<=previous||networks.some(n=>n.freqHz.at(k)!==f))throw Error('SOL 頻率網格不一致');
  previous=f;
 }
 for(let k=0;k<count;k++){
  const frequencyHz=dut.freqHz.at(k)!;
  try{
   const get=(n:NetworkView)=>sampleScattering(n,k).value[0][0];
   const solution=solveOnePort(known.map(get),measured.map(get));
   yield {index:k,frequencyHz,status:'ok',solution,corrected:correctOnePort(get(dut),solution.terms)};
  }catch(e){yield {index:k,frequencyHz,status:'invalid',diagnostic:(e as Error).message};}
 }
}
