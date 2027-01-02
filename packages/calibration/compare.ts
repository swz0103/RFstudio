import {add,conjugate,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import {solveComplexMatrix,type ComplexMatrix} from '../rf-core/matrix';
import {index,type Network} from '../model/network';
import {renormalizeFromLine,sampleScattering} from '../rf-core/network-matrix';
import {lineImpedance} from './line-impedance';
import {unterminateMultiport} from './multiport';
import type {OnePortTerms} from './one-port';
import {seriesPart,type SeriesPart} from './series-part';
import {solveKnownThru,type DirectionTerms,type TwelveTerms} from './twelve-term';
import {commonGrid,outcomeNetwork,runCalibration,withDevice,type Job,type Outcome,type Pick,type Row} from './workflow';
/* Every method the files allow, held against the calibration with transmission lines.
 *   D. F. Williams, R. B. Marks and A. Davidson, "Comparison of on-wafer calibrations," 38th ARFTG Conf. Dig., 1991,
 *   pp. 68-81, 10.1109/ARFTG.1991.324040. The numbers of the equations are those of the paper.
 * Two calibrations of the same readings differ by one matrix on either side of the device. From these follows how far
 * apart the two can be for any passive device, not only for the one that was measured. The lines are the benchmark,
 * because their calibration measures the wave parameters of the line itself when the same lines and transitions are
 * used for the device. How close a device comes to a value that is expected of it is never looked at. */
export interface Entry{readonly key:string;readonly job:Job;/** It needs a value that none of the files gives, such as an ideal open or the impedance of a line that no load tells. */readonly given:boolean;/** The calibration with all of the lines. */readonly benchmark?:boolean|undefined;/** It uses lines of the benchmark: that shows how well they repeat, not how good the method is. */readonly shares?:boolean|undefined}
export interface Apart{readonly hz:readonly number[];/** Largest difference for any passive device: of a reflection, or of a transmission relative to itself. Infinite where there is no limit. */readonly most:readonly number[];/** The lines are told apart at this frequency. */readonly clear:readonly boolean[]}
export interface Deviation extends Apart{/** How much further from the analyzer the planes of this method are (13), as the time a wave takes. That is taken out of `most`. */readonly seconds:number;
 /** What this method shows for a part that has the reference impedance of the files, */readonly shown:readonly Complex[];/** and what is left of `most` at one of the frequencies when the method is brought to the same reference impedance. */rest(k:number):number}
/** How much the benchmark moves by itself: about as far as another one would be, made with other lines and the other reflect. */
export interface Floor extends Apart{/** Lines that were left out one at a time; none when there are too few. */readonly lines:number;/** The other reflect that was tried. */readonly reflect?:'short'|'open'|undefined}
export interface Compared{readonly key:string;readonly outcome?:Outcome|undefined;/** Why there is no result. */readonly reason?:string|undefined;readonly part?:SeriesPart|undefined;readonly deviation?:Deviation|undefined;readonly shares?:boolean|undefined}
export interface Comparison{readonly rows:readonly Compared[];/** The calibration with the lines, when it could be solved. */readonly benchmark?:string|undefined;/** The device of the others is held against this one: the benchmark, or the first that needs least from outside. */readonly lead?:string|undefined;/** Highest frequency that all of them have. */readonly top:number;/** How much the benchmark moves by itself. */readonly floor?:Floor|undefined}
type Solved=Extract<Row,{s:ComplexMatrix}>;
const solved=(o:Outcome)=>o.rows.filter((r):r is Solved=>'s' in r);
/** Largest difference of two results of one device, over the frequencies both have up to `top`. */
export function distance(a:Outcome,b:Outcome,top=Infinity):number|undefined{
 const other=new Map(solved(b).map(r=>[r.hz,r.s]));let most:number|undefined;for(const r of solved(a)){const q=other.get(r.hz);if(q&&r.hz<=top)r.s.forEach((v,i)=>v.forEach((c,j)=>{most=Math.max(most??0,magnitude(sub(c,q[i][j])))}))}
 return most;
}
/** Where the difference is largest up to a frequency, as far as the lines are told apart. */
export function worst(d:Apart|undefined,top=Infinity):number|undefined{let at:number|undefined;d?.most.forEach((e,k)=>{if(d.clear[k]&&d.hz[k]<=top&&(at===undefined||e>d.most[at]))at=k});return at}
/** How large it is there. */
export const largest=(d:Apart|undefined,top=Infinity):number|undefined=>{const k=worst(d,top);return k===undefined?undefined:d!.most[k]};
/** The floor at a frequency, straight between the points it was worked out at; nothing where one of them is not clear. */
export function floorAt(f:Floor|undefined,hz:number):number|undefined{
 const k=f?f.hz.findIndex(v=>v>=hz):-1;if(!f||k<0)return undefined;if(f.hz[k]===hz)return f.clear[k]?f.most[k]:undefined;if(!k||!f.clear[k]||!f.clear[k-1])return undefined;
 const part=(hz-f.hz[k-1])/(f.hz[k]-f.hz[k-1]);return f.most[k-1]+part*(f.most[k]-f.most[k-1]);
}
/** The method that comes closest to the benchmark, of those that do without its lines. */
export function closest(d:Comparison,top=Infinity):Compared|undefined{let best:Compared|undefined,least=Infinity;for(const r of d.rows){const e=r.key===d.benchmark||r.shares?undefined:largest(r.deviation,top);if(e!==undefined&&(!best||e<least)){least=e;best=r}}return best}

const one:Complex={re:1,im:0},zero:Complex={re:0,im:0},half=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}};
const product=(a:ComplexMatrix,b:ComplexMatrix):Complex[][]=>a.map(r=>[0,1].map(j=>add(mul(r[0],b[0][j]),mul(r[1],b[1][j])))),determinant=([[a,b],[c,d]]:ComplexMatrix)=>sub(mul(a,d),mul(b,c)),inverse=(m:ComplexMatrix):Complex[][]=>{const [[a,b],[c,d]]=m,n=determinant(m);return [[div(d,n),div(scale(b,-1),n)],[div(scale(c,-1),n),div(a,n)]]},times=(m:ComplexMatrix,v:Complex):Complex[][]=>m.map(r=>r.map(c=>mul(c,v)));
/** Cascade matrix (2). */
const cascade=([[a,b],[c,d]]:ComplexMatrix):Complex[][]=>times([[sub(mul(b,c),mul(a,d)),a],[scale(d,-1),one]],div(one,c));
/** Rows and columns in the other order: what turns a matrix round for the second port. */
const turned=([[a,b],[c,d]]:ComplexMatrix):ComplexMatrix=>[[d,c],[b,a]];
/** X and Y of (3) from the same devices corrected twice: T(method) = X T(benchmark) Ȳ, where Ȳ is the inverse of Y with
 * rows and columns in the other order. X belongs to a reciprocal network; three devices that differ in their reflections
 * tell the rest. */
