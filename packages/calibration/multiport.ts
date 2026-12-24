import {type Complex,add,sub,mul,div,magnitude} from '../rf-core/complex';
import {solveComplexMatrix,type ComplexMatrix} from '../rf-core/matrix';
import {solveOnePort,type OnePortTerms} from './one-port';
import {solveKnownThru,type TwelveTerms} from './twelve-term';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
/** Error terms of an N-port analyser. `tracking[i][j]` is seen at port i while port j drives. */
export interface MultiportTerms{readonly ports:readonly (OnePortTerms&{loadMatch:Complex})[];readonly tracking:ComplexMatrix}
const transpose=(m:ComplexMatrix)=>m[0].map((_,j)=>m.map(r=>r[j]));
/** Combine port 1 with every other port (1-2, 1-3, 1-4). The remaining paths follow from
 * T[i][k] = T[1][k] T[i][1] / (ER1 + ED1 (EL1 - ES1)): the denominator is port 1 acting as
 * source and as receiver at once, including its change of termination. Leakage is taken as zero. */
export function starTerms(pairs:readonly TwelveTerms[]):MultiportTerms{
 if(!pairs.length||pairs.length>15)throw Error('需要埠 1 與其他各埠的直通');
 const n=pairs.length+1,f=pairs[0].forward,mean=(pick:(p:TwelveTerms)=>Complex)=>{const t=pairs.reduce((s,p)=>add(s,pick(p)),zero);return {re:t.re/pairs.length,im:t.im/pairs.length};};
 const first={directivity:f.directivity,sourceMatch:f.sourceMatch,reflectionTracking:f.reflectionTracking,loadMatch:mean(p=>p.reverse.loadMatch)};
 const ports=[first,...pairs.map(p=>({directivity:p.reverse.directivity,sourceMatch:p.reverse.sourceMatch,reflectionTracking:p.reverse.reflectionTracking,loadMatch:p.forward.loadMatch}))];
 const common=add(first.reflectionTracking,mul(first.directivity,sub(first.loadMatch,first.sourceMatch)));
 if(magnitude(common)<1e-12)throw Error('埠 1 的追蹤過小');
 const tracking=Array.from({length:n},(_,i)=>Array.from({length:n},(_,k)=>i===k?one:k===0?pairs[i-1].forward.transmissionTracking:i===0?pairs[k-1].reverse.transmissionTracking:div(mul(pairs[k-1].reverse.transmissionTracking,pairs[i-1].forward.transmissionTracking),common)));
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
/** The inverse, used by the checks: what the analyser would read for a device S. */
export function embedMultiport(s:ComplexMatrix,t:MultiportTerms):Complex[][]{
 const n=t.ports.length,out=Array.from({length:n},()=>Array.from({length:n},()=>zero));
 for(let j=0;j<n;j++){
  // b = S a, a = G b + e_j  ->  (I - S G) b = S e_j
  const g=(i:number)=>i===j?t.ports[i].sourceMatch:t.ports[i].loadMatch;
  const b=solveComplexMatrix(s.map((r,i)=>r.map((v,k)=>sub(i===k?one:zero,mul(v,g(k))))),s.map(r=>[r[j]])).value;
  for(let i=0;i<n;i++)out[i][j]=i===j?add(t.ports[i].directivity,mul(t.ports[i].reflectionTracking,b[i][0])):mul(t.tracking[i][j],b[i][0]);
 }
 return out;
}
/** Remove the receiver terminations. `gamma[i]` is a_i/b_i at port i while another port drives. */
export function unterminateMultiport(m:ComplexMatrix,gamma:readonly Complex[]):Complex[][]{
 if(gamma.length!==m.length)throw Error('每個埠都要有切換項');
 const a=m.map((r,i)=>r.map((v,j)=>i===j?one:mul(gamma[i],v)));
 return transpose(solveComplexMatrix(transpose(a),transpose(m)).value);
}
/** Express any solved two-port correction as error terms. A diagonal reading corrects to a
 * diagonal device, so three probes give each port, and one real standard gives the paths. */
export function termsOfCorrection(apply:(m:ComplexMatrix)=>ComplexMatrix,thru:ComplexMatrix):TwelveTerms{
 const probes:Complex[]=[{re:.4,im:0},{re:-.3,im:.35},{re:-.25,im:-.4}],read=probes.map(p=>apply([[p,zero],[zero,p]]));
 const port=(i:0|1)=>solveOnePort(read.map(s=>s[i][i]),probes).terms;
 return solveKnownThru(port(0),port(1),apply(thru),thru,{forward:zero,reverse:zero});
}
