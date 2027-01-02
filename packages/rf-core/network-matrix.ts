import {type NetworkView,index} from '../model/network';
import {type Complex,assertComplex,scale,add,sub,mul,div,magnitude} from './complex';
import {identity,solveComplexMatrix,type ComplexMatrix,type SolvePolicy,type SolveResult} from './matrix';
import {cascadeScattering} from './two-port';

/** Immutable, exact sampled matrix with explicit common-real-reference contract. */
export function sampleScattering(n:NetworkView,k:number):{value:Complex[][];frequencyHz:number;z0:number}{
 const p=n.ports,frequencyHz=n.freqHz.at(k)!;
 if(!Number.isSafeInteger(p)||p<1||p>16||!Number.isSafeInteger(k)||k<0||k>=n.freqHz.length||!Number.isFinite(frequencyHz))throw Error('RF 矩陣取樣索引錯誤');
 const z=n.z0[0]?.re;
 if(n.waveDef!=='power'||!Number.isFinite(z)||z<=0||n.z0.length!==p||n.z0.some(v=>v.re!==z||v.im!==0))throw Error('僅支援共同正實數參考阻抗與 power wave');
 const value=Array.from({length:p},(_,i)=>Array.from({length:p},(_,j)=>{
  const offset=index(n,k,i,j),re=n.data.at(offset)!,im=n.data.at(offset+1)!;
  if(!n.mask.at(offset/2)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('RF 矩陣含無效資料');
  return {re,im};
 }));
 return {value,frequencyHz,z0:z};
}

/** S-to-Z/Y via solves. No interpolation, renormalization or epsilon repair. */
export function sampleNetworkMatrix(n:NetworkView,k:number,kind:'z'|'y',policy:SolvePolicy={}):SolveResult{
 if(kind!=='z'&&kind!=='y')throw Error('RF 矩陣轉換類型錯誤');
 const {value:s,z0:z}=sampleScattering(n,k);
 const minus=s.map((row,i)=>row.map((v,j)=>({re:(i===j?1:0)-v.re,im:-v.im})));
 const plus=s.map((row,i)=>row.map((v,j)=>({re:(i===j?1:0)+v.re,im:v.im})));
 // (I-S) and (I+S) commute algebraically. Solve instead of explicit inverse.
 const result=kind==='z'?solveComplexMatrix(minus,plus,policy):solveComplexMatrix(plus,minus,policy);
 const value=result.value.map(row=>row.map(v=>{const out=kind==='z'?scale(v,z):{re:v.re/z,im:v.im/z};if((v.re!==0&&out.re===0)||(v.im!==0&&out.im===0))throw Error('RF 參考阻抗轉換會遺失非零分量');return out;}));
 if(value.some(row=>row.some(v=>!Number.isFinite(v.re)||!Number.isFinite(v.im))))throw Error('RF 矩陣超出可表示範圍');
 return {...result,value};
}

/** Z/Y matrix -> S, under the same common positive real Z0 power-wave contract.
 * Normalize the impedance/admittance first, then solve (I+M)S= M-I for Z,
 * or (I+M)S=I-M for Y. A zero denominator is an error, not an epsilon clamp. */
export function matrixToScattering(matrix:ComplexMatrix,kind:'z'|'y',z0:number,policy:SolvePolicy={}):SolveResult{
 const p=matrix.length;
 if(!Number.isSafeInteger(p)||p<1||p>16||matrix.some(row=>row.length!==p))throw Error('RF 矩陣尺寸錯誤');
 if(!Number.isFinite(z0)||z0<=0||!['z','y'].includes(kind))throw Error('參考阻抗或轉換類型錯誤');
 const a:Complex[][]=[],b:Complex[][]=[];
 for(let i=0;i<p;i++){
  const ar:Complex[]=[],br:Complex[]=[];
  for(let j=0;j<p;j++){
   const v=matrix[i][j];assertComplex(v);
   const m=kind==='z'?{re:v.re/z0,im:v.im/z0}:scale(v,z0);
   assertComplex(m);
   if((v.re!==0&&m.re===0)||(v.im!==0&&m.im===0))throw Error('RF 參考阻抗正規化會遺失非零分量');
   const d={re:i===j?1:0,im:0};
   ar.push(add(d,m));br.push(kind==='z'?sub(m,d):sub(d,m));
  }
  a.push(ar);b.push(br);
 }
 return solveComplexMatrix(a,b,policy);
}

/** Each port from its own real reference to one common reference: S' = A^-1 (S - G)(I - G S)^-1 A,
 * with G = (new-old)/(new+old) and A = 2 sqrt(new old)/(new+old) on the diagonal. */
export function renormalizeRealReferences(s:ComplexMatrix,oldOhms:readonly number[],newOhms:number,policy:SolvePolicy={}):SolveResult{
 const n=s.length;if(oldOhms.length!==n||[newOhms,...oldOhms].some(r=>!Number.isFinite(r)||r<=0))throw Error('參考阻抗須為正實數');
 const g=oldOhms.map(r=>(newOhms-r)/(newOhms+r)),a=oldOhms.map(r=>2*Math.sqrt(newOhms*r)/(newOhms+r)),d=(i:number,j:number)=>({re:i===j?1:0,im:0});
 // X (I - G S) = S - G, solved through its transpose.
 const left=s.map((_,i)=>s.map((_,j)=>sub(d(j,i),scale(s[j][i],g[j])))),right=s.map((_,i)=>s.map((_,j)=>sub(s[j][i],scale(d(j,i),g[i]))));
 const x=solveComplexMatrix(left,right,policy);
 return {...x,value:s.map((_,i)=>s.map((_,j)=>scale(x.value[j][i],a[j]/a[i])))};
}

/** Common positive real power-wave references only.
 * Marks & Williams (1992), DOI 10.6028/jres.097.024, sec. 3 reference
 * transformation; independently derived from V=sqrt(R)(a+b), I=(a-b)/sqrt(R).
 * r=(Rnew-Rold)/(Rnew+Rold), Snew=(S-rI)(I-rS)^-1.
 * Avoid S->Z singularity at eigenvalue +1, solve without explicit inverse.
 * Does not establish or estimate the physical reference impedance. */
export function renormalizeRealScattering(s:ComplexMatrix,oldOhms:number,newOhms:number,policy:SolvePolicy={}):SolveResult{
 const p=s.length;
 if(!Number.isInteger(p)||p<1||p>16||s.some(row=>row.length!==p)||![oldOhms,newOhms].every(x=>Number.isFinite(x)&&x>0))throw Error('Renormalization requires 1–16 ports and common positive real references');
 const unit=Math.max(oldOhms,newOhms),a=oldOhms/unit,b=newOhms/unit,r=(b-a)/(a+b);
 if(!Number.isFinite(r)||Math.abs(r)>=1||oldOhms!==newOhms&&r===0)throw Error('Reference impedance ratio not representable');
 const lhs:Complex[][]=[],rhs:Complex[][]=[];
 for(let i=0;i<p;i++){const l:Complex[]=[],h:Complex[]=[];for(let j=0;j<p;j++){
  const v=s[i][j];assertComplex(v);const d={re:i===j?1:0,im:0};
  l.push(sub(d,scale(v,r)));h.push(sub(v,scale(d,r)));
 }lhs.push(l);rhs.push(h);}
 // Scalar r makes both polynomial matrices commute.
 return solveComplexMatrix(lhs,rhs,policy);
}

/** Four-port single-ended wave cascade: ports 1,2 on left and 3,4 on
 * right, paired in order. All ports use the same positive real power-wave
 * reference. No implicit port reorder, mixed-mode conversion or interpolation.
 */
function checkFour(a:ComplexMatrix){
 if(a.length!==4||a.some(r=>r.length!==4))throw Error('Expected 4x4 scattering matrix');
 for(const r of a)for(const z of r)assertComplex(z);
}
function block4(a:ComplexMatrix,i:number,j:number):Complex[][]{
 return a.slice(i,i+2).map(r=>r.slice(j,j+2));
}
function join4(a:ComplexMatrix,b:ComplexMatrix,c:ComplexMatrix,d:ComplexMatrix):Complex[][]{
 return [...a.map((r,i)=>[...r,...b[i]]),...c.map((r,i)=>[...r,...d[i]])];
}
function mm(a:ComplexMatrix,b:ComplexMatrix):Complex[][]{
 return a.map(r=>Array.from({length:b[0].length},(_,j)=>r.reduce((v,z,k)=>add(v,mul(z,b[k][j])),{re:0,im:0})));
}
function minusMatrix(a:ComplexMatrix,b:ComplexMatrix):Complex[][]{return a.map((r,i)=>r.map((v,j)=>sub(v,b[i][j])));}
function negMatrix(a:ComplexMatrix):Complex[][]{return a.map(r=>r.map(v=>scale(v,-1)));}
function transMatrix(a:ComplexMatrix):Complex[][]{return a[0].map((_,j)=>a.map(r=>r[j]));}
function maxMatrix(a:ComplexMatrix){return Math.max(...a.flatMap(r=>r.map(magnitude)));}
/** Of a change of basis by an orthonormal matrix, there and back: it leaves rounding only, about 1e-15, whatever the file holds. */
function checkFourResidual(a:ComplexMatrix,b:ComplexMatrix){
 const e=maxMatrix(minusMatrix(a,b))/Math.max(1,maxMatrix(a));
 if(!Number.isFinite(e)||e>1e-9)throw Error('Four-port roundtrip/re-embedding residual exceeded');
 return e;
}
/** Direct connected-wave block solve. Forward cascade does not require
 * an invertible transmission block, unlike fixture removal. */
export function cascadeFourPort(left:ComplexMatrix,right:ComplexMatrix,p:SolvePolicy={}){
 checkFour(left);checkFour(right);
 const a=block4(left,0,0),b=block4(left,0,2),c=block4(left,2,0),d=block4(left,2,2);
 const e=block4(right,0,0),f=block4(right,0,2),g=block4(right,2,0),h=block4(right,2,2);
 // Internal x=bR(left), y=bL(right); x=c*aL+d*y; y=e*x+f*aR.
 const q=solveComplexMatrix(minusMatrix(identity(2),mm(d,e)),c.map((r,i)=>[...r,...mm(d,f)[i]]),p);
 const x=q.value.map(r=>r.slice(0,2)),z=q.value.map(r=>r.slice(2));
 const value=join4(minusMatrix(a,negMatrix(mm(b,mm(e,x)))),mm(b,minusMatrix(f,negMatrix(mm(e,z)))),mm(g,x),minusMatrix(h,negMatrix(mm(g,z))));
 return {value,reciprocalCondition:q.reciprocalCondition,relativeResidual:q.relativeResidual};
}
export interface RemovedFixtures{readonly value:Complex[][];/** Of the transmission of each fixture (1 when both directions are alike), and of the last solution. */readonly leftRcond:number;readonly rightRcond:number;readonly innerRcond:number;readonly reembedResidual:number}
/** Takes known fixtures off a two-port or a four-port in one step. Both are oriented left to right; ports are [left, right].
 * With the fixtures split into their outer side m and the side d at the part, F = [[Fmm,Fmd],[Fdm,Fdd]], the measured matrix is
 *   M = Fmm + Fmd X (I - Fdd X)^-1 Fdm, so Y = Fmd^-1 (M - Fmm) Fdm^-1 and X = (I + Y Fdd)^-1 Y.
 * W. Bauer, P. Penfield, IEEE Trans. Microw. Theory Techn. 22(3), 1974, 10.1109/TMTT.1974.1128212; for any number of ports
 * A. Ferrero, U. Pisani, K. J. Kerwin, 40(11), 1992, 10.1109/22.168766, eqs. 9 and 10. Only the transmission of the fixtures is divided by,
 * never that of the part, which may be zero. Joining everything again is a check of the arithmetic, not of the files. */
export function removeFixtures(measured:ComplexMatrix,left:ComplexMatrix,right:ComplexMatrix,p:SolvePolicy={}):RemovedFixtures{
 const n=measured.length,h=n/2;if(n!==2&&n!==4||[measured,left,right].some(m=>m.length!==n||m.some(r=>r.length!==n)))throw Error('治具和量測要同樣是二埠或四埠');
 for(const r of [...measured,...left,...right])for(const z of r)assertComplex(z);
 const part=(a:ComplexMatrix,i:number,j:number)=>a.slice(i*h,(i+1)*h).map(r=>r.slice(j*h,(j+1)*h)),inverse=(a:ComplexMatrix)=>{try{return solveComplexMatrix(a,identity(h),p)}catch{throw Error('治具沒有穿透，扣不掉')}};
 const ins=[inverse(part(left,0,1)),inverse(part(right,1,0))],outs=[inverse(part(left,1,0)),inverse(part(right,0,1))],none=Array.from({length:h},()=>Array.from({length:h},()=>({re:0,im:0})));
 const join=(b:readonly ComplexMatrix[][])=>b.flatMap(row=>row[0].map((_,i)=>row.flatMap(m=>m[i])));
 const y=join([0,1].map(i=>[0,1].map(j=>mm(mm(ins[i].value,i===j?minusMatrix(part(measured,i,i),i?part(right,1,1):part(left,0,0)):part(measured,i,j)),outs[j].value))));
 const yd=mm(y,join([[part(left,1,1),none],[none,part(right,0,0)]])),last=solveComplexMatrix(yd.map((r,i)=>r.map((v,j)=>i===j?add(v,{re:1,im:0}):v)),y,p);
 // Joined again within 1e-9 of the largest reading, our own choice: a limit of the arithmetic (docs/DERIVATIONS.md, section 6).
 const joined=(a:ComplexMatrix,b:ComplexMatrix)=>n===4?cascadeFourPort(a,b,p).value:cascadeScattering(a,b),back=joined(joined(left,last.value),right),size=Math.max(1,maxMatrix(measured)),reembedResidual=maxMatrix(minusMatrix(measured,back))/size;
 if(!(reembedResidual<=1e-9))throw Error('扣掉治具後接回去，和量測不一樣');
 return {value:last.value,leftRcond:Math.min(ins[0].reciprocalCondition,outs[0].reciprocalCondition),rightRcond:Math.min(ins[1].reciprocalCondition,outs[1].reciprocalCondition),innerRcond:last.reciprocalCondition,reembedResidual};
}

/** Explicit new-index -> old-index permutation; same permutation on both
 * wave axes. Zero-based indices; no implicit side/polarity inference. */
export function reorderFourPort(s:ComplexMatrix,order:readonly number[]):Complex[][]{
 checkFour(s);
 if(order.length!==4||new Set(order).size!==4||order.some(i=>!Number.isInteger(i)||i<0||i>3))throw Error('Four-port permutation must contain each port once');
 return order.map(i=>order.map(j=>({...s[i][j]})));
}
/** Equal positive real single-ended power-wave reference only.
 * Pair order [left+,left-,right+,right-]; modal order [dL,dR,cL,cR].
 * Bockelman & Eisenstadt, IEEE T-MTT 1995, DOI 10.1109/22.392911.
 * U is real orthonormal, Smm=U Sse U^T; Zdiff=2Z0, Zcommon=Z0/2.
 * Modal matrices cannot be treated as ordinary common-reference S4P. */
export function mixedModeFourPort(s:ComplexMatrix,z0:number,order:readonly number[]=[0,1,2,3]){
 if(!Number.isFinite(z0)||z0<=0||!Number.isFinite(2*z0)||z0/2===0)throw Error('Invalid common real single-ended reference');
 const a=reorderFourPort(s,order),k=Math.SQRT1_2;
 const u=[[k,-k,0,0],[0,0,k,-k],[k,k,0,0],[0,0,k,k]].map(r=>r.map(re=>({re,im:0})));
 const value=mm(mm(u,a),transMatrix(u));
 checkFourResidual(a,mm(mm(transMatrix(u),value),u));
 return {value,modalOhms:[2*z0,2*z0,z0/2,z0/2],order:[...order],modes:['dL','dR','cL','cR'] as const};
}

/** From the impedance of the lines that a calibration rests on, which is complex where they have losses, to a real reference;
 * the same at every port. Marks & Williams (1992), DOI 10.6028/jres.097.024, sec. 3: with Z=Zc(I+S)(I-S)^-1 and
 * r=(Rnew-Zc)/(Rnew+Zc), Snew=(S-rI)(I-rS)^-1. Both factors are polynomials in S, so they commute. */
export function renormalizeFromLine(s:ComplexMatrix,line:Complex,newOhms:number,policy:SolvePolicy={}):SolveResult{
 assertComplex(line);if(!(newOhms>0)||!Number.isFinite(newOhms)||!(line.re>0)||!s.length||s.some(r=>r.length!==s.length))throw Error('參考阻抗的實部要大於 0');
 const to:Complex={re:newOhms,im:0},r=div(sub(to,line),add(to,line)),mix=(d:Complex,m:Complex)=>s.map((row,i)=>row.map((v,j)=>i===j?add(d,mul(m,v)):mul(m,v))),one:Complex={re:1,im:0};
 return solveComplexMatrix(mix(one,scale(r,-1)),mix(scale(r,-1),one),policy);
}

/** From one real reference to a complex one, the same at every port, in power waves: Kurokawa (1965),
 * DOI 10.1109/TMTT.1965.1125964, a=(V+ZI)/(2 sqrt Re Z), b=(V-Z*I)/(2 sqrt Re Z). With R the old reference,
 * Snew=[(R-Z*)I+(R+Z*)S][(R+Z)I+(R-Z)S]^-1; both factors are polynomials in S, so they commute. */
export function renormalizeToComplex(s:ComplexMatrix,oldOhms:number,to:Complex,policy:SolvePolicy={}):SolveResult{
 assertComplex(to);if(!(oldOhms>0)||!(to.re>0)||s.some(r=>r.length!==s.length))throw Error('參考阻抗的實部要大於 0');
 const u=Math.max(oldOhms,magnitude(to)),r=oldOhms/u,x=to.re/u,y=to.im/u,mix=(d:Complex,m:Complex)=>s.map((row,i)=>row.map((v,j)=>i===j?add(d,mul(m,v)):mul(m,v)));
 return solveComplexMatrix(mix({re:r+x,im:y},{re:r-x,im:-y}),mix({re:r-x,im:y},{re:r+x,im:-y}),policy);
}