export function relation(method:readonly ComplexMatrix[],benchmark:readonly ComplexMatrix[]):{x:ComplexMatrix;y:ComplexMatrix}{
 const m=method.map(cascade),b=benchmark.map(cascade),from=inverse(m[0]),to=inverse(b[0]),rows:Complex[][]=[],right:Complex[]=[];
 // A X = X B, where A and B belong to one device after the first taken back; the last element of X is 1 until the end.
 for(let k=1;k<m.length;k++){const A=product(m[k],from),B=product(b[k],to);for(const i of [0,1])for(const j of [0,1]){const r=[zero,zero,zero,zero];for(const q of [0,1]){r[2*q+j]=add(r[2*q+j],A[i][q]);r[2*i+q]=sub(r[2*i+q],B[q][j])}rows.push(r.slice(0,3));right.push(scale(r[3],-1))}}
 const normal=[0,1,2].map(i=>[0,1,2].map(j=>rows.reduce((s,r)=>add(s,mul(conjugate(r[i]),r[j])),zero))),by=[0,1,2].map(i=>[rows.reduce((s,r,k)=>add(s,mul(conjugate(r[i]),right[k])),zero)]),[[x0],[x1],[x2]]=solveComplexMatrix(normal,by).value;
 const raw=[[x0,x1],[x2,one]],x=times(raw,div(one,half(determinant(raw))));return {x,y:turned(product(from,product(x,b[0])))};
}
/** The benchmark brought to the reference impedance `ohms` and to planes further out by `turn` = γ(l − l0) (7), (8). */
export function reference(ohms:number,line:Complex,turn:Complex):ComplexMatrix{
 const z:Complex={re:ohms,im:0},g=div(sub(z,line),add(z,line)),n=div(one,half(sub(one,mul(g,g)))),e=Math.exp(-turn.re),out:Complex={re:e*Math.cos(turn.im),im:-e*Math.sin(turn.im)},back=div(one,out);return times([[out,mul(g,out)],[mul(g,back),back]],n);
}
/** How much of a wave the box sends back towards the device. Where that is all of it, some passive device makes the result infinite. */
const reflects=(m:ComplexMatrix)=>magnitude(m[1][0])/magnitude(m[1][1]),held=(x:ComplexMatrix,y:ComplexMatrix)=>reflects(x)<1&&reflects(y)<1;
/** Largest difference for any passive device: of a reflection, or of a transmission relative to itself. x and y belong to the
 * benchmark at the reference impedance of the files. The paper leaves out everything of second order, (14) to (19); this does not.
 * S' as a function of the S of the device has no pole inside ‖S‖ ≤ 1 as long as neither box reflects everything, and then its
 * largest value belongs to a device without losses: S11 = c e^jα, S22 = c e^jβ, S12 S21 = -(1 - c²) e^j(α+β), 0 ≤ c ≤ 1. For one
 * angle and c the rest is a circle, whose furthest point can be written down. Own derivation, docs/DERIVATIONS.md, 5.2 to 5.4. */
