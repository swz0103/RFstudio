import type {NetworkView} from '../model/network';
import {add,type Complex,conjugate,div,magnitude,mul,scale,sub} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {sampleScattering} from '../rf-core/network-matrix';
import {studentFactor} from '../rf-core/student';
import {unterminateMultiport} from './multiport';

const LEVEL=.95;
/** Most terms of a series; where they have not died out by then, nothing is ruled out. */
const FAR=100;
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
/** A reading of more than two ports: the two that are looked at, and what every port of the file reflects while another one sends. */
export interface Reading{readonly network:NetworkView;readonly ports:readonly [number,number];readonly ends?:readonly NetworkView[]|undefined}
/** How much of the same noise in all readings the switch terms g add to ln(S12/S21), squared, in first order. Freed of them a reading is
 * M - M E with E[k][j] = g[k] M[k][j] off the diagonal, so that S[a][b] changes by the sum of M[a][k] g[k] M[k][b] over the ports k that do not send. */
function noiseOf(m:ComplexMatrix,g:readonly Complex[],[a,b]:readonly [number,number]):number{
 const size=(p:number,q:number)=>magnitude(m[p][q])**2,way=(to:number,from:number)=>g.reduce((s,z,k)=>k===from||k===to?s:s+magnitude(z)**2*(size(to,k)+size(k,from))/size(to,from),0)
  +magnitude(g.reduce((s,z,k)=>k===from||k===to?s:add(s,mul(z,mul(m[to][k],m[k][from]))),{re:0,im:0}))**2/size(to,from)**2;
 return magnitude(g[a])**2+magnitude(g[b])**2+way(a,b)+way(b,a);
}
/** The most that ln(S12/S21) can be off when the files are wrong and the part is reciprocal: once for the files and once for the right ones, taken to be as large. */
function reach(m:ComplexMatrix,g:readonly Complex[],[a,b]:readonly [number,number]):number{
 const lost=(x:number)=>-Math.log(Math.max(0,1-x)),n=m.length;if(n===2)return [m[a][a],m[b][b]].reduce((t,v)=>t+g.reduce((u,x)=>u+lost(magnitude(v)*magnitude(x)),0),0);
 // |M E (1 + E)⁻¹| is at most |M| (|E| + |E|² + ...), term by term.
 const e=m.map((r,i)=>r.map((v,j)=>i===j?0:magnitude(g[i])*magnitude(v))),times=(p:readonly (readonly number[])[])=>p.map(r=>r.map((_,j)=>r.reduce((s,v,k)=>s+v*e[k][j],0)));
 let term=times(m.map(r=>r.map(magnitude)));const sum=term.map(r=>[...r]);for(let k=0;k<FAR&&Math.max(...term.flat())>1e-9;k++){term=times(term);term.forEach((r,i)=>r.forEach((v,j)=>{sum[i][j]+=v}))}
 return Math.max(...term.flat())>1e-9?Infinity:2*(lost(sum[a][b]/magnitude(m[a][b]))+lost(sum[b][a]/magnitude(m[b][a])));
}
/** What the lines say about the switch terms. `spread` is how far S12/S21 of the lines lies from their mean, relative and
 * over all points (root mean square): 0.02 means 2 %. Its size alone says nothing: readings that lack their switch terms and
 * corrected ones overlap (0.005 to 0.024 and 0.002 to 0.031 measured). So without files there is a verdict, `missing`, from six
 * lines on only (`lacking`). No verdict there does not mean that the readings are free of them. Nor is there
 * one where the files change so little that the noise decides, as between two parts that reflect the same. */
export interface SwitchFinding{readonly verdict?:'fine'|'swapped'|'worse'|'missing';readonly spread:number;/** Set when the device stood in for a line. */readonly device?:true}
const WAYS=['none','given','swapped'] as const;
/** Fewest lines that settle it, and neighbouring points on each side that share the terms: our own choices, docs/DERIVATIONS.md. */
const ENOUGH=6,BESIDE=3;
/** Whether the lines still hold switch terms that nobody gave: what equation 11 leaves of a line that the others predict, with the
 * terms and without. Each line is left out once (M. Stone, J. R. Stat. Soc. B 36(2), 1974, 111-133, 10.1111/j.2517-6161.1974.tb00994.x),
 * so terms that only follow the chance errors of the contacts make it worse, and no limit is needed.
 *
 * For small terms the logarithm of equation 11 is ln(S12/S21) = c + G12' S11 - G21' S22 with the c and the two terms of all lines,
 * and terms change little from one point to the next, so the points beside it share them. A local oscillator that drifts turns S21 and
 * S12 of a line by opposite phases, which grow with frequency (A. Arsenovic, 94th ARFTG, 2020, 10.1109/ARFTG47584.2020.9071755), so
 * every line first loses a straight line of its own through that phase. Returns both sums of squares, with the terms and without. */
