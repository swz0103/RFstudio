import {type Complex,add,sub,mul,div,scale,magnitude,conjugate,assertComplex} from '../rf-core/complex';
import {type ComplexMatrix,prepareComplexMatrix,solveComplexMatrix} from '../rf-core/matrix';
import {scatteringToAbcd,abcdToScattering} from '../rf-core/two-port';
import {estimateMultilinePropagation,type MultilinePropagationInput} from './trl-multiline-propagation';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
const trans=(a:ComplexMatrix)=>[[a[0][0],a[1][0]],[a[0][1],a[1][1]]];
const product=(a:ComplexMatrix,b:ComplexMatrix)=>a.map(r=>[add(mul(r[0],b[0][0]),mul(r[1],b[1][0])),add(mul(r[0],b[0][1]),mul(r[1],b[1][1]))]);
function exp(z:Complex):Complex{const r=Math.exp(z.re),q={re:r*Math.cos(z.im),im:r*Math.sin(z.im)};assertComplex(q);return q;}
function sqrt(z:Complex):Complex{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)};}
function chain(s:ComplexMatrix,z:number){const a=scatteringToAbcd(s,z);return [[a[0][0],scale(a[0][1],1/z)],[scale(a[1][0],z),a[1][1]]];}
function scattering(t:ComplexMatrix,z:number){return abcdToScattering([[t[0][0],scale(t[0][1],z)],[scale(t[1][0],1/z),t[1][1]]],z);}
function eigenvector(t:ComplexMatrix,l:Complex){const [[a,b],[c,d]]=t,u=[b,sub(l,a)],v=[sub(l,d),c],norm=(x:Complex[])=>Math.hypot(...x.map(magnitude));const q=norm(u)>=norm(v)?u:v,n=norm(q);if(!Number.isFinite(n)||n<1e-12)throw Error('Multiline common eigenvector unresolved');return q.map(x=>scale(x,1/n));}
function maxDifference(a:ComplexMatrix,b:ComplexMatrix){return Math.max(...a.flatMap((r,i)=>r.map((v,j)=>magnitude(sub(v,b[i][j])))));}
function norm(a:ComplexMatrix){return Math.hypot(...a.flatMap(r=>r.map(magnitude)));}
export interface MultilineResearchInput extends MultilinePropagationInput{
 /** Absolute physical line lengths. Identical reflect standards and common
  * launches required; reflect offset from physical line ends (signed metres).
  * Expected phase at reflect's termination, only a sign hint. */
 readonly measuredPort1Reflect:Complex;readonly measuredPort2Reflect:Complex;
 readonly reflectOffsetM:number;readonly expectedReflectPhaseRad:number;
 readonly isolation:'resolved'|'explicit-zero-assumption';readonly outputPlane:'thru-midpoint'|'thru-ends';
}
/** Experimental joint common eigenspace estimate, NOT NIST MultiCal or TUG
 * Takagi solver. No covariance weighting or uncertainty qualification.
 * R_i=T_i T_0^-1 ≈ cosh(gamma*d_i) I+sinh(gamma*d_i) J.
 * Estimate traceless J by complex least squares with gamma from the existing
 * pair consensus. Reflects resolve the two eigenvector scales as in TRL.
 * Every line residual is retained; returned DUT values are research only. */
