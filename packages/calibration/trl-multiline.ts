import {type Complex,add,sub,mul,div,scale,magnitude,conjugate,assertComplex,sqrt} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {solveComplexMatrix} from '../rf-core/matrix';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
/** Below these a number is no more than rounding, and there is no result: the transmission of a line; what is left of a vector, a root or
 * a sum, against its size; the reflect and what tells its sign. And the power method ends where a step moves the vectors by rounding
 * only, or, once it is close, by no less than the step before; it gives up after so many steps. Our own choices: ten times more or
 * less changes no result of public measurements by more than 1e-4 (docs/DERIVATIONS.md). */
const NO_WAVE=1e-12,NO_SPACE=1e-9,NO_REFLECT=1e-8,STILL=1e-13,CLOSE=1e-6,STEPS=200;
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
 const [[a,b],[c,d]]=s;if(magnitude(c)<NO_WAVE||magnitude(b)<NO_WAVE)throw Error('Multiline line without transmission');
 return [[div(sub(mul(b,c),mul(a,d)),c),div(a,c)],[scale(div(d,c),-1),div(one,c)]];
}
/** Two orthonormal vectors that span the same as a and b. */
function basis(a:readonly Complex[],b:readonly Complex[]):readonly [Complex[],Complex[]]{
 const na=norm(a),p=a.map(x=>scale(x,1/na)),k=dot(p,b),r=b.map((x,i)=>sub(x,mul(k,p[i]))),nr=norm(r);
 if(!(na>0)||!Number.isFinite(na)||!(nr>NO_SPACE*norm(b)))throw Error('Multiline line lengths cannot be told apart');
 return [p,r.map(x=>scale(x,1/nr))];
}
/** The two matrices without inverse among p·a+q·b: each is one column of the left box times one row of the right. */
function singular(a:Two,b:Two):readonly [Two,Two]{
 const qa=det(b),qb=form(a,b),qc=det(a),root=sqrt(sub(mul(qb,qb),scale(mul(qa,qc),4)));
 // The sum with the larger magnitude, so that neither root suffers from cancellation.
 const plus=add(qb,root),minus=sub(qb,root),q=scale(magnitude(plus)>magnitude(minus)?plus:minus,-.5);
 if(!(magnitude(root)>NO_SPACE*Math.max(magnitude(qa),magnitude(qb),magnitude(qc))))throw Error('Multiline eigenspace unresolved');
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
 /** How much each line counts, one for an ordinary one. Without them, the lines tell it themselves. */
 readonly weights?:readonly number[]|undefined;
}
/** Multiline TRL after Hatab, Gadringer and Bösch, DOI 10.1109/ARFTG52954.2022.9844064 and
 * 10.1109/TIM.2023.3296123, written from the equations. All lines are weighted together and none is taken
 * as free of error, the shortest included; it only sets the plane.
 *
 * With T_i = A diag(e^-γl, e^γl) B, the optimal weight of the lines has rank two. So the 4×4 eigenvalue problem of
 * the paper comes down to two pairs of 2×2 matrices, whose combinations without inverse are the columns
 * of A times the rows of B. The impedance the result refers to is that of the lines.
 *
 * A line with a bad contact must not spoil the others, which equal shares would let it do. So every line gets a weight from how
 * far it is, once corrected, from a line of its length, and the lines are solved again with these weights until they stay as they
 * are (iteratively reweighted least squares: P. W. Holland, R. E. Welsch, Commun. Stat. Theory Methods 6(9), 1977, 813-827,
 * 10.1080/03610927708827533; with robust weights in place of plain means for multiline TRL: F. J. López-González and others, IEEE
 * MELECON, 2006, 187-190, 10.1109/MELCON.2006.1653068). See `shares` for the weights. */
