import {add,div,mul,scale,sub,type Complex} from '../rf-core/complex';
import {extended,predictorOrder} from '../rf-core/band-extension';
import {dft} from '../rf-core/fourier';
import {spline} from '../rf-core/spline';
import type {ComplexMatrix} from '../rf-core/matrix';
import {renormalizeRealScattering} from '../rf-core/network-matrix';
import {largestPower,passivityLoss,passivityPercent} from '../rf-core/passivity';
/** Halves of a 2x-thru whose two sides need not be alike: IEEE 370-2020, no impedance correction (NZC).
 * Ellison, Smith, Agili (2020), DOI 10.1002/mop.32098. The thru is cut where its impulse arrives; what each port
 * reflects before that time belongs to its own side, and the rest follows from the signal flow graph.
 * A cut in time shows its worst errors near the highest frequency, because the band was cut there before. So the band is first
 * continued upwards by as many points as it has (band-extension.ts), and only the measured part of the halves is kept.
 * The sign of the square root is followed from point to point as scikit-rf does (BSD-3-Clause, notice in
 * apps/web/assets/SCIKIT-RF-LICENSE.txt and inside the product). A fixture that differs between
 * the thru board and the board of the device is not corrected. */
export interface SplitFixture{readonly left:ComplexMatrix[];readonly right:ComplexMatrix[];/** Impedance at the cut. */readonly ohms:number;readonly delaySeconds:number;
 /** Widest step of the file times the delay. Values at a step h repeat in time after 1/h, and half of that lies before time zero, so an echo of the far side,
  * which comes at twice the delay, is taken for one of the near side from 1/4 on (docs/DERIVATIONS.md, section 8). The step that an interconnect needs is
  * that of the sampling theorem: A. Morales, S. Agili and T. Meklachi, IEEE Trans. Instrum. Meas. 70, 2021, 10.1109/TIM.2020.3022440. */readonly crowding:number;
 /** The thru was brought to evenly spaced frequencies to find the halves. */readonly resampled:boolean;
 /** For each frequency how much the halves count against passivity, IEEE 370; from one on they say nothing about the device. */readonly losses:Float64Array;readonly quality:SplitQuality}
/** What the thru board tells about the split of itself (C. Yoon et al., IEEE Trans. Electromagn. Compat. 57(4), 836-846, 2015,
 * 10.1109/TEMC.2014.2379627): an error of a half's outer reflection comes back 1/|S21| times as large in its inner one, equation 20, and
 * a board is fit for the method where it lets through more than it reflects. */
export interface SplitQuality{
 /** IEEE 370 passivity of the worse half, in percent. */readonly passive:number;/** Largest 1/|S21| of the board. */readonly growth:number;
 /** Frequencies at which the board reflects at least as much as it lets through. */readonly loud:readonly number[];
 /** Pair of lines: largest conversion between the modes of the board, which the split leaves out. */readonly conversion?:number|undefined;
}
/** Most evenly spaced points that uneven frequencies are brought to, and the fewest that are cut. Both are our own choice, with what was
 * tried in docs/DERIVATIONS.md, section 6. */
const MOST=10000,FEWEST=16,one:Complex={re:1,im:0};
/** Above this part of the time between repeats the delay of the board is too long for the step of the sweep: `crowding` below. The two sides run into each other
 * from 1/4 on; echoes are not that sharp, so this is a little less. Own choice, with what was tried in docs/DERIVATIONS.md, section 6. */
export const CROWDED=1/5;
type Line={readonly re:Float64Array;readonly im:Float64Array};
const resample=(l:Line,from:ArrayLike<number>,to:Float64Array):Line=>{const a=spline(from,l.re),b=spline(from,l.im);return {re:to.map(a),im:to.map(b)}};
/** Value at 0 Hz of a response known from its first nine points, which is real. Nine are what the reference code of IEEE 370 takes, in the
 * form that scikit-rf has it (`dc_interp`). */
const atZero=(l:Line,f:ArrayLike<number>)=>{const k=Math.min(9,f.length),x=[],y=[];for(let i=k-1;i>=0;i--){x.push(-f[i]);y.push(l.re[i])}for(let i=0;i<k;i++){x.push(f[i]);y.push(l.re[i])}return spline(x,y)(0)};
/** Real response in time of evenly spaced positive frequencies, with time zero in the middle. */
function inTime(l:Line,dc:number):Float64Array{
 const n=l.re.length,N=2*n,re=new Float64Array(N),im=new Float64Array(N);re[0]=dc;for(let i=1;i<n;i++){re[i]=re[N-i]=l.re[i-1];im[i]=-l.im[i-1];im[N-i]=l.im[i-1]}re[n]=l.re[n-1];
 const t=dft(re,im).re;return Float64Array.from({length:N},(_,k)=>t[(k+n)%N]/N);
}
/** The value at 0 Hz for which nothing is reflected 3 ns before the signal arrives. The step is linear in it. The 3 ns are those of the same
 * reference code (`DC`), and so is the filter: a Butterworth low-pass of fourth order, 2 + √2 and 2(cos π/8 + cos 3π/8), at half the
 * last frequency, which scikit-rf names as eq. 93A-20 of IEEE Std 802.3-2022, 10.1109/IEEESTD.2022.9844436. */
