import type {ComplexMatrix} from '../rf-core/matrix';
import type {LoadValue} from './reflect-match';
/* The result of TRL is relative to the impedance of its lines, and the lines alone do not tell what that is. A load does:
 * corrected with the lines as the unit it reads as R / Zc, and R follows from the files of the load and the thru at the low
 * end. An inductance in series with the load turns 1 / Re y into (R / Zc)(1 + (ωL/R)²), and a short piece of line before it
 * also adds something that grows with f², so a straight line over the square of the frequency leads back to 0 Hz. To get at
 * a line through a resistor between its ends is the way of D. F. Williams and R. B. Marks, IEEE Microw. Guided Wave Lett.
 * 1(9), 1991, 10.1109/75.84601. One real number stands for the impedance: losses in the conductor make the real one a little
 * higher at the low end, by about the share that the attenuation has of the phase constant. */
export interface LineValue{readonly ohms:number;/** What either port gives by itself. */readonly ports:readonly [number,number];readonly from:number;readonly to:number;readonly points:number;/** The load of either port: they do not have to be alike. */readonly loads:readonly [LoadValue,LoadValue]}
/** Where the load is read, by the phase that the longest line has over the thru, in radians: further down both look alike,
 * and further up the load is less and less of a resistor. */
export const LOWEST=5*Math.PI/180,HIGHEST=45*Math.PI/180;
export const SPARSE='線的相位差在 5° 到 45° 之間的頻率點不夠';
/** How far the ports may differ, and the readings from a straight line, before the value is not used. */
const APART=.05;
const digits=(v:number)=>Number.isFinite(v)?v.toFixed(1):'?';
/** The load after the correction, with the lines as the unit, at frequencies inside the band. `weight` is how much a reading counts. */
export function lineFromLoad(read:readonly {readonly hz:number;readonly weight:number;readonly s:ComplexMatrix}[],loads:LineValue['loads'],z0:number):LineValue{
 const points=read.flatMap(p=>{const r=[0,1].map(k=>{const {re,im}=p.s[k][k];return ((1+re)**2+im**2)/(1-re*re-im*im)});return r.every(v=>v>0&&Number.isFinite(v))?[{hz:p.hz,w:p.weight,r}]:[]}),from=points[0]?.hz??0,to=points[points.length-1]?.hz??0;
 if(points.length<8||to<2*from)throw Error(SPARSE);
 const ports=[0,1].map(k=>{
  let n=0,x=0,xx=0,y=0,xy=0;for(const p of points){const u=(p.hz/to)**2;n+=p.w;x+=p.w*u;xx+=p.w*u*u;y+=p.w*p.r[k];xy+=p.w*u*p.r[k]}
  const d=n*xx-x*x,start=(y*xx-x*xy)/d,slope=(n*xy-x*y)/d;let e=0;for(const p of points)e+=p.w*(p.r[k]-start-slope*(p.hz/to)**2)**2;
  if(!(start>0)||!(Math.sqrt(e/n)<=APART*start))throw Error('校正後的匹配在低頻不像電阻');return loads[k].ohms/start;
 }) as [number,number],ohms=(ports[0]+ports[1])/2;
 if(!(Math.abs(ports[0]-ports[1])<=APART*ohms))throw Error(`兩埠的匹配算出來差太多，${digits(ports[0])} 和 ${digits(ports[1])} Ω`);
 if(!(ohms>z0/5&&ohms<z0*5))throw Error(`算出來是 ${digits(ohms)} Ω，不像傳輸線`);
 return {ohms,ports,from,to,points:points.length,loads};
}
