import {index,usable,type NetworkView} from '../model/network';
import type {Complex} from '../rf-core/complex';
import {studentFactor} from '../rf-core/student';
import {factors} from './fit';
/** Q of one resonance from all complex points around it: A. P. Gregory, P. T. Woolliams, S. M. Hanham, IEEE Access 12,
 * 2024, 10.1109/ACCESS.2024.3514707 (NPL report MAT 58, 10.47120/NPL.MAT58), eqs. (9), (23) and (25) in one:
 *   S(f) = [m1 + j m2 + (m8 + j m9) t + (m3 + j m4) / (1 + j QL t)] exp(j m7 (f − fL)/f1),  t = f/fL − fL/f.
 * The same circle stands for a peak between two ports, a dip between them and the reflection of one. m7 is a line that is
 * still in the file, m8 and m9 the tail of a neighbour. Each is taken along only when the criterion of H. Akaike for few
 * points (C. M. Hurvich, C.-L. Tsai, Biometrika 76(2), 1989, 10.1093/biomet/76.2.297) says that the points ask for it. */
export type Seen='through'|'notch'|'reflection';
/** What is fitted besides the circle: what the points ask for, or what the reader says. */
export type Terms='auto'|'circle'|'line'|'neighbour'|'both';
export interface Estimate{readonly value:number;/** Half of the 95 % interval, from the scatter about the fit alone. */readonly range:number}
export interface Resonance{
 readonly seen:Seen;readonly hz:Estimate;readonly loaded:Estimate;
 /** Without what is coupled to it; nothing when the coupling takes more than there is, which no passive resonator can do. */readonly unloaded?:Estimate|undefined;
 /** Of a peak: whether both reflections were there to tell the coupling, or both sides had to be taken for the same. */readonly sides?:'measured'|'equal';
 /** What the points asked for besides the circle. */readonly line:boolean;readonly neighbour:boolean;
 /** Distance of the points from the fit, root of the mean square, over the diameter of the circle. */readonly off:number;
 /** Band and points that were used. */readonly from:number;readonly to:number;readonly count:number;
 /** The fit at a frequency. */readonly at:(hz:number)=>Complex;
}
interface Points{readonly f:readonly number[];readonly re:readonly number[];readonly im:readonly number[]}
const read=(n:NetworkView,i:number,j:number):Points=>{const f:number[]=[],re:number[]=[],im:number[]=[];for(let k=0;k<n.freqHz.length;k++){const hz=n.freqHz.at(k)!;if(!(hz>0)||!usable(n,k,i,j))continue;const a=index(n,k,i,j);f.push(hz);re.push(n.data.at(a)!);im.push(n.data.at(a+1)!)}return {f,re,im}};
const cut=(p:Points,lo:number,hi:number):Points=>{let a=0,b=p.f.length;while(a<b&&p.f[a]<lo)a++;while(b>a&&p.f[b-1]>hi)b--;return {f:p.f.slice(a,b),re:p.re.slice(a,b),im:p.im.slice(a,b)}};
/** Nine numbers near one or zero: m1 to m4 over `size`, QL over `q`, (fL/f0 − 1)·q, the delay, m8 and m9 over `size`·`q`. */
interface Frame{readonly size:number;readonly f0:number;readonly q:number}
interface Found extends Frame{readonly x:readonly number[];readonly free:readonly number[];readonly loaded:number;readonly hz:number;/** Root of the mean square that is left. */readonly rest:number;readonly weight:readonly number[]}
const CIRCLE=[0,1,2,3,4,5],LINE=[6],TAIL=[7,8];
/** The curve at a frequency and, after the real and the imaginary part, how both change with every one of the nine. */
function curve({size,f0,q}:Frame,x:readonly number[],f:number,slopes?:Float64Array):Complex{
 const hz=f0*(1+x[5]/q),t=f/hz-hz/f,u=q*x[4]*t,d=1+u*u,yr=1/d,yi=-u/d,w=x[6]*q*(f-hz)/f0,c=size*Math.cos(w),s=size*Math.sin(w);
 const a=x[0]+x[7]*q*t+x[2]*yr-x[3]*yi,b=x[1]+x[8]*q*t+x[2]*yi+x[3]*yr;
 if(slopes){
  const put=(i:number,re:number,im:number)=>{slopes[2*i]=re*c-im*s;slopes[2*i+1]=re*s+im*c},zr=yr*yr-yi*yi,zi=2*yr*yi,br=x[2]*zr-x[3]*zi,bi=x[2]*zi+x[3]*zr,dt=-(f/hz/hz+1/f)*f0/q;
  put(0,1,0);put(1,0,1);put(2,yr,yi);put(3,-yi,yr);put(4,q*t*bi,-q*t*br);put(5,q*x[4]*dt*bi+x[7]*q*dt+x[6]*b,-q*x[4]*dt*br+x[8]*q*dt-x[6]*a);const k=q*(f-hz)/f0;put(6,-k*b,k*a);put(7,q*t,0);put(8,0,q*t);
 }
 return {re:a*c-b*s,im:a*s+b*c};
}
/** Equations (11) to (17): for a given resonant frequency everything but the delay follows from a linear problem. */
function linear({f,re,im}:Points,f0:number):number[]|undefined{
 const n=f.length;let q=0,m:number[]|undefined;
 for(let round=0;round<4;round++){
  const A=Array.from({length:5},()=>new Float64Array(2*n)),b=new Float64Array(2*n);
  for(let k=0;k<n;k++){const t=f[k]/f0-f0/f[k],y=1/Math.hypot(1,q*t);A[0][k]=y*t;A[1][n+k]=y*t;A[2][k]=y;A[3][n+k]=y;A[4][k]=im[k]*t*y;A[4][n+k]=-re[k]*t*y;b[k]=re[k]*y;b[n+k]=im[k]*y}
  m=factors(A,b);if(!m)return undefined;q=m[4];
 }
 return m&&m[4]>0?m:undefined;
}
/** Least squares from `start` over the `free` numbers by the steps of Gauss and Newton (eqs. 18 to 22), each halved until it
 * leaves no more than before. */