export function prepareMultilineTrl(input:MultilineTrlInput){
 const {lines,measuredPort1Reflect:m,measuredPort2Reflect:n}=input;
 if(!['resolved','explicit-zero-assumption'].includes(input.isolation)||!['thru-midpoint','thru-ends'].includes(input.outputPlane)||!Number.isFinite(input.reflectOffsetM)||!Number.isFinite(input.expectedReflectPhaseRad))throw Error('Explicit reflect plane and isolation required');
 if(lines.length<3||lines.length>16||lines.some(l=>!Number.isFinite(l.lengthM))||lines.every(l=>l.lengthM===lines[0].lengthM)||input.measurementState!=='common-error-boxes-switch-terms-resolved')throw Error('Require 3–16 lines, of two lengths at least');
 if(input.weights&&(input.weights.length!==lines.length||!input.weights.every(w=>w>0&&w<Infinity)))throw Error('One weight above zero for each line required');
 const expected=input.expectedPerM;assertComplex(m);assertComplex(n);assertComplex(expected);
 const t=lines.map(l=>transfer(l.measured)),inverse=t.map(x=>div(one,det(x))),length=lines.map(l=>l.lengthM-lines[0].lengthM);
 const pairs=t.map(a=>t.map(b=>form(a,b)));
 /** The calibration with these weights of the lines. `near`: the two vectors of an earlier round, to start from. */
 const solve=(weight:readonly number[],near?:readonly [readonly Complex[],readonly Complex[]])=>{
  const root=weight.map(Math.sqrt);
  // Dominant space of the symmetric matrix K_ij = form(T_i,T_j)/det(T_i), which without noise is
  // e^{γ(l_i-l_j)}+e^{-γ(l_i-l_j)}. The power method starts from the two columns of K that differ most.
  // What is less sure by a factor comes in smaller by it, so each T_i is taken times the root of its weight.
  const K=(v:readonly Complex[])=>pairs.map((row,i)=>scale(mul(inverse[i],row.reduce((s,x,j)=>add(s,scale(mul(x,v[j]),root[j])),zero)),root[i]));
  const adjoint=(v:readonly Complex[])=>t.map((_,j)=>scale(v.reduce((s,x,i)=>add(s,scale(mul(conjugate(mul(inverse[i],pairs[i][j])),x),root[i])),zero),root[j]));
  const begin=()=>{const columns=t.map((_,j)=>K(t.map((_,i)=>i===j?one:zero))),first=columns.reduce((a,b)=>norm(b)>norm(a)?b:a),rest=(x:readonly Complex[])=>{const k=scale(dot(first,x),1/norm(first)**2);return norm(x.map((q,i)=>sub(q,mul(k,first[i]))))};
   return basis(first,columns.reduce((a,b)=>rest(b)>rest(a)?b:a))};
  let [u,v]=near??begin();
  for(let step=0,last=Infinity;;step++){
   const next=basis(K(adjoint(u)),K(adjoint(v))),left=(x:readonly Complex[])=>{const a=dot(u,x),b=dot(v,x);return norm(x.map((q,i)=>sub(q,add(mul(a,u[i]),mul(b,v[i])))));};
   const change=Math.max(left(next[0]),left(next[1]));[u,v]=next;
   // Each step brings it closer by the same factor, until only rounding is left: it is done when a step gains nothing.
   if(change<STILL||step>2&&change>=last&&change<CLOSE)break;if(step>=STEPS)throw Error('Multiline line weights did not settle');last=change;
  }
  const sum=(w:readonly Complex[],k?:readonly Complex[])=>t.reduce<Two>((s,x,i)=>mix(s,one,x,scale(k?mul(conjugate(w[i]),k[i]):conjugate(w[i]),root[i])),[[zero,zero],[zero,zero]]);
  // Columns and rows with the same number come from the weighted lines, mixed ones from what is orthogonal to them.
  const [r1,r2]=singular(sum(u),sum(v)),[o1,o2]=orthogonal(sum(u,inverse),sum(v,inverse));
  // The first pair falls with length and the second grows, which the estimated propagation tells apart.
  const grows=(x:Two,sign:number)=>magnitude(t.reduce((s,q,i)=>add(s,scale(mul(conjugate(exp(scale(expected,sign*length[i]))),form(q,x)),weight[i])),zero));
  const same=grows(r2,-1)*grows(r1,1)>=grows(r1,-1)*grows(r2,1)?[r1,r2]:[r2,r1];
  const column=div(same[0][1][0],same[0][0][0]),off=(x:Two)=>(magnitude(sub(mul(column,x[0][0]),x[1][0]))+magnitude(sub(mul(column,x[0][1]),x[1][1])))/norm(x.flat());
  const cross=singular(o1,o2),mixed=off(cross[0])<=off(cross[1])?cross:[cross[1],cross[0]];
  const mean=(a:Complex,b:Complex)=>scale(add(a,b),.5),part=(x:Two,i:0|1,j:0|1,k:0|1,l:0|1)=>div(x[i][j],x[k][l]);
  const a21=mean(part(same[0],1,0,0,0),part(mixed[0],1,1,0,1)),b12=mean(part(same[0],0,1,0,0),part(mixed[1],1,1,1,0));
  const a12=mean(part(same[1],0,1,1,1),part(mixed[1],0,0,1,0)),b21=mean(part(same[1],1,0,1,1),part(mixed[0],0,0,0,1));
  const left=sub(one,mul(a12,a21)),right=sub(one,mul(b12,b21));
  if(magnitude(left)<NO_SPACE||magnitude(right)<NO_SPACE)throw Error('Multiline common eigenbasis unresolved');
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
  const shared=plain.reduce((s,x,i)=>add(s,scale(mul(x[1][0],conjugate(x[0][1])),weight[i])),zero),half=plain.reduce((s,x,i)=>s+weight[i]*(magnitude(x[1][0])**2-magnitude(x[0][1])**2),0)/2,main=half+Math.hypot(half,magnitude(shared));
  const direct=plain.map(x=>add(scale(x[1][0],main),mul(shared,x[0][1])));
  const gamma=propagation(direct,length,expected,weight);
  const turned=direct.map((x,i)=>{const r=div(x,direct[0]),a=-Math.atan2(r.im,r.re);return a+2*Math.PI*Math.round((gamma.im*length[i]-a)/(2*Math.PI))});
  // The transmission of both directions is set by all lines together, e^-γl each, in the sense of least squares (D. F. Williams,
  // J. C. M. Wang, U. Arz, IEEE Trans. MTT 51(12), 2003, 10.1109/TMTT.2003.819211, eq. 2, over these two factors alone). Taking it
  // from the first line alone would put the whole error of its two connections into every result.
  const ideal=length.map(l=>exp(scale(gamma,-l))),power=ideal.reduce((n,e,a)=>n+weight[a]*magnitude(e)**2,0),over=(i:0|1,j:0|1)=>scale(plain.reduce((n,x,a)=>add(n,scale(mul(conjugate(ideal[a]),x[i][j]),weight[a])),zero),1/power);
  const k=div(one,over(1,0)),product=div(over(0,1),k);
  const seen1=div(sub(m,a12),sub(one,mul(a21,m))),seen2=div(add(b21,n),add(one,mul(b12,n)));
  if(magnitude(seen1)<NO_REFLECT||magnitude(seen2)<NO_REFLECT)throw Error('Multiline reflect unresolved');
  const p0=sqrt(mul(div(seen1,seen2),product)),g0=div(seen1,p0);
  const phase=input.expectedReflectPhaseRad-2*gamma.im*(input.reflectOffsetM-lines[0].lengthM/2),alignment=Math.cos(Math.atan2(g0.im,g0.re)-phase);
  if(!Number.isFinite(phase)||Math.abs(alignment)<NO_REFLECT)throw Error('Multiline reflect sign unresolved');
  const p=alignment>0?p0:scale(p0,-1),q=div(product,p),solvedReflect=div(seen1,p),correct=(s:ComplexMatrix)=>corrected(s,p,q,k);
  /** How far every corrected line is from one of its length, for the reflections and the transmissions. */
  const misses=plain.map((x,i)=>[div(x[0][0],p),div(x[1][1],q),sub(mul(x[1][0],k),ideal[i]),sub(div(x[0][1],mul(product,k)),ideal[i])].map(magnitude));
  return {gamma,turned,solvedReflect,correct,misses,vectors:[u,v] as const};
 };
 const size=(q:ReturnType<typeof solve>)=>q.misses.map(d=>Math.hypot(...d));
 /** Solved over and over with the weights that the last answer gives, until they stay as they are. Line `out` stays left out. */
 const settle=(weight:readonly number[],found:ReturnType<typeof solve>,out=-1)=>{
  if(lines.length-(out<0?0:1)>=ENOUGH)for(let round=0;round<ROUNDS;round++){
   const next=shares(size(found),out);if(Math.max(...next.map((w,i)=>Math.abs(w-weight[i])))<SETTLED)break;
   const near=found.vectors.map(q=>q.map((x,i)=>scale(x,Math.sqrt(next[i]/weight[i])))) as [Complex[],Complex[]];
   // Where the lines that still count cannot be told apart, the last answer stands.
   try{found=solve(next,near);weight=next}catch{break}
  }
  return {found,weight};
 };
 const left=(q:ReturnType<typeof solve>,weight:readonly number[])=>Math.max(...q.misses.map((d,i)=>weight[i]*Math.max(...d)));
 const same=lines.map(()=>1);let weight=input.weights??same,found:ReturnType<typeof solve>|undefined,trouble:unknown,together:number|undefined;
 try{found=solve(weight);if(!input.weights)({found,weight}=settle(weight,found))}catch(e){trouble=e}
 // A contact that is very bad draws the answer to itself, above all at the shortest and at the longest line, and the good lines
 // look bad, or there is no answer at all. So where much is left, each line in turn is left out (R. D. Cook, Technometrics 19(1),
 // 1977, 15-18, 10.1080/00401706.1977.10489493). If no longer much is left without one of them, and less than half of what is left
 // with it, that one stays out.
 const all=found?left(found,weight):Infinity;
 if(!input.weights&&lines.length>=ENOUGH&&all>MUCH){
  let least=Math.min(MUCH,all/2),best:{out:number;weight:readonly number[];found:ReturnType<typeof solve>}|undefined;
  for(const out of lines.keys())try{const w=same.map((x,i)=>i===out?LEFT_OUT:x),q=solve(w),much=left(q,w);if(much<least){least=much;best={out,weight:w,found:q}}}catch{/* Without this line the others are not told apart. */}
  if(best){
   ({found,weight}=settle(best.weight,best.found,best.out));
   // A line that stays out does not count against the result, as the others agree without it. But three that agree prove little: of
   // four lines it still says how badly all four went together.
   if(lines.length===ENOUGH)together=Number.isFinite(all)?all:Math.max(...found.misses.flat());
  }
 }
 if(!found)throw trouble;
 const {gamma,turned,solvedReflect,correct,misses}=found;
 const perLine=lines.map((l,index)=>({index,lengthM:l.lengthM,maxComplexSResidual:Math.max(...misses[index]),/** Squares of the same, as far as the line counts: of both reflections, and of both transmissions. */reflected:weight[index]*(misses[index][0]**2+misses[index][1]**2),passed:weight[index]*(misses[index][2]**2+misses[index][3]**2),weight:weight[index]}));
 const factor=input.outputPlane==='thru-ends'?exp(scale(gamma,-lines[0].lengthM)):one;
 return {diagnostics:{gammaPerM:gamma,/** Largest difference between a corrected line and a line of its length, for the lines as far as they count. */residual:together??left(found,weight),/** Phase of every line over the first, which needs no length beyond the whole turns. */turned,perLine,solvedReflect,isolation:input.isolation,outputPlane:input.outputPlane},apply:(dut:ComplexMatrix)=>correct(dut).map(r=>r.map(x=>mul(x,factor)))};
}
/** Weight of every line, from the size of what is left of it: one up to a limit, and beyond it the limit over the size (P. J. Huber,
 * Ann. Math. Statist. 35(1), 1964, 73-101, 10.1214/aoms/1177703732). Four complex differences are eight numbers, and for v numbers
 * of the same spread the limit is √v + 2/√2 times that spread (N. A. Campbell, Appl. Statist. 29(3), 1980, 231-237, 10.2307/2346896,
 * with b1 = 2 and b2 infinite). The spread comes from the median size, which one bad line among four or more cannot move far: half
 * of all sizes of eight normal numbers are below 2.710 times their spread, the root of the median of χ² with 8 degrees of freedom. */
