import {type Complex,add,magnitude,mul,scale,sub} from '../rf-core/complex';
import {solveComplexMatrix,type ComplexMatrix} from '../rf-core/matrix';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
/** A corrected two-port reading between two ports of a device with more of them, from 0. */
export interface PairReading{readonly ports:readonly [number,number];readonly s:ComplexMatrix}
/** How far the values are apart that several files give for the same reflection, at most. */
export interface JoinedPairs{readonly s:Complex[][];/** For each port. Nothing for a port that is in one file only. */readonly spread:readonly (number|undefined)[]}
const transpose=(m:ComplexMatrix)=>m[0].map((_,j)=>m.map(r=>r[j]));
/** S -> S (1 - G S)^-1, with G diagonal: the same device in waves a - G b and b. */
const shifted=(s:ComplexMatrix,g:readonly Complex[]):Complex[][]=>{const n=s.length,a=s.map((r,i)=>r.map((v,j)=>sub(i===j?one:zero,mul(g[i],v))));if(a.length!==n)throw Error('埠數不符');return transpose(solveComplexMatrix(transpose(a),transpose(s)).value)};
/** One matrix of an n-port device from two-port files of all its pairs of ports, four ports from six files. In each file the ports that were not connected to
 * the analyzer stood on terminations; `ends[p]` is what the one at port p reflects, the same one in every file.
 *
 * With a' = a - G b in place of a, an idle port sends nothing: a' = 0. So the file of the ports i and j holds a 2 x 2 block of S' = S (1 - G S)^-1, after the same
 * change of waves at i and j, and S = S' (1 + G S')^-1 takes all of it back. Nothing is neglected. That files between known loads give the matrix exactly is from J. C. Tippet
 * and R. A. Speciale, IEEE Trans. Microw. Theory Tech. 30(5), 1982, pp. 661-666, 10.1109/TMTT.1982.1131118, who bring every file to the impedance of the loads;
 * their form has no value for a load that reflects everything (B. Will, I. Rolfes and B. Schiek, Adv. Radio Sci. 5, 2007, pp. 13-17, 10.5194/ars-5-13-2007). These
 * waves do, and are ours (docs/DERIVATIONS.md, 7.3).
 *
 * A reflection is in n - 1 files. The mean is taken, and how far they are apart tells whether the terminations are what they are said to be. */
export function joinPairs(ports:number,files:readonly PairReading[],ends:readonly Complex[]):JoinedPairs{
 if(!Number.isInteger(ports)||ports<3||ends.length!==ports)throw Error('要有三埠以上，每一埠都要有終端的反射');
 const made:(Complex|undefined)[][]=Array.from({length:ports},()=>Array(ports).fill(undefined)),own:Complex[][]=ends.map(()=>[]);
 for(const {ports:[i,j],s} of files){
  if(i===j||[i,j].some(p=>!Number.isInteger(p)||p<0||p>=ports)||s.length!==2)throw Error('檔案的埠號不對');if(made[i][j])throw Error(`埠 ${i+1} 和埠 ${j+1} 的檔案有兩個`);
  const q=shifted(s,[ends[i],ends[j]]);made[i][j]=q[0][1];made[j][i]=q[1][0];own[i].push(q[0][0]);own[j].push(q[1][1]);
 }
 made.forEach((r,i)=>r.forEach((v,j)=>{if(i!==j&&!v)throw Error(`還差埠 ${i+1} 和埠 ${j+1} 的檔案`)}));
 const whole=made.map((r,i)=>r.map((v,j)=>i===j?scale(own[i].reduce(add),1/own[i].length):v!));
 return {s:shifted(whole,ends.map(g=>scale(g,-1))),spread:own.map(v=>v.length<2?undefined:Math.max(...v.flatMap(a=>v.map(b=>magnitude(sub(a,b))))))};
}
