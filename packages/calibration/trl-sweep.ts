import type {NetworkView} from '../model/network';
import {sampleScattering} from '../rf-core/network-matrix';
import {checkSweep} from '../analysis/network-sweep';
import {prepareFiniteThruTrl,prepareMeasuredTrl,prepareApproximateTrl,type UnknownReflectTrlResult,type MeasuredTrlResult} from './trl-known-reflect';
import {div,mul,sub} from '../rf-core/complex';
import {exactKnownGrid} from './known-standard-grid';
import {unterminateSwitchTerms} from './switch-terms';
export interface TrlSweepInput{
 readonly thru:NetworkView;readonly line:NetworkView;readonly reflect1:NetworkView;readonly reflect2:NetworkView;readonly dut:NetworkView;
 readonly thruLengthM:number;readonly lineLengthM:number;
 readonly phaseVelocityMin:number;readonly phaseVelocityMax:number;
 readonly expectedReflectPhaseRad:number;
 readonly reflectPlane:'thru-midpoint';readonly outputPlane:'thru-midpoint'|'thru-ends';
 /** Measured additive leakage is removed in raw directional coordinates,
  * before switch untermination. Resolved inputs are never corrected twice. */
 readonly isolation:'resolved'|'explicit-zero-assumption'|'measured';
 readonly isolationNetwork?:NetworkView;
 readonly reflectInput?:'separate-s1p'|'paired-s2p';
 /** Exact-subset maps each measured standard/switch/isolation independently to selected original DUT knots. */
 readonly measuredGrid?:'exact'|'exact-subset';
 readonly band?:{readonly startHz:number;readonly stopHz:number};
 readonly solver?:{readonly kind:'strict'}|{readonly kind:'measured-qr';readonly standardTolerance:number;readonly excess?:'refuse'|'report'}|{readonly kind:'approximate-flush';readonly standardTolerance:number;readonly linePhaseDeg?:number;readonly lineEstimate?:'measured-ratio';readonly lineDelayPs?:number};
 readonly switchTerms:{readonly kind:'resolved'}|{readonly kind:'measured';readonly forward:NetworkView;readonly reverse:NetworkView};
}
/** Original sample indices only. Explicit closed frequency interval; no
 * interpolation or omission of invalid points inside the requested band. */
export function trlBandIndices(reference:NetworkView,band?:TrlSweepInput['band']):{first:number;end:number}{
 const n=reference.freqHz.length;
 if(!n)throw Error('Empty TRL frequency grid');
 if(!band)return {first:0,end:n};
 const {startHz,stopHz}=band;
 if(!Number.isFinite(startHz)||!Number.isFinite(stopHz)||startHz<0||stopHz<startHz||startHz<reference.freqHz.at(0)!||stopHz>reference.freqHz.at(n-1)!)throw Error('TRL band must be within measured frequency bounds');
 let first=0;while(first<n&&reference.freqHz.at(first)!<startHz)first++;
 let end=first;while(end<n&&reference.freqHz.at(end)!<=stopHz)end++;
 if(first===end)throw Error('TRL band contains no original samples');
 return {first,end};
}
export type ApproximateTrlSweepResult=Omit<ReturnType<typeof prepareApproximateTrl>,'apply'>&{calibrated:ReturnType<ReturnType<typeof prepareApproximateTrl>['apply']>};
export type TrlSweepRow={index:number;frequencyHz:number;status:'ok';value:UnknownReflectTrlResult|MeasuredTrlResult|ApproximateTrlSweepResult}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
export function* calibrateTrlSweep(input:TrlSweepInput):Generator<TrlSweepRow>{
 for(const row of calibrateTrlBatch({...input,duts:[input.dut]}))yield row.rows[0];
}
/** Points whose standards disagree with the fitted error model by more than the
 * chosen level. They stay in the result; the caller tells the user. */
export function trlResidualExcess(rows:readonly TrlSweepRow[],tolerance:number):TrlSweepRow[]{
 return rows.filter(q=>q.status==='ok'&&'standardFitResidual' in q.value&&q.value.standardFitResidual>tolerance);
}
/** Frequency-major batch: standard solution is shared only within each frequency.
 * No persistent coefficient cache or unbounded array of frequency solutions. */