export function prepareMultilineResearchTrl(input:MultilineResearchInput){
 const {lines,referenceOhms:z,measuredPort1Reflect:m,measuredPort2Reflect:n}=input;
 if(!['resolved','explicit-zero-assumption'].includes(input.isolation)||!['thru-midpoint','thru-ends'].includes(input.outputPlane)||!Number.isFinite(input.reflectOffsetM)||!Number.isFinite(input.expectedReflectPhaseRad))throw Error('Explicit research reflect plane and isolation required');
 assertComplex(m);assertComplex(n);
 const prop=estimateMultilinePropagation(input);
 if(prop.status!=='estimated')throw Error('Insufficient uniquely resolved propagation pairs');
 const gamma=prop.gammaPerM,mt=chain(lines[0].measured,z),solve=prepareComplexMatrix(trans(mt));let J=[[zero,zero],[zero,zero]];
 const samples:{index:number;ratio:ComplexMatrix;h:Complex;t:Complex;weight:number;determinantResidual:number}[]=[];
 const refused:{index:number;diagnostic:string}[]=[];
 let total=0;
 for(let i=1;i<lines.length;i++){
  try{
   const q=solve.apply(trans(chain(lines[i].measured,z))),r=trans(q.value);
   const det=sub(mul(r[0][0],r[1][1]),mul(r[0][1],r[1][0]));
   if(magnitude(det)<1e-12||det.re<=0)throw Error('Multiline ratio determinant normalization unresolved');
   const root=sqrt(det),ratio=r.map(row=>row.map(v=>div(v,root)));
   const a=exp(scale(gamma,lines[i].lengthM-lines[0].lengthM)),b=div(one,a),h=scale(sub(a,b),.5),t=scale(add(a,b),.5);
   const weight=q.reciprocalCondition**2,energy=weight*magnitude(h)**2;
   if(!Number.isFinite(energy)||energy<1e-16)throw Error('Multiline line has insufficient eigenvalue separation');
   const trace=scale(add(ratio[0][0],ratio[1][1]),.5);
   const v=ratio.map((row,j)=>row.map((x,k)=>j===k?sub(x,trace):x));
   const factor=scale(conjugate(h),weight);
   const updated=J.map((row,j)=>row.map((x,k)=>add(x,mul(factor,v[j][k]))));
   if(!Number.isFinite(total+energy))throw Error('Multiline joint weight overflow');
   J=updated;total+=energy;samples.push({index:i,ratio,h,t,weight,determinantResidual:magnitude(sub(det,one))});
  }catch(e){refused.push({index:i,diagnostic:e instanceof Error?e.message:String(e)});}
 }
 if(samples.length<2||!Number.isFinite(total)||total<=0)throw Error('Require at least two usable non-thru lines');
 const j=J.map(row=>row.map(v=>scale(v,1/total))),root=sqrt(add(mul(j[0][0],j[0][0]),mul(j[0][1],j[1][0])));
 if(magnitude(root)<1e-6||root.re<=0)throw Error('Multiline common eigenbasis unresolved');
 const u=eigenvector(j,root),v=eigenvector(j,scale(root,-1)),basis=[[u[0],v[0]],[u[1],v[1]]];
 const a=solveComplexMatrix(basis,[[add(one,m)],[sub(one,m)]]).value;
 const b=solveComplexMatrix(basis,product(mt,[[add(one,n),zero],[scale(sub(one,n),-1),zero]])).value;
 const squared=mul(div(a[1][0],a[0][0]),div(b[0][0],b[1][0])),g0=sqrt(squared);
 const phase=input.expectedReflectPhaseRad-2*gamma.im*(input.reflectOffsetM-lines[0].lengthM/2),alignment=Math.cos(Math.atan2(g0.im,g0.re)-phase);
 if(!Number.isFinite(phase)||Math.abs(alignment)<1e-8||magnitude(g0)<1e-8)throw Error('Multiline reflect sign unresolved');
 const g=alignment>0?g0:scale(g0,-1),k=div(a[1][0],mul(g,a[0][0]));
 const left=[[u[0],mul(v[0],k)],[u[1],mul(v[1],k)]],right=solveComplexMatrix(left,mt).value;
 const ls=prepareComplexMatrix(left),rs=prepareComplexMatrix(trans(right)),w=[[one,one],[one,scale(one,-1)]],wi=[[scale(one,.5),scale(one,.5)],[scale(one,.5),scale(one,-.5)]];
 const correct=(s:ComplexMatrix)=>scattering(product(product(w,trans(rs.apply(trans(ls.apply(chain(s,z)).value)).value)),wi),z);
 const perLine=lines.map((l,i)=>{try{const p=exp(scale(gamma,-(l.lengthM-lines[0].lengthM)));return {index:i,lengthM:l.lengthM,maxComplexSResidual:maxDifference(correct(l.measured),[[zero,p],[p,zero]])};}catch(e){return {index:i,lengthM:l.lengthM,diagnostic:e instanceof Error?e.message:String(e)};}});
 const joint=samples.map(q=>{const model=j.map((row,i)=>row.map((x,k)=>add(mul(q.h,x),i===k?q.t:zero)));return {index:q.index,determinantResidual:q.determinantResidual,relativeRatioResidual:norm(q.ratio.map((r,i)=>r.map((x,k)=>sub(x,model[i][k]))))/Math.max(1,norm(q.ratio))};});
 const factor=input.outputPlane==='thru-ends'?exp(scale(gamma,-lines[0].lengthM)):one;
 const diagnostics={gammaPerM:{...gamma},weightedSpreadPerM:prop.weightedSpreadPerM,pairDiagnostics:prop.pairs,commonEigenvalue:root,usedLines:samples.length,refusedLines:refused,joint,perLine,solvedReflect:g,isolation:input.isolation,reflectOffsetM:input.reflectOffsetM,outputPlane:input.outputPlane,qualification:'RESEARCH_ONLY_NO_PHYSICAL_ACCURACY_CERTIFICATION' as const};
 return {diagnostics,apply:(dut:ComplexMatrix)=>correct(dut).map(r=>r.map(x=>mul(x,factor)))};
}
