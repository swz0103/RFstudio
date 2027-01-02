import type {NetworkView} from '../model/network';
import {add,type Complex,div,magnitude,scale,sub} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {sampleScattering} from '../rf-core/network-matrix';
import {studentFactor} from '../rf-core/student';
import {unterminateMultiport} from './multiport';

const LEVEL=.95;
/** Error of the sum of z, whose neighbours err alike, times Student's factor: from the sums with the slowest 0.4 n^(2/3) cosines, as many degrees of freedom
 * (E. Lazarus, D. J. Lewis, J. H. Stock and M. W. Watson, J. Bus. Econ. Stat. 36(4), 2018, pp. 541-559, 10.1080/07350015.2018.1506926, eqs. (4) and (10)). */
function sumError(z:readonly number[]):number{
 const n=z.length,freedom=Math.max(1,Math.round(.4*n**(2/3)));let long=0;
 for(let j=1;j<=freedom;j++){const step=2*Math.cos(Math.PI*j/n);let now=Math.cos(Math.PI*j/2/n),was=now,sum=0;for(const v of z){sum+=v*now;[was,now]=[now,step*now-was]}long+=2*sum*sum/n/freedom}
 return Math.sqrt(n*long)*studentFactor(freedom,LEVEL);
}
/** Which of two explanations the readings are nearer to, when neither is a special case of the other. Both leave something over, `given` and `other`, one list
 * per frequency. R. Davidson and J. G. MacKinnon (Econometrica 49(3), 1981, pp. 781-793, 10.2307/1911522) put them on one line: 0 is the first, 1 the second,
 * and least squares say where the readings are. Half way both are equally far. Above 1 the second is nearer, below -1 the first, at a level of 95 %; between
 * them the readings cannot tell.
 *
 * `noise` is how large, squared, the noise of the readings makes the difference of the two explanations, as a multiple of what it makes them leave over. Two
 * parts that reflect the same differ by nothing but that noise. Then the explanation that uses fewer readings always leaves less, and would win for that
 * alone. So the difference first has to be larger than what the better one leaves over could make it. If it were noise, both sums would scatter alike, and
 * their difference by √2 times one of them. */
export function nearer(given:readonly (readonly Complex[])[],other:readonly (readonly Complex[])[],noise?:readonly number[]):number{
 const n=given.length,dot=(a:Complex,b:Complex)=>a.re*b.re+a.im*b.im,total=(v:readonly number[])=>v.reduce((s,x)=>s+x,0),sizes=(rows:readonly (readonly Complex[])[])=>rows.map(r=>total(r.map(v=>dot(v,v))));
 const apart=given.map((g,i)=>g.map((v,l)=>sub(v,other[i][l]))),all=sizes(apart),sum=total(all);if(n<2||!(sum>0))return 0;
 if(noise){const [a,b]=[sizes(given),sizes(other)],made=(total(a)<total(b)?a:b).map((v,i)=>v*noise[i]);if(sum-total(made)<=Math.SQRT2*sumError(made))return 0}
 const place=total(apart.map((d,i)=>total(d.map((v,l)=>dot(v,given[i][l])))))/sum;
 return (place-.5)*sum/sumError(apart.map((d,i)=>total(d.map((v,l)=>dot(v,given[i][l])))-place*all[i]));
}
/** What the lines say about the switch terms. `spread` is how far S12/S21 of the lines lies from their mean, relative and
 * over all points (root mean square): 0.02 means 2 %. Without files there is nothing to compare with, so there is no
 * verdict: readings that lack their switch terms and corrected ones overlap (0.005 to 0.024 and 0.002 to 0.031 measured). Nor is there one where the files
 * change so little that the noise decides, as between two parts that reflect the same. */
export interface SwitchFinding{readonly verdict?:'fine'|'swapped'|'worse';readonly spread:number;/** Set when the device stood in for a line. */readonly device?:true}
const WAYS=['none','given','swapped'] as const;
/** The error boxes set S12/S21 of a reading, whatever reciprocal line is between them: det T is their product.
 * So the ratio is equal for every line, unless the wave that comes back from the idle port was left in or taken out the
 * wrong way: (1−S11 G12) S12/S21 = c (G21 S22−1), with one c for all lines (Z. Hatab, M. E. Gadringer, W. Bösch, IEEE
 * Microw. Wirel. Technol. Lett. 33(11), 2023, 10.1109/LMWT.2023.3311032, eq. 11). Leaving the files out, using them and
 * using them the other way round each leave that one unknown, so the way with the smallest sum of squares fits the lines
 * best. Whether it is really better than the files as given or only by chance is asked of `nearer`. Every item holds the
 * lines of one pair of ports and, if there are files, those of the two ports in that order.
 *
 * With `device` the second item is the device itself, because equation 11 holds for any reciprocal two-port and not only for a line.
 * Whether it is one, nobody has said: an amplifier is not. But files that are wrong can only do so much. By equation 11 every way of
 * using them multiplies S12/S21 by (1−S11 G)/(1−S22 G'), and |ln(1−z)| ≤ −ln(1−|z|). So if the device and the thru are reciprocal, the
 * logarithm of the quotient of their two ratios is at most the sum of −ln(1−|S| |G|) over the two readings, their two ports and the two
 * files. Where more than that is left (root mean square over frequency) the difference is in the device, and nothing is said. */