export function furthest(x:ComplexMatrix,y:ComplexMatrix):number{
 const rx=reflects(x),ry=reflects(y);if(!held(x,y))return Infinity;
 const both=mul(x[1][1],y[1][1]);return Math.max(climb(reflection(x,ry)),climb(reflection(y,rx)),climb(transmission(div(determinant(y),both),rx,ry)),climb(transmission(div(determinant(x),both),rx,ry)));
}
/** What is to be made large, for the cosine and the sine of the angle of S11 and for c, and then for those of the angle of S22. */
type Height=(u:number,v:number,c:number)=>(p:number,q:number)=>number;
/** Largest |S'11 - S11| for S11 = c e^jα and any angle of S22, when the box on the other side reflects `far`. */
function reflection([[a,b],[c,d]]:ComplexMatrix,far:number):Height{
 const {re:ar,im:ai}=a,{re:br,im:bi}=b,{re:cr,im:ci}=c,{re:dr,im:di}=d,n=far*magnitude(determinant([[a,b],[c,d]])),f2=far*far;
 return (u,v,m)=>{
  // S'11 = (A + B w) / (C + D w) with |w| = far.
  const ur=ar*u-ai*v,ui=ar*v+ai*u,wr=cr*u-ci*v,wi=cr*v+ci*u,Ar=ur*m+br,Ai=ui*m+bi,Br=-ur-br*m,Bi=-ui-bi*m,Cr=wr*m+dr,Ci=wi*m+di,Dr=-wr-dr*m,Di=-wi-di*m,den=Cr*Cr+Ci*Ci-f2*(Dr*Dr+Di*Di),x=(Ar*Cr+Ai*Ci-f2*(Br*Dr+Bi*Di))/den-m*u,y=(Ai*Cr-Ar*Ci-f2*(Bi*Dr-Br*Di))/den-m*v;
  const most=Math.sqrt(x*x+y*y)+(1-m*m)*n/den;return ()=>most;
 };
}
/** Largest |k / (1 - c (p + q) + p q) - 1|, where p has the size `near` and any angle, and q the size `far` and any angle. */
function transmission(k:Complex,near:number,far:number):Height{
 const n=magnitude(k)*far,{re:kr,im:ki}=k,f2=far*far;
 return (u,v,m)=>{const pr=near*u,pi=near*v,Cr=1-m*pr,Ci=-m*pi,Dr=pr-m,past=Dr*Dr+pi*pi,den=Cr*Cr+Ci*Ci-f2*past,x=(kr*Cr+ki*Ci)/den-1,y=(ki*Cr-kr*Ci)/den;const most=Math.sqrt(x*x+y*y)+n*Math.sqrt(past)/den;return ()=>most};
}
/** First a look over the angle and c, and over the angle of S22 where a circle does not give it. Every height that is not lower than what is around it is then
 * followed up to its top: a parabola through the nearest points, which are put closer together each time. Held against a much finer look it is 1e-9 off for two
 * boxes, and 1e-4 at worst for the ten terms below (docs/DERIVATIONS.md, 6). */
