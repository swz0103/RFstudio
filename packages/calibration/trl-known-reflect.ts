import {type Complex,add,sub,mul,div,scale,magnitude,assertComplex} from '../rf-core/complex';
import {type ComplexMatrix,solveComplexMatrix} from '../rf-core/matrix';
import {scatteringToAbcd,abcdToScattering} from '../rf-core/two-port';
import {trlPropagation,type TrlPropagationInput} from './trl-propagation';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
function transpose(a:ComplexMatrix):Complex[][]{return [[a[0][0],a[1][0]],[a[0][1],a[1][1]]];}
function product(a:ComplexMatrix,b:ComplexMatrix):Complex[][]{const row=(r:readonly Complex[])=>[add(mul(r[0],b[0][0]),mul(r[1],b[1][0])),add(mul(r[0],b[0][1]),mul(r[1],b[1][1]))];return [row(a[0]),row(a[1])];}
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
function prepareBasis(input:TrlPropagationInput){
 const p=trlPropagation(input),mt=chain(input.thru,input.referenceOhms),ratio=rightSolve(chain(input.line,input.referenceOhms),mt);
 const lambda=exp(scale(p.gammaPerM,input.deltaLengthM)),inv=div(one,lambda),u=eigenvector(ratio,lambda),v=eigenvector(ratio,inv);
 return {p,mt,inv,u,v,basis:[[u[0],v[0]],[u[1],v[1]]]};
}
export function calibrateKnownReflectTrl(input:KnownReflectTrlInput):KnownReflectTrlResult{
 return solveKnown(input);
}
function solveKnown(input:KnownReflectTrlInput,prepared?:ReturnType<typeof prepareBasis>,knownCoeff?:ComplexMatrix):KnownReflectTrlResult{
 return prepareKnown(input,prepared,knownCoeff).apply(input.dut);
}
type KnownStandardInput=Omit<KnownReflectTrlInput,'dut'>;
function prepareKnown(input:KnownStandardInput,prepared?:ReturnType<typeof prepareBasis>,knownCoeff?:ComplexMatrix){
 if(input.thruLengthM!==0)throw Error('Known-reflect TRL requires zero-length thru');
 const {referenceOhms:z,knownPort1Reflect:g,measuredPort1Reflect:m}=input;
 assertComplex(g);assertComplex(m);if(magnitude(g)<1e-8)throw Error('Known reflect must be nonzero');
 const {p,mt,inv,u,v,basis}=prepared??prepareBasis(input);
 // Measured input wave vector [V,I*Zref]=[1+m,1-m].
 // The left error box maps [1,g] into this vector, up to scale.
 const coeff=knownCoeff??solveComplexMatrix(basis,[[add(one,m)],[sub(one,m)]]).value;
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
 return {apply:(dut:ComplexMatrix):KnownReflectTrlResult=>({calibrated:correct(dut),gammaPerM:{...p.gammaPerM},thruResidual,lineResidual,reflectResidual})};
}

export interface UnknownReflectTrlInput extends Omit<KnownReflectTrlInput,'knownPort1Reflect'>{
 readonly measuredPort2Reflect:Complex;
 /** Approximate reflect phase in radians, within 90 degrees of truth. */
 readonly expectedReflectPhaseRad:number;
}
export interface UnknownReflectTrlResult extends KnownReflectTrlResult{
 readonly solvedReflect:Complex;readonly port2ReflectResidual:number;
}
/** Zero-length thru, identical reflect at both ports, common error boxes.
 * The two measured reflects resolve the eigenvector scaling up to sign. */
export function calibrateUnknownReflectTrl(input:UnknownReflectTrlInput):UnknownReflectTrlResult{
 return prepareUnknownReflectTrl(input).apply(input.dut);
}
/** Caller-scoped immutable numerical solution; no global or source-ID cache.
 * Only valid for the original frequency, reference plane, and unchanged measurement setup. */
export function prepareUnknownReflectTrl(input:Omit<UnknownReflectTrlInput,'dut'>){
 if(input.thruLengthM!==0)throw Error('Unknown-reflect TRL requires zero-length thru');
 const {measuredPort1Reflect:m,measuredPort2Reflect:n,expectedReflectPhaseRad:phase}=input;
 assertComplex(m);assertComplex(n);if(!Number.isFinite(phase))throw Error('Reflect phase hint required');
 const prepared=prepareBasis(input),{mt,basis}=prepared;
 const a=solveComplexMatrix(basis,[[add(one,m)],[sub(one,m)]]).value;
 const b=solveComplexMatrix(basis,product(mt,[[add(one,n)],[scale(sub(one,n),-1)]].map(row=>[row[0],zero]))).value;
 const squared=mul(div(a[1][0],a[0][0]),div(b[0][0],b[1][0]));
 const root=exp({re:Math.log(magnitude(squared))/2,im:Math.atan2(squared.im,squared.re)/2});
 const alignment=Math.cos(Math.atan2(root.im,root.re)-phase);
 if(Math.abs(alignment)<1e-8||magnitude(root)<1e-8)throw Error('Reflect sign ambiguous');
 const g=alignment>0?root:scale(root,-1),k=div(a[1][0],mul(g,a[0][0]));
 const port2ReflectResidual=magnitude(sub(div(mul(k,b[0][0]),b[1][0]),g));
 if(port2ReflectResidual>1e-8)throw Error('Port 2 reflect residual exceeds tolerance');
 const known=prepareKnown({...input,knownPort1Reflect:g},prepared,a);
 return Object.freeze({apply:(dut:ComplexMatrix):UnknownReflectTrlResult=>({...known.apply(dut),solvedReflect:{...g},port2ReflectResidual})});
}

/** Nonzero thru, split equally between the two virtual error boxes.
 * Reflect measurements must be defined at the shifted (thru midpoint) planes.
 * Output can then be moved outward to the physical thru ends with the known
 * propagation factor. This is not a general unequal-launch LRL solution. */
type FiniteThruInput=Omit<UnknownReflectTrlInput,'thruLengthM'>&{
 readonly thruLengthM:number;
 readonly reflectPlane:'thru-midpoint';
 readonly outputPlane:'thru-midpoint'|'thru-ends';
};
export function calibrateFiniteThruTrl(input:FiniteThruInput):UnknownReflectTrlResult{return prepareFiniteThruTrl(input).apply(input.dut);}
export function prepareFiniteThruTrl(input:Omit<FiniteThruInput,'dut'>){
 if(!Number.isFinite(input.thruLengthM)||input.thruLengthM<0||input.reflectPlane!=='thru-midpoint'||!['thru-midpoint','thru-ends'].includes(input.outputPlane))throw Error('Explicit finite thru reference planes required');
 const prepared=prepareUnknownReflectTrl({...input,thruLengthM:0});
 if(input.outputPlane==='thru-midpoint'||input.thruLengthM===0)return prepared;
 const length=input.thruLengthM;
 return Object.freeze({apply:(dut:ComplexMatrix):UnknownReflectTrlResult=>{
 const q=prepared.apply(dut);
 // Midpoint calibration absorbs half the physical thru into each error box.
 // Recover DUT at original outer planes: T_outer=P_half T_mid P_half.
 // For matched line propagation this multiplies all four S by exp(-gamma*l).
 const factor=exp(scale(q.gammaPerM,-length));
 return {...q,calibrated:q.calibrated.map(row=>row.map(s=>mul(s,factor)))};
 }});
}
