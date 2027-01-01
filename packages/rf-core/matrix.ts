import {type Complex,assertComplex,add,sub,mul,div,magnitude} from './complex';

export type ComplexMatrix=readonly (readonly Complex[])[];
/** maxLoss is the largest cond(A) = ‖ |A⁻¹| |A| ‖∞ that is accepted. */
export interface SolvePolicy {readonly maxLoss?:number;readonly maxRelativeResidual?:number}
export interface SolveResult {readonly value:Complex[][];readonly reciprocalCondition:number;readonly relativeResidual:number}
export class MatrixSolveError extends Error{
 constructor(readonly reason:'singular'|'ill-conditioned'|'residual'|'range',message:string,readonly reciprocalCondition?:number,readonly relativeResidual?:number){super(message);this.name='MatrixSolveError';}
}
const zero=():Complex=>({re:0,im:0});
function shape(a:ComplexMatrix,rows:number,cols:number){if(a.length!==rows||a.some(r=>r.length!==cols))throw Error('複數矩陣尺寸錯誤');for(const r of a)for(const z of r)assertComplex(z);}
function norm(a:ComplexMatrix){let best=0;for(const row of a){let sum=0;for(const z of row)sum+=magnitude(z);best=Math.max(best,sum);}return best;}
function componentMax(a:ComplexMatrix){let s=0;for(const row of a)for(const z of row)s=Math.max(s,Math.abs(z.re),Math.abs(z.im));return s;}
function normalized(a:ComplexMatrix,s:number):Complex[][]{return a.map(row=>row.map(z=>{const v={re:z.re/s,im:z.im/s};assertComplex(v);if((z.re!==0&&v.re===0)||(z.im!==0&&v.im===0))throw new MatrixSolveError('range','矩陣正規化會遺失非零分量');return v;}));}
export function identity(n:number):Complex[][]{
 if(!Number.isSafeInteger(n)||n<1||n>16)throw Error('矩陣階數須為 1–16');
 return Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>({re:i===j?1:0,im:0})));
}
/** Solve A X=B for bounded RF matrices (1–16 ports, 1–16 RHS).
 * LU partial pivoting and relative backward residual (Rigal and Gaches 1967, 10.1145/321406.321416). Whether the answer can be trusted
 * is judged by cond(A) = ‖ |A⁻¹| |A| ‖∞ (R. D. Skeel, J. ACM 26(3), 1979, 10.1145/322139.322148; N. J. Higham, 1994,
 * 10.1090/psapm/048/1314843, eq. 2.11): the answer is off by about cond(A) times the rounding of one number, 2⁻⁵³, and writing an
 * equation in another unit changes nothing. Six digits, which is what files carry, need cond(A) ≤ 1e-6 · 2⁵³. No diagonal loading, epsilon pivot
 * substitution or silent pseudoinverse. Inputs are never modified. */