export function switchCheck(pairs:readonly {readonly lines:readonly NetworkView[];readonly gammas?:readonly [NetworkView,NetworkView]|undefined}[],device=false):SwitchFinding{
 const at=(n:NetworkView,i:number)=>sampleScattering(n,i).value,sum={none:0,given:0,swapped:0};type Ways=Record<typeof WAYS[number],Complex[]>;const logged:(Ways&{noise:readonly [number,number]})[]=[];let count=0,files=false,apart=0,most=0;
 for(const {lines,gammas} of pairs)for(let i=0;i<lines[0].freqHz.length;i++)try{
  const read=lines.map(n=>at(n,i)),g=gammas?.map(n=>at(n,i)[0][0]);files||=!!g;
  const ratios=(clean:(m:ComplexMatrix)=>ComplexMatrix)=>read.map(m=>{const q=clean(m);return div(q[0][1],q[1][0])}),left=(clean:(m:ComplexMatrix)=>ComplexMatrix)=>{const c=ratios(clean),mean=scale(c.reduce(add),1/c.length);return c.reduce((s,r)=>s+magnitude(sub(div(r,mean),{re:1,im:0}))**2,0)};
  const without=(t:readonly Complex[])=>left(m=>unterminateMultiport(m,t)),part={none:left(m=>m),given:g?without(g):0,swapped:g?without([g[1],g[0]]):0};
  if(WAYS.some(w=>!Number.isFinite(part[w])))continue;for(const w of WAYS)sum[w]+=part[w];count+=lines.length;
  if(!g)continue;const way={none:ratios(m=>m),given:ratios(m=>unterminateMultiport(m,g)),swapped:ratios(m=>unterminateMultiport(m,[g[1],g[0]]))};
  const logs=(r:readonly Complex[])=>{const q=r.map(v=>{const x=div(v,r[0]);return {re:Math.log(magnitude(x)),im:Math.atan2(x.im,x.re)}}),mean=scale(q.reduce(add),1/q.length);return q.map(v=>sub(v,mean))},found=WAYS.map(w=>logs(way[w]));
  if(found.flat().every(v=>Number.isFinite(v.re+v.im))){
   // Equal noise in the four readings of a part moves ln(S12/S21) by 1/|S12|²+1/|S21|² of it and what the files add by |G12|²+|G21|², or 2|G12−G21|² between the two orders.
   const made=Math.max(...read.map(m=>1/(1/magnitude(m[0][1])**2+1/magnitude(m[1][0])**2))),by=[magnitude(g[0])**2+magnitude(g[1])**2,2*magnitude(sub(g[0],g[1]))**2].map(v=>v*made),row=logged[i]??={none:[],given:[],swapped:[],noise:[0,0]};
   WAYS.forEach((w,k)=>row[w].push(...found[k]));logged[i]={...row,noise:[Math.max(row.noise[0],by[0]),Math.max(row.noise[1],by[1])]};
  }
  if(device){const [a,b]=way.given,q=div(b,a);apart+=Math.log(magnitude(q))**2+Math.atan2(q.im,q.re)**2;most+=read.reduce((s,m)=>s+[m[0][0],m[1][1]].reduce((t,v)=>t-g.reduce((u,x)=>u+Math.log(Math.max(0,1-magnitude(v)*magnitude(x))),0),0),0)**2}
 }catch{/* A masked or singular point says nothing. */}
 const spread=(w:typeof WAYS[number])=>count?Math.sqrt(sum[w]/count):NaN;const from=device?{device:true as const}:{};if(!files)return {spread:spread('none'),...from};
 if(device&&apart>most)return {spread:spread('given'),...from};
 const rows=logged.filter(Boolean),than=(w:'none'|'swapped')=>nearer(rows.map(r=>r.given),rows.map(r=>r[w]),rows.map(r=>r.noise[w==='none'?0:1])),[none,swapped]=[than('none'),than('swapped')];
 const verdict=none>1||swapped>1?sum.none<sum.swapped?'worse':'swapped':none< -1&&(swapped< -1||sum.swapped===sum.given)?'fine':undefined;return {...from,...(verdict?{verdict}:{}),spread:spread('given')};
}
