import {type Complex,add,sub,mul,div,scale,magnitude,assertComplex} from '../rf-core/complex';
import {type ComplexMatrix,solveComplexMatrix,prepareComplexMatrix} from '../rf-core/matrix';
import {scatteringToAbcd} from '../rf-core/two-port';
const one:Complex={re:1,im:0};
function transpose(a:ComplexMatrix):Complex[][]{return [[a[0][0],a[1][0]],[a[0][1],a[1][1]]];}
function chain(s:ComplexMatrix,z:number):Complex[][]{const a=scatteringToAbcd(s,z);return [[a[0][0],scale(a[0][1],1/z)],[scale(a[1][0],z),a[1][1]]];}
function sqrt(z:Complex):Complex{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)};}
/** Keep numerical gate unchanged; expose measured magnitude for diagnosis. */
export class TrlDeterminantError extends Error{
 constructor(readonly determinantResidual:number,readonly solveRcond:number){super('TRL line pair determinant inconsistent with common reciprocal line');this.name='TrlDeterminantError';}
}
export interface TrlPropagationInput{
 readonly thru:ComplexMatrix;readonly line:ComplexMatrix;
 readonly referenceOhms:number;readonly deltaLengthM:number;
 readonly frequencyHz:number;readonly phaseVelocityMin:number;readonly phaseVelocityMax:number;
 /** Attestation only: both measurements use identical error boxes and have
  * already been switch-term corrected or have verified negligible terms. */
 readonly measurementState:'common-error-boxes-switch-terms-resolved';
}
export interface TrlPropagationResult{
 readonly gammaPerM:Complex;readonly eigenvalueSeparation:number;
 readonly determinantResidual:number;readonly solveRcond:number;
 readonly effectiveLengthM:number;
}
/** TRL propagation invariant only, NOT calibrated S or absolute line Zc.
 * Mline Mthru^-1 = L (Tline Tthru^-1) L^-1. Eigenvalues are exp(±gamma*d).
 * Require a unique passive forward branch within independently supplied bounds.
 * The determinant gate is a strict ideal-model consistency test, not a noise or uncertainty model. */
export function trlPropagation(input:TrlPropagationInput):TrlPropagationResult{
 return estimate(input,false).result;
}
/** Diagnostic-only reciprocal projection. Uniform determinant normalization
 * preserves eigenvectors, but is not a validated noise model or DUT solver. */
export function estimateProjectedTrlPropagation(input:TrlPropagationInput){
 return estimate(input,true).result;
}
/** Internal strict prepared data, scoped to one numerical solve. */
export function prepareTrlPropagation(input:TrlPropagationInput){return estimate(input,false);}
function estimate(input:TrlPropagationInput,project:boolean){
 const {referenceOhms:z,deltaLengthM:d,frequencyHz:f,phaseVelocityMin:vmin,phaseVelocityMax:vmax}=input;
 if(input.measurementState!=='common-error-boxes-switch-terms-resolved')throw Error('Common error boxes and resolved switch terms required');
 if(![z,d,f,vmin,vmax].every(Number.isFinite)||z<=0||d<=0||f<=0||vmin<=0||vmax<vmin)throw Error('Invalid TRL propagation inputs');
 const thruChain=chain(input.thru,z),lineChain=chain(input.line,z);
 const solve=solveComplexMatrix(transpose(thruChain),transpose(lineChain)),ratio=transpose(solve.value);
 return {result:fromRatio(input,ratio,solve.reciprocalCondition,project),thruChain,ratio};
}
function fromRatio(input:Pick<TrlPropagationInput,'deltaLengthM'|'frequencyHz'|'phaseVelocityMin'|'phaseVelocityMax'>,ratio:ComplexMatrix,rcond:number,project:boolean):TrlPropagationResult{
 const {deltaLengthM:d,frequencyHz:f,phaseVelocityMin:vmin,phaseVelocityMax:vmax}=input;
 const [[a0,b0],[c0,e0]]=ratio,det=sub(mul(a0,e0),mul(b0,c0));
 const residual=magnitude(sub(det,one));
 if(!project&&residual>1e-8)throw new TrlDeterminantError(residual,rcond);
 if(project&&magnitude(det)<1e-12)throw Error('TRL determinant projection singular');
 const norm=project?sqrt(det):one;
 const [a,b,c,e]=project?[a0,b0,c0,e0].map(q=>div(q,norm)):[a0,b0,c0,e0];
 const half=scale(add(a,e),.5);
 // Discriminant via (A-D)^2/4+BC avoids subtraction of trace^2 and det.
 const diff=scale(sub(a,e),.5),root=sqrt(add(mul(diff,diff),mul(b,c)));
 const x=add(half,root),y=sub(half,root),sep=magnitude(sub(x,y))/Math.max(1,magnitude(x),magnitude(y));
 if(sep<1e-6)throw Error('TRL eigenvalues near degenerate');
 const lo=2*Math.PI*f*d/vmax,hi=2*Math.PI*f*d/vmin;
 if(!Number.isFinite(lo)||!Number.isFinite(hi))throw Error('TRL phase bounds out of range');
 const candidates:Complex[]=[];
 for(const q of [x,y]){
  const loss=Math.log(magnitude(q)),phase=Math.atan2(q.im,q.re);
  if(!Number.isFinite(loss)||loss< -1e-9)continue;
  const eps=1e-10*Math.max(1,hi),kmin=Math.ceil((lo-phase-eps)/(2*Math.PI)),kmax=Math.floor((hi-phase+eps)/(2*Math.PI));
  if(!Number.isSafeInteger(kmin)||!Number.isSafeInteger(kmax))throw Error('TRL phase branch out of range');
  if(kmax>kmin)throw Error('TRL phase branch ambiguous');
  if(kmin===kmax){const g={re:loss/d,im:(phase+2*Math.PI*kmin)/d};assertComplex(g);candidates.push(g);}
 }
 if(candidates.length!==1)throw Error('TRL propagation has no unique passive forward branch');
 const result:TrlPropagationResult={gammaPerM:candidates[0],eigenvalueSeparation:sep,determinantResidual:residual,solveRcond:rcond,effectiveLengthM:d};
 return result;
}
/** Local prepared pair evaluator. Caller supplies one frequency's immutable measurements.
 * Lazy conversion and factorization preserve per-pair refusal ordering. */
