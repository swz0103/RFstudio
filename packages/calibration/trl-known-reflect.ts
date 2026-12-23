import {type Complex,add,sub,mul,div,scale,magnitude,assertComplex,conjugate} from '../rf-core/complex';
import {type ComplexMatrix,solveComplexMatrix,prepareComplexMatrix} from '../rf-core/matrix';
import {scatteringToAbcd,abcdToScattering} from '../rf-core/two-port';
import {prepareTrlPropagation,type TrlPropagationInput} from './trl-propagation';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
function transpose(a:ComplexMatrix):Complex[][]{return [[a[0][0],a[1][0]],[a[0][1],a[1][1]]];}
function product(a:ComplexMatrix,b:ComplexMatrix):Complex[][]{const row=(r:readonly Complex[])=>[add(mul(r[0],b[0][0]),mul(r[1],b[1][0])),add(mul(r[0],b[0][1]),mul(r[1],b[1][1]))];return [row(a[0]),row(a[1])];}
function chain(s:ComplexMatrix,z:number):Complex[][]{const a=scatteringToAbcd(s,z);return [[a[0][0],scale(a[0][1],1/z)],[scale(a[1][0],z),a[1][1]]];}
function scattering(t:ComplexMatrix,z:number):Complex[][]{return abcdToScattering([[t[0][0],scale(t[0][1],z)],[scale(t[1][0],1/z),t[1][1]]],z);}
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
 const {result:p,thruChain:mt,ratio}=prepareTrlPropagation(input);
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
 const leftSolve=prepareComplexMatrix(left),rightSolve=prepareComplexMatrix(transpose(right));
 const correct=(s:ComplexMatrix)=>scattering(product(product(w,transpose(rightSolve.apply(transpose(leftSolve.apply(chain(s,z)).value)).value)),wi),z);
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

/** Measurement-tolerant single-line TRL (Engen/Hoer 1979 and Marks 1997
 * eight-term wave model). Separate from the strict ideal consistency solver.
 * Estimate line/reflect from actual eigenvectors, then fit the seven
 * identifiable linear-fractional error parameters by complex QR. No
 * determinant projection, normal equations, or silent relaxation of strict TRL.
 * Caller must set a standard-fit tolerance BEFORE seeing the independent DUT.
 */
