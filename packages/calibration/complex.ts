/** Minimal immutable complex arithmetic for the calibration engine. */
export interface C {readonly re:number;readonly im:number}
export const c=(re:number,im=0):C=>({re,im});
export const ZERO=c(0),ONE=c(1);
export const add=(a:C,b:C):C=>c(a.re+b.re,a.im+b.im);
export const sub=(a:C,b:C):C=>c(a.re-b.re,a.im-b.im);
export const mul=(a:C,b:C):C=>c(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re);
export const scale=(a:C,s:number):C=>c(a.re*s,a.im*s);
export const neg=(a:C):C=>c(-a.re,-a.im);
export const abs=(a:C):number=>Math.hypot(a.re,a.im);
/** Division; returns NaN components when the divisor is exactly zero so callers can detect it. */
export const div=(a:C,b:C):C=>{const d=b.re*b.re+b.im*b.im;if(d===0)return c(NaN,NaN);return c((a.re*b.re+a.im*b.im)/d,(a.im*b.re-a.re*b.im)/d)};
export const inv=(a:C):C=>div(ONE,a);
/** e^{jθ} */
export const expj=(theta:number):C=>c(Math.cos(theta),Math.sin(theta));
export const finite=(a:C):boolean=>Number.isFinite(a.re)&&Number.isFinite(a.im);
/**
 * Solve A·x = b (n×n complex) by Gaussian elimination with partial pivoting.
 * Returns undefined when a pivot is negligible relative to the matrix scale (ill-conditioned).
 */
export function solve(A:C[][],b:C[],tol=1e-12):C[]|undefined{
 const n=b.length,M=A.map((r,i)=>[...r,b[i]]);
 const scaleRef=Math.max(...A.flat().map(abs),Number.MIN_VALUE);
 for(let k=0;k<n;k++){
  let p=k;for(let i=k+1;i<n;i++)if(abs(M[i][k])>abs(M[p][k]))p=i;
  if(!(abs(M[p][k])>tol*scaleRef))return undefined;
  [M[k],M[p]]=[M[p],M[k]];
  for(let i=k+1;i<n;i++){const f=div(M[i][k],M[k][k]);for(let j=k;j<=n;j++)M[i][j]=sub(M[i][j],mul(f,M[k][j]))}
 }
 const x:C[]=new Array(n);
 for(let i=n-1;i>=0;i--){let s=M[i][n];for(let j=i+1;j<n;j++)s=sub(s,mul(M[i][j],x[j]));x[i]=div(s,M[i][i])}
 return x.every(finite)?x:undefined;
}