export function prepareProjectedTrlPairs(input:Omit<TrlPropagationInput,'thru'|'line'|'deltaLengthM'>&{readonly matrices:readonly ComplexMatrix[]},retainRatios=false){
 const {referenceOhms:z,frequencyHz:f,phaseVelocityMin:vmin,phaseVelocityMax:vmax}=input;
 if(input.measurementState!=='common-error-boxes-switch-terms-resolved'||![z,f,vmin,vmax].every(Number.isFinite)||z<=0||f<=0||vmin<=0||vmax<vmin||input.matrices.length<3||input.matrices.length>16)throw Error('Invalid TRL pair preparation');
 const matrices=input.matrices.map(m=>m.map(r=>r.map(q=>({...q}))));
 const chains=new Map<number,ComplexMatrix>(),solvers=new Map<number,ReturnType<typeof prepareComplexMatrix>>();
 const ratios=retainRatios?new Map<number,{value:ComplexMatrix;reciprocalCondition:number}>():undefined;
 function getChain(i:number){let t=chains.get(i);if(!t){t=chain(matrices[i],z);chains.set(i,t);}return t;}
 function raw(i:number,j:number){
  if(!Number.isInteger(i)||!Number.isInteger(j)||i<0||j<=i||j>=matrices.length)throw Error('Invalid TRL pair');
  const key=i*matrices.length+j,prior=ratios?.get(key);if(prior)return prior;
  const a=getChain(i),b=getChain(j);let solver=solvers.get(i);if(!solver){solver=prepareComplexMatrix(transpose(a));solvers.set(i,solver);}
  const q=solver.apply(transpose(b)),out={value:transpose(q.value),reciprocalCondition:q.reciprocalCondition};ratios?.set(key,out);return out;
 }
 const evaluate=(i:number,j:number,d:number)=>{
  if(!Number.isFinite(d)||d<=0)throw Error('Invalid TRL pair');
  const q=raw(i,j);return fromRatio({deltaLengthM:d,frequencyHz:f,phaseVelocityMin:vmin,phaseVelocityMax:vmax},q.value,q.reciprocalCondition,true);
 };
 // Never expose mutable cache objects; the caller owns the returned copy.
 const copy=(a:ComplexMatrix)=>a.map(row=>row.map(v=>({...v})));
 return Object.assign(evaluate,{rawRatio:(i:number,j:number)=>{const q=raw(i,j);return {...q,value:copy(q.value)};},
  chainAt:(i:number)=>{if(!Number.isInteger(i)||i<0||i>=matrices.length)throw Error('Invalid TRL line index');return copy(getChain(i));}});

}

