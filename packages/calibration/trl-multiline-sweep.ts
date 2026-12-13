import type {NetworkView} from '../model/network';
import {checkSweep} from '../analysis/network-sweep';
import {sampleScattering} from '../rf-core/network-matrix';
import {unterminateSwitchTerms} from './switch-terms';
import {estimateMultilinePropagation} from './trl-multiline-propagation';
import {prepareMultilineResearchTrl,type MultilineResearchInput} from './trl-multiline-research';
import type {TrlSweepInput} from './trl-sweep';
export interface MultilineSweepInput{
 readonly lines:readonly {lengthM:number;network:NetworkView}[];
 readonly phaseVelocityMin:number;readonly phaseVelocityMax:number;
 readonly isolation:'resolved';readonly switchTerms:TrlSweepInput['switchTerms'];
}
export type MultilineSweepRow={index:number;frequencyHz:number;result:ReturnType<typeof estimateMultilinePropagation>}|{index:number;frequencyHz:number;diagnostic:string};
/** Research-only sweep: exact grid, no interpolation, no DUT correction.
 * Bound aggregate inputs and stream results; no persistent pair cache. */
export function* estimateMultilineSweep(input:MultilineSweepInput):Generator<MultilineSweepRow>{
 const {lines,switchTerms,phaseVelocityMin,phaseVelocityMax}=input;
 if(lines.length<3||lines.length>16||lines.some((l,i)=>!Number.isFinite(l.lengthM)||l.lengthM<0||i>0&&l.lengthM<=lines[i-1].lengthM)||new Set(lines.map(l=>l.network.sourceId)).size!==lines.length||lines.some(l=>!l.network.sourceId))throw Error('Require distinct sources and 3–16 increasing lengths');
 if(input.isolation!=='resolved'||!['resolved','measured'].includes(switchTerms.kind)||![phaseVelocityMin,phaseVelocityMax].every(Number.isFinite)||phaseVelocityMin<=0||phaseVelocityMax<phaseVelocityMin)throw Error('Explicit measurement state and velocity bounds required');
 const ref=lines[0].network,n=ref.freqHz.length;
 if(n*lines.length*(lines.length-1)/2>1000000)throw Error('Multiline sweep exceeds 1000000 pair evaluations');
 for(const {network} of lines)checkSweep(network,'abcd');
 const sw=switchTerms.kind==='measured'?[switchTerms.forward,switchTerms.reverse]:[];
 for(const q of sw){checkSweep(q,'s');if(q.ports!==1)throw Error('Switch terms require S1P');}
 for(const q of [...lines.map(l=>l.network),...sw]){
  if(q.freqHz.length!==n||q.z0[0].re!==ref.z0[0].re)throw Error('Multiline grid/reference mismatch');
  for(let i=0;i<n;i++)if(q.freqHz.at(i)!==ref.freqHz.at(i))throw Error('Multiline frequency grid mismatch');
 }
 for(let index=0;index<n;index++){const frequencyHz=ref.freqHz.at(index)!;try{
  const terms=switchTerms.kind==='measured'?{forward:sampleScattering(switchTerms.forward,index).value[0][0],reverse:sampleScattering(switchTerms.reverse,index).value[0][0]}:undefined;
  const result=estimateMultilinePropagation({lines:lines.map(l=>{const s=sampleScattering(l.network,index).value;return {lengthM:l.lengthM,measured:terms?unterminateSwitchTerms(s,terms):s};}),frequencyHz,referenceOhms:ref.z0[0].re,phaseVelocityMin,phaseVelocityMax,measurementState:'common-error-boxes-switch-terms-resolved'});
  yield {index,frequencyHz,result};
 }catch(e){yield {index,frequencyHz,diagnostic:e instanceof Error?e.message:String(e)};}}
}

/** Research DUT sweep. Same measured grid, explicit isolation and isolated
 * reflect channels, no inferred absolute line impedance. Wave correction
 * follows Speciale DOI 10.1109/MWSYM.1981.1129979; common eigenspace is an
 * experimental approximation, not the published NIST/TUG solver. */
