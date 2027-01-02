import {add,conjugate,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import type {LineValue} from './line-impedance';
import type {OnePortTerms} from './one-port';
import type {TwelveTerms} from './twelve-term';
/* LRM and LRRM: a thru, reflects that only have to be the same on both ports, and a load of known value on both.
 * H.-J. Eul and B. Schiek, IEEE Trans. Microw. Theory Techn. 39(4), 1991, 10.1109/22.76439 (LRM);
 * F. Purroy and L. Pradell, IEEE Trans. Instrum. Meas. 50(5), 2001, 10.1109/19.963202 (LRRM).
 * The load is a resistor whose value at 0 Hz is known, in series with an inductance that a reflect without losses tells:
 * A. Davidson, K. Jones and E. Strid, 36th ARFTG Conf. Dig., 1990, 10.1109/ARFTG.1990.323996.
 * Seen through the thru, a reflect on port 2 is read on port 1 as if its admittance had the other sign. Zero and
 * infinity are the only admittances that do not change, so the two fixed points of that exchange are the readings an
 * ideal open and an ideal short would give; the load then sets the scale between them. Readings must be free of
 * switch terms, because one error box serves both directions. The reference plane is the middle of the thru.
 * Two kinds of board settle the exchange. The load is the same on both ports as well, so LRRM has three (A. Rumiantsev, T. Fu and
 * R. Doerner, 91st ARFTG Conf., 2018, 10.1109/ARFTG.2018.8423837): all equations are then solved together for their smallest
 * residual (Z. Hatab, M. E. Gadringer and W. Bösch, IEEE Trans. Instrum. Meas. 73, 2024, 10.1109/TIM.2024.3350124, eqs. 14-16, which
 * also take the scale as the mean of both ports, eqs. 23-24). So no frequency is lost where short and open look alike.
 * The loads of the two ports may be known to differ (M. A. Pulido-Gaytán et al., IEEE Trans. Microw. Theory Techn. 63(5), 2015,
 * 10.1109/TMTT.2015.2417860; R. Scholz et al., 63rd ARFTG Conf., 2004, 10.1109/ARFTG.2004.1387860). How that enters these equations is
 * worked out in docs/DERIVATIONS.md. */
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
const root=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}};
/** A reading that may be infinite, as numerator and denominator. */
type Quotient=readonly [Complex,Complex];
type Relation=readonly [Complex,Complex,Complex];
/** Readings of one kind of board on [port 1, port 2]. */
export type BoardPair=readonly [Complex,Complex];
export interface MatchBoards{readonly short:BoardPair;readonly load:BoardPair;/** In LRRM. */readonly open?:BoardPair|undefined}
/** α p q + β (p + q) + γ = 0 between the readings of equal boards, p on port 1 and q on port 2 as port 1 would read it, and of length one.
 * Every two kinds of board give one answer, the longer the better they are told apart. What leaves the smallest residual in all
 * equations is the main direction of these answers, because the adjugate of Rᴴ R is the sum of their squares (Cauchy and Binet). */
