import {type Complex,add,sub,mul,div,scale,magnitude,conjugate,assertComplex,sqrt} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {solveComplexMatrix} from '../rf-core/matrix';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
type Pair=readonly [Complex,Complex];
type Two=readonly [Pair,Pair];
function exp(z:Complex):Complex{const r=Math.exp(z.re),q={re:r*Math.cos(z.im),im:r*Math.sin(z.im)};assertComplex(q);return q;}
const det=(a:Two)=>sub(mul(a[0][0],a[1][1]),mul(a[0][1],a[1][0]));
/** The symmetric form whose value for twice the same matrix is 2 det: xᵀ P Q y of the paper. */
const form=(a:Two,b:Two)=>sub(add(mul(a[0][0],b[1][1]),mul(a[1][1],b[0][0])),add(mul(a[0][1],b[1][0]),mul(a[1][0],b[0][1])));
const mix=(a:Two,p:Complex,b:Two,q:Complex):Two=>{const at=(i:0|1,j:0|1)=>add(mul(p,a[i][j]),mul(q,b[i][j]));return [[at(0,0),at(0,1)],[at(1,0),at(1,1)]];};
const dot=(a:readonly Complex[],b:readonly Complex[])=>a.reduce((s,x,i)=>add(s,mul(conjugate(x),b[i])),zero);
const norm=(a:readonly Complex[])=>Math.hypot(...a.map(magnitude));
/** Waves of the left side from those of the right: [b1,a1] = T [a2,b2]. */
function transfer(s:ComplexMatrix):Two{
 if(s.length!==2||s.some(r=>r.length!==2))throw Error('Line must be a two-port');
 const [[a,b],[c,d]]=s;if(magnitude(c)<1e-12||magnitude(b)<1e-12)throw Error('Multiline line without transmission');
 return [[div(sub(mul(b,c),mul(a,d)),c),div(a,c)],[scale(div(d,c),-1),div(one,c)]];
}
/** Two orthonormal vectors that span the same as a and b. */
function basis(a:readonly Complex[],b:readonly Complex[]):readonly [Complex[],Complex[]]{
 const na=norm(a),p=a.map(x=>scale(x,1/na)),k=dot(p,b),r=b.map((x,i)=>sub(x,mul(k,p[i]))),nr=norm(r);
 if(!(na>0)||!Number.isFinite(na)||!(nr>1e-9*norm(b)))throw Error('Multiline line lengths cannot be told apart');
 return [p,r.map(x=>scale(x,1/nr))];
}
/** The two matrices without inverse among p·a+q·b: each is one column of the left box times one row of the right. */
function singular(a:Two,b:Two):readonly [Two,Two]{
 const qa=det(b),qb=form(a,b),qc=det(a),root=sqrt(sub(mul(qb,qb),scale(mul(qa,qc),4)));
 // The sum with the larger magnitude, so that neither root suffers from cancellation.
 const plus=add(qb,root),minus=sub(qb,root),q=scale(magnitude(plus)>magnitude(minus)?plus:minus,-.5);
 if(!(magnitude(root)>1e-9*Math.max(magnitude(qa),magnitude(qb),magnitude(qc))))throw Error('Multiline eigenspace unresolved');
 return [mix(a,qa,b,q),mix(a,q,b,qc)];
}
/** Three lines or more, the shortest first, with at least two different lengths. */
export const manyLines=(lines:readonly {readonly lengthM:number}[])=>lines.length>=3&&lines.length<=16&&lines.every((l,i)=>Number.isFinite(l.lengthM)&&l.lengthM>=(i?lines[i-1].lengthM:0))&&lines[lines.length-1].lengthM>lines[0].lengthM;
export interface MultilineTrlInput{
 /** The first one sets the plane. The same length may come more than once. */
 readonly lines:readonly {lengthM:number;measured:ComplexMatrix}[];
 /** About what the propagation per metre is. It settles which wave is which and the whole turns, nothing else. */
 readonly expectedPerM:Complex;
 readonly measurementState:'common-error-boxes-switch-terms-resolved';
 /** Absolute physical line lengths. Identical reflect standards at both ports; its offset is from
  * the physical line ends (signed metres). The expected phase, at the reflect, only settles the sign. */
 readonly measuredPort1Reflect:Complex;readonly measuredPort2Reflect:Complex;
 readonly reflectOffsetM:number;readonly expectedReflectPhaseRad:number;
 readonly isolation:'resolved'|'explicit-zero-assumption';readonly outputPlane:'thru-midpoint'|'thru-ends';
}
/** Multiline TRL after Hatab, Gadringer and Bösch, DOI 10.1109/ARFTG52954.2022.9844064 and
 * 10.1109/TIM.2023.3296123, written from the equations. All lines are weighted together and none is taken
 * as free of error, the shortest included; it only sets the plane.
 *
 * With T_i = A diag(e^-γl, e^γl) B, the optimal weight of the lines has rank two. So the 4×4 eigenvalue problem of
 * the paper comes down to two pairs of 2×2 matrices, whose combinations without inverse are the columns
 * of A times the rows of B. The impedance the result refers to is that of the lines. */