export function solveComplexMatrix(a:ComplexMatrix,b:ComplexMatrix,policy:SolvePolicy={}):SolveResult{
 const n=a.length,m=b[0]?.length??0;
 if(!Number.isSafeInteger(n)||n<1||n>16||!Number.isSafeInteger(m)||m<1||m>16)throw Error('矩陣階數須為 1–16');
 shape(a,n,n);shape(b,n,m);
 return prepareValidated(a,policy).applyValidated(b,m);
}
/** Caller-scoped LU and condition estimate; every RHS retains its own residual gate. */
export function prepareComplexMatrix(a:ComplexMatrix,policy:SolvePolicy={}){
 const n=a.length;if(!Number.isSafeInteger(n)||n<1||n>16)throw Error('矩陣階數須為 1–16');shape(a,n,n);
 const q=prepareValidated(a,policy);
 return Object.freeze({apply:(b:ComplexMatrix):SolveResult=>{const m=b[0]?.length??0;if(!Number.isSafeInteger(m)||m<1||m>16)throw Error('矩陣階數須為 1–16');shape(b,n,m);return q.applyValidated(b,m);}});
}
function prepareValidated(a:ComplexMatrix,policy:SolvePolicy){
 const n=a.length;
 const most=policy.maxLoss??1e-6*2**53,max=policy.maxRelativeResidual??1e-10;
 if(!(most>=1)||!Number.isFinite(max)||max<=0||max>=1)throw Error('矩陣求解容差錯誤');
 const factor=componentMax(a);if(factor===0)throw new MatrixSolveError('singular','零矩陣無法求解',0);
 try{
  const original=normalized(a,factor),lu=original.map(row=>row.slice()),perm=Array.from({length:n},(_,i)=>i);
  for(let k=0;k<n;k++){
   let pivot=k;for(let i=k+1;i<n;i++)if(magnitude(lu[i][k])>magnitude(lu[pivot][k]))pivot=i;
   if(magnitude(lu[pivot][k])===0)throw new MatrixSolveError('singular','矩陣奇異',0);
   if(pivot!==k){[lu[k],lu[pivot]]=[lu[pivot],lu[k]];[perm[k],perm[pivot]]=[perm[pivot],perm[k]];}
   for(let i=k+1;i<n;i++){
    lu[i][k]=div(lu[i][k],lu[k][k]);
    for(let j=k+1;j<n;j++)lu[i][j]=sub(lu[i][j],mul(lu[i][k],lu[k][j]));
   }
  }
  function solve(rhs:ComplexMatrix):Complex[][]{
   const x=perm.map(i=>rhs[i].slice());
   for(let i=0;i<n;i++)for(let j=0;j<x[i].length;j++)for(let k=0;k<i;k++)x[i][j]=sub(x[i][j],mul(lu[i][k],x[k][j]));
   for(let i=n-1;i>=0;i--)for(let j=0;j<x[i].length;j++){
    for(let k=i+1;k<n;k++)x[i][j]=sub(x[i][j],mul(lu[i][k],x[k][j]));
    x[i][j]=div(x[i][j],lu[i][i]);
   }
   return x;
  }
  const inv=solve(identity(n)),an=norm(original),inorm=norm(inv);
  const rcond=(1/an)/inorm;
  const sums=original.map(row=>row.reduce((s,z)=>s+magnitude(z),0)),loss=Math.max(...inv.map(row=>row.reduce((s,z,k)=>s+magnitude(z)*sums[k],0)));
  if(!(loss<=most))throw new MatrixSolveError('ill-conditioned',`矩陣太接近無解，會少掉 ${Number.isFinite(loss)?Math.ceil(Math.log10(loss)):'全部'} 位數`,rcond);
  return {applyValidated(b:ComplexMatrix,m:number):SolveResult{try{
  const rhs=normalized(b,factor),x=solve(rhs);
  // Same arithmetic and row order; no temporary residual matrix.
  let rn=0;for(let i=0;i<n;i++){let rowNorm=0;for(let j=0;j<m;j++){
   let sum=zero();for(let k=0;k<n;k++)sum=add(sum,mul(original[i][k],x[k][j]));rowNorm+=magnitude(sub(sum,rhs[i][j]));
  }rn=Math.max(rn,rowNorm);}
  const xn=norm(x),bn=norm(rhs);
  // A finite denominator is required; do not report a misleading zero
  // residual when intermediate norm arithmetic overflows.
  const denominator=an*xn+bn;
  if(!Number.isFinite(denominator)||!Number.isFinite(rn))throw new MatrixSolveError('range','矩陣殘差超出可表示範圍',rcond);
  const relativeResidual=denominator===0?(rn===0?0:Infinity):rn/denominator;
  if(relativeResidual>max||!Number.isFinite(relativeResidual))throw new MatrixSolveError('residual','矩陣相對殘差超出容差',rcond,relativeResidual);
  return {value:x,reciprocalCondition:rcond,relativeResidual};
  }catch(e){if(e instanceof MatrixSolveError)throw e;throw new MatrixSolveError('range','矩陣運算失敗：'+String(e));}}};
 }catch(e){if(e instanceof MatrixSolveError)throw e;throw new MatrixSolveError('range','矩陣運算失敗：'+String(e));}
}