export interface MeasuredTrlResult extends UnknownReflectTrlResult{
 readonly standardFitResidual:number;readonly determinantResidual:number;readonly reflectCrossResidual:number|null;
 readonly solveRcond:number;readonly errorVector:readonly Complex[];
}
function leastSquares7(a:ComplexMatrix,b:readonly Complex[]){
 const n=a.length,p=7;if(n<p||b.length!==n||a.some(r=>r.length!==p))throw Error('Invalid TRL least squares');
 const dot=(u:readonly Complex[],v:readonly Complex[])=>u.reduce((s,x,i)=>add(s,mul(conjugate(x),v[i])),zero);
 const q:Complex[][]=[],r=Array.from({length:p},()=>Array.from({length:p},()=>({...zero})));
 // Twice reorthogonalized modified Gram-Schmidt. R is solved with existing
 // conditioned LU; rank deficiency is refused, not regularized.
 for(let j=0;j<p;j++){
  let v=a.map(row=>({...row[j]}));
  for(let pass=0;pass<2;pass++)for(let k=0;k<j;k++){const h=dot(q[k],v);r[k][j]=add(r[k][j],h);v=v.map((x,i)=>sub(x,mul(q[k][i],h)));}
  const norm=Math.hypot(...v.map(magnitude));if(!Number.isFinite(norm)||norm<=1e-14)throw Error('TRL least squares rank deficient');
  r[j][j]={re:norm,im:0};q.push(v.map(x=>scale(x,1/norm)));
 }
 const fit=solveComplexMatrix(r,q.map(col=>[dot(col,b)]));
 return {vector:fit.value.map(row=>row[0]),rcond:fit.reciprocalCondition};
}
export function prepareMeasuredTrl(input:Omit<UnknownReflectTrlInput,'dut'> & {readonly standardTolerance:number;readonly excess?:'refuse'|'report'|undefined;readonly measuredReflectMatrix?:ComplexMatrix}){
 const {referenceOhms:z,deltaLengthM:d,frequencyHz:f,phaseVelocityMin:vmin,phaseVelocityMax:vmax,expectedReflectPhaseRad:phase,standardTolerance:tol,measuredPort1Reflect:m,measuredPort2Reflect:n}=input;
 if(input.thruLengthM!==0||input.measurementState!=='common-error-boxes-switch-terms-resolved'||![z,d,f,vmin,vmax,phase,tol].every(Number.isFinite)||z<=0||d<=0||f<=0||vmin<=0||vmax<vmin||tol<=0||tol>=1)throw Error('Explicit TRL measurement conditions and standard tolerance required');
 assertComplex(m);assertComplex(n);
 const mt=chain(input.thru,z),ml=chain(input.line,z),ratio=transpose(solveComplexMatrix(transpose(mt),transpose(ml)).value);
 const [[a,b],[c,e]]=ratio,det=sub(mul(a,e),mul(b,c)),half=scale(add(a,e),.5),diff=scale(sub(a,e),.5),disc=add(mul(diff,diff),mul(b,c));
 const root=exp({re:Math.log(magnitude(disc))/2,im:Math.atan2(disc.im,disc.re)/2}),lambdas=[add(half,root),sub(half,root)];
 const sep=magnitude(sub(lambdas[0],lambdas[1]))/Math.max(1,...lambdas.map(magnitude));if(sep<1e-6)throw Error('TRL eigenvalues near degenerate');
 const lo=2*Math.PI*f*d/vmax,hi=2*Math.PI*f*d/vmin;
 const candidates:{t:Complex;other:Complex;beta:number}[]=[];
 for(let i=0;i<2;i++){const t=lambdas[i],angle=-Math.atan2(t.im,t.re),kmin=Math.ceil((lo-angle)/(2*Math.PI)),kmax=Math.floor((hi-angle)/(2*Math.PI));if(!Number.isSafeInteger(kmin)||!Number.isSafeInteger(kmax)||kmin<kmax)throw Error('TRL phase branch ambiguous');if(kmin===kmax)candidates.push({t,other:lambdas[1-i],beta:(angle+2*Math.PI*kmin)/d});}
 if(candidates.length!==1)throw Error('TRL measured line has no unique branch');
 const {t,other,beta}=candidates[0],gammaPerM={re:-Math.log(magnitude(t))/d,im:beta};assertComplex(gammaPerM);
 const u=eigenvector(ratio,other),v=eigenvector(ratio,t),basis=[[u[0],v[0]],[u[1],v[1]]];
 const left=solveComplexMatrix(basis,[[add(one,m)],[sub(one,m)]]).value;
 const right=solveComplexMatrix(basis,product(mt,[[add(one,n),zero],[scale(sub(one,n),-1),zero]])).value;
 const g2=mul(div(left[1][0],left[0][0]),div(right[0][0],right[1][0]));
 const gRoot=exp({re:Math.log(magnitude(g2))/2,im:Math.atan2(g2.im,g2.re)/2}),alignment=Math.cos(Math.atan2(gRoot.im,gRoot.re)-phase);
 if(Math.abs(alignment)<1e-8||magnitude(gRoot)<1e-8)throw Error('Reflect sign ambiguous');
 const g=alignment>0?gRoot:scale(gRoot,-1);
 const fit=fitTrlEightTerm({...input,lineTransmission:t,reflect:g});
 const determinantResidual=magnitude(sub(det,one));
 return Object.freeze({apply:(dut:ComplexMatrix):MeasuredTrlResult=>({calibrated:fit.apply(dut),gammaPerM:{...gammaPerM},solvedReflect:{...g},thruResidual:fit.thruResidual,lineResidual:fit.lineResidual,reflectResidual:fit.reflectResidual,port2ReflectResidual:fit.port2ReflectResidual,reflectCrossResidual:fit.reflectCrossResidual,standardFitResidual:fit.standardFitResidual,determinantResidual,solveRcond:fit.solveRcond,errorVector:fit.errorVector.map(x=>({...x}))})});
}

/** Independently characterized matched line and identical reflect ideals.
 * Used to isolate the linear error-model fit from TRL self-standard estimation.
 * Only actual paired observations contribute cross-channel equations. */
