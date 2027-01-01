import type {NetworkView} from '../model/network';
import {add,type Complex,div,magnitude,scale,sub} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {sampleScattering} from '../rf-core/network-matrix';
import {unterminateMultiport} from './multiport';

/** What the lines say about the switch terms. `spread` is how far S12/S21 of the lines lies from their mean, relative and
 * over all points (root mean square): 0.02 means 2 %. Without files there is nothing to compare with, so there is no
 * verdict: readings that lack their switch terms and corrected ones overlap (0.005 to 0.024 and 0.002 to 0.031 measured). */
export interface SwitchFinding{readonly verdict?:'fine'|'swapped'|'worse';readonly spread:number;/** Set when the device stood in for a line. */readonly device?:true}
const WAYS=['none','given','swapped'] as const;
/** The error boxes set S12/S21 of a reading, whatever reciprocal line is between them: det T is their product.
 * So the ratio is equal for every line, unless the wave that comes back from the idle port was left in or taken out the
 * wrong way: (1−S11 G12) S12/S21 = c (G21 S22−1), with one c for all lines (Z. Hatab, M. E. Gadringer, W. Bösch, IEEE
 * Microw. Wirel. Technol. Lett. 33(11), 2023, 10.1109/LMWT.2023.3311032, eq. 11). Leaving the files out, using them and
 * using them the other way round each leave that one unknown, so the way with the smallest sum of squares fits the lines
 * best and no limit is needed. Every item holds the lines of one pair of ports and, if there are files, those of the two
 * ports in that order.
 *
 * With `device` the second item is the device itself, because equation 11 holds for any reciprocal two-port and not only for a line.
 * Whether it is one, nobody has said: an amplifier is not. But files that are wrong can only do so much. By equation 11 every way of
 * using them multiplies S12/S21 by (1−S11 G)/(1−S22 G'), and |ln(1−z)| ≤ −ln(1−|z|). So if the device and the thru are reciprocal, the
 * logarithm of the quotient of their two ratios is at most the sum of −ln(1−|S| |G|) over the two readings, their two ports and the two
 * files. Where more than that is left (root mean square over frequency) the difference is in the device, and nothing is said. */
export function switchCheck(pairs:readonly {readonly lines:readonly NetworkView[];readonly gammas?:readonly [NetworkView,NetworkView]|undefined}[],device=false):SwitchFinding{
 const at=(n:NetworkView,i:number)=>sampleScattering(n,i).value,sum={none:0,given:0,swapped:0};let count=0,files=false,apart=0,most=0;
 for(const {lines,gammas} of pairs)for(let i=0;i<lines[0].freqHz.length;i++)try{
  const read=lines.map(n=>at(n,i)),g=gammas?.map(n=>at(n,i)[0][0]);files||=!!g;
  const ratios=(clean:(m:ComplexMatrix)=>ComplexMatrix)=>read.map(m=>{const q=clean(m);return div(q[0][1],q[1][0])}),left=(clean:(m:ComplexMatrix)=>ComplexMatrix)=>{const c=ratios(clean),mean=scale(c.reduce(add),1/c.length);return c.reduce((s,r)=>s+magnitude(sub(div(r,mean),{re:1,im:0}))**2,0)};
  const without=(t:readonly Complex[])=>left(m=>unterminateMultiport(m,t)),part={none:left(m=>m),given:g?without(g):0,swapped:g?without([g[1],g[0]]):0};
  if(WAYS.some(w=>!Number.isFinite(part[w])))continue;for(const w of WAYS)sum[w]+=part[w];count+=lines.length;
  if(device&&g){const [a,b]=ratios(m=>unterminateMultiport(m,g)),q=div(b,a);apart+=Math.log(magnitude(q))**2+Math.atan2(q.im,q.re)**2;most+=read.reduce((s,m)=>s+[m[0][0],m[1][1]].reduce((t,v)=>t-g.reduce((u,x)=>u+Math.log(Math.max(0,1-magnitude(v)*magnitude(x))),0),0),0)**2}
 }catch{/* A masked or singular point says nothing. */}
 const spread=(w:typeof WAYS[number])=>count?Math.sqrt(sum[w]/count):NaN;const from=device?{device:true as const}:{};if(!files)return {spread:spread('none'),...from};
 const best=WAYS.reduce((a,b)=>sum[b]<sum[a]?b:a);if(device&&apart>most)return {spread:spread('given'),...from};return {...from,verdict:best==='given'||sum.given===sum[best]?'fine':best==='swapped'?'swapped':'worse',spread:spread('given')};
}
