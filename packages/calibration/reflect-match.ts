import {add,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import type {OnePortTerms} from './one-port';
import type {TwelveTerms} from './twelve-term';
/* LRM and LRRM: a thru, reflects that only have to be the same on both ports, and one load of known value.
 * H.-J. Eul and B. Schiek, IEEE Trans. Microw. Theory Techn. 39(4), 1991, 10.1109/22.76439 (LRM);
 * F. Purroy and L. Pradell, IEEE Trans. Instrum. Meas. 50(5), 2001, 10.1109/19.963202 (LRRM).
 * The load is a resistor whose value at 0 Hz is known, in series with an inductance that a reflect without losses tells:
 * A. Davidson, K. Jones and E. Strid, 36th ARFTG Conf. Dig., 1990, 10.1109/ARFTG.1990.323996.
 * Seen through the thru, a reflect on port 2 is read on port 1 as if its admittance had the other sign. Zero and
 * infinity are the only admittances that do not change, so the two fixed points of that exchange are the readings an
 * ideal open and an ideal short would give; the load then sets the scale between them. Readings must be free of
 * switch terms, because one error box serves both directions. The reference plane is the middle of the thru. */
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
const root=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}};
/** A reading that may be infinite, as numerator and denominator. */
type Quotient=readonly [Complex,Complex];
export interface ReflectMatch{readonly terms:TwelveTerms;
 /** How different the two kinds of board look, from 0 (the same) to 1. */readonly apart:number;
 /** Reflection of the short at the plane, */readonly short:Complex;/** and of the board that `other` is a pair of. */readonly other:Complex}
/** One frequency. Reflects are read as [port 1, port 2]; `other` is the load (LRM) or the open (LRRM), `load` the
 * reading of the load on port 1 and `admittance` its value relative to the reference. Which of the two points is the
 * short follows from the reflection of the short one frequency earlier, `before`: the wrong choice turns its sign.
 * Without one the short is taken to be nearer to a short than to an open, true below an eighth of a wave of offset. */