function settle(p:Points,start:Found,free:readonly number[],weight:readonly number[],most=100):Found|undefined{
 const n=p.f.length,root=weight.map(Math.sqrt),{size,f0,q}=start,one=new Float64Array(18);
 const at=(x:readonly number[])=>{const d=new Float64Array(2*n);let s=0;for(let k=0;k<n;k++){const c=curve(start,x,p.f[k]);d[k]=(p.re[k]-c.re)*root[k];d[n+k]=(p.im[k]-c.im)*root[k];s+=d[k]**2+d[n+k]**2}return {x,d,s}};
 let now=at(start.x);
 for(let round=0;round<most;round++){
  const J=free.map(()=>new Float64Array(2*n));for(let k=0;k<n;k++){curve(start,now.x,p.f[k],one);free.forEach((j,a)=>{J[a][k]=one[2*j]*root[k];J[a][n+k]=one[2*j+1]*root[k]})}
  const h=factors(J,now.d.slice());if(!h)return undefined;let part=1,next=now;for(;part>1e-6;part/=2){const x=[...now.x];free.forEach((j,a)=>{x[j]+=part*h[a]});next=at(x);if(next.s<=now.s)break}
  if(!(next.s<=now.s))break;const gain=now.s-next.s;now=next;if(gain<=1e-10*now.s)break;
 }
 const {x}=now,loaded=q*x[4],hz=f0*(1+x[5]/q);if(!(loaded>0&&hz>0&&Number.isFinite(loaded+hz)))return undefined;
 let sum=0;for(let k=0;k<n;k++)sum+=(now.d[k]**2+now.d[n+k]**2)/weight[k];return {size,f0,q,x,free,loaded,hz,rest:Math.sqrt(sum/(2*n)),weight};
}
const even=(p:Points)=>p.f.map(()=>1);
/** Akaike's number for few points: the lower, the better what it is made of describes the points without needing too much.
 * What is left of points without noise is rounding, and says nothing for one way or another. */
const akaike=(r:Found,n:number)=>{const k=r.free.length+1;return 2*n*Math.log(Math.max(r.rest,1e-12*r.size)**2)+2*k+2*k*(k+1)/Math.max(1,2*n-k-1)};
/** Where to begin: the answer of the linear problem for the line that suits the points best. Seen over the band, a line in the
 * file may turn them by up to a whole turn either way; without `lines` there is none. */
