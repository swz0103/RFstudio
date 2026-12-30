import {add,div,mul,scale,sub,type Complex} from '../rf-core/complex';
import {dft} from '../rf-core/fourier';
import type {ComplexMatrix} from '../rf-core/matrix';
import {renormalizeRealScattering} from '../rf-core/network-matrix';
/** Halves of a 2x-thru whose two sides need not be alike: IEEE 370-2020, no impedance correction (NZC).
 * Ellison, Smith, Agili (2020), DOI 10.1002/mop.32098. The thru is cut where its impulse arrives; what each port
 * reflects before that time belongs to its own side, and the rest follows from the signal flow graph.
 * The sign of the square root is followed from point to point as scikit-rf does (BSD-3-Clause, notice in
 * apps/web/assets/SCIKIT-RF-LICENSE.txt and inside the product). A fixture that differs between
 * the thru board and the board of the device is not corrected. */
export interface SplitFixture{readonly left:ComplexMatrix[];readonly right:ComplexMatrix[];/** Impedance at the cut. */readonly ohms:number;readonly delaySeconds:number;/** The thru was brought to evenly spaced frequencies to find the halves. */readonly resampled:boolean}
const MOST=10000,one:Complex={re:1,im:0};
type Line={readonly re:Float64Array;readonly im:Float64Array};
/** Cubic spline through all points with the not-a-knot condition, as `scipy.interpolate.interp1d(kind="cubic")`. */
export function spline(x:ArrayLike<number>,y:ArrayLike<number>):(at:number)=>number{
 const n=x.length;if(n<4)throw Error('頻率點太少');const h=Array.from({length:n-1},(_,i)=>x[i+1]-x[i]),d=h.map((v,i)=>(y[i+1]-y[i])/v);
 // Slopes at the inner points; the first and last equations have the end slopes eliminated.
 const lo=new Float64Array(n),mid=new Float64Array(n),up=new Float64Array(n),r=new Float64Array(n);
 for(let i=1;i<n-1;i++){lo[i]=h[i];mid[i]=2*(h[i-1]+h[i]);up[i]=h[i-1];r[i]=3*(h[i]*d[i-1]+h[i-1]*d[i])}
 const a=h[0]+h[1],b=h[n-2]+h[n-3];mid[0]=h[1];up[0]=a;r[0]=((h[0]+2*a)*h[1]*d[0]+h[0]**2*d[1])/a;mid[n-1]=h[n-3];lo[n-1]=b;r[n-1]=(h[n-2]**2*d[n-3]+(2*b+h[n-2])*h[n-3]*d[n-2])/b;
 for(let i=1;i<n;i++){const w=lo[i]/mid[i-1];mid[i]-=w*up[i-1];r[i]-=w*r[i-1]}
 const s=new Float64Array(n);s[n-1]=r[n-1]/mid[n-1];for(let i=n-2;i>=0;i--)s[i]=(r[i]-up[i]*s[i+1])/mid[i];
 return at=>{let k=0,e=n-2;while(k<e){const m=(k+e+1)>>1;if(x[m]<=at)k=m;else e=m-1}const t=at-x[k],c2=(3*d[k]-2*s[k]-s[k+1])/h[k],c3=(s[k]+s[k+1]-2*d[k])/h[k]**2;return y[k]+t*(s[k]+t*(c2+t*c3))};
}
const resample=(l:Line,from:ArrayLike<number>,to:Float64Array):Line=>{const a=spline(from,l.re),b=spline(from,l.im);return {re:to.map(a),im:to.map(b)}};
/** Value at 0 Hz of a response known from its first points, which is real. */
const atZero=(l:Line,f:ArrayLike<number>)=>{const k=Math.min(9,f.length),x=[],y=[];for(let i=k-1;i>=0;i--){x.push(-f[i]);y.push(l.re[i])}for(let i=0;i<k;i++){x.push(f[i]);y.push(l.re[i])}return spline(x,y)(0)};
/** Real response in time of evenly spaced positive frequencies, with time zero in the middle. */
function inTime(l:Line,dc:number):Float64Array{
 const n=l.re.length,N=2*n,re=new Float64Array(N),im=new Float64Array(N);re[0]=dc;for(let i=1;i<n;i++){re[i]=re[N-i]=l.re[i-1];im[i]=-l.im[i-1];im[N-i]=l.im[i-1]}re[n]=l.re[n-1];
 const t=dft(re,im).re;return Float64Array.from({length:N},(_,k)=>t[(k+n)%N]/N);
}
/** The value at 0 Hz for which nothing is reflected 3 ns before the signal arrives. The step is linear in it. */
function quietZero(l:Line,f:Float64Array):number{
 const n=f.length,top=f[n-1]/2,step=f[1]-f[0],seen:Line={re:new Float64Array(n),im:new Float64Array(n)};
 for(let i=0;i<n;i++){const x=f[i]/top,v=mul({re:l.re[i],im:l.im[i]},div(one,{re:1-3.414214*x*x+x**4,im:2.613126*(x-x**3)}));seen.re[i]=v.re;seen.im[i]=v.im}
 const before=Math.min(2*n-1,Math.max(0,Math.round(n*(1-3e-9*step)))),t=inTime(seen,0);let sum=0;for(let i=0;i<=before;i++)sum+=t[i];return -sum*2*n/(before+1);
}
export function splitFixture(freqHz:ArrayLike<number>,thru:readonly ComplexMatrix[],z0:number):SplitFixture{
 const dc=freqHz[0]===0?1:0,own=Float64Array.from(freqHz).slice(dc),step=own[0],last=own[own.length-1];if(own.length<16||!(step>0))throw Error('頻率點太少，無法分開治具');
 const even=own.every((f,i)=>Math.abs(f-(i+1)*step)<=1e-6*step),count=Math.min(MOST,Math.round(last/step)),f=even?own:Float64Array.from({length:count},(_,i)=>last/count*(i+1)),n=f.length;if(n<16)throw Error('起始頻率太高，無法分開治具');
 const pick=(i:number,j:number):Line=>{const l={re:own.map((_,k)=>thru[k+dc][i][j].re),im:own.map((_,k)=>thru[k+dc][i][j].im)};return even?l:resample(l,own,f)},line=(m:readonly ComplexMatrix[],i:number,j:number):Line=>({re:Float64Array.from(m,s=>s[i][j].re),im:Float64Array.from(m,s=>s[i][j].im)}),c=(l:Line,k:number):Complex=>({re:l.re[k],im:l.im[k]});
 const [s11,s12,s21,s22]=[pick(0,0),pick(0,1),pick(1,0),pick(1,1)],through=inTime(s21,atZero(s21,f));let cut=0;for(let i=1;i<2*n;i++)if(through[i]>through[cut])cut=i;
 if(cut<=n+1||cut>=2*n-1)throw Error('直通板太短，或頻率不夠高，看不出中間在哪裡');
 const echo=inTime(s11,quietZero(s11,f));let sum=0;const ohmsAt:number[]=[];for(let i=0;i<=cut;i++){sum+=echo[i];if(i>=cut-1)ohmsAt.push(-z0*(sum+1)/(sum-1))}const ohms=(ohmsAt[0]+ohmsAt[1])/2;
 if(!(ohms>0)||!Number.isFinite(ohms))throw Error('直通板中間的阻抗算不出來');
 const local=Array.from(f,(_,k)=>renormalizeRealScattering([[c(s11,k),c(s12,k)],[c(s21,k),c(s22,k)]],z0,ohms).value);
 const near=(l:Line):Line=>{const t=inTime(l,quietZero(l,f)),back=new Float64Array(2*n);for(let k=0;k<cut;k++)back[(k+n)%(2*n)]=t[k];const q=dft(back);return {re:q.re.slice(1,n+1),im:q.im.slice(1,n+1)}};
 const e1=near(line(local,0,0)),e2=near(line(local,1,1)),empty=():Line=>({re:new Float64Array(n),im:new Float64Array(n)}),g1=empty(),g2=empty(),t1=empty(),t2=empty(),put=(l:Line,k:number,v:Complex)=>{l.re[k]=v.re;l.im[k]=v.im};
 const root=(v:Complex):Complex=>{const m=Math.sqrt(Math.hypot(v.re,v.im)),p=Math.atan2(v.im,v.re)/2;return {re:m*Math.cos(p),im:m*Math.sin(p)}},follow=(l:Line,k:number,v:Complex)=>{const p=c(l,k-1);put(l,k,k&&Math.hypot(v.re+p.re,v.im+p.im)<Math.hypot(v.re-p.re,v.im-p.im)?scale(v,-1):v)};
 for(let k=0;k<n;k++){const [[a,b],[d,e]]=local[k],u=div(sub(e,c(e2,k)),b),v=div(sub(a,c(e1,k)),d),loop=sub(one,mul(u,v));put(g1,k,u);put(g2,k,v);follow(t1,k,root(mul(d,loop)));follow(t2,k,root(mul(b,loop)))}
 const back=(l:Line):Line=>{const q=even?l:resample(l,f,own);return dc?{re:Float64Array.of(atZero(q,own),...q.re),im:Float64Array.of(0,...q.im)}:q},[E1,E2,G1,G2,T1,T2]=[e1,e2,g1,g2,t1,t2].map(back);
 const home=(m:ComplexMatrix)=>renormalizeRealScattering(m,ohms,z0).value,rows=Array.from(freqHz as ArrayLike<number>,(_,k)=>k);
 return {left:rows.map(k=>home([[c(E1,k),c(T1,k)],[c(T1,k),c(G1,k)]])),right:rows.map(k=>home([[c(G2,k),c(T2,k)],[c(T2,k),c(E2,k)]])),ohms,delaySeconds:(cut-n)/(2*n*(f[1]-f[0])),resampled:!even};
}
/** A board cannot give out more than it takes in. The halves can come out that way where the time window has no
 * neighbours, above all at the last frequencies; such a point says nothing about the device. */
