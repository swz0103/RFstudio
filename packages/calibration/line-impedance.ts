import {add,div,mul,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
/* The result of TRL is relative to the impedance of its lines, and the lines alone do not tell what that is. Their
 * propagation constant does, together with their capacitance per length, which losses leave as it is:
 *   Zc = γ / (jωC)   R. B. Marks and D. F. Williams, IEEE Microw. Guided Wave Lett. 1(6), 1991, 10.1109/75.91092.
 * The capacitance follows from a small resistor of known value R at 0 Hz, corrected with the lines as the unit:
 *   C = Re[γ / (jωR) · (1 + Γ) / (1 - Γ)]   D. F. Williams and R. B. Marks, 1(9), 1991, 10.1109/75.84601; the way there is
 *   in IEEE Trans. Compon. Hybrids Manuf. Technol. 15(4), 1992, p. 603, eqs. 9-11.
 * That holds at the low end, because the resistance of a resistor changes with the square of the frequency (Williams and
 * Marks, IEEE Trans. Microw. Theory Techn. 43(2), 1995, pp. 467-468, 10.1109/22.348112). So a + b ω² is fitted, and a is C.
 * Every frequency counts by how well the lines are told apart there, as in the multiline method (Marks, 39(7), 1991,
 * 10.1109/22.85388). */
/** Largest impedance of a line that is taken, typed in or found. A short or an open in place of the load gives far more. */
export const MOST_OHMS=1000;
export interface LineValue{/** Capacitance for the unit in which the lengths are given. */readonly farads:number;
 /** Real part of the impedance over the frequencies used, by the same weights, */readonly ohms:number;/** and with the capacitance that either port gives by itself. */readonly ports:readonly [number,number];
 readonly from:number;readonly to:number;readonly points:number;/** Resistance of the loads at 0 Hz. */readonly load:{readonly ohms:number;readonly assumed:boolean}}
export interface LineReading{readonly hz:number;readonly weight:number;readonly gamma:Complex;/** Both loads, relative to the impedance of the lines. */readonly s:ComplexMatrix}
export const lineImpedance=(gamma:Complex,hz:number,farads:number):Complex=>div(gamma,{re:0,im:2*Math.PI*hz*farads});
export function lineFromLoad(read:readonly LineReading[],load:LineValue['load']):LineValue{
 const one:Complex={re:1,im:0},points=read.flatMap(p=>{
  const c=[0,1].map(k=>{const g=p.s[k][k];return div(mul(p.gamma,add(one,g)),mul({re:0,im:2*Math.PI*p.hz*load.ohms},sub(one,g))).re});
  return p.weight>0&&c.every(Number.isFinite)?[{...p,c}]:[];
 });
 if(points.length<3)throw Error('線和匹配共同的頻率點不夠');
 const from=points[0].hz,to=points[points.length-1].hz,total=points.reduce((s,p)=>s+p.weight,0);
 const ports=[0,1].map(k=>{
  let x=0,xx=0,y=0,xy=0;for(const p of points){const u=(p.hz/to)**2;x+=p.weight*u;xx+=p.weight*u*u;y+=p.weight*p.c[k];xy+=p.weight*u*p.c[k]}
  return (y*xx-x*xy)/(total*xx-x*x);
 }),farads=(ports[0]+ports[1])/2;
 if(!ports.every(c=>c>0&&Number.isFinite(c)))throw Error('由匹配算出來的線電容不是正的，匹配可能放錯檔案');
 const ohms=points.reduce((s,p)=>s+p.weight*lineImpedance(p.gamma,p.hz,farads).re,0)/total;
 if(!(ohms<=MOST_OHMS))throw Error(`由匹配算出來的線阻抗超過 ${MOST_OHMS} Ω，匹配可能放錯檔案`);
 return {farads,ohms,ports:[ohms*farads/ports[0],ohms*farads/ports[1]],from,to,points:points.length,load};
}