interface Look{readonly angles:number;readonly sizes:number;readonly others:number}
const PLANE:Look={angles:24,sizes:8,others:1},SPACE:Look={angles:16,sizes:6,others:16},CLOSER=7,WORTH=.8;
const turns=(n:number)=>Array.from({length:n},(_,i)=>[Math.cos(2*Math.PI*i/n),Math.sin(2*Math.PI*i/n)] as const),TURNS=new Map([1,16,24].map(n=>[n,turns(n)]));
function climb(f:Height,{angles,sizes,others}:Look=PLANE):number{
 const wide=sizes+1,heights=new Float64Array(angles*wide*others),one=TURNS.get(angles)!,two=TURNS.get(others)!;let best=0;
 for(let i=0,at=0;i<angles;i++)for(let j=0;j<wide;j++){const g=f(one[i][0],one[i][1],j/sizes);for(let k=0;k<others;k++){const h=g(two[k][0],two[k][1]);heights[at++]=h;if(h>best)best=h}}
 const reach=others>1?1:0,n=others>1?3:2,starts:number[][]=[];
 for(let i=0,at=0;i<angles;i++)for(let j=0;j<wide;j++)for(let k=0;k<others;k++){
  const h=heights[at++];if(!(h>=WORTH*best))continue;let top=true;
  for(let a=-1;top&&a<2;a++)for(let c=Math.max(0,j-1);top&&c<=Math.min(sizes,j+1);c++)for(let b=-reach;b<=reach;b++)if(heights[(((i+a+angles)%angles)*wide+c)*others+(k+b+others)%others]>h){top=false;break}
  if(top)starts.push([h,2*Math.PI*i/angles,j/sizes,2*Math.PI*k/others]);
 }
 const see=([a,c,b]:readonly number[])=>f(Math.cos(a),Math.sin(a),c)(Math.cos(b),Math.sin(b));
 for(const [h0,...from] of starts.sort((a,b)=>b[0]-a[0])){
  let h=h0,at=from,step=[Math.PI/angles,.5/sizes,Math.PI/others];
  for(let closer=0,moves=0;closer<CLOSER&&moves<60;moves++){
   // c stays between 0 and 1 with room for a point on either side.
   const mid=[at[0],Math.min(1-step[1],Math.max(step[1],at[1])),at[2]];let to=h,next=at;const look=(p:number[])=>{const v=see(p);if(v>to){to=v;next=p}return v},side=(q:number,d:number)=>{const p=mid.slice();p[q]+=d*step[q];return p};
   const z=look(mid),g=[0,0,0],m=[[0,0,0],[0,0,0],[0,0,0]],up=[0,0,0];for(let q=0;q<n;q++){const a=look(side(q,1)),b=look(side(q,-1));up[q]=a;g[q]=(a-b)/2;m[q][q]=a+b-2*z}
   for(let q=1;q<n;q++)for(let r=0;r<q;r++){const p=side(q,1);p[r]+=step[r];m[q][r]=m[r][q]=look(p)-up[q]-up[r]+z}
   const d=summit(m,g,n,[-mid[1]/step[1],(1-mid[1])/step[1]]);look(mid.map((v,q)=>v+d[q]*step[q]));
   // A start that even twice the parabola would not bring above the best is left.
   if(z+2*Math.max(to-z,g[0]*d[0]+g[1]*d[1]+g[2]*d[2])<best)break;
   const moved=to>h&&next.some((v,q)=>q<n&&Math.abs(v-at[q])>.6*step[q]);h=to;at=next;if(!moved){step=step.map(v=>v/4);closer++}
  }
  if(h>best)best=h;
 }
 return best;
}
/** The way to where a parabola with these slopes and curvatures is highest, one step of each variable at most and the second one within `limits`. */
function summit(m:readonly (readonly number[])[],g:readonly number[],n:number,limits:readonly [number,number]):number[]{
 const near=(v:number)=>Math.max(-1,Math.min(1,v)),[a,b,c]=m,ac=n>2?a[2]:0,bc=n>2?b[2]:0,cc=n>2?c[2]:-1,two=a[0]*b[1]-a[1]*b[0],det=cc*two-a[0]*bc*bc-b[1]*ac*ac+2*a[1]*ac*bc;
 // With a top in every direction all at once, and otherwise one variable after the other.
 const top=a[0]<0&&two>0&&det<0,free=top?-(g[0]*(bc*ac-a[1]*cc)+g[1]*(a[0]*cc-ac*ac)+g[2]*(a[1]*ac-a[0]*bc))/det:b[1]<0?-g[1]/b[1]:Math.sign(g[1]),mid=Math.max(limits[0],Math.min(limits[1],near(free)));
 // The second one is settled, maybe at its limit; the angles follow from it.
 const ga=g[0]+a[1]*mid,gc=g[2]+bc*mid,both=a[0]*cc-ac*ac;return a[0]<0&&both>0?[near((ac*gc-cc*ga)/both),mid,n>2?near((ac*ga-a[0]*gc)/both):0]:[a[0]<0?near(-ga/a[0]):Math.sign(ga),mid,n>2?cc<0?near(-gc/cc):Math.sign(gc):0];
}
/** The same for a SOLT with a known thru, behind the terms of the benchmark. Its ten terms come from ten readings, and nothing makes them those of two error
 * boxes and two switch terms (R. B. Marks, 50th ARFTG Conf. Dig., 1997, pp. 115-126, 10.1109/ARFTG.1997.327265). When a standard is not what it is said to
 * be they are not, and (3) does not hold. So the equations of both are put together here. With s1 = S11, s2 = S22 and e = s1 s2 - S12 S21 the result
 * is made of sums over 1, s1, s2 and e, and the largest value again belongs to a device without losses (docs/DERIVATIONS.md, 5.5). */
export function furthestTen({forward:f,reverse:r}:TwelveTerms,{forward:F,reverse:R}:TwelveTerms):number{
 const less=(z:Complex)=>scale(z,-1),plus=(a:Sum,b:Sum,k:Complex):Sum=>a.map((v,i)=>add(v,mul(b[i],k)));
 // What is read at a port is a quotient by `df` or `dr`. Without its directivity and tracking, as the SOLT has them, `x` and `y` are left above that line.
 const df:Sum=[one,less(f.sourceMatch),less(f.loadMatch),mul(f.sourceMatch,f.loadMatch)],dr:Sum=[one,less(r.loadMatch),less(r.sourceMatch),mul(r.sourceMatch,r.loadMatch)];
 const left=(d:Sum,own:Sum,e:DirectionTerms,E:DirectionTerms):Sum=>plus(d.map(v=>mul(v,div(sub(e.directivity,E.directivity),E.reflectionTracking))),own,div(e.reflectionTracking,E.reflectionTracking));
 const x=left(df,[zero,one,zero,less(f.loadMatch)],f,F),y=left(dr,[zero,zero,one,less(r.loadMatch)],r,R),u=plus(df,x,F.sourceMatch),v=plus(dr,y,R.sourceMatch),to=div(f.transmissionTracking,F.transmissionTracking),back=div(r.transmissionTracking,R.transmissionTracking),both=mul(to,back);
 const only:Sum=[one,zero,zero,zero],top=(a:Sum,b:Sum,k:Complex,aim:0|1|2)=>climb(quotient([u,v,mul(mul(F.loadMatch,R.loadMatch),both)],[a,b,mul(k,both)],aim),SPACE);
 return Math.max(top(x,v,F.loadMatch,1),top(y,u,R.loadMatch,2),top(plus(dr,y,sub(R.sourceMatch,F.loadMatch)).map(c=>mul(c,to)),only,zero,0),top(plus(df,x,sub(F.sourceMatch,R.loadMatch)).map(c=>mul(c,back)),only,zero,0));
}
type Sum=readonly Complex[];
/** |above / below - aim| for S11 = c e^jα and S22 = c e^jβ, where the aim is 1, S11 or S22. Each of both is a product of two sums less a factor times
 * S12 S21, and so for one α and c a polynomial of second degree in e^jβ. */
