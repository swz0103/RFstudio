import {type Complex,assertComplex,add,sub,mul,div,scale,magnitude} from './complex';
import {type ComplexMatrix,solveComplexMatrix,type SolvePolicy} from './matrix';
import {sampleScattering} from './network-matrix';
import type {NetworkView} from '../model/network';

const one:Complex={re:1,im:0},two:Complex={re:2,im:0};
function check2(a:ComplexMatrix){if(a.length!==2||a.some(r=>r.length!==2))throw Error('僅支援二埠矩陣');for(const r of a)for(const z of r)assertComplex(z);}
function reference(z0:number){if(!Number.isFinite(z0)||z0<=0)throw Error('參考阻抗須為正實數');}
function guardedScale(v:Complex,s:number){const q=scale(v,s);if((v.re!==0&&q.re===0)||(v.im!==0&&q.im===0))throw Error('ABCD 比例轉換會遺失非零分量');return q;}
function guardedDivide(v:Complex,s:number){const q=div(v,{re:s,im:0});if((v.re!==0&&q.re===0)||(v.im!==0&&q.im===0))throw Error('ABCD 比例轉換會遺失非零分量');return q;}
function norm(a:ComplexMatrix){return Math.max(...a.map(r=>r.reduce((n,z)=>n+magnitude(z),0)));}
function difference(a:ComplexMatrix,b:ComplexMatrix){return Math.max(...a.flatMap((r,i)=>r.map((v,j)=>magnitude(sub(v,b[i][j])))));}
function product(a:ComplexMatrix,b:ComplexMatrix):Complex[][]{return a.map(r=>[0,1].map(j=>add(mul(r[0],b[0][j]),mul(r[1],b[1][j]))));}
function transpose(a:ComplexMatrix):Complex[][]{return [[a[0][0],a[1][0]],[a[0][1],a[1][1]]];}
export interface ChainPolicy extends SolvePolicy{
 readonly minTransmission?:number;
 readonly maxRoundtripError?:number;
 /** Relative transmission fidelity protects small S12 from determinant cancellation. */
 readonly maxRelativeTransmissionError?:number;
}
function thresholds(p:ChainPolicy){
 const t=p.minTransmission??1e-12,e=p.maxRoundtripError??1e-9,r=p.maxRelativeTransmissionError??1e-6;
 if(![t,e,r].every(v=>Number.isFinite(v)&&v>0&&v<1))throw Error('二埠轉換容差錯誤');
 return {t,e,r};
}
/** [V1, I1*Z0] = T [V2, -I2*Z0], currents entering each port.
 * Normalized chain T = [[A,B/Z0],[C*Z0,D]]; all entries dimensionless. */
function toChain(s:ComplexMatrix,p:ChainPolicy):Complex[][]{
 check2(s);const {t}=thresholds(p),[[r,f],[g,q]]=s;
 if(magnitude(g)<t)throw Error('S21 過小，ABCD 轉換不可靠');
 const d=scale(g,2),fg=mul(f,g),rp=add(one,r),rm=sub(one,r),qp=add(one,q),qm=sub(one,q);
 return [[div(add(mul(rp,qm),fg),d),div(sub(mul(rp,qp),fg),d)],
 [div(sub(mul(rm,qm),fg),d),div(add(mul(rm,qp),fg),d)]];
}
function fromChain(a:ComplexMatrix,p:ChainPolicy):Complex[][]{
 check2(a);const {t}=thresholds(p),[[A,B],[C,D]]=a;
 const upper=add(A,B),lower=add(C,D),den=add(upper,lower),size=norm(a);
 if(!Number.isFinite(size)||size===0||magnitude(den)/size<t)throw Error('ABCD 轉換分母近奇異');
 const g=div(two,den),det=sub(mul(A,D),mul(B,C));
 // Cancellation in AD-BC can erase reverse transmission even if S21 is valid.
 // Require callers needing a reversible conversion to verify a roundtrip.
 return [[div(sub(upper,lower),den),mul(det,g)],[g,div(sub(add(B,D),add(A,C)),den)]];
}
function checkRoundtrip(a:ComplexMatrix,b:ComplexMatrix,p:ChainPolicy,label:string){
 const e=difference(a,b),scale=Math.max(1,...a.flatMap(r=>r.map(magnitude)));
 if(!Number.isFinite(e)||!Number.isFinite(scale)||e/scale>thresholds(p).e)throw Error(label+' 往返殘差超出容差');
 return e/scale;
}
/** A global residual can hide loss of a tiny reverse transmission. Check each
 * nonzero transmission relative to its own scale; exact zero uses the global
 * residual policy (roundoff may produce a tiny nonzero). */
