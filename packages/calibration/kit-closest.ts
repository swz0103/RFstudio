import {leastSquares} from '../analysis/fit';
import type {NetworkView} from '../model/network';
import {evaluateKitModel,type KitModel,type KitOffset} from './kit-fit';
/* Closest numbers of a standard: least squares on the complex readings, every part of a reading with the same weight. Unlike a search
 * for the smallest largest error it is not led away by noise.
 * An open ends in a capacitance and a short in an inductance, each a polynomial of the frequency up to the third power, behind a line of
 * the reference impedance or one of its own (Keysight, AN 1287-11). A load has a resistance behind a short line, and beside it either a
 * constant reactance, which is what the tables of an instrument can hold (AN 1287-11, eq. 1.14), or an inductance in line (P. Kirby,
 * L. Dunleavy, T. Weller, 56th ARFTG Conference Digest, 2000, pp. 1-11, 10.1109/ARFTG.2000.327432; A. Kanitkar, R. Doerner, W. Heinrich,
 * T. Flisgen, 56th European Microwave Conference, 2026, pp. 477-480, 10.23919/EuMC69230.2026.11748105). The line may be missing.
 * Which of them, and how many coefficients, where none of them is close enough already: the lowest AIC (H. Akaike, IEEE Trans. Autom. Control 19(6), 1974, 10.1109/TAC.1974.1100705),
 * corrected for few points (C. M. Hurvich, C.-L. Tsai, Biometrika 76(2), 1989, 10.1093/biomet/76.2.297).
 * The impedance of the line stays between its limits by way of a sine (F. James, M. Roos, Comput. Phys. Commun. 10, 1975,
 * 10.1016/0010-4655(75)90039-9); delay and loss are squares, so that they are not negative. */
/** Points used until the best start is known, and how many starts are followed. Our own: a tenth of either misses the best of 18 fits to public files, ten times as
 * much finds the same and takes up to four times as long (docs/DERIVATIONS.md, 6). */
const ROUGH=200,FOLLOWED=6;
/** Steps of the search: from every start, from those that are followed, on few points and on all of them. Also our own. */
const TRIED=40,ENDED=400,POLISHED=100;
/** Limits for the impedance of the line over the reference. */
type Ends=readonly [number,number];
/** Longest delay to begin with (ps): more is a cable. */
const LONGEST=500;
/** AIC of a model with `free` numbers after `count` readings of a real or an imaginary part; the size of the differences is one
 * number more. `rms` is that of complex differences. */
export function akaike(rms:number,count:number,free:number):number{const k=free+1,left=count-k-1;return left>0?count*Math.log(rms**2/2)+2*k*count/left:Infinity}
interface Reading{readonly hz:number;readonly s:readonly number[]}
function readings(n:NetworkView,lo:number,hi:number):Reading[]{
 const k=2*n.ports*n.ports,out:Reading[]=[];for(let i=0;i<n.freqHz.length;i++){const hz=n.freqHz.at(i)!;if(hz>0&&hz>=lo&&hz<=hi)out.push({hz,s:Array.from({length:k},(_,j)=>n.data.at(i*k+j)!)})}return out;
}
/** Numbers of the line as the search sees them, and back. */
const hide=(o:KitOffset,z:number,[a,b]:Ends)=>[Math.sqrt(o.delayPs),Math.sqrt(o.lossGohmPerS),Math.asin(2*(o.offsetZ0/z-a)/(b-a)-1)];
const show=(p:readonly number[],z:number,[a,b]:Ends):KitOffset=>({delayPs:p[0]**2,lossGohmPerS:p[1]**2,offsetZ0:z*(a+(b-a)*(Math.sin(p[2])+1)/2)});
/** The line to hand out. What the search left of a delay or a loss that is none is dropped where it moves no reflection by more than
 * 1e-6: a loss of 1e-6 GΩ/s over 500 ps at 40 GHz moves it by 6e-8, 1e-6 ps there by 5e-7. */
const line=(p:readonly number[],z:number,ends:Ends):KitOffset=>{const o=show(p,z,ends),whole=(v:number)=>v<1e-6?0:v;return {...o,delayPs:whole(o.delayPs),lossGohmPerS:whole(o.lossGohmPerS)}};
/** What the line ends in, over the reference, as (a + jb) / (c + jd) at the frequency `x` over the highest one. */
type End=(x:number)=>readonly [number,number,number,number];
/** Model less readings, one part after the other. The line is the one of `kitLine`, here by its chain matrix: cosh γ, Z·sinh γ and
 * sinh γ / Z, where Z·γ is the impedance in line and γ / Z the admittance across. Without an end it is a thru. */