export function* calibrateTrlBatch(input:Omit<TrlSweepInput,'dut'>&{readonly duts:readonly NetworkView[]}):Generator<{index:number;frequencyHz:number;rows:TrlSweepRow[]}>{
 const {thru,line,reflect1,reflect2,duts,switchTerms}=input;
 if(!duts.length||duts.length>16)throw Error('TRL batch requires 1–16 DUTs');
 if(input.solver&&input.solver.kind!=='strict'&&input.solver.kind!=='measured-qr'&&input.solver.kind!=='approximate-flush')throw Error('Explicit TRL solver required');
 if(input.solver&&input.solver.kind!=='strict'&&(!Number.isFinite(input.solver.standardTolerance)||input.solver.standardTolerance<=0||input.solver.standardTolerance>=1))throw Error('Explicit standard-fit tolerance required');
 if(!['resolved','explicit-zero-assumption','measured'].includes(input.isolation)||!['resolved','measured'].includes(switchTerms.kind))throw Error('Explicit isolation and switch-term state required');
 const paired=input.reflectInput==='paired-s2p';if(input.reflectInput!==undefined&&!['separate-s1p','paired-s2p'].includes(input.reflectInput))throw Error('Invalid TRL reflect input');
 if(paired&&reflect1!==reflect2)throw Error('Paired reflect requires one common S2P source');
 const leakage=input.isolationNetwork;
 if(input.isolation==='measured'?(!leakage||switchTerms.kind!=='measured'):leakage!==undefined)throw Error('Measured isolation requires raw switch-term measurements and a separate matched-port S2P');
 if(input.reflectPlane!=='thru-midpoint'||!['thru-midpoint','thru-ends'].includes(input.outputPlane))throw Error('Explicit reference planes required');
 const approximate=input.solver?.kind==='approximate-flush';if(approximate&&!Number.isFinite(input.expectedReflectPhaseRad))throw Error('Reflect phase hint required');if(input.solver?.kind==='approximate-flush'){const s=input.solver;const modes=Number(s.linePhaseDeg!==undefined)+Number(s.lineEstimate!==undefined)+Number(s.lineDelayPs!==undefined);if(input.thruLengthM!==0||!paired||modes!==1||s.linePhaseDeg!==undefined&&!Number.isFinite(s.linePhaseDeg)||s.lineEstimate!==undefined&&s.lineEstimate!=='measured-ratio'||s.lineDelayPs!==undefined&&(!Number.isFinite(s.lineDelayPs)||s.lineDelayPs<=0))throw Error('Approximate TRL requires zero thru, paired reflect and exactly one valid line estimate');}const d=input.lineLengthM-input.thruLengthM;
 if(!approximate&&(![d,input.thruLengthM,input.lineLengthM,input.phaseVelocityMin,input.phaseVelocityMax,input.expectedReflectPhaseRad].every(Number.isFinite)||input.thruLengthM<0||d<=0||input.phaseVelocityMin<=0||input.phaseVelocityMax<input.phaseVelocityMin))throw Error('Invalid TRL dimensions or phase bounds');
 const two=[thru,line,...duts,...(paired?[reflect1]:[])],one=[...(paired?[]:[reflect1,reflect2]),...(switchTerms.kind==='measured'?[switchTerms.forward,switchTerms.reverse]:[])];
 for(const n of two)checkSweep(n,'abcd');
 for(const n of one){checkSweep(n,'s');if(n.ports!==1)throw Error('Reflect and switch terms require S1P');}
 if(leakage){checkSweep(leakage,'abcd');if([...two,...one].some(n=>n.sourceId===leakage.sourceId)||!leakage.sourceId)throw Error('Isolation requires independent matched-port source');}
 const dut=duts[0],policy=input.measuredGrid??'exact';if(!['exact','exact-subset'].includes(policy))throw Error('Invalid TRL measured grid policy');
 const {first,end}=trlBandIndices(dut,input.band),target=Float64Array.from({length:end-first},(_,i)=>dut.freqHz.at(first+i)!);
 const sourceIndices=new Map<NetworkView,Int32Array>();
 for(const n of [...two,...one,...(leakage?[leakage]:[])]){
  if(n.z0.length!==n.ports||!Number.isFinite(thru.z0[0]?.re)||thru.z0[0].re<=0||n.z0.some(z=>!Number.isFinite(z.re)||z.re!==thru.z0[0].re||z.im!==0)||n.data.length!==2*n.ports*n.ports*n.freqHz.length||n.mask.length!==n.ports*n.ports*n.freqHz.length)throw Error('TRL grid/reference mismatch');
  if(policy==='exact-subset'&&!duts.includes(n)){
   if(!sourceIndices.has(n)){try{sourceIndices.set(n,exactKnownGrid(n.freqHz,target));}catch(e){throw Error('TRL measured source missing exact selected DUT grid: '+(e as Error).message);}}
  }else{
   if(n.freqHz.length!==dut.freqHz.length)throw Error('TRL grid/reference mismatch');
   for(let k=0;k<n.freqHz.length;k++)if(n.freqHz.at(k)!==dut.freqHz.at(k))throw Error('TRL frequency grid mismatch');
  }
 }
 const independent=[...two,...one,...(leakage?[leakage]:[])];
 if(independent.some(n=>!n.sourceId)||new Set(independent.map(n=>n.sourceId)).size!==independent.length)throw Error('TRL standards, switch terms and independent DUT require distinct sources');
 for(let index=first;index<end;index++){
  const frequencyHz=dut.freqHz.at(index)!;
  try{
   const sourceIndex=(n:NetworkView)=>sourceIndices.get(n)?.[index-first]??index;
   const sample=(n:NetworkView)=>sampleScattering(n,sourceIndex(n)).value;
   const terms=switchTerms.kind==='measured'?{forward:sample(switchTerms.forward)[0][0],reverse:sample(switchTerms.reverse)[0][0]}:undefined;
   const isolation=(k:number)=>{const j=sourceIndex(leakage!)*8+2*k,re=leakage!.data.at(j)!,im=leakage!.data.at(j+1)!;if(!leakage!.mask.at(j/2)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('Invalid TRL isolation transmission');return {re,im};};
   const iso=leakage?{forward:isolation(2),reverse:isolation(1)}:undefined;
   const corrected=(n:NetworkView)=>{const m=sample(n),raw=iso?[[m[0][0],sub(m[0][1],iso.reverse)],[sub(m[1][0],iso.forward),m[1][1]]]:m;return terms?unterminateSwitchTerms(raw,terms):raw;};
   const reflects=paired?corrected(reflect1):undefined;
   // Reflect S1P inputs must already be isolated one-port measurements;
   // two-port switch correction is applied only to the two-port standards/DUT.
   const standards={thru:corrected(thru),line:corrected(line),referenceOhms:thru.z0[0].re,frequencyHz,deltaLengthM:d,thruLengthM:input.thruLengthM,phaseVelocityMin:input.phaseVelocityMin,phaseVelocityMax:input.phaseVelocityMax,expectedReflectPhaseRad:input.expectedReflectPhaseRad,measurementState:'common-error-boxes-switch-terms-resolved',measuredPort1Reflect:reflects?reflects[0][0]:sample(reflect1)[0][0],measuredPort2Reflect:reflects?reflects[1][1]:sample(reflect2)[0][0],reflectPlane:input.reflectPlane,outputPlane:input.outputPlane} as const;
   if(input.solver?.kind==='approximate-flush'){const s=input.solver,angle=s.lineDelayPs!==undefined?-2*Math.PI*frequencyHz*s.lineDelayPs*1e-12:(s.linePhaseDeg??0)*Math.PI/180,phase=input.expectedReflectPhaseRad;const guess=s.lineEstimate==='measured-ratio'?div(standards.line[1][0],standards.thru[1][0]):{re:Math.cos(angle),im:Math.sin(angle)};const p=prepareApproximateTrl({thru:standards.thru,line:standards.line,measuredReflectMatrix:reflects!,referenceOhms:standards.referenceOhms,approximateLine:guess,approximateReflect:{re:Math.cos(phase),im:Math.sin(phase)},standardTolerance:input.solver.standardTolerance});const {apply,...diagnostics}=p;yield {index,frequencyHz,rows:duts.map(dut=>{try{return {index,frequencyHz,status:'ok' as const,value:{...diagnostics,calibrated:apply(corrected(dut))}};}catch(e){return {index,frequencyHz,status:'invalid' as const,diagnostic:String(e)};}})};continue;}
   const prepared=input.solver?.kind==='measured-qr'?prepareMeasuredTrl({...standards,thruLengthM:0,standardTolerance:input.solver.standardTolerance,excess:input.solver.excess,measuredReflectMatrix:reflects}):prepareFiniteThruTrl(standards);
   const rows:TrlSweepRow[]=duts.map(dut=>{try{const value=prepared.apply(corrected(dut));if(input.solver?.kind==='measured-qr'&&input.outputPlane==='thru-ends'&&input.thruLengthM>0){const r=Math.exp(-value.gammaPerM.re*input.thruLengthM),p=-value.gammaPerM.im*input.thruLengthM,factor={re:r*Math.cos(p),im:r*Math.sin(p)};return {index,frequencyHz,status:'ok',value:{...value,calibrated:value.calibrated.map(row=>row.map(v=>mul(v,factor)))}};}return {index,frequencyHz,status:'ok',value};}catch(e){return {index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}});
   yield {index,frequencyHz,rows};
  }catch(e){yield {index,frequencyHz,rows:duts.map(()=>({index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)}))};}
 }
}