export function lacking(hz:readonly number[],read:readonly (readonly ComplexMatrix[])[]):readonly [number,number]{
 const points=hz.length,many=read[0].length,each=Array.from({length:many},(_,n)=>n),q=each.map(()=>({re:new Float64Array(points),im:new Float64Array(points)}));
 read.forEach((m,f)=>{const ratio=m.map(s=>div(s[0][1],s[1][0]));ratio.forEach((r,n)=>{const d=div(r,ratio[0]);q[n].re[f]=Math.log(magnitude(d));q[n].im[f]=Math.atan2(d.im,d.re)})});
 const middle=hz.reduce((s,f)=>s+f,0)/points,wide=hz.reduce((s,f)=>s+(f-middle)**2,0);
 for(const {im} of q){const mean=im.reduce((s,x)=>s+x,0)/points,slope=wide?im.reduce((s,x,f)=>s+x*(hz[f]-middle),0)/wide:0;im.forEach((x,f)=>{im[f]=x-mean-slope*(hz[f]-middle)})}
 let helped=0,alone=0;const shift=(m:ComplexMatrix,p:0|1)=>p?scale(m[1][1],-1):m[0][0];
 for(const out of each){
  // Of the other lines: the products of S11, -S22 and the logarithm, each from its mean, summed from the first point on.
  const use=each.filter(n=>n!==out),sums=Array.from({length:8},()=>new Float64Array(points+1)),rest:Complex[][]=[];
  for(let f=0;f<points;f++){
   const mean=(v:(n:number)=>Complex)=>scale(use.map(v).reduce(add),1/use.length),col=(p:0|1)=>(n:number)=>shift(read[f][n],p),log=(n:number)=>({re:q[n].re[f],im:q[n].im[f]}),by=[col(0),col(1),log].map(v=>({v,mean:mean(v)})),from=(n:number)=>by.map(x=>sub(x.v(n),x.mean));
   const add8=new Array<number>(8).fill(0);for(const n of use){const [a,b,y]=from(n),ab=mul(conjugate(a),b),ay=mul(conjugate(a),y),b2=mul(conjugate(b),y);[a.re*a.re+a.im*a.im,b.re*b.re+b.im*b.im,ab.re,ab.im,ay.re,ay.im,b2.re,b2.im].forEach((x,i)=>{add8[i]+=x})}
   sums.forEach((s,i)=>{s[f+1]=s[f]+add8[i]});rest.push(from(out));
  }
  for(let f=0;f<points;f++){
   const to=Math.min(points,f+BESIDE+1),start=Math.max(0,f-BESIDE),[aa,bb,cr,ci,ar,ai,br,bi]=sums.map(s=>s[to]-s[start]),ab={re:cr,im:ci},y=[{re:ar,im:ai},{re:br,im:bi}],whole=aa+bb,det=aa*bb-cr*cr-ci*ci,[a,b,e]=rest[f];
   // Where all lines look alike, S11 and S22 cannot be told apart, and the smallest terms that fit are taken.
   const x=det>1e-9*whole*whole?[scale(sub(scale(y[0],bb),mul(ab,y[1])),1/det),scale(sub(scale(y[1],aa),mul(conjugate(ab),y[0])),1/det)]:whole>0?[scale(add(scale(y[0],aa),mul(ab,y[1])),1/whole**2),scale(add(mul(conjugate(ab),y[0]),scale(y[1],bb)),1/whole**2)]:[{re:0,im:0},{re:0,im:0}];
   alone+=magnitude(e)**2;helped+=magnitude(sub(e,add(mul(a,x[0]),mul(b,x[1]))))**2;
  }
 }
 return [helped,alone];
}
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
 * files. Where more than that is left (root mean square over frequency) the difference is in the device, and nothing is said.
 *
 * With more than two ports equation 11 holds for every two of them once the whole matrix is freed of its switch terms: then M = D + R (1 - S E)^-1 S T with
 * diagonal D, R, E and T, and where S is symmetric so is (1 - S E)^-1 S (docs/DERIVATIONS.md, 7.2). */