function differences(use:readonly Reading[],z:number,top:number,offset:KitOffset,end?:End):Float64Array{
 const size=use[0].s.length,out=new Float64Array(use.length*size),t=offset.delayPs*1e-12,ohms=offset.offsetZ0/z;let a=0;
 for(const {hz,s} of use){
  const x=2*Math.PI*hz*t,sr=offset.lossGohmPerS*1e9*t*Math.sqrt(hz/1e9)/z,si=x*ohms+sr,y=x/ohms;
  // γ² = (sr + j·si)·(j·y): its root has the larger part along j.
  const re=-si*y,im=sr*y,b=Math.sqrt((Math.hypot(re,im)-re)/2),g=b?im/(2*b):0,ch=Math.cosh(g),sh=Math.sinh(g),co=Math.cos(b),sn=Math.sin(b),m=g*g+b*b;
  const cr=ch*co,ci=sh*sn,hr=m?(sh*co*g+ch*sn*b)/m:1,hi=m?(ch*sn*g-sh*co*b)/m:0,br=sr*hr-si*hi,bi=sr*hi+si*hr,yr=-y*hi,yi=y*hr;
  let nr,ni,dr,di;
  if(end){const [p,q,u,v]=end(hz/top),ur=p*cr-q*ci+u*br-v*bi,ui=p*ci+q*cr+u*bi+v*br,vr=u*cr-v*ci+p*yr-q*yi,vi=u*ci+v*cr+p*yi+q*yr;nr=ur-vr;ni=ui-vi;dr=ur+vr;di=ui+vi}
  else{nr=br-yr;ni=bi-yi;dr=2*cr+br+yr;di=2*ci+bi+yi}
  const d=dr*dr+di*di,pr=(nr*dr+ni*di)/d,pi=(ni*dr-nr*di)/d;out[a++]=pr-s[0];out[a++]=pi-s[1];
  if(!end){const tr=2*dr/d,ti=-2*di/d;out[a++]=tr-s[2];out[a++]=ti-s[3];out[a++]=tr-s[4];out[a++]=ti-s[5];out[a++]=pr-s[6];out[a++]=pi-s[7]}
 }
 return out;
}
const thin=(all:readonly Reading[])=>all.length>ROUGH?Array.from({length:ROUGH},(_,i)=>all[Math.round(i*(all.length-1)/(ROUGH-1))]):all;
interface Found{readonly p:readonly number[];readonly sse:number}
/** From the starts to the closest: the best of every list on a part of the points, then the best of those on all. */
function closest(all:readonly Reading[],lists:readonly (readonly (readonly number[])[])[],off:(use:readonly Reading[],p:readonly number[])=>Float64Array):Found|undefined{
 const few=thin(all),found=lists.flatMap(starts=>{const q=leastSquares(p=>off(few,p),starts,{rough:TRIED,most:few===all?ENDED:TRIED,follow:FOLLOWED});return q?[q]:[]});if(!found.length)return undefined;
 const best=found.reduce((a,b)=>b.sse<a.sse?b:a);return few===all?best:leastSquares(p=>off(all,p),[best.p],{rough:0,most:POLISHED});
}
/** Delays to begin with: an eighth of a turn apart at the highest frequency, so that one of them is next to every minimum. None that turns by more than half a
 * turn from one point to the next: with even steps a whole turn more fits just as well, as a phase is known only but for whole turns, and the noise would choose. */
const delays=(all:readonly Reading[],turns:number)=>{const step=1e12/(8*turns*all[all.length-1].hz),least=all.reduce((m,q,i)=>i?Math.min(m,q.hz-all[i-1].hz):m,Infinity);return Array.from({length:Math.ceil(Math.min(LONGEST,1e12/(2*turns*least))/step)},(_,i)=>(i+.5)*step)};
/** Delay in ps from the slope of a phase, right where it turns by less than half a turn from point to point. */
function slope(all:readonly Reading[],at:number,turns:number):number{
 let turn=0,last=0,sx=0,sy=0,sxx=0,sxy=0;const top=all[all.length-1].hz,n=all.length;
 all.forEach(({hz,s},i)=>{const a=Math.atan2(s[at+1],s[at]);if(i)turn-=2*Math.PI*Math.round((a-last)/(2*Math.PI));last=a;const x=hz/top,y=a+turn;sx+=x;sy+=y;sxx+=x*x;sxy+=x*y});
 return Math.max(0,-(n*sxy-sx*sy)/(n*sxx-sx*sx)/(2*Math.PI*top*turns)*1e12);
}
/** Parts of the delay in the phase that the line has to begin with, the rest is at its end. With these no fit of 36 to measured standards
 * (three files, up to 6, 18 and 40 GHz, four orders) misses the best of 24 starts; without the first one misses it by 6 %, and with 1, 0.7
 * and 0.35 alone two more. */
const SHARES=[2,1.3,1,.7,.35];
/** What the line in front of an open, a short or a load may have. */
const SHORT:Ends=[.3,1.5];
/** A model and how many of its numbers were free. */
export interface Candidate{readonly fit:KitModel;readonly free:number}
/** Closest open or short with a polynomial of every order from 0 to 3, behind a line of the reference impedance and behind one of its own.
 * Once the differences are as small as `enough` no higher order follows. */
