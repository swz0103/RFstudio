import type {NetworkView} from '../model/network';
import {sampleScattering} from '../rf-core/network-matrix';
import {checkSweep} from '../analysis/network-sweep';
import {prepareFiniteThruTrl,type UnknownReflectTrlResult} from './trl-known-reflect';
import {unterminateSwitchTerms} from './switch-terms';
export interface TrlSweepInput{
 readonly thru:NetworkView;readonly line:NetworkView;readonly reflect1:NetworkView;readonly reflect2:NetworkView;readonly dut:NetworkView;
 readonly thruLengthM:number;readonly lineLengthM:number;
 readonly phaseVelocityMin:number;readonly phaseVelocityMax:number;
 readonly expectedReflectPhaseRad:number;
 readonly reflectPlane:'thru-midpoint';readonly outputPlane:'thru-midpoint'|'thru-ends';
 readonly isolation:'resolved';
 readonly switchTerms:{readonly kind:'resolved'}|{readonly kind:'measured';readonly forward:NetworkView;readonly reverse:NetworkView};
}
export type TrlSweepRow={index:number;frequencyHz:number;status:'ok';value:UnknownReflectTrlResult}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
export function* calibrateTrlSweep(input:TrlSweepInput):Generator<TrlSweepRow>{
 for(const row of calibrateTrlBatch({...input,duts:[input.dut]}))yield row.rows[0];
}
/** Frequency-major batch: standard solution is shared only within each frequency.
 * No persistent coefficient cache or unbounded array of frequency solutions. */
export function* calibrateTrlBatch(input:Omit<TrlSweepInput,'dut'>&{readonly duts:readonly NetworkView[]}):Generator<{index:number;frequencyHz:number;rows:TrlSweepRow[]}>{
 const {thru,line,reflect1,reflect2,duts,switchTerms}=input;
 if(!duts.length||duts.length>16)throw Error('TRL batch requires 1–16 DUTs');
 if(input.isolation!=='resolved'||!['resolved','measured'].includes(switchTerms.kind))throw Error('Explicit isolation and switch-term state required');
 if(input.reflectPlane!=='thru-midpoint'||!['thru-midpoint','thru-ends'].includes(input.outputPlane))throw Error('Explicit reference planes required');
 const d=input.lineLengthM-input.thruLengthM;
 if(![d,input.thruLengthM,input.lineLengthM,input.phaseVelocityMin,input.phaseVelocityMax,input.expectedReflectPhaseRad].every(Number.isFinite)||input.thruLengthM<0||d<=0||input.phaseVelocityMin<=0||input.phaseVelocityMax<input.phaseVelocityMin)throw Error('Invalid TRL dimensions or phase bounds');
 const two=[thru,line,...duts],one=[reflect1,reflect2,...(switchTerms.kind==='measured'?[switchTerms.forward,switchTerms.reverse]:[])];
 for(const n of two)checkSweep(n,'abcd');
 for(const n of one){checkSweep(n,'s');if(n.ports!==1)throw Error('Reflect and switch terms require S1P');}
 for(const n of [...two,...one]){
  if(n.freqHz.length!==thru.freqHz.length||n.z0[0].re!==thru.z0[0].re)throw Error('TRL grid/reference mismatch');
  for(let k=0;k<n.freqHz.length;k++)if(n.freqHz.at(k)!==thru.freqHz.at(k))throw Error('TRL frequency grid mismatch');
 }
 if(new Set(two.map(n=>n.sourceId)).size!==two.length)throw Error('Thru, line and independent DUT require distinct sources');
 for(let index=0;index<thru.freqHz.length;index++){
  const frequencyHz=thru.freqHz.at(index)!;
  try{
   const sample=(n:NetworkView)=>sampleScattering(n,index).value;
   const terms=switchTerms.kind==='measured'?{forward:sample(switchTerms.forward)[0][0],reverse:sample(switchTerms.reverse)[0][0]}:undefined;
   const corrected=(n:NetworkView)=>terms?unterminateSwitchTerms(sample(n),terms):sample(n);
   // Reflect S1P inputs must already be isolated one-port measurements;
   // two-port switch correction is applied only to the two-port standards/DUT.
   const prepared=prepareFiniteThruTrl({thru:corrected(thru),line:corrected(line),referenceOhms:thru.z0[0].re,frequencyHz,deltaLengthM:d,thruLengthM:input.thruLengthM,phaseVelocityMin:input.phaseVelocityMin,phaseVelocityMax:input.phaseVelocityMax,expectedReflectPhaseRad:input.expectedReflectPhaseRad,measurementState:'common-error-boxes-switch-terms-resolved',measuredPort1Reflect:sample(reflect1)[0][0],measuredPort2Reflect:sample(reflect2)[0][0],reflectPlane:input.reflectPlane,outputPlane:input.outputPlane});
   const rows:TrlSweepRow[]=duts.map(dut=>{try{return {index,frequencyHz,status:'ok',value:prepared.apply(corrected(dut))};}catch(e){return {index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}});
   yield {index,frequencyHz,rows};
  }catch(e){yield {index,frequencyHz,rows:duts.map(()=>({index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)}))};}
 }
}