function quietZero(l:Line,f:Float64Array):number{
 const n=f.length,top=f[n-1]/2,step=f[1]-f[0],seen:Line={re:new Float64Array(n),im:new Float64Array(n)};
 for(let i=0;i<n;i++){const x=f[i]/top,v=mul({re:l.re[i],im:l.im[i]},div(one,{re:1-3.414214*x*x+x**4,im:2.613126*(x-x**3)}));seen.re[i]=v.re;seen.im[i]=v.im}
 const before=Math.min(2*n-1,Math.max(0,Math.round(n*(1-3e-9*step)))),t=inTime(seen,0);let sum=0;for(let i=0;i<=before;i++)sum+=t[i];return -sum*2*n/(before+1);
}
export function splitFixture(freqHz:ArrayLike<number>,thru:readonly ComplexMatrix[],z0:number):SplitFixture{
 const dc=freqHz[0]===0?1:0,own=Float64Array.from(freqHz).slice(dc),step=own[0],last=own[own.length-1];if(own.length<FEWEST||!(step>0))throw Error('頻率點太少，無法分開治具');
 // A millionth of a step is less than the digits of a file tell; through the spline the halves come out the same (DERIVATIONS.md, section 6).
 const even=own.every((f,i)=>Math.abs(f-(i+1)*step)<=1e-6*step),count=Math.min(MOST,Math.round(last/step)),f=even?own:Float64Array.from({length:count},(_,i)=>last/count*(i+1)),m=f.length,n=2*m;if(m<FEWEST)throw Error('起始頻率太高，無法分開治具');
 const wide=Float64Array.from({length:n},(_,i)=>i<m?f[i]:f[m-1]+(i-m+1)*(f[1]-f[0]));
 const pick=(i:number,j:number):Line=>{const l={re:own.map((_,k)=>thru[k+dc][i][j].re),im:own.map((_,k)=>thru[k+dc][i][j].im)};return extended(even?l:resample(l,own,f),predictorOrder(m,8),0,m)},line=(m:readonly ComplexMatrix[],i:number,j:number):Line=>({re:Float64Array.from(m,s=>s[i][j].re),im:Float64Array.from(m,s=>s[i][j].im)}),c=(l:Line,k:number):Complex=>({re:l.re[k],im:l.im[k]});
 const [s11,s12,s21,s22]=[pick(0,0),pick(0,1),pick(1,0),pick(1,1)],through=inTime(s21,atZero(s21,wide));let cut=0;for(let i=1;i<2*n;i++)if(through[i]>through[cut])cut=i;
 if(cut<=n+1||cut>=2*n-1)throw Error('直通板太短、頻率不夠高，或頻率間隔太大，看不出中間在哪裡');
 const echo=inTime(s11,quietZero(s11,wide));let sum=0;const ohmsAt:number[]=[];for(let i=0;i<=cut;i++){sum+=echo[i];if(i>=cut-1)ohmsAt.push(-z0*(sum+1)/(sum-1))}const ohms=(ohmsAt[0]+ohmsAt[1])/2;
 if(!(ohms>0)||!Number.isFinite(ohms))throw Error('直通板中間的阻抗算不出來');
 const local=Array.from(wide,(_,k)=>renormalizeRealScattering([[c(s11,k),c(s12,k)],[c(s21,k),c(s22,k)]],z0,ohms).value);
 const near=(l:Line):Line=>{const t=inTime(l,quietZero(l,wide)),back=new Float64Array(2*n);for(let k=0;k<cut;k++)back[(k+n)%(2*n)]=t[k];const q=dft(back);return {re:q.re.slice(1,n+1),im:q.im.slice(1,n+1)}};
 const e1=near(line(local,0,0)),e2=near(line(local,1,1)),empty=():Line=>({re:new Float64Array(n),im:new Float64Array(n)}),g1=empty(),g2=empty(),t1=empty(),t2=empty(),put=(l:Line,k:number,v:Complex)=>{l.re[k]=v.re;l.im[k]=v.im};
 const root=(v:Complex):Complex=>{const m=Math.sqrt(Math.hypot(v.re,v.im)),p=Math.atan2(v.im,v.re)/2;return {re:m*Math.cos(p),im:m*Math.sin(p)}},follow=(l:Line,k:number,v:Complex)=>{const p=c(l,k-1);put(l,k,k&&Math.hypot(v.re+p.re,v.im+p.im)<Math.hypot(v.re-p.re,v.im-p.im)?scale(v,-1):v)};
 for(let k=0;k<n;k++){const [[a,b],[d,e]]=local[k],u=div(sub(e,c(e2,k)),b),v=div(sub(a,c(e1,k)),d),loop=sub(one,mul(u,v));put(g1,k,u);put(g2,k,v);follow(t1,k,root(mul(d,loop)));follow(t2,k,root(mul(b,loop)))}
 const back=(all:Line):Line=>{const l={re:all.re.slice(0,m),im:all.im.slice(0,m)},q=even?l:resample(l,f,own);return dc?{re:Float64Array.of(atZero(q,own),...q.re),im:Float64Array.of(0,...q.im)}:q},[E1,E2,G1,G2,T1,T2]=[e1,e2,g1,g2,t1,t2].map(back);
 const home=(m:ComplexMatrix)=>renormalizeRealScattering(m,ohms,z0).value,rows=Array.from(freqHz as ArrayLike<number>,(_,k)=>k);
 const left=rows.map(k=>home([[c(E1,k),c(T1,k)],[c(T1,k),c(G1,k)]])),right=rows.map(k=>home([[c(G2,k),c(T2,k)],[c(T2,k),c(E2,k)]])),[a,b]=[left,right].map(h=>Float64Array.from(h,s=>passivityLoss(largestPower(s))));
 const size=(v:Complex)=>Math.hypot(v.re,v.im),quality:SplitQuality={passive:Math.min(passivityPercent(a),passivityPercent(b)),growth:thru.reduce((m,s)=>Math.max(m,1/size(s[1][0])),0),loud:rows.filter(k=>Math.max(size(thru[k][0][0]),size(thru[k][1][1]))>=size(thru[k][1][0])).map(k=>freqHz[k])};
 const delaySeconds=(cut-n)/(2*n*(f[1]-f[0]));
 return {left,right,ohms,delaySeconds,crowding:delaySeconds*own.reduce((w,q,i)=>Math.max(w,q-(i?own[i-1]:0)),0),resampled:!even,losses:a.map((v,k)=>Math.max(v,b[k])),quality};
}
/** Differential fixture with lines 1-3 and 2-4: both modes are split on their own, conversion between them is left out. That holds while
 * the conversion stays below −30 dB (M. Maier et al., SiRF 2022, 10.1109/SIRF53094.2022.9720038; M. Rother et al., ARFTG 2023,
 * 10.1109/ARFTG56062.2023.10148885, and ARFTG 2024, 10.1109/ARFTG61196.2024.10660686), so the largest one is given. */