export function exchange(pairs:readonly (readonly [Complex,Quotient])[]):Relation{
 const rows=pairs.map(([p,[n,m]])=>{const v=[mul(p,n),add(mul(p,m),n),m],s=1/Math.hypot(...v.map(magnitude));return v.map(z=>scale(z,s))});
 const size=(v:readonly Complex[])=>Math.hypot(...v.map(magnitude)),unit=(v:readonly Complex[])=>{const s=size(v);return v.map(z=>scale(z,1/s))};
 const cross=(e:readonly Complex[],f:readonly Complex[])=>[[1,2],[2,0],[0,1]].map(([i,j])=>sub(mul(e[i],f[j]),mul(e[j],f[i]))),answers=rows.flatMap((e,i)=>rows.slice(i+1).map(f=>cross(e,f)));
 const best=answers.reduce((a,b)=>size(b)>size(a)?b:a);if(!(size(best)>1e-9))throw Error(ALIKE);let x=unit(best);
 // Each step brings it closer by the same factor, until only rounding is left.
 if(answers.length>1)for(let k=0,last=Infinity;k<200;k++){
  const next=unit(answers.reduce<Complex[]>((t,v)=>{const a=v.reduce((n,z,i)=>add(n,mul(conjugate(z),x[i])),zero);return t.map((z,i)=>add(z,mul(a,v[i])))},[zero,zero,zero]));
  const along=next.reduce((n,z,i)=>add(n,mul(conjugate(x[i]),z)),zero),change=size(next.map((z,i)=>sub(z,mul(along,x[i]))));x=next;if(change<1e-15||change>=last&&change<1e-9)break;last=change;
 }
 return [x[0],x[1],x[2]];
}
/** Most steps for LRRM with loads that differ. They start from the answer that the short gives, so that only noise is left to settle. */
const STEPS=200;
const ALIKE='這幾塊標準件看起來一樣，分不出理想的短路和開路';
export interface ReflectMatch{readonly terms:TwelveTerms;
 /** The boards at the plane, as [port 1, port 2]. */readonly short:BoardPair;readonly open?:BoardPair|undefined;readonly load:BoardPair;/** What port 2 would read of the load of port 1, carried over to port 1. */readonly carried:Complex;
 /** Reflection of the short in a system whose reference is the load. Only its sign depends on which of both answers is taken. */readonly side:Complex}
/** One frequency. `admittances` are those of the loads on port 1 and port 2, relative to the reference. Which of the two points is the
 * short does not follow from one frequency; `turned` takes the other answer, which turns the sign of `side`. */