function checkScatteringRoundtrip(a:ComplexMatrix,b:ComplexMatrix,p:ChainPolicy,label:string){
 const e=checkRoundtrip(a,b,p,label),limit=thresholds(p).r;
 for(const [i,j] of [[0,1],[1,0]]){
  const base=magnitude(a[i][j]),err=magnitude(sub(a[i][j],b[i][j]));
  if(base>0&&err/base>limit)throw Error(label+' 傳輸分量相對殘差超出容差');
 }
 return e;
}
export function scatteringToAbcd(s:ComplexMatrix,z0:number,p:ChainPolicy={}):Complex[][]{
 reference(z0);const a=toChain(s,p);
 checkScatteringRoundtrip(s,fromChain(a,p),p,'S→ABCD');
 return [[a[0][0],guardedScale(a[0][1],z0)],[guardedDivide(a[1][0],z0),a[1][1]]];
}
export function abcdToScattering(a:ComplexMatrix,z0:number,p:ChainPolicy={}):Complex[][]{
 reference(z0);check2(a);
 const t=[[a[0][0],guardedDivide(a[0][1],z0)],[guardedScale(a[1][0],z0),a[1][1]]];
 const s=fromChain(t,p);checkRoundtrip(t,toChain(s,p),p,'ABCD→S');return s;
}
/** Direct connected-wave equations. Works even if one network has S21=0;
 * no ABCD division is necessary for forward cascade. */
export function cascadeScattering(left:ComplexMatrix,right:ComplexMatrix,p:ChainPolicy={}):Complex[][]{
 check2(left);check2(right);const {t}=thresholds(p);
 const [[a,b],[c,d]]=left,[[e,f],[g,h]]=right;
 const feedback=mul(d,e),den=sub(one,feedback);
 if(magnitude(den)/Math.max(1,magnitude(feedback))<t)throw Error('級聯內部反射分母近奇異');
 // Internal waves: x=c*a1+d*y, y=e*x+f*a2.
 return [[add(a,mul(b,div(mul(e,c),den))),div(mul(b,f),den)],
 [div(mul(g,c),den),add(h,mul(g,div(mul(d,f),den)))]];
}
export interface DeembedResult{
 readonly value:Complex[][];readonly leftRcond:number;readonly rightRcond:number;readonly reembedResidual:number;
}
/** Remove left and right fixtures, already oriented port1->port2.
 * Solve L*T=M and D*R=T in dimensionless chain coordinates; never invert
 * mixed-unit physical ABCD matrices. Re-embedding is a consistency check,
 * not a measurement uncertainty bound. */