export function fitTrlEightTerm(input:{readonly thru:ComplexMatrix;readonly line:ComplexMatrix;readonly measuredPort1Reflect:Complex;readonly measuredPort2Reflect:Complex;readonly measuredReflectMatrix?:ComplexMatrix;readonly lineTransmission:Complex;readonly reflect:Complex;readonly standardTolerance:number;
 /** 'report' keeps the solution and leaves standardFitResidual for the caller to flag. */
 readonly excess?:'refuse'|'report'|undefined}){
 const {measuredPort1Reflect:m,measuredPort2Reflect:n,lineTransmission:t,reflect:g,standardTolerance:tol,measuredReflectMatrix:paired}=input;
 if(!Number.isFinite(tol)||tol<=0||tol>=1)throw Error('Explicit standard-fit tolerance required');
 for(const v of [m,n,t,g])assertComplex(v);
 for(const a of [input.thru,input.line,...(paired?[paired]:[])]){if(a.length!==2||a.some(r=>r.length!==2))throw Error('TRL requires two ports');for(const r of a)for(const v of r)assertComplex(v);}
 if(paired&&(magnitude(sub(paired[0][0],m))!==0||magnitude(sub(paired[1][1],n))!==0))throw Error('Paired reflect diagonal mismatch');
 const standards=[{s:[[zero,one],[one,zero]],m:input.thru},{s:[[g,zero],[zero,g]],m:paired??[[m,zero],[zero,n]]},{s:[[zero,t],[t,zero]],m:input.line}];
 const design:Complex[][]=[],rhs:Complex[]=[];
 // M(T3 S+T4)=T1 S+T2. Unknown vector
 // [Df,Sf,detX,k*Dr,k*Sr,k*detY,k], with diagonal T blocks.
 for(let k=0;k<standards.length;k++){const {s,m}=standards[k];for(let i=0;i<2;i++)for(let j=0;j<2;j++){
  if(k===1&&i!==j&&!paired)continue; // isolated reflect observations have no measured cross channels
  design.push([i===0&&j===0?scale(one,-1):zero,scale(mul(m[i][0],s[0][j]),-1),i===0?s[0][j]:zero,i===1&&j===1?scale(one,-1):zero,scale(mul(m[i][1],s[1][j]),-1),i===1?s[1][j]:zero,j===1?m[i][1]:zero]);
  rhs.push(j===0?scale(m[i][0],-1):zero);
 }}
 const fit=leastSquares7(design,rhs),[df,sf,dx,kdr,ksr,kdy,k]=fit.vector;
 if(magnitude(k)<1e-12||magnitude(sub(mul(df,sf),dx))<1e-12||magnitude(sub(mul(kdr,ksr),mul(k,kdy)))<1e-12)throw Error('TRL tracking too small');
 const correct=(m:ComplexMatrix)=>{if(m.length!==2||m.some(r=>r.length!==2))throw Error('TRL requires two ports');
  // (T1-M T3) S = M T4-T2.
  return solveComplexMatrix([[sub(mul(m[0][0],sf),dx),mul(m[0][1],ksr)],[mul(m[1][0],sf),sub(mul(m[1][1],ksr),kdy)]],[[sub(m[0][0],df),mul(m[0][1],k)],[m[1][0],sub(mul(m[1][1],k),kdr)]]).value;};
 const errors=standards.map(({s,m})=>{const out=correct(m);return out.map((r,i)=>r.map((v,j)=>magnitude(sub(v,s[i][j]))));});
 const thruResidual=Math.max(...errors[0].flat()),lineResidual=Math.max(...errors[2].flat()),reflectResidual=errors[1][0][0],port2ReflectResidual=errors[1][1][1],reflectCrossResidual=paired?Math.max(errors[1][0][1],errors[1][1][0]):null,standardFitResidual=Math.max(thruResidual,lineResidual,reflectResidual,port2ReflectResidual,reflectCrossResidual??0);
 if(!Number.isFinite(standardFitResidual)||input.excess!=='report'&&standardFitResidual>tol)throw Error('Measured TRL standard-fit residual exceeds explicit tolerance: '+standardFitResidual);

 return Object.freeze({apply:correct,thruResidual,lineResidual,reflectResidual,port2ReflectResidual,reflectCrossResidual,standardFitResidual,solveRcond:fit.rcond,errorVector:fit.vector.map(x=>({...x}))});
}