function begin(p:Points,f0:number,lines:boolean):Found|undefined{
 const n=p.f.length,span=p.f[n-1]-p.f[0];let best:Found|undefined;if(!(span>0))return undefined;
 for(const turn of lines?[0,.25,-.25,.5,-.5,.75,-.75,1,-1]:[0]){
  const w=2*Math.PI*turn/span,c=p.f.map(f=>Math.cos(w*(f-f0))),s=p.f.map(f=>Math.sin(w*(f-f0))),m=linear(turn?{f:p.f,re:p.re.map((v,k)=>v*c[k]+p.im[k]*s[k]),im:p.im.map((v,k)=>v*c[k]-p.re[k]*s[k])}:p,f0);if(!m)continue;
  const q=m[4],far={re:m[1]/q,im:-m[0]/q},near={re:m[2]-far.re,im:m[3]-far.im},size=Math.hypot(near.re,near.im);if(!(size>0&&Number.isFinite(size)))continue;
  const r={size,f0,q,x:[far.re/size,far.im/size,near.re/size,near.im/size,1,0,w*f0/q,0,0],free:[],loaded:q,hz:f0,weight:even(p)},rest=p.f.reduce((sum,f,k)=>{const v=curve(r,r.x,f);return sum+(p.re[k]-v.re)**2+(p.im[k]-v.im)**2},0);if(rest<(best?.rest??Infinity))best={...r,rest};
 }
 return best;
}
/** One way to describe the points, and what speaks for it among the ways that were tried (between 0 and 1). */
interface Way{readonly found:Found;readonly share:number}
/** The circle alone (NLQFIT6 of the paper), with a line (NLQFIT7), with a neighbour (NLQFIT8) and with both, with equal
 * weights, and each once more with the weights of (26). Of those that are asked for the one with the lowest number of Akaike
 * comes first; every one has its Akaike weight exp(−Δ/2) over the sum of them (K. P. Burnham, D. R. Anderson, Sociol.
 * Methods Res. 33(2), 2004, 10.1177/0049124104268644). */
function fit(p:Points,from:Found,terms:Terms):Way[]{
 const n=p.f.length,want=(t:Terms)=>terms==='auto'||terms===t,weight=even(p),lined={...from,weight},bare={...lined,x:lined.x.map((v,i)=>i<6?v:0)};
 const alone=want('circle')||want('neighbour')?settle(p,bare,CIRCLE,weight):undefined,line=want('line')||want('both')?settle(p,lined,[...CIRCLE,...LINE],weight):undefined;
 const tries=[want('circle')?alone:undefined,want('neighbour')?settle(p,alone??bare,[...CIRCLE,...TAIL],weight):undefined,want('line')?line:undefined,want('both')?settle(p,line??lined,[...CIRCLE,...LINE,...TAIL],weight):undefined];
 const ways=tries.flatMap(r=>r?[{r,a:akaike(r,n)}]:[]).sort((a,b)=>a.a-b.a),sum=ways.reduce((t,w)=>t+Math.exp((ways[0].a-w.a)/2),0);
 return ways.map(({r,a})=>({found:settle(p,r,r.free,p.f.map(f=>1/((2*r.loaded*(f-r.hz)/r.hz)**2+1)))??r,share:Math.exp((ways[0].a-a)/2)/sum}));
}
/** Standard error of a number made of the nine: covariance of a weighted fit when the noise is the same on every point, C JᵀW²J C s². */
function scatter(p:Points,r:Found,by:(x:readonly number[])=>number):number{
 const n=p.f.length,k=r.free.length,degrees=2*n-k,one=new Float64Array(18),sum=()=>Array.from({length:k},()=>new Array<number>(k).fill(0)),N=sum(),B=sum();
 for(let i=0;i<n;i++){curve(r,r.x,p.f[i],one);const w=r.weight[i];r.free.forEach((a,x)=>r.free.forEach((b,y)=>{const v=(one[2*a]*one[2*b]+one[2*a+1]*one[2*b+1])/r.size**2;N[x][y]+=w*v;B[x][y]+=w*w*v}))}
 const h=Math.cbrt(Number.EPSILON),g=r.free.map(j=>{const a=[...r.x],b=[...r.x];a[j]+=h;b[j]-=h;return (by(a)-by(b))/(2*h)});
 // A short line behind a peak that stands on nothing is, to first order, a little leakage and a smaller circle: the points
 // cannot tell the two apart, and Q is the same either way. The sum is solved with its diagonal at one and a trace of it
 // added, which leaves alone what the points do tell.
 const d=N.map((q,i)=>Math.sqrt(q[i])||1),L=N.map((q,i)=>q.map((v,j)=>v/(d[i]*d[j])+(i===j?1e-10:0)));
 for(let i=0;i<k;i++)for(let j=0;j<=i;j++){let v=L[i][j];for(let m=0;m<j;m++)v-=L[i][m]*L[j][m];if(i===j){if(!(v>0))return NaN;L[i][i]=Math.sqrt(v)}else L[i][j]=v/L[j][j]}
 const y=g.map((v,i)=>v/d[i]);for(let i=0;i<k;i++){for(let m=0;m<i;m++)y[i]-=L[i][m]*y[m];y[i]/=L[i][i]}for(let i=k-1;i>=0;i--){for(let m=i+1;m<k;m++)y[i]-=L[m][i]*y[m];y[i]/=L[i][i]}y.forEach((v,i)=>{y[i]=v/d[i]});
 return r.rest/r.size*Math.sqrt(2*n/degrees*y.reduce((s,a,i)=>s+a*B[i].reduce((t,b,j)=>t+b*y[j],0),0));
}
/** The one resonance of a file: S11 of a one-port, S21 of a two-port, over `range` in hertz or, as NPL advises for a sweep,
 * one width on either side of it. */