const LIMIT=(Math.sqrt(8)+2/Math.SQRT2)/2.710;
/** Our own choices, with what they are worth in docs/DERIVATIONS.md: lines that it takes to see which one is off, for with three
 * nothing was gained; most rounds; the change of a weight that ends them; the size that is only rounding; how much may be left of
 * a line before the lines are left out in turn, and how little one counts that stays out. That it has to take half away is ours too. */
const ENOUGH=4,ROUNDS=30,SETTLED=1e-3,ROUNDING=1e-9,MUCH=.2,LEFT_OUT=1e-6;
const median=(v:readonly number[])=>{const s=[...v].sort((a,b)=>a-b),n=s.length;return (s[(n-1)>>1]+s[n>>1])/2};
function shares(size:readonly number[],out:number):number[]{const limit=LIMIT*Math.max(median(size.filter((_,i)=>i!==out)),ROUNDING);return size.map((x,i)=>i===out?LEFT_OUT:x>limit?limit/x:1)}
/** Lines that hardly counted, from their weights at every frequency (none where there is no result), and from which frequency to
 * which: the part where the weight was below a third most often, which is the one where the points below a third outnumber the
 * others by the most (the maximum sum segment, J. Bentley, Commun. ACM 27(9), 1984, 865-873, 10.1145/358234.381162). Both limits
 * are our own, from public sets of lines, with and without a spoiled one: docs/DERIVATIONS.md. */