export function reflectMatch(thru:ComplexMatrix,boards:MatchBoards,admittances:BoardPair,turned=false):ReflectMatch{
 const [[t11,t12],[t21,t22]]=thru;if(magnitude(t21)<1e-9||magnitude(t12)<1e-9)throw Error('直通沒有訊號通過');
 // Chain matrix of the thru, times S21, and a reading on port 2 carried over to port 1 with it.
 const [a,b,c,d]=[sub(mul(t12,t21),mul(t11,t22)),t11,scale(t22,-1),one],moved=(r:Complex):Quotient=>[add(a,mul(b,r)),add(c,mul(d,r))];
 const {short,load,open:third}=boards,from=([n,m]:Quotient,[u,v]:Quotient)=>sub(mul(n,v),mul(u,m)),near=(w:Complex):Quotient=>[w,one],size=(w:Quotient)=>Math.hypot(magnitude(w[0]),magnitude(w[1])),far=(u:Quotient,v:Quotient)=>magnitude(from(u,v))/size(u)/size(v);
 const find=(second:Quotient):readonly [Quotient,Quotient]=>{
  const [A,B,C]=exchange([...[short,...(third?[third]:[])].map(([p,r])=>[p,moved(r)] as const),[load[0],second]]);
  // Roots of A x² + 2 B x + C, both without cancellation.
  const s=root(sub(mul(B,B),mul(A,C))),up=add(B,s),down=sub(B,s),t=scale(magnitude(up)>=magnitude(down)?up:down,-1);if(magnitude(t)<1e-9)throw Error(ALIKE);return [[t,A],[C,t]];
 };
 // Loads that differ. X(w), with its zero at the load of port 1 and its pole at that of port 2 as carried over, is κ (y - y1) / (y + y2) for
 // the admittance y. The short is t on port 1 and -t carried over, so the ratio R of both is (t - y1)(t - y2) / ((t + y1)(t + y2)), a quadratic
 // whose roots multiply to y1 y2. Which of them it is does not follow from one frequency. When the loads are the same they exchange the points.
 const apart=():readonly [Quotient,Quotient]=>{
  const l1=near(load[0]),[p,q]=[near(short[0]),moved(short[1])],up=mul(from(p,l1),from(q,other)),down=mul(from(p,other),from(q,l1)),A=sub(down,up),B=scale(mul(add(down,up),add(first,second)),.5),m=mul(first,second);
  const s=root(sub(mul(B,B),mul(mul(A,A),m))),b=add(B,s),d=sub(B,s),u=magnitude(b)>=magnitude(d)?b:d,t:Quotient=turned?[mul(A,m),u]:[u,A];
  // κ as [n, k]; the open is where X is -κ y1 / y2, the short where it is κ, and w = (l1 - X other) / (1 - X) in numerators and denominators.
  const n=mul(from(p,l1),add(t[0],mul(t[1],second))),k=mul(from(p,other),sub(t[0],mul(t[1],first)));if(magnitude(n)<1e-30||magnitude(k)<1e-30)throw Error(ALIKE);
  const at=(x:Complex,y:Complex):Quotient=>[sub(mul(y,l1[0]),mul(x,other[0])),sub(mul(y,l1[1]),mul(x,other[1]))];return [at(mul(n,scale(first,-1)),mul(k,second)),at(n,k)];
 };
 // Distance to the open over that to the short. It is the admittance but for one factor, and has the other sign for what was carried over.
 const over=(w:Quotient,open:Quotient,closed:Quotient)=>{const [n,m]=[from(w,open),from(w,closed)];if(magnitude(m)<1e-12||magnitude(n)<1e-12)throw Error('匹配的讀值和短路或開路一樣');return div(n,m)},other=moved(load[1]),[first,second]=admittances,share=div(first,second);
 const unequal=magnitude(sub(share,one))>1e-12;let carried=other,[open,closed]=unequal?apart():find(other);if(turned&&!unequal)[open,closed]=[closed,open];
 // What port 2 would read of the load of port 1 lies on the same scale, as far along as the admittances say. Put in the place of its
 // reading, it makes an equal pair. In LRRM the points that follow from all pairs move that scale a little, until nothing moves any more.
 if(unequal)for(let step=0,last=Infinity;;step++){
  const g=mul(over(other,open,closed),share),equal:Quotient=[sub(open[0],mul(g,closed[0])),sub(open[1],mul(g,closed[1]))],change=step?far(equal,carried):1;carried=equal;
  if(!third||change<1e-13||change>=last&&change<1e-9)break;if(step===STEPS)throw Error('兩埠的匹配差太多，LRRM 在這裡解不出來，請改用 LRM');
  const points=find(equal),same=far(points[0],open)+far(points[1],closed)<=far(points[1],open)+far(points[0],closed);[open,closed]=same?points:[points[1],points[0]];last=change;
 }
 const ratio=(w:Quotient)=>over(w,open,closed),k=scale(sub(div(ratio(near(load[0])),first),div(ratio(other),second)),.5),mean=scale(add(first,second),.5);
 // Seen from this value the two roots have opposite signs: it is y for loads that are y, and the root of y1 y2 otherwise.
 const geometric=root(mul(first,second)),middle=mul(k,unequal?scale(geometric,geometric.re*mean.re+geometric.im*mean.im<0?-1:1):mean);
 if(magnitude(middle)<1e-12)throw Error('兩埠的匹配對不起來');
 const reflection=(w:Quotient,by:Complex)=>{const n=from(w,open),m=mul(from(w,closed),by);return div(sub(m,n),add(m,n))},both=([p,r]:BoardPair):BoardPair=>[reflection(near(p),k),reflection(moved(r),scale(k,-1))];
 // Left error box: reads the two points for an open and a short, and the load where it was read.
 const g=scale(k,-1),[p,q,r,h]=[sub(open[0],mul(g,closed[0])),add(open[0],mul(g,closed[0])),sub(open[1],mul(g,closed[1])),add(open[1],mul(g,closed[1]))];
 // The right one is what is left of the thru.
 const y00=sub(mul(h,a),mul(q,c)),y01=sub(mul(h,b),mul(q,d)),y10=sub(mul(p,c),mul(r,a)),y11=sub(mul(p,d),mul(r,b));
 const port=(gain:Complex,offset:Complex,back:Complex,base:Complex):OnePortTerms=>{const directivity=div(offset,base),sourceMatch=div(scale(back,-1),base);return {directivity,sourceMatch,reflectionTracking:add(div(gain,base),mul(directivity,sourceMatch))}};
 const left=port(p,q,r,h),right=port(y00,scale(y10,-1),scale(y01,-1),y11),loop=sub(one,mul(left.sourceMatch,right.sourceMatch));
 return {short:both(short),open:third&&both(third),load:both(load),carried:div(carried[0],carried[1]),side:reflection(near(short[0]),middle),
  terms:{forward:{...left,loadMatch:right.sourceMatch,transmissionTracking:mul(t21,loop),isolation:zero},reverse:{...right,loadMatch:left.sourceMatch,transmissionTracking:mul(t12,loop),isolation:zero}}};
}
/** A load as a resistor in series with an inductance, below zero when it acts as a capacitance. */
export interface LoadValue{
 /** Resistance at 0 Hz: a value from outside the files. */readonly ohms:number;
 /** Nobody gave it, so it is taken as the reference impedance of the files. */readonly assumed:boolean;
 readonly henries:number;
 /** Frequencies that tell the inductance, and how many; none when the reflect cannot be told from an ideal one. */readonly from:number;readonly to:number;readonly points:number;
 /** One more line told what the load of either port is, and this is used in place of the inductance; */readonly line?:LineValue|undefined;/** degrees by which the line is longer than the thru at the highest frequency; */readonly turn?:number|undefined;/** or why it did not. */readonly lost?:string|undefined;
 /** Files say what the loads are, and nothing else is used. */readonly given?:true|undefined;
}
/** What the boards say about the load when it is corrected with as if it were the resistance alone. */
export interface ReflectReading{readonly hz:number;/** Reflection of a board without losses, on each port. */readonly seen:readonly Complex[]}
/** The inductance of the load. Its true impedance R + jωL turns every admittance that was found with R alone by the same
 * factor; a board without losses has to end up without a real part, so G + jB tells ωL = -R G / B (L. Hayden,
 * US 7,908,107 B2, 2011, eqs. 30-37, which gives it as the way LRRM has always done it; M. A. Pulido Gaytán, CICESE, 2012,
 * eq. 128). One line through the origin is then laid through ωL of all frequencies, as D. F. Williams and R. B. Marks do
 * it, IEEE Trans. Microw. Theory Techn. 43(2), 1995, p. 467, 10.1109/22.348112. Every value counts by the inverse of its
 * variance (JCGM 100:2008, 5.1.2) for reflections that are all equally uncertain. */