export function splitFixturePair(freqHz:ArrayLike<number>,thru:readonly ComplexMatrix[],z0:number):SplitFixture&{readonly common:SplitFixture}{
 // With a = (x1 ± x2)/√2 at each end, one mode sees half the sum of four single-ended terms at its own reference.
 const mode=(sign:number)=>thru.map(s=>[0,2].map(i=>[0,2].map(j=>scale(add(add(s[i][j],s[i+1][j+1]),scale(add(s[i][j+1],s[i+1][j]),sign)),.5)))),odd=splitFixture(freqHz,mode(-1),z0),even=splitFixture(freqHz,mode(1),z0);
 const join=(o:readonly ComplexMatrix[],e:readonly ComplexMatrix[]):ComplexMatrix[]=>o.map((d,k)=>Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>{const a=d[i>>1][j>>1],b=e[k][i>>1][j>>1];return scale((i&1)===(j&1)?add(b,a):sub(b,a),.5)})));
 const mixed=thru.reduce((m,s)=>Math.max(m,...[0,2].flatMap(i=>[0,2].flatMap(j=>{const a=sub(s[i][j],s[i+1][j+1]),b=sub(s[i][j+1],s[i+1][j]);return [add(a,b),sub(a,b)].map(v=>Math.hypot(v.re,v.im)/2)}))),0),p=odd.quality,q=even.quality;
 return {...odd,crowding:Math.max(odd.crowding,even.crowding),left:join(odd.left,even.left),right:join(odd.right,even.right),resampled:odd.resampled||even.resampled,common:even,losses:odd.losses.map((v,k)=>Math.max(v,even.losses[k])),
  quality:{passive:Math.min(p.passive,q.passive),growth:Math.max(p.growth,q.growth),loud:[...new Set([...p.loud,...q.loud])].sort((a,b)=>a-b),conversion:mixed}};
}
