import type {NetworkView} from '../model/network';
import {sampleScattering,sampleNetworkMatrix,renormalizeRealScattering,renormalizeToComplex} from '../rf-core/network-matrix';
import {scatteringToAbcd} from '../rf-core/two-port';
import {twoPortStability} from '../rf-core/stability';
import {twoPortGain} from '../rf-core/gain';
import {MatrixSolveError} from '../rf-core/matrix';
import type {ComplexMatrix} from '../rf-core/matrix';

export type SweepKind='s'|'z'|'y'|'abcd'|'stability'|'gain';
export const MAX_SWEEP_CELLS=200000;
export type SweepSample={index:number;frequencyHz:number;status:'ok';matrix?:ComplexMatrix;rcond?:number;residual?:number;stability?:ReturnType<typeof twoPortStability>;gain?:ReturnType<typeof twoPortGain>}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
export function checkSweep(n:NetworkView,kind:SweepKind){
 if(!['s','z','y','abcd','stability','gain'].includes(kind))throw Error('掃頻類型錯誤');
 if(!Number.isSafeInteger(n.ports)||n.ports<1||n.ports>16||!n.freqHz.length)throw Error('網路尺寸錯誤');
 if((kind==='abcd'||kind==='stability'||kind==='gain')&&n.ports!==2)throw Error('此分析僅支援二埠');
 const z=n.z0[0]?.re;
 if(n.waveDef!=='power'||!Number.isFinite(z)||z<=0||n.z0.length!==n.ports||n.z0.some(v=>v.re!==z||v.im!==0))throw Error('需要共同正實數參考阻抗');
 const width=kind==='stability'?4:n.ports*n.ports;
 if(n.freqHz.length*width>MAX_SWEEP_CELLS)throw Error('掃頻超過本次運算容量（200000 個矩陣元素或指標）');
 let prev=-Infinity;for(const f of n.freqHz){if(!Number.isFinite(f)||f<0||f<=prev)throw Error('掃頻網格無效');prev=f;}
}
/** No repair or interpolation. Invalid rows retain exact frequency/index. */
export function* networkSweep(n:NetworkView,kind:SweepKind):Generator<SweepSample>{
 checkSweep(n,kind);
 for(let index=0;index<n.freqHz.length;index++){
  const frequencyHz=n.freqHz.at(index)!;
  try{
   if(kind==='z'||kind==='y'){
    const q=sampleNetworkMatrix(n,index,kind);yield {index,frequencyHz,status:'ok',matrix:q.value,rcond:q.reciprocalCondition,residual:q.relativeResidual};
   }else{
    const s=sampleScattering(n,index);
    if(kind==='stability')yield {index,frequencyHz,status:'ok',stability:twoPortStability(s.value)};
    else if(kind==='gain')yield {index,frequencyHz,status:'ok',gain:twoPortGain(s.value)};
    else yield {index,frequencyHz,status:'ok',matrix:kind==='abcd'?scatteringToAbcd(s.value,s.z0):s.value};
   }
  }catch(e){yield {index,frequencyHz,status:'invalid',diagnostic:e instanceof MatrixSolveError?e.reason+': '+e.message:(e as Error).message};}
 }
}

/** Renormalize actual samples without modifying source or filling invalid data.
 * The file's known common-real reference is authoritative, not a TRL estimate. */
export function* renormalizationSweep(n:NetworkView,targetOhms:number,reactance=0):Generator<SweepSample>{
 checkSweep(n,'s');
 if(!Number.isFinite(targetOhms)||targetOhms<=0||!Number.isFinite(reactance))throw Error('Target reference impedance must be positive real');
 for(let index=0;index<n.freqHz.length;index++){
  const frequencyHz=n.freqHz.at(index)!;
  try{const s=sampleScattering(n,index),q=reactance?renormalizeToComplex(s.value,s.z0,{re:targetOhms,im:reactance}):renormalizeRealScattering(s.value,s.z0,targetOhms);
   yield {index,frequencyHz,status:'ok',matrix:q.value,rcond:q.reciprocalCondition,residual:q.relativeResidual};
  }catch(e){yield {index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}
 }
}