export function lightLines(weights:readonly (readonly number[]|undefined)[]):{readonly line:number;readonly from:number;readonly to:number}[]{
 return Array.from({length:Math.max(0,...weights.map(w=>w?.length??0))},(_,line)=>{
  let best={line,from:0,to:0,lead:0},lead=0,from=0;
  weights.forEach((w,to)=>{if(lead<=0){lead=0;from=to}lead+=w?w[line]<LIGHT_WEIGHT?1:-1:0;if(lead>best.lead)best={line,from,to,lead}});
  return best;
 }).filter(b=>b.lead>0&&b.lead>=LIGHT_SHARE*weights.length).map(({line,from,to})=>({line,from,to}));
}
const LIGHT_WEIGHT=1/3,LIGHT_SHARE=.1;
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
function propagation(transmission:readonly Complex[],length:readonly number[],estimate:Complex,weight:readonly number[]):Complex{
 const far=length.map(l=>Math.max(...length.map(x=>Math.abs(x-l)))),at=far.indexOf(Math.min(...far)),x=length.map(l=>l-length[at]);
 const y=transmission.map((s,i)=>{const r=div(s,transmission[at]),im=Math.atan2(r.im,r.re),turns=Math.round((im+estimate.im*x[i])/(2*Math.PI));return {re:Math.log(magnitude(r)),im:im-2*Math.PI*turns};});
 const n=weight.reduce((s,w)=>s+w,0),mx=x.reduce((s,q,i)=>s+weight[i]*q,0)/n,sxx=x.reduce((s,q,i)=>s+weight[i]*(q-mx)**2,0),slope=y.reduce((s,q,i)=>add(s,scale(q,weight[i]*(x[i]-mx))),zero),g=scale(slope,-1/sxx);
 assertComplex(g);return {re:g.re,im:Math.abs(g.im)};
}
