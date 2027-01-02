/* What a measured band would go on like above and below its ends. A response in time that is cut or gated suffers at the ends of the
 * band, because the band itself was cut there; with the band extended first, the ends lie far outside. Every point is predicted from
 * the ones before it, x[n] = −Σ a[i] x[n−i]. The a[i] come from Burg's recursion (written out by N. Andersen, Geophysics 39(1), 69-72,
 * 1974, 10.1190/1.1440413; S. M. Kay and S. L. Marple, Proc. IEEE 69(11), 1380-1419, 1981, 10.1109/PROC.1981.12184). Its reflection
 * coefficients never exceed one, so the prediction cannot grow; the plain least-squares predictor can. Extending
 * S-parameters before a 2x-thru is cut: C.-C. Chou et al., IEEE Trans. Electromagn. Compat. 66(4), 2024, 10.1109/TEMC.2024.3393435. */
export interface Complexes{readonly re:Float64Array;readonly im:Float64Array}
const empty=(n:number):Complexes=>({re:new Float64Array(n),im:new Float64Array(n)});
/** Predictor of the given order, with a[0] = 1. It ends early when nothing is left to predict, as with exact data. */
export function burg(x:Complexes,order:number):Complexes{
 const n=x.re.length,fr=x.re.slice(),fi=x.im.slice(),br=x.re.slice(),bi=x.im.slice(),a=empty(Math.min(order,n-1)+1);a.re[0]=1;let start=0,used=0;
 for(let m=0;m<a.re.length-1;m++){
  // f stays in place and b moves up by one with every order: b[i−1] is the backward error that belongs to f[i].
  let re=0,im=0,power=0;for(let i=m+1;i<n;i++){re+=br[i-1]*fr[i]+bi[i-1]*fi[i];im+=br[i-1]*fi[i]-bi[i-1]*fr[i];power+=fr[i]*fr[i]+fi[i]*fi[i]+br[i-1]*br[i-1]+bi[i-1]*bi[i-1]}
  if(!m)start=power;if(!(power>1e-24*start))break;
  const kr=-2*re/power,ki=-2*im/power;used=m+1;
  for(let i=0,j=m+1;i<=j;i++,j--){const pr=a.re[i],pi=a.im[i],qr=a.re[j],qi=a.im[j];a.re[i]=pr+kr*qr+ki*qi;a.im[i]=pi+ki*qr-kr*qi;if(i!==j){a.re[j]=qr+kr*pr+ki*pi;a.im[j]=qi+ki*pr-kr*pi}}
  for(let i=n-1;i>m;i--){const pr=fr[i],pi=fi[i],qr=br[i-1],qi=bi[i-1];fr[i]=pr+kr*qr-ki*qi;fi[i]=pi+kr*qi+ki*qr;br[i]=qr+kr*pr+ki*pi;bi[i]=qi+kr*pi-ki*pr}
 }
 return {re:a.re.slice(0,used+1),im:a.im.slice(0,used+1)};
}
/** The series with further points before and after it. Read backwards and conjugated, it has the same predictor. */
export function extended(x:Complexes,order:number,before:number,after:number):Complexes{
 const n=x.re.length,a=burg(x,order),p=a.re.length-1,out=empty(before+n+after),{re,im}=out;re.set(x.re,before);im.set(x.im,before);
 for(let i=before+n;i<re.length;i++){let r=0,v=0;for(let k=1;k<=p;k++){r-=a.re[k]*re[i-k]-a.im[k]*im[i-k];v-=a.re[k]*im[i-k]+a.im[k]*re[i-k]}re[i]=r;im[i]=v}
 for(let i=before-1;i>=0;i--){let r=0,v=0;for(let k=1;k<=p;k++){r-=a.re[k]*re[i+k]+a.im[k]*im[i+k];v-=a.re[k]*im[i+k]-a.im[k]*re[i+k]}re[i]=r;im[i]=v}
 return out;
}
/** Order of the predictor: a part of the points, but no more than a thousand, which keeps long files quick. On two measured
 * boards the error of the prediction changed by a quarter at most between a tenth and half of the points. The cap is our own choice. */
export const predictorOrder=(points:number,part:number):number=>Math.max(1,Math.min(1000,Math.floor(points/part)));