/** Classical analytic wave-error-box TRL/LRL. Independent implementation of
 * the algebraic approach, not the QR fitter. Two equal-cross-section lines,
 * shorter normalized as a zero thru, equal reflect at midpoint. No raw
 * measurement paths or user source code embedded. No determinant projection.
 * The phase interval chooses a physical eigenbranch; legacy magnitude
 * ordering is reported as a diagnostic, not silently used as a fallback.
 * The DUT is corrected using wave equations, avoiding division by DUT S21.
 */
export function prepareClassicalTrl(input:Omit<UnknownReflectTrlInput,'dut'> & {readonly standardTolerance:number}){
 const {referenceOhms:z,deltaLengthM:d,frequencyHz:f,phaseVelocityMin:vmin,phaseVelocityMax:vmax,expectedReflectPhaseRad:phase,standardTolerance:tol,measuredPort1Reflect:m,measuredPort2Reflect:n}=input;
 if(input.thruLengthM!==0||input.measurementState!=='common-error-boxes-switch-terms-resolved'||![z,d,f,vmin,vmax,phase,tol].every(Number.isFinite)||z<=0||d<=0||f<=0||vmin<=0||vmax<vmin||tol<=0||tol>=1)throw Error('Explicit classical TRL conditions and tolerance required');
 assertComplex(m);assertComplex(n);
 const wave=(s:ComplexMatrix)=>{if(s.length!==2||s.some(r=>r.length!==2))throw Error('Classical TRL requires S2P');for(const r of s)for(const v of r)assertComplex(v);const [[a,b],[c,e]]=s;if(magnitude(c)<=1e-12*Math.max(1,...s.flat().map(magnitude)))throw Error('TRL standard transmission near zero');return [[div(sub(mul(b,c),mul(a,e)),c),div(a,c)],[div(scale(e,-1),c),div(one,c)]];};
 const mt=wave(input.thru),ml=wave(input.line),ratioSolve=solveComplexMatrix(transpose(mt),transpose(ml)),ratio=transpose(ratioSolve.value);
 const [[a,b],[c,e]]=ratio,det=sub(mul(a,e),mul(b,c)),half=scale(add(a,e),.5),diff=scale(sub(a,e),.5),disc=add(mul(diff,diff),mul(b,c));
 const root={re:Math.sqrt(magnitude(disc))*Math.cos(Math.atan2(disc.im,disc.re)/2),im:Math.sqrt(magnitude(disc))*Math.sin(Math.atan2(disc.im,disc.re)/2)};
 const lambdas=[add(half,root),sub(half,root)],sep=magnitude(sub(lambdas[0],lambdas[1]))/Math.max(1,...lambdas.map(magnitude));
 if(sep<1e-6)throw Error('Classical TRL eigenvalues near degenerate');
 const lo=2*Math.PI*f*d/vmax,hi=2*Math.PI*f*d/vmin;
 if(!Number.isFinite(lo)||!Number.isFinite(hi))throw Error('Classical TRL phase bounds out of range');
 const candidates:{i:number;beta:number}[]=[];
 for(let i=0;i<2;i++){const angle=-Math.atan2(lambdas[i].im,lambdas[i].re),kmin=Math.ceil((lo-angle)/(2*Math.PI)),kmax=Math.floor((hi-angle)/(2*Math.PI));if(!Number.isSafeInteger(kmin)||!Number.isSafeInteger(kmax)||kmin<kmax)throw Error('Classical TRL phase branch ambiguous');if(kmin===kmax)candidates.push({i,beta:(angle+2*Math.PI*kmin)/d});}
 if(candidates.length!==1)throw Error('Classical TRL has no unique physical branch');
 const {i,beta}=candidates[0],t=lambdas[i],u=eigenvector(ratio,t),v=eigenvector(ratio,lambdas[1-i]);
 if(magnitude(u[0])<1e-12||magnitude(v[1])<1e-12)throw Error('Classical TRL normalization chart singular');
 const ca=div(u[1],u[0]),b0=div(v[0],v[1]),basis=[[one,b0],[ca,one]];
 const legacyMagnitudeOrder=magnitude(b0)*magnitude(ca)<1;
 const l=solveComplexMatrix(basis,[[m],[one]]).value;
 const r=solveComplexMatrix(basis,product(mt,[[one,zero],[n,zero]])).value;
 const g2=mul(div(l[0][0],l[1][0]),div(r[1][0],r[0][0]));
 const gRoot={re:Math.sqrt(magnitude(g2))*Math.cos(Math.atan2(g2.im,g2.re)/2),im:Math.sqrt(magnitude(g2))*Math.sin(Math.atan2(g2.im,g2.re)/2)};
 const align=Math.cos(Math.atan2(gRoot.im,gRoot.re)-phase);
 if(magnitude(gRoot)<1e-8||Math.abs(align)<1e-8)throw Error('Classical TRL reflect sign ambiguous');
 const g=align>0?gRoot:scale(gRoot,-1),a0=div(l[0][0],mul(g,l[1][0]));
 const left=[[a0,b0],[mul(a0,ca),one]],leftInverse=solveComplexMatrix(left,[[one,zero],[zero,one]]),right=solveComplexMatrix(left,mt).value;
 const correct=(s:ComplexMatrix)=>{if(s.length!==2||s.some(row=>row.length!==2))throw Error('Classical TRL requires two ports');for(const row of s)for(const q of row)assertComplex(q);
  const x:Complex[][]=[[],[]],y:Complex[][]=[[],[]],L=leftInverse.value;
  for(let j=0;j<2;j++){const a1=j===0?one:zero,a2=j===1?one:zero,b1=s[0][j],b2=s[1][j];
   x[0].push(add(mul(L[1][0],b1),mul(L[1][1],a1)));y[0].push(add(mul(L[0][0],b1),mul(L[0][1],a1)));
   x[1].push(add(mul(right[0][0],a2),mul(right[0][1],b2)));y[1].push(add(mul(right[1][0],a2),mul(right[1][1],b2)));}
  return transpose(solveComplexMatrix(transpose(x),transpose(y)).value);
 };
 const residual=(a:ComplexMatrix,b:ComplexMatrix)=>Math.max(...a.flatMap((r,i)=>r.map((q,j)=>magnitude(sub(q,b[i][j])))));
 const thruResidual=residual(correct(input.thru),[[zero,one],[one,zero]]),lineResidual=residual(correct(input.line),[[zero,t],[t,zero]]);
 const reflect=correct([[m,zero],[zero,n]]),reflectResidual=magnitude(sub(reflect[0][0],g)),port2ReflectResidual=magnitude(sub(reflect[1][1],g));
 const standardFitResidual=Math.max(thruResidual,lineResidual,reflectResidual,port2ReflectResidual);
 if(!Number.isFinite(standardFitResidual)||standardFitResidual>tol)throw Error('Classical TRL standard-fit residual exceeds explicit tolerance: '+standardFitResidual);
 const gammaPerM={re:-Math.log(magnitude(t))/d,im:beta};assertComplex(gammaPerM);
 const diagnostics={determinantResidual:magnitude(sub(det,one)),eigenvalueSeparation:sep,legacyMagnitudeOrder,solveRcond:Math.min(ratioSolve.reciprocalCondition,leftInverse.reciprocalCondition),standardFitResidual};
 return Object.freeze({apply:(dut:ComplexMatrix)=>({calibrated:correct(dut),gammaPerM:{...gammaPerM},solvedReflect:{...g},thruResidual,lineResidual,reflectResidual,port2ReflectResidual,...diagnostics,leftErrorBox:left.map(row=>row.map(q=>({...q}))),scaledRightErrorBox:right.map(row=>row.map(q=>({...q})))})});
}