function quotient(below:readonly [Sum,Sum,Complex],above:readonly [Sum,Sum,Complex],aim:0|1|2):Height{
 const flat=([a,b,k]:readonly [Sum,Sum,Complex])=>[...a,...b,k].flatMap(z=>[z.re,z.im]),given=[flat(below),flat(above)];
 return (u,v,c)=>{
  const s=c*u,t=c*v,rest=1-c*c,[[dr,di,er,ei,fr,fi],[nr,ni,mr,mi,lr,li]]=given.map(k=>{
   const a=k[0]+k[2]*s-k[3]*t,b=k[1]+k[2]*t+k[3]*s,d=k[4]*c+k[6]*u-k[7]*v,e=k[5]*c+k[6]*v+k[7]*u,f=k[8]+k[10]*s-k[11]*t,g=k[9]+k[10]*t+k[11]*s,h=k[12]*c+k[14]*u-k[15]*v,l=k[13]*c+k[14]*v+k[15]*u;
   return [a*f-b*g,a*g+b*f,a*h-b*l+d*f-e*g+rest*(k[16]*u-k[17]*v),a*l+b*h+d*g+e*f+rest*(k[16]*v+k[17]*u),d*h-e*l,d*l+e*h];
  }),from=aim===1?[s,t,0]:aim?[0,0,c]:[1,0,0],[sr,si,turn]=from;
  return (p,q)=>{
   const x=er+fr*p-fi*q,y=ei+fr*q+fi*p,a=dr+x*p-y*q,b=di+x*q+y*p,g=mr+lr*p-li*q,h=mi+lr*q+li*p,tr=sr+turn*p,ti=si+turn*q,r=nr+g*p-h*q-tr*a+ti*b,i=ni+g*q+h*p-tr*b-ti*a;return Math.sqrt((r*r+i*i)/(a*a+b*b));
  };
 };
}
/** What the method shows for a part that has the reference impedance: another reference impedance in both boxes, and nothing else,
 * is a transformer, whose ratio is A / D of the chain matrix. A small part across or in line at the plane, or a short piece of line,
 * does not change it to first order. Either port gives a value and the mean of both is taken, as R. B. Marks and D. F. Williams do in the
 * calibration comparison method, 40th ARFTG Conf. Dig., 1992, pp. 88-95, 10.1109/ARFTG.1992.327004. */
export function shownOhms(x:ComplexMatrix,y:ComplexMatrix,ohms:number):Complex{
 const ratio=([[a,b],[c,d]]:ComplexMatrix)=>{const same=add(a,d),cross=add(b,c);return div(add(same,cross),sub(same,cross))};return scale(add(ratio(x),ratio(y)),ohms/2);
}
/** Brings the method from that impedance to the one of the benchmark, as a matrix in front of x and y. */
function without(shown:Complex,ohms:number):ComplexMatrix{const z:Complex={re:ohms,im:0},g=div(sub(shown,z),add(shown,z)),n=div(one,half(sub(one,mul(g,g)))),back=scale(mul(g,n),-1);return [[n,back],[back,n]]}
/** Two error boxes as cascade matrices, and back to the terms of a port: m = (x00 Γ + x01) / (x10 Γ + x11). */
const box=(e:OnePortTerms):ComplexMatrix=>[[sub(e.reflectionTracking,mul(e.directivity,e.sourceMatch)),e.directivity],[scale(e.sourceMatch,-1),one]];
const port=(m:ComplexMatrix):OnePortTerms=>({directivity:div(m[0][1],m[1][1]),sourceMatch:scale(div(m[1][0],m[1][1]),-1),reflectionTracking:div(determinant(m),mul(m[1][1],m[1][1]))});
/** The device behind one more box at either end, as in (3). */
const through=(x:ComplexMatrix,y:ComplexMatrix,s:ComplexMatrix):ComplexMatrix=>{const [[a,b],[c,d]]=product(product(x,cascade(s)),inverse(turned(y)));return [[div(b,d),div(sub(mul(a,d),mul(b,c)),d)],[div(one,d),div(scale(c,-1),d)]]};
/** Reading of the thru, and the same with more reflection at either end. None of them is a real board: they only carry
 * what a calibration does to a reading, which is the same for all readings. */