export function resonance(n:NetworkView,range?:readonly [number,number],terms:Terms='auto'):Resonance{
 const [i,j]=n.ports===1?[0,0]:[1,0],all=read(n,i,j),given=range&&cut(all,range[0],range[1]);if((given??all).f.length<LEAST)throw Error(`共振附近至少要有 ${LEAST} 個頻率點`);
 // The highest and the lowest point are both tried on a narrow band with a few steps; what leaves the smaller part of the
 // points unexplained is fitted in full, over the band that was asked for or over the narrow one.
 const [near,first]=ends(given??all).map(k=>narrow(given??all,k,terms)).reduce((a,b)=>left(b)<left(a)?b:a),p=given??near,ways=first?fit(p,first,terms):[],r=ways[0]?.found;
 if(!r||left([p,r])===Infinity)throw Error('這段頻率裡看不出單一的共振');
 // The same without the circle: when that describes the points as well by Akaike's number, there is no resonance to read.
 const none=settle(p,{...r,x:r.x.map((v,i)=>i===2||i===3?0:v)},r.free.filter(i=>i<2||i>5),even(p)),plain=settle(p,r,r.free,even(p))??r;
 if(none&&akaike(none,p.f.length)<=akaike(plain,p.f.length))throw Error('這段頻率裡看不出單一的共振');
 // What the ways say together: their mean by their shares, and a variance that holds how far they are apart,
 // Σ wᵢ (uᵢ² + (θᵢ − θ̄)²) (Burnham and Anderson, eq. 4). `more`: a relative standard error that comes on top. `other`: a
 // second reading that may be the right one as well; the distance to it is a bound, a third of its square a variance (JCGM 100:2008, 4.3.7).
 const student=studentFactor(2*p.f.length-r.free.length,.95),told=(by:(r:Found)=>(x:readonly number[])=>number,more=0,other?:(r:Found)=>(x:readonly number[])=>number):Estimate|undefined=>{
  const each=ways.flatMap(w=>{const q=by(w.found),v=q(w.found.x),far=other?other(w.found)(w.found.x)-v:0,u=Math.hypot(scatter(p,w.found,q),Number.isFinite(far)?far/Math.sqrt(3):v);return v>0&&Number.isFinite(v)&&Number.isFinite(u)?[{v,u,share:w.share}]:[]}),sum=each.reduce((t,e)=>t+e.share,0);if(!each.length||!(by(r)(r.x)>0))return undefined;
  const value=each.reduce((t,e)=>t+e.share*e.v,0)/sum;return {value,range:student*Math.sqrt(each.reduce((t,e)=>t+e.share*(e.u**2+(e.v-value)**2),0)/sum+(value*more)**2)};
 };
 const far=Math.hypot(r.x[0],r.x[1]),top=Math.hypot(r.x[0]+r.x[2],r.x[1]+r.x[3]),seen:Seen=n.ports===1?'reflection':far>top?'notch':'through',loaded=(r:Found)=>(x:readonly number[])=>r.q*x[4];
 const hz=told(r=>x=>r.f0*(1+x[5]/r.q)),ql=told(loaded);
 // Noise about a slope can be described by part of a circle far wider than the band. A resonance is only claimed when its
 // frequency with its range lies in the band and its Q with its range stays above nought.
 if(!hz||!ql||hz.value-hz.range<p.f[0]||hz.value+hz.range>p.f[p.f.length-1]||!(ql.range<ql.value))throw Error('這段頻率裡看不出單一的共振');
 const base={seen,line:r.free.includes(6),neighbour:r.free.includes(7),hz,loaded:ql,off:r.rest*Math.SQRT2/(r.size*Math.hypot(r.x[2],r.x[3])),from:p.f[0],to:p.f[p.f.length-1],count:p.f.length,at:(hz:number)=>curve(r,r.x,hz)};
 // Circle over the reflection beside the resonance: (28). Of a dip between two ports only its part along what passes beside it (M. S. Khalil et al., J. Appl. Phys. 111, 054510, 2012, 10.1063/1.3692073, eq. 16).
 if(seen==='reflection')return {...base,unloaded:told(r=>x=>r.q*x[4]/(1-Math.hypot(x[2],x[3])/Math.hypot(x[0],x[1])/2))};
 if(seen==='notch')return {...base,unloaded:told(r=>x=>r.q*x[4]/(1-dip(x)))};
 // A peak: both reflections tell what each side couples (Z. Ma, Y. Kobayashi, IEICE Trans. Electron. E86-C, 2003, eq. 12); otherwise
 // both are taken for the same, and the diameter of the circle is what comes through (eq. 28 and table 2 of Gregory et al.).
 // What a line does to a peak is a leak and a smaller circle to first order, which the height at the resonance does not feel and
 // the diameter does; with a real leak it is the other way round. The height is taken when a line is in the fit, the diameter
 // otherwise, and the distance between the two readings goes into the range.
 const sides=[0,1].map(k=>side(cut(read(n,k,k),p.f[0],p.f[p.f.length-1]),r));
 if(sides[0]&&sides[1]){const [a,b]=sides as [Estimate,Estimate],half=(a.value+b.value)/2;return {...base,sides:'measured',unloaded:told(r=>x=>r.q*x[4]/(1-half),Math.hypot(a.range,b.range)/2/(1-half))}}
 const height=(r:Found)=>(x:readonly number[])=>r.q*x[4]/(1-r.size*Math.hypot(x[0]+x[2],x[1]+x[3])),across=(r:Found)=>(x:readonly number[])=>r.q*x[4]/(1-r.size*Math.hypot(x[2],x[3])),lined=(r:Found)=>r.free.includes(6);
 return {...base,sides:'equal',unloaded:told(r=>(lined(r)?height:across)(r),0,r=>(lined(r)?across:height)(r))};
}
/** Fewest points: nine numbers from fewer than this would say little about how far they are off. */
const LEAST=11;
/** Where the curve is highest and lowest. */
const ends=(p:Points):[number,number]=>{let hi=0,lo=0;const m=p.re.map((v,k)=>Math.hypot(v,p.im[k]));m.forEach((v,k)=>{if(v>m[hi])hi=k;if(v<m[lo])lo=k});return [hi,lo]};
/** The part of the points that a fit leaves unexplained; nothing counts when its resonance lies outside them. */
function left([p,r]:readonly [Points,Found|undefined]):number{
 if(!r||r.hz<p.f[0]||r.hz>p.f[p.f.length-1])return Infinity;const mean=(v:readonly number[])=>v.reduce((s,a)=>s+a,0)/v.length,a=mean(p.re),b=mean(p.im);return r.rest/Math.sqrt(mean(p.re.map((v,k)=>((v-a)**2+(p.im[k]-b)**2)/2)));
}
/** The band around point `k` to read a resonance from: first the width at half the height, then one width on either side of
 * the fit, as NPL advises for a sweep. */