export function loadInductance(read:readonly ReflectReading[],ohms:number):{readonly henries:number;readonly from:number;readonly to:number;readonly points:number}{
 let top=0,bottom=0,from=0,to=0,points=0;
 for(const {hz,seen:all} of read){let told=false;for(const seen of all){
  const up=add(one,seen);if(!(hz>0)||magnitude(up)===0)continue;
  const y=div(sub(one,seen),up),size=magnitude(y),w=2*Math.PI*hz;
  // With δy = (1 + y)² δΓ / 2 and X = -R G / B, the variance of X is that of Γ times (R |1 + y|² |y| / 2 B²)².
  const weight=size>0?(y.im**2/(magnitude(add(one,y))**2*size))**2:0;
  // An ideal short or open stays what it is whatever the load: only rounding would speak here.
  if(!(weight>1e-24))continue;
  top+=weight*w*(-ohms*y.re/y.im);bottom+=weight*w*w;told=true;
 }if(told){from||=hz;to=hz;points++}}
 return {henries:points?top/bottom:0,from,to,points};
}
/** Relative to the reference impedance `z0` (that of the files). */
export const loadAdmittance=(l:{readonly ohms:number;readonly henries:number},hz:number,z0:number):Complex=>div({re:z0,im:0},{re:l.ohms,im:2*Math.PI*hz*l.henries});