function probes(j:Job):Pick[]{
 const p='thru' in j?Array.isArray(j.thru)?(j.thru as readonly Pick[])[0]:j.thru as Pick:(j as Extract<Job,{method:'trl'|'mtrl'}>).lines[0].picks[0],n=p.network,[a,b]=p.ports,hz=Float64Array.from({length:n.freqHz.length},(_,k)=>n.freqHz.at(k)!),q=n.ports;
 return [[0,0],[.4,0],[0,.4]].map((more,at)=>{
  const data=new Float64Array(8*hz.length),mask=new Uint8Array(4*hz.length);hz.forEach((_,k)=>[[a,a],[a,b],[b,a],[b,b]].forEach(([i,m],c)=>{const from=k*q*q+i*q+m;data[8*k+2*c]=n.data.at(2*from)!+(c===0?more[0]:c===3?more[1]:0);data[8*k+2*c+1]=n.data.at(2*from+1)!;mask[4*k+c]=n.mask.at(from)!}));
  const network:Network={ports:2,waveDef:'power',freqHz:hz,data,mask,z0:[{...n.z0[a]},{...n.z0[b]}],sourceId:n.sourceId+'#probe'+at};return {network,ports:[0,1]};
 });
}
type LineJob=Extract<Job,{method:'trl'|'mtrl'}>;
interface Seen{readonly hz:number;readonly s:readonly ComplexMatrix[];readonly gamma?:Complex|undefined;readonly clear:boolean;readonly terms?:TwelveTerms|undefined}
/** Readings of the probes at a frequency, and the same without the switch terms. */
type Reading=(hz:number)=>{readonly raw:readonly ComplexMatrix[];readonly clean:readonly ComplexMatrix[]};
/** x and y of (3) at a frequency, and what a SOLT with a known thru needs besides. */
interface Point{readonly r:Seen;readonly gamma:Complex;readonly x:ComplexMatrix;readonly y:ComplexMatrix;readonly ten?:{readonly own:{readonly x:ComplexMatrix;readonly y:ComplexMatrix};readonly terms:TwelveTerms;readonly s:ComplexMatrix;readonly raw:ComplexMatrix}}
/** Each probe after one calibration, at the frequencies where all of them came out. */
export async function seen(j:Job,parts:readonly Pick[],pause:()=>Promise<void>):Promise<Seen[]>{
 const runs:Outcome[]=[];for(const p of parts)runs.push(await runCalibration(withDevice(j,p),pause));const at=runs.slice(1).map(o=>new Map(solved(o).map(r=>[r.hz,r.s])));
 return solved(runs[0]).flatMap(r=>{const s=at.map(m=>m.get(r.hz));return s.every(v=>v!==undefined)?[{hz:r.hz,s:[r.s,...s as ComplexMatrix[]],gamma:r.gamma,clear:!r.weak,terms:r.terms}]:[]});
}
/** Readings of the probes, at the frequencies that the files of the switch terms have as well. */
function readings(parts:readonly Pick[],switches:readonly Pick[]|undefined):Reading{
 const picks=[...parts,...(switches??[])],{hz,at}=commonGrid(picks.map(p=>p.network)),where=new Map(Array.from(hz,(f,i)=>[f,i]));
 return f=>{const i=where.get(f);if(i===undefined)throw Error('沒有共同的頻率點');const raw=parts.map((p,k)=>sampleScattering(p.network,at[k][i]).value),g=switches?.map(({network:n,ports:[a]},k)=>{const q=index(n,at[parts.length+k][i],a,a);return {re:n.data.at(q)!,im:n.data.at(q+1)!}});return {raw,clean:g?raw.map(m=>unterminateMultiport(m,g)):raw}};
}
/** Both transmissions of a SOLT over those of the lines, for a device that reflects nothing. */
function crossing(x:ComplexMatrix,y:ComplexMatrix,thru:ComplexMatrix,raw:ComplexMatrix,{forward:f,reverse:r}:TwelveTerms):Complex{
 const own=solveKnownThru(port(x),port(y),thru,raw,{forward:zero,reverse:zero});return mul(div(own.forward.transmissionTracking,f.transmissionTracking),div(own.reverse.transmissionTracking,r.transmissionTracking));
}
/** How far a method is from the lines. `line` is their impedance at a frequency, `ohms` the reference of the results. */
export async function deviate(method:readonly Seen[],lines:readonly Seen[],ohms:number,line:(r:Seen)=>Complex,read?:Reading,pause:()=>Promise<void>=async()=>{}):Promise<Deviation|undefined>{
 const other=new Map(method.map(r=>[r.hz,r])),points=lines.flatMap((r):Point[]=>{const m=other.get(r.hz);if(!m||!r.gamma)return [];try{
  if(!m.terms||!read)return [{r,gamma:r.gamma,...relation(m.s,r.s)}];
  // Here (3) holds for the ports alone: box of the method, taken out of the box of the lines.
  const {raw,clean}=read(r.hz),own=relation(clean,r.s),{forward,reverse}=m.terms;return [{r,gamma:r.gamma,x:product(inverse(box(forward)),own.x),y:product(inverse(box(reverse)),own.y),ten:{own,terms:m.terms,s:m.s[0],raw:raw[0]}}];
 }catch{/* No value at this frequency. */return []}});if(!points.length)return undefined;
 // (10), (12) and (13): the phase between the planes, followed upwards from 0 Hz. Weighted by the phase of the line per
 // length, the mean length is the sum of the one over the sum of the other. Planes that are further out turn every S-parameter by
 // the same angle, and of two boxes the reflections say as much as the transmissions. Those of a SOLT with a known thru need not agree:
 // a short that is too long moves the reflections alone. There all four count alike (docs/DERIVATIONS.md, 5.5).
 const angle=(q:Complex)=>Math.atan2(q.im,q.re),was=[0,0,0];let sum=0,all=0;
 for(const p of points){if(!p.r.clear)continue;const turns=[...[p.x,p.y].map(m=>angle(div(m[0][0],m[1][1]))),...(p.ten?[angle(crossing(p.ten.own.x,p.ten.own.y,p.r.s[0],p.ten.raw,p.ten.terms))]:[])];
  turns.forEach((a,k)=>{was[k]=a-2*Math.PI*Math.round((a-was[k])/(2*Math.PI));sum+=was[k]/(p.ten?8:4)});all+=p.gamma.im}
 const length=all?sum/all:0,last=points[points.length-1];
 const at=(p:Point)=>{
  const r=reference(ohms,line(p.r),scale(p.gamma,length)),x=product(p.x,r),y=product(p.y,r),shown=shownOhms(x,y,ohms),q=without(shown,ohms),x1=product(q,x),y1=product(q,y);if(!p.ten)return {most:furthest(x,y),shown,rest:()=>furthest(x1,y1)};
  const {own,terms:{forward:f,reverse:b},s,raw}=p.ten,back=inverse(r),to=inverse(q),none={forward:zero,reverse:zero},lined=solveKnownThru(port(product(own.x,r)),port(product(own.y,r)),through(back,back,p.r.s[0]),raw,none);
  return {most:held(x,y)?furthestTen(lined,p.ten.terms):Infinity,shown,rest:()=>held(x1,y1)?furthestTen(lined,solveKnownThru(port(product(box(f),to)),port(product(box(b),to)),through(q,q,s),raw,{forward:f.isolation,reverse:b.isolation})):Infinity};
 },found:ReturnType<typeof at>[]=[];
 let since=performance.now();for(const p of points){found.push(at(p));if(performance.now()-since>24){await pause();since=performance.now()}}
 return {hz:points.map(p=>p.r.hz),most:found.map(q=>q.most),shown:found.map(q=>q.shown),rest:k=>found[k].rest(),clear:points.map(p=>p.r.clear),seconds:length*last.gamma.im/(2*Math.PI*last.r.hz)};
}
/** Frequencies at which the benchmark is tried with other boards, evenly spread: more of them only take longer. */
const SOME=100;
/** The fewest lines, the thru among them, that are left out one at a time. With three the two that stay are too often too much alike, and the scatter came out
 * twice too large (docs/DERIVATIONS.md, 6). */