export function closestReflects(n:NetworkView,kind:'open'|'short',lo:number,hi:number,limit:number,enough=0):readonly Candidate[]{
 const z=n.z0[0].re,all=readings(n,lo,hi),top=all[all.length-1].hz,open=kind==='open',w=2*Math.PI*top,unit=open?1/(w*z):z/w,whole=slope(all,0,2),out:Candidate[]=[],same=hide({delayPs:0,lossGohmPerS:0,offsetZ0:z},z,SHORT)[2];
 const begin=(delayPs:number,rest:number,order:number)=>[Math.sqrt(delayPs),1,same,rest*1e-12*w,...Array<number>(order).fill(0)];let last:readonly number[]|undefined,lastOwn:readonly number[]|undefined;
 for(let order=0;order<=3;order++){
  // Susceptance of the capacitance, or reactance of the inductance, over the reference: a polynomial of the frequency over the highest.
  const off=(use:readonly Reading[],p:readonly number[])=>differences(use,z,top,show(p,z,SHORT),x=>{let v=0;for(let k=order;k>=0;k--)v=v*x+p[3+k];v*=x;return open?[1,0,0,v]:[0,v,1,0]});
  const add=(p:readonly number[],own:boolean)=>out.push({fit:evaluateKitModel(n,kind,own?line(p,z,SHORT):{...line(p,z,SHORT),offsetZ0:z},Object.fromEntries([0,1,2,3].map(k=>[(open?'C':'L')+k,k>order?0:p[3+k]*unit/top**k])),lo,hi,limit),free:order+(own?4:3)});
  // A phase that turns too fast between the points has no slope to read: then one of the delays from the list is right. The next order begins where this one ends.
  const starts=SHARES.map(s=>begin(whole*s,whole*(1-s),order)),without=(p:readonly number[])=>[p[0],p[1],...p.slice(3)],within=(p:readonly number[])=>[p[0],p[1],same,...p.slice(2)];
  const q=closest(all,[starts.map(without),(last?[[...last,0]]:delays(all,2).map(d=>begin(d,0,order))).map(without)],(use,p)=>off(use,within(p)));if(!q)break;
  last=within(q.p);add(last,false);
  const own=closest(all,[[last],starts,...(lastOwn?[[[...lastOwn,0]]]:[])],off);if(own){lastOwn=own.p;add(own.p,true)}
  if(out.some(q=>q.fit.rmsError<=enough))break;
 }
 return out;
}
/** A resistance within a factor of five of the reference, behind no cable: outside of that a long line with loss can imitate anything. */
const isLoad=(r:number,o?:KitOffset)=>r>=.2&&r<=5&&!(o&&o.delayPs>LONGEST),NONE=Float64Array.of(NaN);
/** Closest load with a constant reactance, then with an inductance, each without and with a line in front. */
export function closestLoads(n:NetworkView,lo:number,hi:number,limit:number):readonly Candidate[]{
 const z=n.z0[0].re,all=readings(n,lo,hi),top=all[all.length-1].hz,plain={delayPs:0,lossGohmPerS:0,offsetZ0:z};
 return [false,true].flatMap(coil=>{
  const part=(p:readonly number[]):End=>x=>[p[0],coil?p[1]*x:p[1],1,0],made=(offset:KitOffset,p:readonly number[],free:number)=>[{fit:evaluateKitModel(n,'load',offset,{loadRealOhm:p[0]*z,loadImagOhm:coil?0:p[1]*z,...(coil?{loadHenries:p[1]*z/(2*Math.PI*top)}:{})},lo,hi,limit),free}];
  const bare=closest(all,[[[1,0]]],(use,p)=>isLoad(p[0])?differences(use,z,top,plain,part(p)):NONE);
  const starts=delays(all,2).flatMap(delayPs=>[.5,1].map(s=>[...hide({delayPs,lossGohmPerS:.5,offsetZ0:s*z},z,SHORT),bare?.p[0]??1,0]));
  const behind=closest(all,[starts],(use,p)=>{const o=show(p,z,SHORT);return isLoad(p[3],o)?differences(use,z,top,o,part(p.slice(3))):NONE});
  return [...(bare?made(plain,bare.p,2):[]),...(behind?made(line(behind.p,z,SHORT),behind.p.slice(3),5):[])];
 });
}
/** A fifth to five times the reference. */
const THRU:Ends=[.2,5];
/** Closest line between `lo` and `hi`. Cables may still be in the reading. */
export function closestThru(n:NetworkView,lo:number,hi:number,limit:number):KitModel{
 const z=n.z0[0].re,all=readings(n,lo,hi),top=all[all.length-1].hz;
 const starts=[slope(all,4,1),...delays(all,1)].flatMap(delayPs=>[.7,1.4].map(s=>hide({delayPs,lossGohmPerS:.5,offsetZ0:s*z},z,THRU)));
 const q=closest(all,[starts],(use,p)=>differences(use,z,top,show(p,z,THRU)));if(!q)throw Error('這個檔案不像一段線');return evaluateKitModel(n,'thru',line(q.p,z,THRU),{},lo,hi,limit);
}
