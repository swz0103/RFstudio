import {type Complex,add,sub,mul,div,scale,magnitude,assertComplex} from '../rf-core/complex';
import {type ComplexMatrix,solveComplexMatrix} from '../rf-core/matrix';
import {scatteringToAbcd,abcdToScattering} from '../rf-core/two-port';
import {trlPropagation,type TrlPropagationInput} from './trl-propagation';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
function transpose(a:ComplexMatrix):Complex[][]{return [[a[0][0],a[1][0]],[a[0][1],a[1][1]]];}
function product(a:ComplexMatrix,b:ComplexMatrix):Complex[][]{return a.map(r=>[0,1].map(j=>add(mul(r[0],b[0][j]),mul(r[1],b[1][j]))));}
function chain(s:ComplexMatrix,z:number):Complex[][]{const a=scatteringToAbcd(s,z);return [[a[0][0],scale(a[0][1],1/z)],[scale(a[1][0],z),a[1][1]]];}
function scattering(t:ComplexMatrix,z:number):Complex[][]{return abcdToScattering([[t[0][0],scale(t[0][1],z)],[scale(t[1][0],1/z),t[1][1]]],z);}
function rightSolve(a:ComplexMatrix,b:ComplexMatrix):Complex[][]{return transpose(solveComplexMatrix(transpose(b),transpose(a)).value);}
function eigenvector(t:ComplexMatrix,l:Complex):Complex[]{
 const [[a,b],[c,d]]=t,u=[b,sub(l,a)],v=[sub(l,d),c],norm=(x:Complex[])=>Math.hypot(...x.map(magnitude));
 const q=norm(u)>=norm(v)?u:v,n=norm(q);if(!Number.isFinite(n)||n<1e-12)throw Error('TRL eigenvector unresolved');
 return q.map(x=>scale(x,1/n));
}
function exp(z:Complex):Complex{const r=Math.exp(z.re),q={re:r*Math.cos(z.im),im:r*Math.sin(z.im)};assertComplex(q);return q;}
export interface KnownReflectTrlInput extends TrlPropagationInput{
 /** This restricted solver requires a zero-length thru and known complex
  * reflection at port 1 in the line reference impedance. No unknown reflect solve. */
 readonly thruLengthM:0;
 readonly measuredPort1Reflect:Complex;
 readonly knownPort1Reflect:Complex;
 readonly dut:ComplexMatrix;
}
export interface KnownReflectTrlResult{readonly calibrated:Complex[][];readonly gammaPerM:Complex;readonly thruResidual:number;readonly lineResidual:number;readonly reflectResidual:number;}
/** Ideal common-error-box TRL variant with independently known nonzero reflect.
 * Work in wave coordinates [forward,reverse] at the DUT; output S normalized
 * to the line reference, NOT automatically to absolute 50 ohms. */
export function calibrateKnownReflectTrl(input:KnownReflectTrlInput):KnownReflectTrlResult{
 if(input.thruLengthM!==0)throw Error('Known-reflect TRL requires zero-length thru');
 const {referenceOhms:z,knownPort1Reflect:g,measuredPort1Reflect:m}=input;
 assertComplex(g);assertComplex(m);if(magnitude(g)<1e-8)throw Error('Known reflect must be nonzero');
 const p=trlPropagation(input),mt=chain(input.thru,z),ml=chain(input.line,z),ratio=rightSolve(ml,mt);
 const lambda=exp(scale(p.gammaPerM,input.deltaLengthM)),inv=div(one,lambda),u=eigenvector(ratio,lambda),v=eigenvector(ratio,inv);
 // Measured input wave vector [V,I*Zref]=[1+m,1-m].
 // The left error box maps [1,g] into this vector, up to scale.
 const basis=[[u[0],v[0]],[u[1],v[1]]],coeff=solveComplexMatrix(basis,[[add(one,m)],[sub(one,m)]]).value;
 const k=div(coeff[1][0],mul(g,coeff[0][0]));
 const left=[[u[0],mul(v[0],k)],[u[1],mul(v[1],k)]],right=solveComplexMatrix(left,mt).value;
 // Wave-chain -> normalized voltage/current chain.
 const w=[[one,one],[one,scale(one,-1)]],wi=[[scale(one,.5),scale(one,.5)],[scale(one,.5),scale(one,-.5)]];
 const correct=(s:ComplexMatrix)=>scattering(product(product(w,rightSolve(solveComplexMatrix(left,chain(s,z)).value,right)),wi),z);
 const thru=correct(input.thru),line=correct(input.line),trans=inv;
 const residual=(a:ComplexMatrix,b:ComplexMatrix)=>Math.max(...a.flatMap((r,i)=>r.map((q,j)=>magnitude(sub(q,b[i][j])))));
 const thruResidual=residual(thru,[[zero,one],[one,zero]]),lineResidual=residual(line,[[zero,trans],[trans,zero]]);
 const refl=product(left,[[one,zero],[g,zero]]),pred=div(sub(refl[0][0],refl[1][0]),add(refl[0][0],refl[1][0])),reflectResidual=magnitude(sub(pred,m));
 if(Math.max(thruResidual,lineResidual,reflectResidual)>1e-8)throw Error('Known-reflect TRL standard residual exceeds tolerance');
 return {calibrated:correct(input.dut),gammaPerM:p.gammaPerM,thruResidual,lineResidual,reflectResidual};
}