export function passiveHalf(s:ComplexMatrix):boolean{return s.every((_,j)=>s.reduce((sum,row)=>sum+row[j].re**2+row[j].im**2,0)<=1.1)}
/** Differential fixture with lines 1-3 and 2-4: both modes are split on their own, conversion between them is left out. */
export function splitFixturePair(freqHz:ArrayLike<number>,thru:readonly ComplexMatrix[],z0:number):SplitFixture&{readonly common:SplitFixture}{
 // With a = (x1 ± x2)/√2 at each end, one mode sees half the sum of four single-ended terms at its own reference.
 const mode=(sign:number)=>thru.map(s=>[0,2].map(i=>[0,2].map(j=>scale(add(add(s[i][j],s[i+1][j+1]),scale(add(s[i][j+1],s[i+1][j]),sign)),.5)))),odd=splitFixture(freqHz,mode(-1),z0),even=splitFixture(freqHz,mode(1),z0);
 const join=(o:readonly ComplexMatrix[],e:readonly ComplexMatrix[]):ComplexMatrix[]=>o.map((d,k)=>Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>{const a=d[i>>1][j>>1],b=e[k][i>>1][j>>1];return scale((i&1)===(j&1)?add(b,a):sub(b,a),.5)})));
 return {...odd,left:join(odd.left,even.left),right:join(odd.right,even.right),resampled:odd.resampled||even.resampled,common:even};
}