export function reflectMatch(thru:ComplexMatrix,short:readonly [Complex,Complex],other:readonly [Complex,Complex],load:Complex,admittance:Complex,before:Complex={re:-1,im:0}):ReflectMatch{
 const [[t11,t12],[t21,t22]]=thru;if(magnitude(t21)<1e-9||magnitude(t12)<1e-9)throw Error('直通沒有訊號通過');
 // Chain matrix of the thru, times S21.
 const [a,b,c,d]=[sub(mul(t12,t21),mul(t11,t22)),t11,scale(t22,-1),one];
 // A p q + B (p + q) + C = 0 for a reading p on port 1 and the other one, q, carried over to port 1.
 const row=([p,r]:readonly [Complex,Complex])=>{const n=add(a,mul(b,r)),m=add(c,mul(d,r)),v=[mul(p,n),add(mul(p,m),n),m],s=1/Math.hypot(...v.map(magnitude));return v.map(z=>scale(z,s))};
 const e=row(short),f=row(other),cross=(i:number,j:number)=>sub(mul(e[i],f[j]),mul(e[j],f[i])),A=cross(1,2),B=cross(2,0),C=cross(0,1);
 // Roots of A x² + 2 B x + C, both without cancellation.
 const s=root(sub(mul(B,B),mul(A,C))),up=add(B,s),down=sub(B,s),t=scale(magnitude(up)>=magnitude(down)?up:down,-1);if(magnitude(t)<1e-9)throw Error('這幾塊標準件看起來一樣，分不出理想的短路和開路');
 let open:Quotient=[t,A],closed:Quotient=[C,t];const from=(w:Complex,[u,v]:Quotient)=>sub(mul(w,v),u);
 // Scale between the points, so that the admittance of a reading w is its distance to the open over k times that to the short.
 const measure=()=>{if(magnitude(from(load,closed))<1e-12||magnitude(from(load,open))<1e-12)throw Error('匹配的讀值和短路或開路一樣');return div(div(from(load,open),from(load,closed)),admittance)},reflection=(w:Complex,by:Complex)=>{const n=from(w,open),m=mul(from(w,closed),by);return div(sub(m,n),add(m,n))};
 let y=measure(),seen=reflection(short[0],y);if(seen.re*before.re+seen.im*before.im<0){[open,closed]=[closed,open];y=measure();seen=reflection(short[0],y)}
 // Left error box: reads x₊ for an open, x₋ for a short, and the load where it was read.
 const k=scale(y,-1),[p,q,g,h]=[sub(open[0],mul(k,closed[0])),add(open[0],mul(k,closed[0])),sub(open[1],mul(k,closed[1])),add(open[1],mul(k,closed[1]))];
 // The right one is what is left of the thru.
 const y00=sub(mul(h,a),mul(q,c)),y01=sub(mul(h,b),mul(q,d)),y10=sub(mul(p,c),mul(g,a)),y11=sub(mul(p,d),mul(g,b));
 const port=(gain:Complex,offset:Complex,back:Complex,base:Complex):OnePortTerms=>{const directivity=div(offset,base),sourceMatch=div(scale(back,-1),base);return {directivity,sourceMatch,reflectionTracking:add(div(gain,base),mul(directivity,sourceMatch))}};
 const left=port(p,q,g,h),right=port(y00,scale(y10,-1),scale(y01,-1),y11),loop=sub(one,mul(left.sourceMatch,right.sourceMatch));
 const square=(w:Complex)=>{const n=from(w,open),m=mul(from(w,closed),k),u=mul(n,n),v=mul(m,m),z=1/Math.hypot(magnitude(u),magnitude(v));return [scale(u,z),scale(v,z)] as const},[u1,v1]=square(short[0]),[u2,v2]=square(other[0]);
 return {apart:magnitude(sub(mul(u1,v2),mul(u2,v1))),short:seen,other:reflection(other[0],y),
  terms:{forward:{...left,loadMatch:right.sourceMatch,transmissionTracking:mul(t21,loop),isolation:zero},reverse:{...right,loadMatch:left.sourceMatch,transmissionTracking:mul(t12,loop),isolation:zero}}};
}
/** A load as a resistor in series with an inductance, below zero when it acts as a capacitance. */
export interface LoadValue{
 /** Resistance at 0 Hz: a value from outside the files. */readonly ohms:number;
 /** Nobody gave it, so it is taken as the reference impedance of the files. */readonly assumed:boolean;
 readonly henries:number;
 /** Frequencies that tell the inductance, and how many; none when the reflect cannot be told from an ideal one. */readonly from:number;readonly to:number;readonly points:number;
}
/** What the boards say about the load when it is corrected with as if it were the resistance alone. */
export interface ReflectReading{readonly hz:number;/** Reflection of a board without losses. */readonly seen:Complex}
/** The inductance of the load. Its true impedance R + jωL turns every admittance that was found with R alone by the same
 * factor; a board without losses has to end up without a real part, so G + jB tells ωL = -R G / B (L. Hayden,
 * US 7,908,107 B2, 2011, eqs. 30-37, which gives it as the way LRRM has always done it; M. A. Pulido Gaytán, CICESE, 2012,
 * eq. 128). One line through the origin is then laid through ωL of all frequencies, as D. F. Williams and R. B. Marks do
 * it, IEEE Trans. Microw. Theory Techn. 43(2), 1995, p. 467, 10.1109/22.348112. Every value counts by the inverse of its
 * variance (JCGM 100:2008, 5.1.2) for reflections that are all equally uncertain. */
export function loadInductance(read:readonly ReflectReading[],ohms:number):{readonly henries:number;readonly from:number;readonly to:number;readonly points:number}{
 let top=0,bottom=0,from=0,to=0,points=0;
 for(const {hz,seen} of read){
  const up=add(one,seen);if(!(hz>0)||magnitude(up)===0)continue;
  const y=div(sub(one,seen),up),size=magnitude(y),w=2*Math.PI*hz;
  // With δy = (1 + y)² δΓ / 2 and X = -R G / B, the variance of X is that of Γ times (R |1 + y|² |y| / 2 B²)².
  const weight=size>0?(y.im**2/(magnitude(add(one,y))**2*size))**2:0;
  // An ideal short or open stays what it is whatever the load: only rounding would speak here.
  if(!(weight>1e-24))continue;
  top+=weight*w*(-ohms*y.re/y.im);bottom+=weight*w*w;from||=hz;to=hz;points++;
 }
 return {henries:points?top/bottom:0,from,to,points};
}
/** Relative to the reference impedance `z0` (that of the files). */
export const loadAdmittance=(l:{readonly ohms:number;readonly henries:number},hz:number,z0:number):Complex=>div({re:z0,im:0},{re:l.ohms,im:2*Math.PI*hz*l.henries});
