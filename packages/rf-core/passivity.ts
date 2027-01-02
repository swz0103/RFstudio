import {magnitude,mul,sub} from './complex';
import type {ComplexMatrix} from './matrix';
/** Largest ratio of the power that comes out of both ports together to the power that goes in, for any pair of incident waves: the
 * larger eigenvalue of the conjugate transpose of S times S, whose trace is the sum of |S|² and whose determinant is |det S|². */
export function largestPower(s:ComplexMatrix):number{
 const n=s.length;if(!n||s.some(r=>r.length!==n))throw Error('S 參數要是方陣');if(n!==2)return largestOf(s);
 const [[a,b],[c,d]]=s,total=[a,b,c,d].reduce((n,v)=>n+magnitude(v)**2,0);return largerRoot(total,magnitude(sub(mul(a,d),mul(b,c))));
}
/** More or fewer ports: the largest eigenvalue of Sᴴ S, written as a real symmetric matrix of twice the size, by Jacobi's rotations
 * (G. E. Forsythe and P. Henrici, Trans. Amer. Math. Soc. 94(1), 1960, 10.1090/S0002-9947-1960-0109825-2: in cyclic order they converge).
 * They go on until what is left beside the diagonal is rounding. */
function largestOf(s:ComplexMatrix):number{
 const n=s.length,a=Array.from({length:2*n},()=>new Float64Array(2*n));
 for(let i=0;i<n;i++)for(let j=0;j<n;j++){let re=0,im=0;for(const r of s){re+=r[i].re*r[j].re+r[i].im*r[j].im;im+=r[i].re*r[j].im-r[i].im*r[j].re}a[i][j]=a[n+i][n+j]=re;a[i][n+j]=-im;a[n+i][j]=im}
 const total=a.reduce((t,r)=>t+r.reduce((q,v)=>q+v*v,0),0);
 for(let sweep=0;sweep<30;sweep++){
  let off=0;for(let p=0;p<2*n;p++)for(let q=p+1;q<2*n;q++){
   const w=a[p][q];off+=w*w;if(w===0)continue;const h=(a[q][q]-a[p][p])/(2*w),t=(h<0?-1:1)/(Math.abs(h)+Math.sqrt(h*h+1)),c=1/Math.sqrt(t*t+1),d=t*c;
   for(let k=0;k<2*n;k++){const x=a[k][p],y=a[k][q];a[k][p]=c*x-d*y;a[k][q]=d*x+c*y}
   for(let k=0;k<2*n;k++){const x=a[p][k],y=a[q][k];a[p][k]=c*x-d*y;a[q][k]=d*x+c*y}
  }
  if(off<=1e-30*total)break;
 }
 return Math.max(...a.map((r,i)=>r[i]));
}
/** The same from the sum of |S|² and from |det S|. */
export const largerRoot=(total:number,det:number):number=>(total+Math.sqrt(Math.max(0,total*total-4*det*det)))/2;
/** How much one frequency counts against a network that must not give out more than it takes in, IEEE 370-2020, as programmed in
 * `IEEEP370_FD_QM.check_passivity` of scikit-rf 2.0.0: nothing up to a largest singular value of 1.00001, one full point at 0.1 more. */
export const passivityLoss=(power:number):number=>Math.max(0,(Math.sqrt(power)-1.00001)/.1);
/** Share of the frequencies that is left, in percent: above 99.9 good, above 99 acceptable, above 80 inconclusive, else poor. */
export const passivityPercent=(losses:ArrayLike<number>):number=>{let sum=0;for(let i=0;i<losses.length;i++)sum+=losses[i];return Math.max(0,losses.length-sum)/losses.length*100};
