import type {NetworkView} from '../model/network';
import {sampleScattering} from '../rf-core/network-matrix';
import {characterizeLinePoint,type LinePointResult} from './line-characterization';
import {checkSweep} from './network-sweep';

export interface LineSweepInput{
 readonly longer:NetworkView;
 readonly lengthM:number;
 readonly shorter?:{readonly network:NetworkView;readonly lengthM:number};
 readonly referencePlane:'calibrated-line-ends';
 /** External phase velocity interval, metres/second. Must bound true beta.
  * A branch is accepted only when exactly one candidate lies in this interval.
  * No continuity guesses across invalid points. */
 readonly phaseVelocityMin:number;
 readonly phaseVelocityMax:number;
 readonly modelTolerance?:number;
}
/** Agreement level offered for measured lines. */
export const MEASURED_LINE_TOLERANCE=.2;
export type LineSweepRow={index:number;frequencyHz:number;status:'ok';value:LinePointResult;effectivePermittivity:number}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
export function* characterizeLineSweep(input:LineSweepInput):Generator<LineSweepRow>{
 const {longer,shorter,lengthM,phaseVelocityMin:vmin,phaseVelocityMax:vmax}=input;
 if(input.referencePlane!=='calibrated-line-ends')throw Error('Requires known absolute line-end reference planes');
 checkSweep(longer,'abcd');
 if(shorter){
  checkSweep(shorter.network,'abcd');
  if(shorter.network.freqHz.length!==longer.freqHz.length||shorter.network.z0[0].re!==longer.z0[0].re)throw Error('Line grid/reference mismatch');
  for(let i=0;i<longer.freqHz.length;i++)if(longer.freqHz.at(i)!==shorter.network.freqHz.at(i))throw Error('Line frequency grid mismatch');
 }
 const length=lengthM-(shorter?.lengthM??0);
 if(![lengthM,length,vmin,vmax].every(Number.isFinite)||length<=0||shorter&&(!Number.isFinite(shorter.lengthM)||shorter.lengthM<=0)||vmin<=0||vmax<vmin)throw Error('Invalid length or phase velocity interval');
 for(let index=0;index<longer.freqHz.length;index++){
  const frequencyHz=longer.freqHz.at(index)!;
  try{
   const omega=2*Math.PI*frequencyHz,lo=omega/vmax,hi=omega/vmin;
   const s=sampleScattering(longer,index),short=shorter?{scattering:sampleScattering(shorter.network,index).value,lengthM:shorter.lengthM}:undefined;
   const value=characterizeLinePoint({scattering:s.value,referenceOhms:s.z0,lengthM,frequencyHz,expectedBeta:lo+(hi-lo)/2,referencePlane:input.referencePlane,shorter:short,modelTolerance:input.modelTolerance});
   const beta=value.gammaPerM.im,period=2*Math.PI/length;
   const eps=1e-10*Math.max(1,hi,period);
   if(beta<lo-eps||beta>hi+eps||beta-period>=lo-eps||beta+period<=hi+eps)throw Error('No unique phase branch within supplied velocity interval');
   const effectivePermittivity=(299792458*beta/omega)**2;
   if(!Number.isFinite(effectivePermittivity))throw Error('Effective permittivity out of range');
   yield {index,frequencyHz,status:'ok',value,effectivePermittivity};
  }catch(e){yield {index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}
 }
}