const LINES=4;
/** How far the benchmark moves when one of its lines is left out, and when the other reflect is used. The bound between two
 * nominally identical TRL calibrations is the usual measure of drift and contacts (U. Arz and D. F. Williams, URSI General Assembly, 2002,
 * https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=33081, figs. 1 and 2). Where there is no second one, the jackknife tells the scatter from
 * the lines of the first: u² = (n - 1) / n Σ |S(without k) - S|² (B. Efron and C. Stein, Ann. Statist. 9(3), 1981, pp. 586-596,
 * 10.1214/aos/1176345462), and two calibrations are √2 u apart. Put together for any device in docs/DERIVATIONS.md, 5.7. */
export async function floorOf(given:LineJob,other:readonly [Pick,Pick]|undefined,ohms:number,line:(r:Seen)=>Complex,pause:()=>Promise<void>,step:()=>boolean):Promise<Floor|undefined>{
 const {job,reflect}=thinned({...given,load:undefined,lineOhms:undefined,lossTangent:undefined,plane:'thru-midpoint'},other),n=job.lines.length>=LINES?job.lines.length:0,kind=job.reflectKind==='short'?'open' as const:'short' as const;if(!n&&!reflect)return undefined;
 const parts=probes(job),base=await seen(job,parts,pause),own=Math.min(...job.lines.map(l=>l.lengthM)),far=async(j:LineJob)=>deviate(placed(await seen(j,parts,pause),base,Math.min(...j.lines.map(l=>l.lengthM))-own,ohms,line),base,ohms,line,undefined,pause);
 const moved:(Apart|undefined)[]=[];for(let k=0;k<n;k++){if(!step())return undefined;const lines=job.lines.filter((_,i)=>i!==k);try{moved.push(await far({...job,method:lines.length>2?'mtrl':'trl',lines}))}catch{moved.push(undefined)}}
 let turned:Apart|undefined;if(reflect){if(!step())return undefined;try{turned=await far({...job,reflect:[reflect],reflectKind:kind})}catch{/* The other reflect has no answer. */}}
 const whole=moved.every(m=>m)?moved as Apart[]:[];if(!whole.length&&!turned)return undefined;const used=[...whole,...(turned?[turned]:[])],at=used.map(m=>new Map(m.hz.map((f,i)=>[f,m.clear[i]?m.most[i]:NaN])));
 const most=base.map(r=>{const e=at.map(m=>m.get(r.hz)??NaN),lines=whole.length?2*(n-1)/n*e.slice(0,n).reduce((t,v)=>t+v*v,0):0;return Math.sqrt(lines+(turned?e[e.length-1]**2:0))});
 return {hz:base.map(r=>r.hz),most,clear:base.map((r,i)=>r.clear&&!Number.isNaN(most[i])),lines:whole.length,...(turned?{reflect:kind}:{})};
}
/** The lines and reflects at fewer frequencies, which they then all have. */
function thinned(j:LineJob,other:readonly [Pick,Pick]|undefined):{job:LineJob;reflect?:readonly [Pick,Pick]|undefined}{
 const all=[...j.lines.map(l=>l.picks[0]),...j.reflect[0],...(j.switches??[])],nets=[...new Set([...all,...(other??[])].map(p=>p.network))];let grid;try{grid=commonGrid(nets)}catch{if(other)return thinned(j,undefined);throw Error('沒有共同的頻率點')}
 const {hz,at}=grid,some=Array.from({length:Math.min(SOME,hz.length)},(_,k)=>hz.length>SOME?Math.round(k*(hz.length-1)/(SOME-1)):k),made=nets.map((n,q):Network=>{
  const size=n.ports**2,data=new Float64Array(2*size*some.length),mask=new Uint8Array(size*some.length);some.forEach((i,k)=>{for(let c=0;c<size;c++){const from=at[q][i]*size+c,to=k*size+c;data[2*to]=n.data.at(2*from)!;data[2*to+1]=n.data.at(2*from+1)!;mask[to]=n.mask.at(from)!}});
  return {ports:n.ports,waveDef:n.waveDef,z0:n.z0,freqHz:Float64Array.from(some,i=>hz[i]),data,mask,sourceId:n.sourceId};
 }),few=(p:Pick):Pick=>({...p,network:made[nets.indexOf(p.network)]}),pair=([a,b]:readonly [Pick,Pick])=>[few(a),few(b)] as const;
 return {job:{...j,lines:j.lines.map(l=>({...l,picks:[few(l.picks[0])]})),reflect:[pair(j.reflect[0])],switches:j.switches?.map(few)},reflect:other&&pair(other)};
}
/** Results between lines, brought to the planes of the benchmark and to `ohms`. Without the thru the planes are in the middle of the next
 * line, `more` / 2 further out on either side; the reflect then lies as far behind them, and which of two values is the reflect may come out the wrong
 * way round. That is no scatter of the lines, so the sign is that of the benchmark. */
