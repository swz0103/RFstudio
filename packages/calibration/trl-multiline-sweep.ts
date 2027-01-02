import type {NetworkView} from '../model/network';
import {checkSweep} from '../analysis/network-sweep';
import {sampleScattering} from '../rf-core/network-matrix';
import {unterminateSwitchTerms} from './switch-terms';
import {expectation} from '../rf-core/propagation';
import {manyLines,prepareMultilineTrl,type MultilineTrlInput} from './trl-multiline';
import type {TrlSweepInput} from './trl-sweep';
import {shownLengths} from './line-lengths';
import type {Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
export interface MultilineSweepInput{
 /** Shortest first. What the lines themselves show is used in place of all lengths but the first. */
 readonly lines:readonly {lengthM:number;network:NetworkView}[];
 /** About how fast waves run on the lines, for the first frequency; the later ones follow the result. */
 readonly phaseVelocity:number;
 readonly isolation:'resolved';readonly switchTerms:TrlSweepInput['switchTerms'];
}

/** Same measured grid, explicit isolation and isolated reflect channels, no inferred absolute line impedance. */
export interface MultilineDutSweepInput extends Omit<MultilineSweepInput,'isolation'>{
 readonly reflect1:NetworkView;readonly reflect2:NetworkView;readonly dut:NetworkView;
 readonly isolation:MultilineTrlInput['isolation'];
 readonly reflectOffsetM:number;readonly expectedReflectPhaseRad:number;
 readonly outputPlane:MultilineTrlInput['outputPlane'];
 /** Weight of every line at each frequency. Without them, the lines tell it themselves. */readonly weights?:readonly (readonly number[]|undefined)[]|undefined;
}
export type MultilineDutRow={index:number;frequencyHz:number;status:'ok';calibrated:ReturnType<ReturnType<typeof prepareMultilineTrl>['apply']>;diagnostics:ReturnType<typeof prepareMultilineTrl>['diagnostics']}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
export function* calibrateMultilineDutSweep(input:MultilineDutSweepInput):Generator<MultilineDutRow>{
 const {lines,reflect1,reflect2,dut,switchTerms,phaseVelocity}=input;
 if(!manyLines(lines))throw Error('Require 3–16 lines in order of length, of two lengths at least');
 const two=[...lines.map(l=>l.network),dut],one=[reflect1,reflect2,...(switchTerms.kind==='measured'?[switchTerms.forward,switchTerms.reverse]:[])];
 const ref=lines[0].network,n=ref.freqHz.length;
 if(new Set(two.map(q=>q.sourceId)).size!==two.length||two.some(q=>!q.sourceId)||one.some(q=>!q.sourceId))throw Error('Distinct line and independent DUT sources required');
 if(n*lines.length*(lines.length-1)/2>1000000||n>10000)throw Error('Multiline DUT sweep capacity exceeded');
 if(!['resolved','explicit-zero-assumption'].includes(input.isolation)||!['resolved','measured'].includes(switchTerms.kind)||!['thru-midpoint','thru-ends'].includes(input.outputPlane)||![phaseVelocity,input.reflectOffsetM,input.expectedReflectPhaseRad].every(Number.isFinite)||phaseVelocity<=0)throw Error('Explicit measurement state, reflect offset and wave speed required');
 for(const q of two)checkSweep(q,'abcd');
 for(const q of one){checkSweep(q,'s');if(q.ports!==1)throw Error('Reflect and switch terms require S1P');}
 for(const q of [...two,...one]){
  if(q.freqHz.length!==n||q.z0[0].re!==ref.z0[0].re)throw Error('Multiline grid/reference mismatch');
  for(let i=0;i<n;i++)if(q.freqHz.at(i)!==ref.freqHz.at(i))throw Error('Multiline frequency grid mismatch');
 }
 const sample=(q:NetworkView,k:number)=>sampleScattering(q,k).value;
 const corrected=(q:NetworkView,k:number):ComplexMatrix=>switchTerms.kind==='measured'?unterminateSwitchTerms(sample(q,k),{forward:sample(switchTerms.forward,k)[0][0],reverse:sample(switchTerms.reverse,k)[0][0]}):sample(q,k);
 const solve=(k:number,lengths:readonly number[],expectedPerM:Complex)=>prepareMultilineTrl({lines:lines.map((l,i)=>({lengthM:lengths[i],measured:corrected(l.network,k)})),expectedPerM,measurementState:'common-error-boxes-switch-terms-resolved',measuredPort1Reflect:sample(reflect1,k)[0][0],measuredPort2Reflect:sample(reflect2,k)[0][0],reflectOffsetM:input.reflectOffsetM,expectedReflectPhaseRad:input.expectedReflectPhaseRad,isolation:input.isolation,outputPlane:input.outputPlane,weights:input.weights?.[k]});
 const {lengths,speed}=shownLengths({hz:Float64Array.from({length:n},(_,k)=>ref.freqHz.at(k)!),lengths:lines.map(l=>l.lengthM),speed:phaseVelocity,line:(i,k)=>{try{return corrected(lines[i].network,k)}catch{return undefined}},solve:(k,l,e)=>solve(k,l,e).diagnostics}),expected=expectation(speed);
 for(let index=0;index<n;index++){const frequencyHz=ref.freqHz.at(index)!;try{
  const p=solve(index,lengths,expected.at(frequencyHz));expected.learn(frequencyHz,p.diagnostics.gammaPerM,lengths);
  yield {index,frequencyHz,status:'ok',calibrated:p.apply(corrected(dut,index)),diagnostics:p.diagnostics};
 }catch(e){yield {index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}}
}