/** Flush-thru TRL with explicit approximate complex line and reflect ideals.
 * Engen/Hoer eigenvalue branch selection; no claim of unwrapped propagation
 * constant or physical line length. Approximate ideals resolve ambiguity only. */
export function prepareApproximateTrl(input:{thru:ComplexMatrix;line:ComplexMatrix;measuredReflectMatrix:ComplexMatrix;referenceOhms:number;approximateLine:Complex;approximateReflect:Complex;standardTolerance:number}){
 const {thru,line,measuredReflectMatrix:reflect,referenceOhms:z,approximateLine:guess,approximateReflect:reflectGuess}=input;
 assertComplex(guess);assertComplex(reflectGuess);if(!Number.isFinite(z)||z<=0||magnitude(guess)<1e-12||magnitude(reflectGuess)<1e-12||reflect.length!==2||reflect.some(r=>r.length!==2))throw Error('Explicit approximate TRL ideals required');for(const r of reflect)for(const v of r)assertComplex(v);
 const mt=chain(thru,z),ml=chain(line,z),ratio=transpose(solveComplexMatrix(transpose(mt),transpose(ml)).value);
 const [[a,b],[c,e]]=ratio,half=scale(add(a,e),.5),diff=scale(sub(a,e),.5),disc=add(mul(diff,diff),mul(b,c));
 const root=exp({re:Math.log(magnitude(disc))/2,im:Math.atan2(disc.im,disc.re)/2}),lambdas=[add(half,root),sub(half,root)];
 const separation=magnitude(sub(lambdas[0],lambdas[1]))/Math.max(1,...lambdas.map(magnitude));if(!Number.isFinite(separation)||separation<1e-6)throw Error('TRL eigenvalues near degenerate');
 const distances=lambdas.map(v=>magnitude(sub(v,guess))),margin=Math.abs(distances[0]-distances[1]);if(margin<=1e-10*Math.max(1,...distances))throw Error('Approximate line branch ambiguous');
 const i=distances[0]<distances[1]?0:1,t=lambdas[i],m=reflect[0][0],n=reflect[1][1];
 // Engen & Hoer (1979), eqs. 24, 30–32, 40–47. Use the wave-chain
 // normalization and the measured thru determinant, not an ideal reciprocal
 // determinant constraint. Compare the two possible normalization charts.
 // Reference implementation: scikit-rf determine_reflect (BSD-3-Clause);
 // retained upstream attribution in tests/fixtures/public-skrf-tier1/LICENSE.txt.
 const wave=(s:ComplexMatrix)=>{const [[a,b],[c,d]]=s;return [[div(sub(mul(b,c),mul(a,d)),c),div(a,c)],[div(scale(d,-1),c),div(one,c)]];};
 const wt=wave(thru),wl=wave(line),w=transpose(solveComplexMatrix(transpose(wt),transpose(wl)).value);
 const vectors=lambdas.map(lambda=>eigenvector(w,lambda));
 const ratios=vectors.map(v=>{if(magnitude(v[1])<1e-14)throw Error('Reflect normalization chart singular');return div(v[0],v[1]);});
 const chart=(x:Complex,y:Complex)=>div(add(mul(w[1][0],x),w[1][1]),add(div(w[0][1],y),w[0][0]));
 const target=mul(t,t),c0=magnitude(sub(chart(ratios[0],ratios[1]),target)),c1=magnitude(sub(chart(ratios[1],ratios[0]),target));
 if(Math.abs(c0-c1)<1e-12*Math.max(1,c0,c1))throw Error('Reflect normalization ambiguous');
 const x=ratios[c0<c1?0:1],y=ratios[c0<c1?1:0],E=thru[0][0],D=sub(mul(thru[0][1],thru[1][0]),mul(thru[0][0],thru[1][1])),F=scale(thru[1][1],-1);
 const gamma=div(sub(F,div(D,x)),sub(one,div(E,x))),beta=div(sub(E,y),sub(D,mul(y,F)));
 const numerator=mul(mul(sub(m,y),add(one,mul(n,beta))),sub(D,mul(y,F)));
 const denominator=mul(mul(add(n,gamma),sub(one,div(m,x))),sub(one,div(E,x)));
 const a2=div(numerator,denominator),aRoot=exp({re:Math.log(magnitude(a2))/2,im:Math.atan2(a2.im,a2.re)/2});
 const gRoot=div(sub(m,y),mul(aRoot,sub(one,div(m,x)))),opposite=scale(gRoot,-1),d1=magnitude(sub(gRoot,reflectGuess)),d2=magnitude(sub(opposite,reflectGuess));if(Math.abs(d1-d2)<=1e-10*Math.max(1,d1,d2))throw Error('Reflect sign ambiguous');const g=d1<d2?gRoot:opposite;
 const fit=fitTrlEightTerm({...input,lineTransmission:t,reflect:g,measuredPort1Reflect:m,measuredPort2Reflect:n});return Object.freeze({lineTransmission:t,solvedReflect:g,branchMargin:margin,eigenSeparation:separation,standardFitResidual:fit.standardFitResidual,thruResidual:fit.thruResidual,lineResidual:fit.lineResidual,reflectResidual:fit.reflectResidual,port2ReflectResidual:fit.port2ReflectResidual,apply:fit.apply});
}
