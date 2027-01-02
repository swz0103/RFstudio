import {type Complex,add,sub,mul,div,scale,sqrt,magnitude,assertComplex} from '../rf-core/complex';
import {type ComplexMatrix,solveComplexMatrix} from '../rf-core/matrix';
import {scatteringToAbcd} from '../rf-core/two-port';
/** What one frequency of a uniform line says, from the line itself or from two lines of different length. */
function transpose(a:ComplexMatrix):Complex[][]{return [[a[0][0],a[1][0]],[a[0][1],a[1][1]]]}
function normalized(s:ComplexMatrix,z0:number):Complex[][]{const a=scatteringToAbcd(s,z0);return [[a[0][0],scale(a[0][1],1/z0)],[scale(a[1][0],z0),a[1][1]]]}
export interface LinePointInput{
 readonly scattering:ComplexMatrix;readonly referenceOhms:number;readonly lengthM:number;
 /** About what the propagation per metre should be; it settles the whole turns. */
 readonly expected:Complex;
 readonly shorter?:{readonly scattering:ComplexMatrix;readonly lengthM:number}|undefined;
}
export interface LinePointResult{
 readonly gammaPerM:Complex;
 /** √(B/C) at this frequency alone. Nothing where the line is a whole number of half waves long: there every impedance looks
  * the same. Of two lines whose files still hold connectors or pads it is the line seen through them, not the line. */
 readonly characteristicOhms?:Complex;
 /** The length these values belong to: of the line, or what one is longer than the other. */
 readonly effectiveLengthM:number;
 /** How far the reading is from a symmetric, reciprocal line: 0 for a perfect one. */
 readonly modelResidual:number;
}
/** γ from the eigenvalues of T(long)·T(short)⁻¹, which are e^±γd whatever both lines begin and end with (N. R. Franzen, R. A.
 * Speciale, 5th European Microwave Conf. 1975, 10.1109/EUMA.1975.332155; B. Bianco, M. Parodi, IEEE Trans. Instrum. Meas. 1976,
 * 10.1109/TIM.1976.6312235; M. D. Janezic, J. A. Jargon, IEEE MGWL 9(2), 1999, 10.1109/75.755052). One calibrated line alone is
 * symmetric, and its B·C is used for that: cosh γℓ = (A+D)/2, sinh² γℓ = B·C (W. R. Eisenstadt, Y. Eo, IEEE Trans. CHMT 15(4),
 * 1992, 10.1109/33.159877). */
export function characterizeLinePoint(input:LinePointInput):LinePointResult{
 const {referenceOhms:z0,lengthM,expected,shorter}=input,length=lengthM-(shorter?.lengthM??0);
 if(!(z0>0&&length>0)||![z0,length].every(Number.isFinite)||shorter&&!(shorter.lengthM>0))throw Error('Invalid line length');
 let t=normalized(input.scattering,z0);if(shorter)t=transpose(solveComplexMatrix(transpose(normalized(shorter.scattering,z0)),transpose(t)).value);
 const [[a,b],[c,d]]=t,half=scale(add(a,d),.5),det=sub(mul(a,d),mul(b,c)),size=Math.max(1,...[a,b,c,d].map(magnitude));
 const s=shorter?sqrt(sub(mul(half,half),det)):sqrt(mul(b,c)),one=shorter?principal(sqrt(det)):{re:1,im:0};
 // Of the two waves the one that comes nearest to what passes through; its whole turns are those nearest to what is expected.
 const through=shorter?div(input.scattering[1][0],shorter.scattering[1][0]):input.scattering[1][0],roots=[div(sub(half,s),one),div(add(half,s),one)],[wave]=roots.sort((p,q)=>magnitude(sub(p,through))-magnitude(sub(q,through)));
 const im=-Math.atan2(wave.im,wave.re),gamma=scale({re:-Math.log(magnitude(wave)),im:im+2*Math.PI*Math.round((expected.im*length-im)/(2*Math.PI))},1/length);assertComplex(gamma);
 const seen=Math.min(magnitude(b),magnitude(c))>1e-9*size?scale(principal(sqrt(div(b,c))),z0):undefined;
 return {gammaPerM:gamma,...(seen?{characteristicOhms:seen}:{}),effectiveLengthM:length,modelResidual:Math.max(magnitude(sub(a,d))/size,magnitude(sub(det,{re:1,im:0})))};
}
const principal=(z:Complex):Complex=>z.re<0?scale(z,-1):z;
