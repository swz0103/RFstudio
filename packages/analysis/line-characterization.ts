import {type Complex,add,sub,mul,div,scale,magnitude,assertComplex} from '../rf-core/complex';
import {type ComplexMatrix,solveComplexMatrix} from '../rf-core/matrix';
import {scatteringToAbcd} from '../rf-core/two-port';

const one:Complex={re:1,im:0};
function sqrt(z:Complex):Complex{
 const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;
 return {re:r*Math.cos(a),im:r*Math.sin(a)};
}
function log(z:Complex):Complex{
 const v={re:Math.log(magnitude(z)),im:Math.atan2(z.im,z.re)};
 assertComplex(v);return v;
}
function transpose(a:ComplexMatrix):Complex[][]{return [[a[0][0],a[1][0]],[a[0][1],a[1][1]]];}
function normalized(s:ComplexMatrix,z0:number):Complex[][]{
 const a=scatteringToAbcd(s,z0);
 return [[a[0][0],scale(a[0][1],1/z0)],[scale(a[1][0],z0),a[1][1]]];
}
export interface LinePointInput{
 readonly scattering:ComplexMatrix;
 readonly referenceOhms:number;
 readonly lengthM:number;
 readonly frequencyHz:number;
 /** Required external phase branch anchor, in rad/m. */
 readonly expectedBeta:number;
 /** Caller attestation: calibrated/deembedded physical line ends. */
 readonly referencePlane:'calibrated-line-ends';
 readonly shorter?:{readonly scattering:ComplexMatrix;readonly lengthM:number}|undefined;
 /** Largest accepted departure from a reciprocal symmetric uniform line.
  * Defaults to numerical precision; measured data needs a wider value. */
 readonly modelTolerance?:number|undefined;
}
export interface LinePointResult{
 readonly characteristicOhms:Complex;
 readonly gammaPerM:Complex;
 readonly resistanceOhmsPerM:number;
 readonly inductanceHPerM:number;
 readonly conductanceSPerM:number;
 readonly capacitanceFPerM:number;
 readonly modelResidual:number;
 readonly effectiveLengthM:number;
 /** Electrical length within 20 degrees of a multiple of 180: Zc and RLGC amplify measurement error. */
 readonly nearHalfWave:boolean;
}
/** Uniform reciprocal passive line at known absolute reference planes.
 * Not a TRL solver. Never use an unknown fixture ratio to estimate Zc.
 * expectedBeta must independently identify the branch to within pi/length.
 * Fixed gates are numerical/model-consistency checks, not uncertainty bounds.
 */
export function characterizeLinePoint(input:LinePointInput):LinePointResult{
 const {referenceOhms:z0,lengthM,frequencyHz,expectedBeta,shorter,modelTolerance:tolerance=1e-8}=input;
 if(!Number.isFinite(tolerance)||tolerance<=0||tolerance>=1)throw Error('Invalid line model tolerance');
 if(input.referencePlane!=='calibrated-line-ends')throw Error('Requires known absolute line-end reference planes');
 if(![z0,lengthM,frequencyHz,expectedBeta].every(Number.isFinite)||z0<=0||lengthM<=0||frequencyHz<=0||expectedBeta<0)throw Error('Invalid line inputs');
 const length=lengthM-(shorter?.lengthM??0);
 if(!Number.isFinite(length)||length<=0||shorter&&(shorter.lengthM<=0||!Number.isFinite(shorter.lengthM)))throw Error('Invalid line length difference');
 let t=normalized(input.scattering,z0);
 if(shorter)t=transpose(solveComplexMatrix(transpose(normalized(shorter.scattering,z0)),transpose(t)).value);
 const [[a,b],[c,d]]=t,trace=scale(add(a,d),0.5);
 const size=Math.max(1,magnitude(a),magnitude(b),magnitude(c),magnitude(d));
 const residual=Math.max(magnitude(sub(a,d))/size,magnitude(sub(sub(mul(a,d),mul(b,c)),one)));
 if(!Number.isFinite(residual)||residual>tolerance)throw Error('Not a reciprocal symmetric uniform line');
 if(Math.min(magnitude(b),magnitude(c))/size<1e-9)throw Error('Line near half-wave or impedance singularity');
 const z=sqrt(div(b,c));
 if(z.re<=0)throw Error('Ambiguous characteristic impedance');
 // With the positive-real impedance root, B/Zc identifies signed sinh.
 const sinh=div(b,z),lambda=add(trace,sinh),g=log(lambda);
 const target=expectedBeta*length;
 if(!Number.isFinite(target))throw Error('Phase anchor out of range');
 const turns=Math.round((target-g.im)/(2*Math.PI));
 const angle=g.im+2*Math.PI*turns;
 if(!Number.isSafeInteger(turns)||Math.abs(angle-target)>=Math.PI*(1-1e-10))throw Error('Ambiguous phase branch');
 const gamma={re:g.re/length,im:angle/length},zc=scale(z,z0);
 assertComplex(gamma);assertComplex(zc);
 if(gamma.re< -(tolerance>1e-8?tolerance:1e-9)/length||gamma.im<0)throw Error('Incompatible passive forward line');
 const series=mul(gamma,zc),shunt=div(gamma,zc),omega=2*Math.PI*frequencyHz;
 if(!Number.isFinite(omega))throw Error('Frequency out of range');
 const l=series.im/omega,cap=shunt.im/omega;
 if(!Number.isFinite(l)||!Number.isFinite(cap))throw Error('RLGC out of range');
 return {characteristicOhms:zc,gammaPerM:gamma,resistanceOhmsPerM:series.re,inductanceHPerM:l,conductanceSPerM:shunt.re,capacitanceFPerM:cap,modelResidual:residual,effectiveLengthM:length,nearHalfWave:Math.abs(Math.sin(angle))<Math.sin(Math.PI/9)};
}