export interface MultilineDutSweepInput extends Omit<MultilineSweepInput,'isolation'>{
 readonly reflect1:NetworkView;readonly reflect2:NetworkView;readonly dut:NetworkView;
 readonly isolation:MultilineResearchInput['isolation'];
 readonly reflectOffsetM:number;readonly expectedReflectPhaseRad:number;
 readonly outputPlane:MultilineResearchInput['outputPlane'];
}
export type MultilineDutRow={index:number;frequencyHz:number;status:'ok';calibrated:ReturnType<ReturnType<typeof prepareMultilineResearchTrl>['apply']>;diagnostics:ReturnType<typeof prepareMultilineResearchTrl>['diagnostics']}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
export function* calibrateMultilineDutSweep(input:MultilineDutSweepInput):Generator<MultilineDutRow>{
 const {lines,reflect1,reflect2,dut,switchTerms,phaseVelocityMin,phaseVelocityMax}=input;
 if(lines.length<3||lines.length>16||lines.some((l,i)=>!Number.isFinite(l.lengthM)||l.lengthM<0||i>0&&l.lengthM<=lines[i-1].lengthM))throw Error('Require 3–16 increasing physical lengths');
 const two=[...lines.map(l=>l.network),dut],one=[reflect1,reflect2,...(switchTerms.kind==='measured'?[switchTerms.forward,switchTerms.reverse]:[])];
 const ref=lines[0].network,n=ref.freqHz.length;
 if(new Set(two.map(q=>q.sourceId)).size!==two.length||two.some(q=>!q.sourceId)||one.some(q=>!q.sourceId))throw Error('Distinct line and independent DUT sources required');
 if(n*lines.length*(lines.length-1)/2>1000000||n>10000)throw Error('Multiline DUT sweep capacity exceeded');
 if(!['resolved','explicit-zero-assumption'].includes(input.isolation)||!['resolved','measured'].includes(switchTerms.kind)||!['thru-midpoint','thru-ends'].includes(input.outputPlane)||![phaseVelocityMin,phaseVelocityMax,input.reflectOffsetM,input.expectedReflectPhaseRad].every(Number.isFinite)||phaseVelocityMin<=0||phaseVelocityMax<phaseVelocityMin)throw Error('Explicit measurement state, reflect offset and velocity bounds required');
 for(const q of two)checkSweep(q,'abcd');
 for(const q of one){checkSweep(q,'s');if(q.ports!==1)throw Error('Reflect and switch terms require S1P');}
 for(const q of [...two,...one]){
  if(q.freqHz.length!==n||q.z0[0].re!==ref.z0[0].re)throw Error('Multiline grid/reference mismatch');
  for(let i=0;i<n;i++)if(q.freqHz.at(i)!==ref.freqHz.at(i))throw Error('Multiline frequency grid mismatch');
 }
 for(let index=0;index<n;index++){const frequencyHz=ref.freqHz.at(index)!;try{
  const sample=(q:NetworkView)=>sampleScattering(q,index).value;
  const terms=switchTerms.kind==='measured'?{forward:sample(switchTerms.forward)[0][0],reverse:sample(switchTerms.reverse)[0][0]}:undefined;
  const corrected=(q:NetworkView)=>terms?unterminateSwitchTerms(sample(q),terms):sample(q);
  const p=prepareMultilineResearchTrl({lines:lines.map(l=>({lengthM:l.lengthM,measured:corrected(l.network)})),frequencyHz,referenceOhms:ref.z0[0].re,phaseVelocityMin,phaseVelocityMax,measurementState:'common-error-boxes-switch-terms-resolved',method:'shortest-anchor',dutCorrection:'wave',measuredPort1Reflect:sample(reflect1)[0][0],measuredPort2Reflect:sample(reflect2)[0][0],reflectOffsetM:input.reflectOffsetM,expectedReflectPhaseRad:input.expectedReflectPhaseRad,isolation:input.isolation,outputPlane:input.outputPlane});
  yield {index,frequencyHz,status:'ok',calibrated:p.apply(corrected(dut)),diagnostics:p.diagnostics};
 }catch(e){yield {index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}}
}
