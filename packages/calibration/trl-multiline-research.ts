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

type TraceObservation={delta:number;trace:Complex;weight:number};
/** Local complex Gauss-Newton on measured reciprocal-projected trace.
 * Uses calibration lines only. Bounds and step restriction preserve the
 * independently resolved phase branch. Not a covariance-weighted estimator. */
function refineTrace(seed:Complex,observations:readonly TraceObservation[],input:MultilineResearchInput){
 const span=input.lines[input.lines.length-1].lengthM-input.lines[0].lengthM;
 const lo=2*Math.PI*input.frequencyHz/input.phaseVelocityMax,hi=2*Math.PI*input.frequencyHz/input.phaseVelocityMin;
 const maxShift=Math.PI/(4*span),betaLo=Math.max(lo,seed.im-maxShift),betaHi=Math.min(hi,seed.im+maxShift);
 function evaluate(g:Complex){
  let cost=0,energy=0,gradient=zero;
  for(const q of observations){
   const a=exp(scale(g,q.delta)),b=div(one,a),trace=scale(add(a,b),.5),derivative=scale(sub(a,b),q.delta/2),r=sub(q.trace,trace);
   cost+=q.weight*magnitude(r)**2;energy+=q.weight*magnitude(derivative)**2;
   gradient=add(gradient,scale(mul(conjugate(derivative),r),q.weight));
  }
  if(!Number.isFinite(cost)||!Number.isFinite(energy))throw Error('Multiline trace fit nonfinite');
  return {cost,energy,gradient};
 }
 const initial=evaluate(seed);let gamma=seed,current=initial,steps=0;
 for(let iter=0;iter<8;iter++){
  if(current.energy<=1e-30)break;
  const delta=scale(current.gradient,1/current.energy),size=magnitude(delta);
  if(size<=1e-10*Math.max(1,magnitude(gamma)))break;
  const step=scale(delta,Math.min(1,maxShift/size));let changed=false;
  for(let k=0;k<8;k++){
   const trial=add(gamma,scale(step,2**-k));
   const q={re:Math.max(0,trial.re),im:Math.max(betaLo,Math.min(betaHi,trial.im))};
   try{const fit=evaluate(q);if(fit.cost<current.cost){gamma=q;current=fit;steps++;changed=true;break;}}catch{/* keep last valid candidate */}
  }
  if(!changed)break;
 }
 return {gamma,initialCost:initial.cost,finalCost:current.cost,steps,observations:observations.length};
}