export function deembedScattering(measured:ComplexMatrix,left:ComplexMatrix,right:ComplexMatrix,p:ChainPolicy={}):DeembedResult{
 const m=toChain(measured,p),l=toChain(left,p),r=toChain(right,p);
 // Refuse chain conversion that would alter the original scattering data.
 for(const [s,t] of [[measured,m],[left,l],[right,r]] as const)checkScatteringRoundtrip(s,fromChain(t,p),p,'去嵌入輸入');
 const first=solveComplexMatrix(l,m,p);
 const second=solveComplexMatrix(transpose(r),transpose(first.value),p);
 const dut=transpose(second.value),value=fromChain(dut,p);
 checkRoundtrip(dut,toChain(value,p),p,'去嵌入輸出');
 const back=cascadeScattering(cascadeScattering(left,value,p),right,p);
 const reembedResidual=checkScatteringRoundtrip(measured,back,p,'重新嵌入');
 // Additional independent chain residual check guards solve ordering errors.
 checkRoundtrip(m,product(product(l,dut),r),p,'鏈矩陣重新嵌入');
 return {value,leftRcond:first.reciprocalCondition,rightRcond:second.reciprocalCondition,reembedResidual};
}
/** Exact sample provenance; no reference impedance or frequency interpolation. */
export function sampleAbcd(n:NetworkView,k:number,p:ChainPolicy={}){
 const s=sampleScattering(n,k);return {...s,value:scatteringToAbcd(s.value,s.z0,p)};
}
export function cascadeSamples(left:NetworkView,right:NetworkView,k:number,p:ChainPolicy={}){
 const a=sampleScattering(left,k),b=sampleScattering(right,k);
 if(a.frequencyHz!==b.frequencyHz||a.z0!==b.z0)throw Error('級聯需要相同頻率及參考阻抗');
 return {frequencyHz:a.frequencyHz,z0:a.z0,value:cascadeScattering(a.value,b.value,p)};
}
export function deembedSamples(measured:NetworkView,left:NetworkView,right:NetworkView,k:number,p:ChainPolicy={}){
 const a=sampleScattering(measured,k),b=sampleScattering(left,k),c=sampleScattering(right,k);
 if(a.frequencyHz!==b.frequencyHz||a.frequencyHz!==c.frequencyHz||a.z0!==b.z0||a.z0!==c.z0)throw Error('去嵌入需要相同頻率及參考阻抗');
 return {frequencyHz:a.frequencyHz,z0:a.z0,...deembedScattering(a.value,b.value,c.value,p)};
}

/** Restricted identical-oriented-half model T2=H H (NOT IEEE 370 NZC/ZC).
 * Higham, Functions of Matrices (2008), DOI 10.1137/1.9780898717778.ch6:
 * Cayley-Hamilton gives H=(T2+q I)/sqrt(tr(T2)+2q), q^2=det(T2).
 * The determinant root is chosen near +1 for nearly reciprocal fixtures.
 * The sign is anchored by the independently supplied half transmission phase.
 * A small self-cascade residual is only algebraic consistency, not proof
 * that the two physical fixtures are identical. */
export function splitEqualFixture(s:ComplexMatrix,halfPhaseRad:number,tolerance:number){
 check2(s);if(!Number.isFinite(halfPhaseRad)||!Number.isFinite(tolerance)||tolerance<=0||tolerance>=1)throw Error('Explicit phase and symmetry tolerance required');
 const symmetry=magnitude(sub(s[0][0],s[1][1])),reciprocity=magnitude(sub(s[0][1],s[1][0]));
 if(Math.max(symmetry,reciprocity)>tolerance)throw Error('Measured 2xThru not sufficiently symmetric/reciprocal for equal-half model');
 const t=toChain(s,{});checkScatteringRoundtrip(s,fromChain(t,{}),{},'2xThru input');
 const [[a,b],[c,d]]=t,det=sub(mul(a,d),mul(b,c));
 const root=(v:Complex)=>{const r=Math.sqrt(magnitude(v)),p=Math.atan2(v.im,v.re)/2;return {re:r*Math.cos(p),im:r*Math.sin(p)};};
 if(magnitude(sub(det,one))>tolerance)throw Error('2xThru chain determinant incompatible with near reciprocity');
 const q=root(det),den=root(add(add(a,d),scale(q,2)));
 if(magnitude(den)<1e-10*Math.max(1,Math.sqrt(norm(t))))throw Error('Equal-half matrix root near singular branch');
 let h=t.map((r,i)=>r.map((v,j)=>div(i===j?add(v,q):v,den)));
 let fixture=fromChain(h,{});
 const alignment=Math.cos(Math.atan2(fixture[1][0].im,fixture[1][0].re)-halfPhaseRad);
 if(Math.abs(alignment)<.1)throw Error('Equal-half transmission sign ambiguous');
 if(alignment<0){h=h.map(r=>r.map(v=>scale(v,-1)));fixture=fromChain(h,{});}
 checkRoundtrip(h,toChain(fixture,{}),{},'Equal-half output');
 const residual=checkScatteringRoundtrip(s,cascadeScattering(fixture,fixture),{},'Equal-half self cascade');
 return {fixture,symmetry,reciprocity,residual,phaseAlignment:Math.abs(alignment)};
}