export function prepareMultilineTrl(input:MultilineTrlInput){
 const {lines,measuredPort1Reflect:m,measuredPort2Reflect:n}=input;
 if(!['resolved','explicit-zero-assumption'].includes(input.isolation)||!['thru-midpoint','thru-ends'].includes(input.outputPlane)||!Number.isFinite(input.reflectOffsetM)||!Number.isFinite(input.expectedReflectPhaseRad))throw Error('Explicit reflect plane and isolation required');
 if(lines.length<3||lines.length>16||lines.some(l=>!Number.isFinite(l.lengthM))||lines.every(l=>l.lengthM===lines[0].lengthM)||input.measurementState!=='common-error-boxes-switch-terms-resolved')throw Error('Require 3–16 lines, of two lengths at least');
 const expected=input.expectedPerM;assertComplex(m);assertComplex(n);assertComplex(expected);
 const t=lines.map(l=>transfer(l.measured)),inverse=t.map(x=>div(one,det(x))),length=lines.map(l=>l.lengthM-lines[0].lengthM);
 // Dominant space of the symmetric matrix K_ij = form(T_i,T_j)/det(T_i), which without noise is
 // e^{γ(l_i-l_j)}+e^{-γ(l_i-l_j)}. The power method starts from the two columns of K that differ most.
 const pairs=t.map(a=>t.map(b=>form(a,b))),K=(v:readonly Complex[])=>pairs.map((row,i)=>mul(inverse[i],row.reduce((s,x,j)=>add(s,mul(x,v[j])),zero)));
 const adjoint=(v:readonly Complex[])=>t.map((_,j)=>v.reduce((s,x,i)=>add(s,mul(conjugate(mul(inverse[i],pairs[i][j])),x)),zero));
 const columns=t.map((_,j)=>K(t.map((_,i)=>i===j?one:zero))),first=columns.reduce((a,b)=>norm(b)>norm(a)?b:a),rest=(x:readonly Complex[])=>{const k=scale(dot(first,x),1/norm(first)**2);return norm(x.map((q,i)=>sub(q,mul(k,first[i]))))};
 let [u,v]=basis(first,columns.reduce((a,b)=>rest(b)>rest(a)?b:a));
 for(let step=0,last=Infinity;;step++){
  const next=basis(K(adjoint(u)),K(adjoint(v))),left=(x:readonly Complex[])=>{const a=dot(u,x),b=dot(v,x);return norm(x.map((q,i)=>sub(q,add(mul(a,u[i]),mul(b,v[i])))));};
  const change=Math.max(left(next[0]),left(next[1]));[u,v]=next;
  // Each step brings it closer by the same factor, until only rounding is left: it is done when a step gains nothing.
  if(change<1e-13||step>2&&change>=last&&change<1e-6)break;if(step>=200)throw Error('Multiline line weights did not settle');last=change;
 }
 const sum=(w:readonly Complex[],k?:readonly Complex[])=>t.reduce<Two>((s,x,i)=>mix(s,one,x,k?mul(conjugate(w[i]),k[i]):conjugate(w[i])),[[zero,zero],[zero,zero]]);
 // Columns and rows with the same number come from the weighted lines, mixed ones from what is orthogonal to them.
 const [r1,r2]=singular(sum(u),sum(v)),[o1,o2]=orthogonal(sum(u,inverse),sum(v,inverse));
 // The first pair falls with length and the second grows, which the estimated propagation tells apart.
 const grows=(x:Two,sign:number)=>magnitude(t.reduce((s,q,i)=>add(s,mul(conjugate(exp(scale(expected,sign*length[i]))),form(q,x))),zero));
 const same=grows(r2,-1)*grows(r1,1)>=grows(r1,-1)*grows(r2,1)?[r1,r2]:[r2,r1];
 const column=div(same[0][1][0],same[0][0][0]),off=(x:Two)=>(magnitude(sub(mul(column,x[0][0]),x[1][0]))+magnitude(sub(mul(column,x[0][1]),x[1][1])))/norm(x.flat());
 const cross=singular(o1,o2),mixed=off(cross[0])<=off(cross[1])?cross:[cross[1],cross[0]];
 const mean=(a:Complex,b:Complex)=>scale(add(a,b),.5),part=(x:Two,i:0|1,j:0|1,k:0|1,l:0|1)=>div(x[i][j],x[k][l]);
 const a21=mean(part(same[0],1,0,0,0),part(mixed[0],1,1,0,1)),b12=mean(part(same[0],0,1,0,0),part(mixed[1],1,1,1,0));
 const a12=mean(part(same[1],0,1,1,1),part(mixed[1],0,0,1,0)),b21=mean(part(same[1],1,0,1,1),part(mixed[0],0,0,0,1));
 const left=sub(one,mul(a12,a21)),right=sub(one,mul(b12,b21));
 if(magnitude(left)<1e-9||magnitude(right)<1e-9)throw Error('Multiline common eigenbasis unresolved');
 // Correction with the boxes A = [[1,a12],[a21,1]] diag(p,1), B = diag(q,1) [[1,b12],[b21,1]] and the factor k, from
 // the actual waves of both directions (Speciale, DOI 10.1109/MWSYM.1981.1129979), so a blocked DUT is no problem.
 const corrected=(s:ComplexMatrix,p:Complex,q:Complex,k:Complex)=>{
  if(s.length!==2||s.some(r=>r.length!==2))throw Error('DUT must be a two-port');
  s.forEach(r=>r.forEach(assertComplex));
  const near=(b:Complex,a:Complex)=>[div(div(sub(b,mul(a12,a)),left),mul(k,p)),div(div(sub(a,mul(a21,b)),left),k)],far=(a:Complex,b:Complex)=>[mul(q,add(a,mul(b12,b))),add(mul(b21,a),b)];
  const [b11,a11]=near(s[0][0],one),[b10,a10]=near(s[0][1],zero),[a2,b2]=far(zero,s[1][0]),[a3,b3]=far(one,s[1][1]);
  const x=solveComplexMatrix([[a11,a2],[a10,a3]],[[b11,b2],[b10,b3]]).value;
  return [[x[0][0],x[1][0]],[x[0][1],x[1][1]]];
 };
 const plain=lines.map(l=>corrected(l.measured,one,one,one));
 // Both directions of a line carry the same transmission apart from one factor each.
 const shared=plain.reduce((s,x)=>add(s,mul(x[1][0],conjugate(x[0][1]))),zero),half=plain.reduce((s,x)=>s+magnitude(x[1][0])**2-magnitude(x[0][1])**2,0)/2,main=half+Math.hypot(half,magnitude(shared));
 const direct=plain.map(x=>add(scale(x[1][0],main),mul(shared,x[0][1])));
 const gamma=propagation(direct,length,expected);
 const turned=direct.map((x,i)=>{const r=div(x,direct[0]),a=-Math.atan2(r.im,r.re);return a+2*Math.PI*Math.round((gamma.im*length[i]-a)/(2*Math.PI))});
 // The transmission of both directions is set by all lines together, e^-γl each, in the sense of least squares (D. F. Williams,
 // J. C. M. Wang, U. Arz, IEEE Trans. MTT 51(12), 2003, 10.1109/TMTT.2003.819211, eq. 2, over these two factors alone). Taking it
 // from the first line alone would put the whole error of its two connections into every result.
 const ideal=length.map(l=>exp(scale(gamma,-l))),power=ideal.reduce((n,e)=>n+magnitude(e)**2,0),over=(i:0|1,j:0|1)=>scale(plain.reduce((n,x,a)=>add(n,mul(conjugate(ideal[a]),x[i][j])),zero),1/power);
 const k=div(one,over(1,0)),product=div(over(0,1),k);
 const seen1=div(sub(m,a12),sub(one,mul(a21,m))),seen2=div(add(b21,n),add(one,mul(b12,n)));
 if(magnitude(seen1)<1e-8||magnitude(seen2)<1e-8)throw Error('Multiline reflect unresolved');
 const p0=sqrt(mul(div(seen1,seen2),product)),g0=div(seen1,p0);
 const phase=input.expectedReflectPhaseRad-2*gamma.im*(input.reflectOffsetM-lines[0].lengthM/2),alignment=Math.cos(Math.atan2(g0.im,g0.re)-phase);
 if(!Number.isFinite(phase)||Math.abs(alignment)<1e-8)throw Error('Multiline reflect sign unresolved');
 const p=alignment>0?p0:scale(p0,-1),q=div(product,p),solvedReflect=div(seen1,p),correct=(s:ComplexMatrix)=>corrected(s,p,q,k);
 const perLine=lines.map((l,index)=>{const e=exp(scale(gamma,-length[index])),s=correct(l.measured);return {index,lengthM:l.lengthM,maxComplexSResidual:Math.max(magnitude(s[0][0]),magnitude(s[1][1]),magnitude(sub(s[0][1],e)),magnitude(sub(s[1][0],e)))};});
 const factor=input.outputPlane==='thru-ends'?exp(scale(gamma,-lines[0].lengthM)):one;
 return {diagnostics:{gammaPerM:gamma,/** Phase of every line over the first, which needs no length beyond the whole turns. */turned,perLine,solvedReflect,isolation:input.isolation,outputPlane:input.outputPlane},apply:(dut:ComplexMatrix)=>correct(dut).map(r=>r.map(x=>mul(x,factor)))};
}
/** Two independent matrices whose form with both a and b is zero. */
function orthogonal(a:Two,b:Two):readonly [Two,Two]{
 // As plain vectors, the form of a with x is the ordinary product of `flat(a)` with x.
 const flat=(x:Two)=>[x[1][1],scale(x[1][0],-1),scale(x[0][1],-1),x[0][0]].map(conjugate);
 const [p,q]=basis(flat(a),flat(b)),found:Complex[][]=[];
 const clean=(x:Complex[],by:readonly (readonly Complex[])[])=>by.reduce<Complex[]>((s,d)=>{const k=dot(d,s);return s.map((y,i)=>sub(y,mul(k,d[i])));},x);
 while(found.length<2){
  const by=[p,q,...found],best=[0,1,2,3].map(i=>clean([0,1,2,3].map(j=>i===j?one:zero),by)).reduce((s,x)=>norm(x)>norm(s)?x:s),again=clean(best.map(x=>scale(x,1/norm(best))),by),size=norm(again);
  found.push(again.map(x=>scale(x,1/size)));
 }
 const back=(x:Complex[]):Two=>[[x[0],x[1]],[x[2],x[3]]];return [back(found[0]),back(found[1])];
}
/** Straight line through the logarithms of the transmissions over length; the estimate settles the whole turns. */
function propagation(transmission:readonly Complex[],length:readonly number[],estimate:Complex):Complex{
 const far=length.map(l=>Math.max(...length.map(x=>Math.abs(x-l)))),at=far.indexOf(Math.min(...far)),x=length.map(l=>l-length[at]);
 const y=transmission.map((s,i)=>{const r=div(s,transmission[at]),im=Math.atan2(r.im,r.re),turns=Math.round((im+estimate.im*x[i])/(2*Math.PI));return {re:Math.log(magnitude(r)),im:im-2*Math.PI*turns};});
 const n=x.length,mx=x.reduce((s,q)=>s+q,0)/n,sxx=x.reduce((s,q)=>s+(q-mx)**2,0),slope=y.reduce((s,q,i)=>add(s,scale(q,x[i]-mx)),zero),g=scale(slope,-1/sxx);
 assertComplex(g);return {re:g.re,im:Math.abs(g.im)};
}