function narrow(all:Points,k:number,terms:Terms):readonly [Points,Found|undefined]{
 const power=all.re.map((v,i)=>v*v+all.im[i]**2),top=power.reduce((a,b)=>Math.max(a,b),0),peak=power[k]===top,half=peak?top/2:(top+power[k])/2,past=(v:number)=>peak?v<half:v>half;let a=k,b=k;while(a>0&&!past(power[a]))a--;while(b<power.length-1&&!past(power[b]))b++;
 const around=(at:number,wide:number):Points=>{const q=cut(all,at-wide,at+wide);if(q.f.length>=LEAST)return q;const m=all.f.findIndex(f=>f>=at),from=Math.max(0,Math.min(all.f.length-LEAST,(m<0?all.f.length:m)-(LEAST>>1)));return cut(all,all.f[from],all.f[from+LEAST-1])};
 let now:readonly [Points,Found|undefined]=[all,undefined];
 // A neighbour may keep one side from ever coming down to half the height: the nearer side tells the width. When nothing
 // can be read from it, half of it is tried, and so on.
 const one=[all.f[k]-all.f[a],all.f[b]-all.f[k]].filter((d,i)=>d>0&&past(power[i?b:a]));
 for(let wide=one.length?2*Math.min(...one):all.f[b]-all.f[a];;wide/=2){const q=around(all.f[k],wide);now=[q,quick(q,all.f[k],terms)];if(left(now)<Infinity||q.f.length<=LEAST)break}
 for(let round=0;round<8&&now[1];round++){
  const [p,r]:readonly [Points,Found]=[now[0],now[1]],q=around(r.hz,r.hz/r.loaded);if(q.f[0]===p.f[0]&&q.f.length===p.f.length)break;
  const next=settle(q,r,r.free,even(q),10)??quick(q,Math.min(q.f[q.f.length-1],Math.max(q.f[0],r.hz)),terms);if(!next||left([q,next])===Infinity)break;now=[q,next];
 }
 return now;
}
/** A few steps from the best start, with the line if it may be there. */
function quick(p:Points,f0:number,terms:Terms):Found|undefined{const lined=terms!=='circle'&&terms!=='neighbour',start=begin(p,f0,lined);return start&&settle(p,start,lined?[...CIRCLE,...LINE]:CIRCLE,start.weight,10)}
/** What a resonance takes off beside it, over what is there. */
const dip=(x:readonly number[])=>-(x[2]*x[0]+x[3]*x[1])/(x[0]**2+x[1]**2);
/** The dip that one port sees at a resonance that is known already, with its standard error. */
function side(p:Points,known:Found):Estimate|undefined{
 const n=p.f.length,span=p.f[n-1]-p.f[0],t=p.f.map(f=>f/known.hz-known.hz/f);if(n<LEAST)return undefined;let best:Found|undefined;
 for(const turn of [0,.25,-.25,.5,-.5]){
  const w=2*Math.PI*turn/span,A=Array.from({length:4},()=>new Float64Array(2*n)),b=new Float64Array(2*n);
  p.f.forEach((f,k)=>{const u=known.loaded*t[k],d=1+u*u,c=Math.cos(w*(f-known.hz)),s=Math.sin(w*(f-known.hz));A[0][k]=1;A[1][n+k]=1;A[2][k]=1/d;A[2][n+k]=-u/d;A[3][k]=u/d;A[3][n+k]=1/d;b[k]=p.re[k]*c+p.im[k]*s;b[n+k]=p.im[k]*c-p.re[k]*s});
  const m=factors(A,b),start=m&&settle(p,{size:1,f0:known.hz,q:known.loaded,x:[...m,1,0,w*known.hz/known.loaded,0,0],free:[],loaded:known.loaded,hz:known.hz,rest:Infinity,weight:even(p)},[0,1,2,3,6],even(p));if(start&&start.rest<(best?.rest??Infinity))best=start;
 }
 // A file without its reflections has noughts there.
 if(!best)return undefined;const value=dip(best.x),range=scatter(p,best,dip);return Number.isFinite(value)&&Number.isFinite(range)?{value,range}:undefined;
}