export interface MultilineResearchInput extends MultilinePropagationInput{
 readonly method?:'shortest-anchor'|'all-pair-trace';
 readonly dutCorrection?:'chain'|'wave';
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
 if(input.method!==undefined&&!['shortest-anchor','all-pair-trace'].includes(input.method))throw Error('Unknown multiline research method');
 if(input.dutCorrection!==undefined&&!['chain','wave'].includes(input.dutCorrection))throw Error('Unknown DUT correction method');
 assertComplex(m);assertComplex(n);
 const prop=estimateMultilinePropagation(input);
 if(prop.status!=='estimated')throw Error('Insufficient uniquely resolved propagation pairs');
 const mt=chain(lines[0].measured,z),solve=prepareComplexMatrix(trans(mt));let J=[[zero,zero],[zero,zero]];
 let gamma=prop.gammaPerM;const all=input.method==='all-pair-trace';
 const ratioSamples:{shortIndex:number;index:number;delta:number;ratio:ComplexMatrix;weight:number;determinantResidual:number}[]=[];
 const chainCache=new Map<number,ComplexMatrix>([[0,mt]]),solverCache=new Map([[0,solve]]);
 const getChain=(i:number)=>{let q=chainCache.get(i);if(!q){q=chain(lines[i].measured,z);chainCache.set(i,q);}return q;};
 const getSolve=(i:number)=>{let q=solverCache.get(i);if(!q){q=prepareComplexMatrix(trans(getChain(i)));solverCache.set(i,q);}return q;};
 const samples:{shortIndex:number;index:number;ratio:ComplexMatrix;h:Complex;t:Complex;weight:number;determinantResidual:number}[]=[];
 const refused:{shortIndex:number;index:number;diagnostic:string}[]=[];
 let total=0;
 const pairs=all?prop.pairs.filter(p=>p.gammaPerM!==undefined).map(p=>[p.shortIndex,p.longIndex]):lines.slice(1).map((_,i)=>[0,i+1]);
 for(const [shortIndex,i] of pairs){
  try{
   const q=getSolve(shortIndex).apply(trans(getChain(i))),r=trans(q.value);
   const det=sub(mul(r[0][0],r[1][1]),mul(r[0][1],r[1][0]));
   if(magnitude(det)<1e-12||det.re<=0)throw Error('Multiline ratio determinant normalization unresolved');
   const root=sqrt(det),ratio=r.map(row=>row.map(v=>div(v,root)));
   ratioSamples.push({shortIndex,index:i,delta:lines[i].lengthM-lines[shortIndex].lengthM,ratio,weight:q.reciprocalCondition**2,determinantResidual:magnitude(sub(det,one))});
  }catch(e){refused.push({shortIndex,index:i,diagnostic:e instanceof Error?e.message:String(e)});}
 }
 const refinement=all?refineTrace(gamma,ratioSamples.map(q=>({delta:q.delta,trace:scale(add(q.ratio[0][0],q.ratio[1][1]),.5),weight:q.weight/(1+q.determinantResidual**2)})),input):undefined;
 if(refinement)gamma=refinement.gamma;
 for(const q of ratioSamples){const {shortIndex,index:i,ratio,delta,weight}=q;
  try{
   const a=exp(scale(gamma,delta)),b=div(one,a),h=scale(sub(a,b),.5),t=scale(add(a,b),.5);
   const energy=weight*magnitude(h)**2;
   if(!Number.isFinite(energy)||energy<1e-16)throw Error('Multiline line has insufficient eigenvalue separation');
   const trace=scale(add(ratio[0][0],ratio[1][1]),.5);
   const v=ratio.map((row,j)=>row.map((x,k)=>j===k?sub(x,trace):x));
   const factor=scale(conjugate(h),weight);
   const updated=J.map((row,j)=>row.map((x,k)=>add(x,mul(factor,v[j][k]))));
   if(!Number.isFinite(total+energy))throw Error('Multiline joint weight overflow');
   J=updated;total+=energy;samples.push({shortIndex,index:i,ratio,h,t,weight,determinantResidual:q.determinantResidual});
  }catch(e){refused.push({shortIndex,index:i,diagnostic:e instanceof Error?e.message:String(e)});}
 }
 if(samples.length<2||new Set(samples.flatMap(q=>[q.shortIndex,q.index])).size<3||!Number.isFinite(total)||total<=0)throw Error('Require at least two usable non-thru lines');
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
 const correctChain=(s:ComplexMatrix)=>scattering(product(product(w,trans(rs.apply(trans(ls.apply(chain(s,z)).value)).value)),wi),z);
 // Wave-domain projective transformation (Speciale, 1981, DOI
 // 10.1109/MWSYM.1981.1129979). Independently derive from Tm=L D R:
 // [a1m,b1m]=Wi L [a1,b1]; [b2,a2]=R W [b2m,a2m].
 // Excite both measured ports, construct actual incident A and outgoing B,
 // then solve S A = B. No division by DUT S21 and no DUT chain conversion.
 const wave=input.dutCorrection==='wave',leftW=wave?prepareComplexMatrix(product(wi,left)):undefined,rightW=wave?product(right,w):undefined;
 const correctWave=(s:ComplexMatrix)=>{
  if(s.length!==2||s.some(r=>r.length!==2))throw Error('DUT must be a two-port');
  s.forEach(r=>r.forEach(assertComplex));
  const l=leftW!.apply([[one,zero],[s[0][0],s[0][1]]]).value;
  const r=product(rightW!,[[s[1][0],s[1][1]],[zero,one]]);
  return trans(solveComplexMatrix(trans([l[0],r[1]]),trans([l[1],r[0]])).value);
 };
 const correct=wave?correctWave:correctChain;
 const perLine=lines.map((l,i)=>{try{const p=exp(scale(gamma,-(l.lengthM-lines[0].lengthM)));return {index:i,lengthM:l.lengthM,maxComplexSResidual:maxDifference(correct(l.measured),[[zero,p],[p,zero]])};}catch(e){return {index:i,lengthM:l.lengthM,diagnostic:e instanceof Error?e.message:String(e)};}});
 const joint=samples.map(q=>{const model=j.map((row,i)=>row.map((x,k)=>add(mul(q.h,x),i===k?q.t:zero)));return {shortIndex:q.shortIndex,index:q.index,determinantResidual:q.determinantResidual,relativeRatioResidual:norm(q.ratio.map((r,i)=>r.map((x,k)=>sub(x,model[i][k]))))/Math.max(1,norm(q.ratio))};});
 const factor=input.outputPlane==='thru-ends'?exp(scale(gamma,-lines[0].lengthM)):one;
 const diagnostics={...(wave?{dutCorrection:'wave' as const}:{}),method:input.method??'shortest-anchor',traceRefinement:refinement??null,gammaPerM:{...gamma},weightedSpreadPerM:prop.weightedSpreadPerM,pairDiagnostics:prop.pairs,commonEigenvalue:root,usedLines:new Set(samples.flatMap(q=>[q.shortIndex,q.index])).size,usedRatios:samples.length,refusedLines:refused,joint,perLine,solvedReflect:g,isolation:input.isolation,reflectOffsetM:input.reflectOffsetM,outputPlane:input.outputPlane,qualification:'RESEARCH_ONLY_NO_PHYSICAL_ACCURACY_CERTIFICATION' as const};
 return {diagnostics,apply:(dut:ComplexMatrix)=>correct(dut).map(r=>r.map(x=>mul(x,factor)))};
}