export function switchCheck(pairs:readonly {readonly lines:readonly (NetworkView|Reading)[];readonly gammas?:readonly [NetworkView,NetworkView]|undefined}[],device=false):SwitchFinding{
 const at=(n:NetworkView,i:number)=>sampleScattering(n,i).value,sum={none:0,given:0,swapped:0};type Ways=Record<typeof WAYS[number],Complex[]>;const logged:(Ways&{noise:readonly [number,number]})[]=[];let count=0,files=false,apart=0,most=0,helped=0,alone=0;
 for(const {lines,gammas} of pairs){
  const all=lines.map((l):Reading=>'network' in l?l:{network:l,ports:[0,1],ends:gammas}),last=all[all.length-1],wide=last.network.ports>2,good:{hz:number;read:readonly ComplexMatrix[]}[]=[];
  for(let i=0;i<last.network.freqHz.length;i++)try{
   const read=all.map(l=>at(l.network,i)),g=gammas&&all.map(l=>l.ends!.map(n=>at(n,i)[0][0])),ports=all.map(l=>l.ports);files||=!!g;
   // The other way round, the two ports of the pair change places; those that merely listen stay.
   const turned=g?.map((v,l)=>{const [a,b]=ports[l];return v.map((z,p)=>p===a?v[b]:p===b?v[a]:z)}),ratio=(m:ComplexMatrix,l:number)=>{const [a,b]=ports[l];return div(m[a][b],m[b][a])};
   const way:Ways={none:read.map(ratio),given:g?read.map((m,l)=>ratio(unterminateMultiport(m,g[l]),l)):[],swapped:turned?read.map((m,l)=>ratio(unterminateMultiport(m,turned[l]),l)):[]};
   const left=(c:readonly Complex[])=>{if(!c.length)return 0;const mean=scale(c.reduce(add),1/c.length);return c.reduce((s,r)=>s+magnitude(sub(div(r,mean),{re:1,im:0}))**2,0)},part={none:left(way.none),given:left(way.given),swapped:left(way.swapped)};
   if(WAYS.some(w=>!Number.isFinite(part[w])))continue;
   // A pair that the device hardly joins shows its noise. Equal noise in the readings moves ln(S12/S21) by 1/|S12|²+1/|S21|² of it, so a pair counts by the inverse of that.
   const weak=(l:number)=>{const [a,b]=ports[l];return 1/magnitude(read[l][a][b])**2+1/magnitude(read[l][b][a])**2},weight=wide?1/weak(all.length-1):1;
   for(const w of WAYS)sum[w]+=weight*part[w];count+=weight*lines.length;good.push({hz:last.network.freqHz.at(i)!,read});
   if(!g||!turned)continue;
   const logs=(r:readonly Complex[])=>{const q=r.map(v=>{const x=div(v,r[0]);return {re:Math.log(magnitude(x)),im:Math.atan2(x.im,x.re)}}),mean=scale(q.reduce(add),1/q.length);return q.map(v=>scale(sub(v,mean),Math.sqrt(weight)))},found=WAYS.map(w=>logs(way[w]));
   if(found.flat().every(v=>Number.isFinite(v.re+v.im))){
    // What the files add to that noise, or the change from one order of them to the other.
    const by=[g,turned.map((v,l)=>v.map((z,p)=>sub(z,g[l][p])))].map(q=>Math.max(...read.map((m,l)=>noiseOf(m,q[l],ports[l])/weak(l)))),row=logged[i]??={none:[],given:[],swapped:[],noise:[0,0]};
    WAYS.forEach((w,k)=>row[w].push(...found[k]));logged[i]={...row,noise:[Math.max(row.noise[0],by[0]),Math.max(row.noise[1],by[1])]};
   }
   if(device){const [a,b]=way.given,q=div(b,a);apart+=weight*(Math.log(magnitude(q))**2+Math.atan2(q.im,q.re)**2);most+=weight*read.reduce((s,m,l)=>s+reach(m,g[l],ports[l]),0)**2}
  }catch{/* A masked or singular point says nothing. */}
  if(!device&&!gammas&&!wide&&lines.length>=ENOUGH&&good.length){const [a,b]=lacking(good.map(g=>g.hz),good.map(g=>g.read));helped+=a;alone+=b}
 }
 const spread=(w:typeof WAYS[number])=>count?Math.sqrt(sum[w]/count):NaN;const from=device?{device:true as const}:{};if(!files)return {...(helped<alone?{verdict:'missing' as const}:{}),spread:spread('none'),...from};
 if(device&&apart>most)return {spread:spread('given'),...from};
 const rows=logged.filter(Boolean),than=(w:'none'|'swapped')=>nearer(rows.map(r=>r.given),rows.map(r=>r[w]),rows.map(r=>r.noise[w==='none'?0:1])),[none,swapped]=[than('none'),than('swapped')];
 const verdict=none>1||swapped>1?sum.none<sum.swapped?'worse':'swapped':none< -1&&(swapped< -1||sum.swapped===sum.given)?'fine':undefined;return {...from,...(verdict?{verdict}:{}),spread:spread('given')};
}
