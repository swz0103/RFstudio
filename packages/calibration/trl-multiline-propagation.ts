import {type Complex,assertComplex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {prepareProjectedTrlPairs} from './trl-propagation';
export interface MultilinePropagationInput{
 readonly lines:readonly {lengthM:number;measured:ComplexMatrix}[];
 readonly referenceOhms:number;readonly frequencyHz:number;readonly phaseVelocityMin:number;readonly phaseVelocityMax:number;
 readonly measurementState:'common-error-boxes-switch-terms-resolved';
}
export interface PairDiagnostic{shortIndex:number;longIndex:number;weight:number;gammaPerM?:Complex;determinantResidual?:number;diagnostic?:string}
/** Research-only pairwise consensus. Heuristic weights, correlated pairs;
 * not covariance-weighted NIST MultiCal or the TUG 4x4 calibration solver.
 * No DUT correction or absolute impedance is produced. */
export function estimateMultilinePropagation(input:MultilinePropagationInput){return run(input,false).result;}
/** Caller-scoped propagation plus retained actual chain ratios. */
export function prepareMultilinePropagation(input:MultilinePropagationInput){return run(input,true);}
function run(input:MultilinePropagationInput,retainRatios:boolean){
 const {lines,frequencyHz:f,referenceOhms:z,phaseVelocityMin:vmin,phaseVelocityMax:vmax}=input;
 if(lines.length<3||lines.length>16||lines.some((l,i)=>!Number.isFinite(l.lengthM)||l.lengthM<0||i>0&&l.lengthM<=lines[i-1].lengthM))throw Error('Require 3–16 strictly increasing line lengths');
 if(![f,z,vmin,vmax].every(Number.isFinite)||f<=0||z<=0||vmin<=0||vmax<vmin||input.measurementState!=='common-error-boxes-switch-terms-resolved')throw Error('Invalid multiline propagation input');
 const evaluate=prepareProjectedTrlPairs({...input,matrices:lines.map(l=>l.measured)},retainRatios);
 const pairs:PairDiagnostic[]=[];let wr=0,wi=0,total=0;
 const span=lines[lines.length-1].lengthM-lines[0].lengthM;
 for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++){
  const delta=lines[j].lengthM-lines[i].lengthM;
  try{
   const q=evaluate(i,j,delta);
   const weight=(delta/span)**2*q.eigenvalueSeparation**2*q.solveRcond**2/(1+q.determinantResidual**2);
   if(!Number.isFinite(weight)||weight<=0)throw Error('Unusable pair weight');
   total+=weight;wr+=weight*q.gammaPerM.re;wi+=weight*q.gammaPerM.im;
   pairs.push({shortIndex:i,longIndex:j,weight,gammaPerM:q.gammaPerM,determinantResidual:q.determinantResidual});
  }catch(e){pairs.push({shortIndex:i,longIndex:j,weight:0,diagnostic:e instanceof Error?e.message:String(e)});}
 }
 const accepted=pairs.filter(p=>p.gammaPerM!==undefined);
 if(accepted.length<2||new Set(accepted.flatMap(p=>[p.shortIndex,p.longIndex])).size<3)return {result:{status:'insufficient-pairs' as const,pairs},evaluate};
 const gammaPerM={re:wr/total,im:wi/total};assertComplex(gammaPerM);
 const spread=Math.sqrt(accepted.reduce((s,p)=>s+p.weight*((p.gammaPerM!.re-gammaPerM.re)**2+(p.gammaPerM!.im-gammaPerM.im)**2),0)/total);
 if(!Number.isFinite(spread))throw Error('Nonfinite pair spread');
 return {result:{status:'estimated' as const,gammaPerM,weightedSpreadPerM:spread,pairs},evaluate};
}
