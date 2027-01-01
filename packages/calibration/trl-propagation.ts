import {type Complex,add,sub,mul,scale,magnitude,assertComplex} from '../rf-core/complex';
import {type ComplexMatrix,solveComplexMatrix} from '../rf-core/matrix';
import {nearestPropagation} from './propagation';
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
 readonly frequencyHz:number;
 /** About what the propagation per metre is. It settles the whole turns and the direction, nothing else. */
 readonly expectedPerM:Complex;
 /** Attestation only: both measurements use identical error boxes and have
  * already been switch-term corrected or have verified negligible terms. */
 readonly measurementState:'common-error-boxes-switch-terms-resolved';
}
export interface TrlPropagationResult{
 readonly gammaPerM:Complex;readonly eigenvalueSeparation:number;
 readonly determinantResidual:number;readonly solveRcond:number;
 readonly effectiveLengthM:number;
}
/** Internal strict prepared data, scoped to one numerical solve. */
export function prepareTrlPropagation(input:TrlPropagationInput){
 const {referenceOhms:z,deltaLengthM:d,frequencyHz:f}=input;
 if(input.measurementState!=='common-error-boxes-switch-terms-resolved')throw Error('Common error boxes and resolved switch terms required');
 assertComplex(input.expectedPerM);if(![z,d,f].every(Number.isFinite)||z<=0||d<=0||f<=0)throw Error('Invalid TRL propagation inputs');
 const thruChain=chain(input.thru,z),lineChain=chain(input.line,z);
 const solve=solveComplexMatrix(transpose(thruChain),transpose(lineChain)),ratio=transpose(solve.value);
 return {result:fromRatio(input,ratio,solve.reciprocalCondition),thruChain,ratio};
}
function fromRatio(input:Pick<TrlPropagationInput,'deltaLengthM'|'expectedPerM'>,ratio:ComplexMatrix,rcond:number):TrlPropagationResult{
 const d=input.deltaLengthM,[[a,b],[c,e]]=ratio,residual=magnitude(sub(sub(mul(a,e),mul(b,c)),one));
 if(residual>1e-8)throw new TrlDeterminantError(residual,rcond);
 // Discriminant via (A-D)^2/4+BC avoids subtraction of trace^2 and det.
 const half=scale(add(a,e),.5),diff=scale(sub(a,e),.5),root=sqrt(add(mul(diff,diff),mul(b,c)));
 const x=add(half,root),y=sub(half,root),sep=magnitude(sub(x,y))/Math.max(1,magnitude(x),magnitude(y));
 if(sep<1e-6)throw Error('TRL eigenvalues near degenerate');
 const gammaPerM=scale(nearestPropagation([x,y],scale(input.expectedPerM,d)).turned,1/d);assertComplex(gammaPerM);
 return {gammaPerM,eigenvalueSeparation:sep,determinantResidual:residual,solveRcond:rcond,effectiveLengthM:d};
}
