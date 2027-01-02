import {type Complex,add,sub,mul,div,magnitude,sqrt} from '../rf-core/complex';
import {solveComplexMatrix,type ComplexMatrix} from '../rf-core/matrix';
import {solveOnePort,type OnePortTerms} from './one-port';
import {solveKnownThru,type TwelveTerms} from './twelve-term';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
/** As in `one-port.ts`. Files have 16 ports at most. */
const SMALL=1e-12,PAIRS=15;
/** Error terms of an N-port analyser. `tracking[i][j]` is seen at port i while port j drives. */
export interface MultiportTerms{readonly ports:readonly (OnePortTerms&{loadMatch:Complex})[];readonly tracking:ComplexMatrix}
const transpose=(m:ComplexMatrix)=>m[0].map((_,j)=>m.map(r=>r[j]));
/** Combine port 1 with every other port (1-2, 1-3, 1-4). Leakage is taken as zero.
 * Every port p is a source and a receiver: T[i][k] = (receiver i)(source k), and both of port p together are
 * u[p] = ER + ED (EL - ES), including its change of termination (R. B. Marks, 50th ARFTG Conference Digest, 1997, pp. 115-126,
 * 10.1109/ARFTG.1997.327265). So for the paths that have no thru
 *   T[i][k] T[k][i] = u[i] u[k]   and   T[i][k] / T[k][i] = T[i][1] T[1][k] / (T[1][i] T[k][1]),
 * and their product is the square of T[i][k]; the root is the one closer to T[i][1] T[1][k] / u[1]. That last form alone is exact too,
 * but a wrong length or loss of a thru enters it twice, and here it cancels. */
export function starTerms(pairs:readonly TwelveTerms[]):MultiportTerms{
 if(!pairs.length||pairs.length>PAIRS)throw Error('需要埠 1 與其他各埠的直通');
 const n=pairs.length+1,f=pairs[0].forward,mean=(pick:(p:TwelveTerms)=>Complex)=>{const t=pairs.reduce((s,p)=>add(s,pick(p)),zero);return {re:t.re/pairs.length,im:t.im/pairs.length};};
 const first={directivity:f.directivity,sourceMatch:f.sourceMatch,reflectionTracking:f.reflectionTracking,loadMatch:mean(p=>p.reverse.loadMatch)};
 const ports=[first,...pairs.map(p=>({directivity:p.reverse.directivity,sourceMatch:p.reverse.sourceMatch,reflectionTracking:p.reverse.reflectionTracking,loadMatch:p.forward.loadMatch}))];
 const both=ports.map(p=>add(p.reflectionTracking,mul(p.directivity,sub(p.loadMatch,p.sourceMatch)))),weak=both.findIndex(u=>magnitude(u)<SMALL);if(weak>=0)throw Error(`埠 ${weak+1} 的追蹤過小`);
 const out=(i:number)=>pairs[i-1].forward.transmissionTracking,back=(k:number)=>pairs[k-1].reverse.transmissionTracking;
 const path=(i:number,k:number)=>{const near=div(mul(back(k),out(i)),both[0]),t=sqrt(mul(mul(both[i],both[k]),div(mul(out(i),back(k)),mul(back(i),out(k)))));return magnitude(sub(t,near))<=magnitude(add(t,near))?t:{re:-t.re,im:-t.im}};
 const tracking=Array.from({length:n},(_,i)=>Array.from({length:n},(_,k)=>i===k?one:k===0?out(i):i===0?back(k):path(i,k)));
 return {ports,tracking};
}
/** For every driven port write the waves at the device, then solve S A = B. */
export function correctMultiport(m:ComplexMatrix,t:MultiportTerms):Complex[][]{
 const n=t.ports.length;if(m.length!==n||m.some(r=>r.length!==n))throw Error('埠數不符');
 const a:Complex[][]=[],b:Complex[][]=[];
 for(let i=0;i<n;i++){a.push([]);b.push([]);for(let j=0;j<n;j++){
  const p=t.ports[i],out=i===j?div(sub(m[i][i],p.directivity),p.reflectionTracking):div(m[i][j],t.tracking[i][j]);
  b[i].push(out);a[i].push(i===j?add(one,mul(p.sourceMatch,out)):mul(p.loadMatch,out));
 }}
 return transpose(solveComplexMatrix(transpose(a),transpose(b)).value);
}
/** Remove the receiver terminations. `gamma[i]` is a_i/b_i at port i while another port drives. */
export function unterminateMultiport(m:ComplexMatrix,gamma:readonly Complex[]):Complex[][]{
 if(gamma.length!==m.length)throw Error('每個埠都要有切換項');
 const a=m.map((r,i)=>r.map((v,j)=>i===j?one:mul(gamma[i],v)));
 return transpose(solveComplexMatrix(transpose(a),transpose(m)).value);
}
/** Express any solved two-port correction as error terms. A diagonal reading corrects to a
 * diagonal device, so three probes give each port, and one real standard gives the paths. Any three different numbers would do, as the relation has
 * three unknowns and holds exactly. These are our own, apart from each other and of the size of real readings (docs/DERIVATIONS.md, 6). */
export function termsOfCorrection(apply:(m:ComplexMatrix)=>ComplexMatrix,thru:ComplexMatrix):TwelveTerms{
 const probes:Complex[]=[{re:.4,im:0},{re:-.3,im:.35},{re:-.25,im:-.4}],read=probes.map(p=>apply([[p,zero],[zero,p]]));
 const port=(i:0|1)=>solveOnePort(read.map(s=>s[i][i]),probes).terms;
 return solveKnownThru(port(0),port(1),apply(thru),thru,{forward:zero,reverse:zero});
}
