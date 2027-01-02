import {type Complex,add,sub,mul,div,magnitude,scale,sqrt} from '../rf-core/complex';
import {solveComplexMatrix,type ComplexMatrix} from '../rf-core/matrix';
import {solveOnePort,type OnePortTerms} from './one-port';
import {solveKnownThru,type TwelveTerms} from './twelve-term';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
/** As in `one-port.ts`. Files have 16 ports at most. */
const SMALL=1e-12,PAIRS=15;
/** Error terms of an N-port analyser. `tracking[i][j]` is seen at port i while port j drives. */
export interface MultiportTerms{readonly ports:readonly (OnePortTerms&{loadMatch:Complex})[];readonly tracking:ComplexMatrix}
const transpose=(m:ComplexMatrix)=>m[0].map((_,j)=>m.map(r=>r[j]));
/** A thru between two ports, with its error terms; the first port is the one that sends in `forward`. */
export interface Joint{readonly between:readonly [number,number];readonly terms:TwelveTerms}
/** Steps from port to port, from every port to every other one, when these pairs join all n of them and none is joined twice; else nothing. */
export function joined(n:number,pairs:readonly (readonly [number,number])[]):number[][][]|undefined{
 if(pairs.length!==n-1||pairs.some(p=>p[0]===p[1]||p.some(q=>!Number.isInteger(q)||q<0||q>=n)))return undefined;
 const ways=Array.from({length:n},(_,from)=>{const way:number[][]=[];way[from]=[from];for(let k=1;k<n;k++)for(const [a,b] of pairs)for(const [p,q] of [[a,b],[b,a]])if(way[p]&&!way[q])way[q]=[...way[p],q];return way});
 return ways[0].filter(w=>w).length===n?ways:undefined;
}
/** Error terms of all ports from thrus that join them, whichever pairs these are, and whether they were known or only reciprocal. Leakage is taken as zero.
 * Every port p is a source and a receiver: T[i][k] = (receiver i)(source k), and both of port p together are
 * u[p] = ER + ED (EL - ES), including its change of termination (R. B. Marks, 50th ARFTG Conference Digest, 1997, pp. 115-126,
 * 10.1109/ARFTG.1997.327265). So for the paths that have no thru, with the ports p, q, ... between them,
 *   T[i][k] T[k][i] = u[i] u[k]   and   T[i][k] / T[k][i] = T[i][p] T[p][q] ... T[z][k] / (T[p][i] T[q][p] ... T[k][z]),
 * and their product is the square of T[i][k]; the root is the one closer to T[i][p] T[p][q] ... T[z][k] / (u[p] u[q] ... u[z]). That last form alone is exact
 * too, but a wrong length or loss of a thru enters it in full, and here it cancels. A port that several thrus reach has the mean of their load matches. */
export function treeTerms(n:number,pairs:readonly Joint[]):MultiportTerms{
 const ways=n-1<=PAIRS?joined(n,pairs.map(p=>p.between)):undefined;if(!ways)throw Error('直通要把每一埠都連起來，而且不多不少');
 const direct:Complex[][]=Array.from({length:n},()=>[]),seen:Complex[][]=Array.from({length:n},()=>[]),own:OnePortTerms[]=[];
 for(const {between:[a,b],terms:{forward:f,reverse:r}} of pairs){direct[b][a]=f.transmissionTracking;direct[a][b]=r.transmissionTracking;seen[b].push(f.loadMatch);seen[a].push(r.loadMatch);own[a]??=f;own[b]??=r}
 const ports=own.map(({directivity,sourceMatch,reflectionTracking},p)=>({directivity,sourceMatch,reflectionTracking,loadMatch:scale(seen[p].reduce(add),1/seen[p].length)}));
 const both=ports.map(p=>add(p.reflectionTracking,mul(p.directivity,sub(p.loadMatch,p.sourceMatch)))),weak=both.findIndex(u=>magnitude(u)<SMALL);if(weak>=0)throw Error(`埠 ${weak+1} 的追蹤過小`);
 const path=(i:number,k:number)=>{
  // From k, which sends, to i.
  const way=ways[k][i];let there=one,back=one,near=one;for(let q=1;q<way.length;q++){const to=way[q],from=way[q-1];there=mul(there,direct[to][from]);back=mul(back,direct[from][to]);near=q>1?div(mul(near,direct[to][from]),both[from]):direct[to][from]}
  const t=sqrt(mul(mul(both[i],both[k]),div(there,back)));return magnitude(sub(t,near))<=magnitude(add(t,near))?t:{re:-t.re,im:-t.im};
 };
 return {ports,tracking:Array.from({length:n},(_,i)=>Array.from({length:n},(_,k)=>i===k?one:direct[i][k]??path(i,k)))};
}
/** The same when port 1 is joined with every other port (1-2, 1-3, 1-4). */
export const starTerms=(pairs:readonly TwelveTerms[]):MultiportTerms=>{if(!pairs.length)throw Error('需要埠 1 與其他各埠的直通');return treeTerms(pairs.length+1,pairs.map((terms,k)=>({between:[0,k+1],terms})))};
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