export function placed(rows:readonly Seen[],base:readonly Seen[],more:number,ohms:number,line:(r:Seen)=>Complex):Seen[]{
 const own=new Map(base.map(r=>[r.hz,r.s]));return rows.flatMap(r=>{
  const b=own.get(r.hz);if(!b||!r.gamma)return [];const g=scale(r.gamma,-more),size=Math.exp(g.re),turn={re:size*Math.cos(g.im),im:size*Math.sin(g.im)},s=r.s.map(m=>times(m,turn)),near=(sign:number)=>s.reduce((t,m,i)=>t+[0,1].reduce((u,p)=>u+magnitude(sub(scale(m[p][p],sign),b[i][p][p]))**2,0),0),sign=near(1)<=near(-1)?1:-1;
  try{return [{...r,s:s.map(m=>renormalizeFromLine(m.map((q,i)=>q.map((c,j)=>i===j?scale(c,sign):c)),line(r),ohms).value)}]}catch{return []}
 });
}
export async function compareMethods(entries:readonly Entry[],pause:()=>Promise<void>=async()=>{},progress:(done:number)=>boolean=()=>true):Promise<Comparison|undefined>{
 const first=entries.find(e=>e.benchmark),rows:{entry:Entry;outcome?:Outcome;reason?:string;part?:SeriesPart|undefined;deviation?:Deviation|undefined}[]=[],steps=entries.length*(first?2:1)+(first?(first.job as LineJob).lines.length+1:0);let done=0;
 for(const entry of entries){
  if(!progress(done++/steps))return undefined;
  try{
   const outcome=await runCalibration(entry.job,pause);if(!solved(outcome).length)throw Error(outcome.rows.flatMap(r=>'reason' in r?[r.reason]:[])[0]??'沒有共同的頻率點');
   rows.push({entry,outcome,part:outcome.ports===2?seriesPart(outcomeNetwork(outcome)):undefined});await pause();
  }catch(e){rows.push({entry,reason:(e as Error).message})}
 }
 const held=rows.find(r=>r.entry===first&&r.outcome),job=held?.entry.job as LineJob|undefined;let floor:Floor|undefined;
 if(job){
  // The lines by themselves: relative to their own impedance, with the planes in the middle of the thru.
  const parts=probes(job),z=held!.outcome!.z0,value=held!.outcome!.line??held!.outcome!.level,lines=await seen({...job,load:undefined,lineOhms:undefined,lossTangent:undefined,plane:'thru-midpoint'},parts,pause),read=readings(parts,job.switches),line=(r:Seen):Complex=>value?lineImpedance(r.gamma!,r.hz,value.farads,value.tangent):{re:job.lineOhms??z,im:0};
  for(const r of rows){if(!progress(done++/steps))return undefined;if(r!==held&&r.outcome)try{r.deviation=await deviate(await seen(r.entry.job,parts,pause),lines,z,line,read,pause)}catch{/* This method cannot be held against the lines. */}}
  const kind=job.reflectKind==='short'?'open':'short',other=entries.map(e=>'measured' in e.job?e.job.measured[kind]:undefined).find((q):q is readonly [Pick,Pick]=>Array.isArray(q)&&q.length===2);let on=true;
  try{floor=await floorOf(job,other,z,line,pause,()=>on=progress(done++/steps))}catch{/* The benchmark cannot be tried with other boards. */}if(!on)return undefined;
 }
 const fine=rows.filter(r=>r.outcome),lead=held??fine.find(r=>!r.entry.given)??fine[0];
 return {rows:rows.map(({entry,...r})=>({key:entry.key,shares:entry.shares,...r})),benchmark:held?.entry.key,lead:lead?.entry.key,top:fine.length?Math.min(...fine.map(r=>solved(r.outcome!).at(-1)!.hz)):0,floor};
}
