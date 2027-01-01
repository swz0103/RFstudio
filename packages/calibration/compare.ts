import {add,conjugate,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import {solveComplexMatrix,type ComplexMatrix} from '../rf-core/matrix';
import type {Network} from '../model/network';
import {lineImpedance} from './line-impedance';
import {seriesPart,type SeriesPart} from './series-part';
import {lineOf,outcomeNetwork,runCalibration,withDevice,type Job,type Outcome,type Pick,type Row} from './workflow';
/* Every method the files allow, held against the calibration with transmission lines.
 *   D. F. Williams, R. B. Marks and A. Davidson, "Comparison of on-wafer calibrations," 38th ARFTG Conf. Dig., 1991,
 *   pp. 68-81, 10.1109/ARFTG.1991.324040. The numbers of the equations are those of the paper.
 * Two calibrations of the same readings differ by one matrix on either side of the device. From these follows how far
 * apart the two can be for any passive device, not only for the one that was measured. The lines are the benchmark,
 * because their calibration measures the wave parameters of the line itself when the same lines and transitions are
 * used for the device. How close a device comes to a value that is expected of it is never looked at. */
export interface Entry{readonly key:string;readonly job:Job;/** It needs a value that none of the files gives, such as an ideal open or the impedance of a line that no load tells. */readonly given:boolean;/** The calibration with all of the lines. */readonly benchmark?:boolean|undefined;/** It uses lines of the benchmark: that shows how well they repeat, not how good the method is. */readonly shares?:boolean|undefined}
export interface Deviation{readonly hz:readonly number[];/** Largest difference for any passive device (19): of a reflection, or of a transmission relative to itself. */readonly most:readonly number[];/** The lines are told apart at this frequency. */readonly clear:readonly boolean[];/** How much further from the analyzer the planes of this method are (13), as the time a wave takes. That is taken out of `most`. */readonly seconds:number}
export interface Compared{readonly key:string;readonly outcome?:Outcome|undefined;/** Why there is no result. */readonly reason?:string|undefined;readonly part?:SeriesPart|undefined;readonly deviation?:Deviation|undefined;readonly shares?:boolean|undefined}
export interface Comparison{readonly rows:readonly Compared[];/** The calibration with the lines, when it could be solved. */readonly benchmark?:string|undefined;/** The device of the others is held against this one: the benchmark, or the first that needs least from outside. */readonly lead?:string|undefined;/** Highest frequency that all of them have. */readonly top:number}
type Solved=Extract<Row,{s:ComplexMatrix}>;
const solved=(o:Outcome)=>o.rows.filter((r):r is Solved=>'s' in r);
/** Largest difference of two results of one device, over the frequencies both have up to `top`. */
export function distance(a:Outcome,b:Outcome,top=Infinity):number|undefined{
 const other=new Map(solved(b).map(r=>[r.hz,r.s]));let most:number|undefined;for(const r of solved(a)){const q=other.get(r.hz);if(q&&r.hz<=top)r.s.forEach((v,i)=>v.forEach((c,j)=>{most=Math.max(most??0,magnitude(sub(c,q[i][j])))}))}
 return most;
}
/** Largest deviation up to a frequency, where the lines are told apart. */
export function largest(d:Deviation|undefined,top=Infinity):number|undefined{let most:number|undefined;d?.most.forEach((e,k)=>{if(d.clear[k]&&d.hz[k]<=top)most=Math.max(most??0,e)});return most}
/** The method that comes closest to the benchmark, of those that do without its lines. */
export function closest(d:Comparison,top=Infinity):Compared|undefined{let best:Compared|undefined,least=Infinity;for(const r of d.rows){const e=r.key===d.benchmark||r.shares?undefined:largest(r.deviation,top);if(e!==undefined&&e<least){least=e;best=r}}return best}

const one:Complex={re:1,im:0},zero:Complex={re:0,im:0},half=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}};
const product=(a:ComplexMatrix,b:ComplexMatrix):Complex[][]=>a.map(r=>[0,1].map(j=>add(mul(r[0],b[0][j]),mul(r[1],b[1][j])))),determinant=([[a,b],[c,d]]:ComplexMatrix)=>sub(mul(a,d),mul(b,c)),inverse=(m:ComplexMatrix):Complex[][]=>{const [[a,b],[c,d]]=m,n=determinant(m);return [[div(d,n),div(scale(b,-1),n)],[div(scale(c,-1),n),div(a,n)]]},times=(m:ComplexMatrix,v:Complex):Complex[][]=>m.map(r=>r.map(c=>mul(c,v)));
/** Cascade matrix (2). */
const cascade=([[a,b],[c,d]]:ComplexMatrix):Complex[][]=>times([[sub(mul(b,c),mul(a,d)),a],[scale(d,-1),one]],div(one,c));
/** Rows and columns in the other order: what turns a matrix round for the second port. */
const turned=([[a,b],[c,d]]:ComplexMatrix):ComplexMatrix=>[[d,c],[b,a]];
/** X and Y of (3) from the same devices corrected twice: T(method) = X T(benchmark) Ȳ, where Ȳ is the inverse of Y with
 * rows and columns in the other order. X belongs to a reciprocal network; three devices that differ in their reflections
 * tell the rest. */
export function relation(method:readonly ComplexMatrix[],benchmark:readonly ComplexMatrix[]):{x:ComplexMatrix;y:ComplexMatrix}{
 const m=method.map(cascade),b=benchmark.map(cascade),from=inverse(m[0]),to=inverse(b[0]),rows:Complex[][]=[],right:Complex[]=[];
 // A X = X B, where A and B belong to one device after the first taken back; the last element of X is 1 until the end.
 for(let k=1;k<m.length;k++){const A=product(m[k],from),B=product(b[k],to);for(const i of [0,1])for(const j of [0,1]){const r=[zero,zero,zero,zero];for(const q of [0,1]){r[2*q+j]=add(r[2*q+j],A[i][q]);r[2*i+q]=sub(r[2*i+q],B[q][j])}rows.push(r.slice(0,3));right.push(scale(r[3],-1))}}
 const normal=[0,1,2].map(i=>[0,1,2].map(j=>rows.reduce((s,r)=>add(s,mul(conjugate(r[i]),r[j])),zero))),by=[0,1,2].map(i=>[rows.reduce((s,r,k)=>add(s,mul(conjugate(r[i]),right[k])),zero)]),[[x0],[x1],[x2]]=solveComplexMatrix(normal,by).value;
 const raw=[[x0,x1],[x2,one]],x=times(raw,div(one,half(determinant(raw))));return {x,y:turned(product(from,product(x,b[0])))};
}
/** The benchmark brought to the reference impedance `ohms` and to planes further out by `turn` = γ(l − l0) (7), (8). */
export function reference(ohms:number,line:Complex,turn:Complex):ComplexMatrix{
 const z:Complex={re:ohms,im:0},g=div(sub(z,line),add(z,line)),n=div(one,half(sub(one,mul(g,g)))),e=Math.exp(-turn.re),out:Complex={re:e*Math.cos(turn.im),im:-e*Math.sin(turn.im)},back=div(one,out);return times([[out,mul(g,out)],[mul(g,back),back]],n);
}
/** Worst case for any passive device (14) to (19). */
export function bound(x:ComplexMatrix,y:ComplexMatrix,r:ComplexMatrix):number{
 let X=product(x,r),Y=product(y,r);if(X[1][1].re<0){X=times(X,{re:-1,im:0});Y=times(Y,{re:-1,im:0})}
 const far=(a:Complex,b:Complex)=>magnitude(sub(a,b)),[xo,xi,yo,yi]=[X[0][1],X[1][0],Y[0][1],Y[1][0]].map(magnitude);
 return Math.max(far(X[0][0],X[1][1])+xi+xo+yi,far(Y[0][0],X[1][1])+xi+yi,far(X[0][0],Y[1][1])+yi+xi,far(Y[0][0],Y[1][1])+yi+yo+xi);
}
/** Reading of the thru, and the same with more reflection at either end. None of them is a real board: they only carry
 * what a calibration does to a reading, which is the same for all readings. */
function probes(j:Job):Pick[]{
 const p='thru' in j?Array.isArray(j.thru)?(j.thru as readonly Pick[])[0]:j.thru as Pick:(j as Extract<Job,{method:'trl'|'mtrl'}>).lines[0].picks[0],n=p.network,[a,b]=p.ports,hz=Float64Array.from({length:n.freqHz.length},(_,k)=>n.freqHz.at(k)!),q=n.ports;
 return [[0,0],[.4,0],[0,.4]].map((more,at)=>{
  const data=new Float64Array(8*hz.length),mask=new Uint8Array(4*hz.length);hz.forEach((_,k)=>[[a,a],[a,b],[b,a],[b,b]].forEach(([i,m],c)=>{const from=k*q*q+i*q+m;data[8*k+2*c]=n.data.at(2*from)!+(c===0?more[0]:c===3?more[1]:0);data[8*k+2*c+1]=n.data.at(2*from+1)!;mask[4*k+c]=n.mask.at(from)!}));
  const network:Network={ports:2,waveDef:'power',freqHz:hz,data,mask,z0:[{...n.z0[a]},{...n.z0[b]}],sourceId:n.sourceId+'#probe'+at};return {network,ports:[0,1]};
 });
}
type LineJob=Extract<Job,{method:'trl'|'mtrl'}>;
interface Seen{readonly hz:number;readonly s:readonly ComplexMatrix[];readonly gamma?:Complex|undefined;readonly clear:boolean}
/** Each probe after one calibration, at the frequencies where all of them came out. */
async function seen(j:Job,parts:readonly Pick[],pause:()=>Promise<void>):Promise<Seen[]>{
 const runs:Outcome[]=[];for(const p of parts)runs.push(await runCalibration(withDevice(j,p),pause));const at=runs.slice(1).map(o=>new Map(solved(o).map(r=>[r.hz,r.s])));
 return solved(runs[0]).flatMap(r=>{const s=at.map(m=>m.get(r.hz));return s.every(v=>v!==undefined)?[{hz:r.hz,s:[r.s,...s as ComplexMatrix[]],gamma:r.gamma,clear:!r.weak}]:[]});
}
/** How far a method is from the lines. `line` is their impedance at a frequency, `ohms` the reference of the results. */
export function deviate(method:readonly Seen[],lines:readonly Seen[],ohms:number,line:(r:Seen)=>Complex):Deviation|undefined{
 const other=new Map(method.map(r=>[r.hz,r.s])),points=lines.flatMap(r=>{const s=other.get(r.hz);if(!s||!r.gamma)return [];try{return [{r,gamma:r.gamma,...relation(s,r.s)}]}catch{/* No value at this frequency. */return []}});if(!points.length)return undefined;
 // (10), (12) and (13): the phase between the planes, followed upwards from 0 Hz. Weighted by the phase of the line per
 // length, the mean length is the sum of the one over the sum of the other.
 const phase=(m:ComplexMatrix)=>{const q=div(m[0][0],m[1][1]);return Math.atan2(q.im,q.re)},was=[0,0];let sum=0,all=0;
 for(const p of points){if(!p.r.clear)continue;[p.x,p.y].forEach((m,k)=>{const a=phase(m);was[k]=a-2*Math.PI*Math.round((a-was[k])/(2*Math.PI));sum+=was[k]/4});all+=p.gamma.im}
 const length=all?sum/all:0,last=points[points.length-1];
 return {hz:points.map(p=>p.r.hz),most:points.map(p=>bound(p.x,p.y,reference(ohms,line(p.r),scale(p.gamma,length)))),clear:points.map(p=>p.r.clear),seconds:length*last.gamma.im/(2*Math.PI*last.r.hz)};
}
export async function compareMethods(entries:readonly Entry[],pause:()=>Promise<void>=async()=>{},progress:(done:number)=>boolean=()=>true):Promise<Comparison|undefined>{
 const first=entries.find(e=>e.benchmark),rows:{entry:Entry;outcome?:Outcome;reason?:string;part?:SeriesPart|undefined;deviation?:Deviation|undefined}[]=[],steps=entries.length*(first?2:1);let done=0;
 for(const entry of entries){
  if(!progress(done++/steps))return undefined;
  try{
   const outcome=await runCalibration(entry.job,pause);if(!solved(outcome).length)throw Error(outcome.rows.flatMap(r=>'reason' in r?[r.reason]:[])[0]??'沒有共同的頻率點');
   rows.push({entry,outcome,part:outcome.ports===2?seriesPart(outcomeNetwork(outcome)):undefined});await pause();
  }catch(e){rows.push({entry,reason:(e as Error).message})}
 }
 const held=rows.find(r=>r.entry===first&&r.outcome),job=held?.entry.job as LineJob|undefined;
 if(job){
  // The lines by themselves: relative to their own impedance, with the planes in the middle of the thru.
  const parts=probes(job),z=held!.outcome!.z0,own=lineOf(job),lines=await seen({...job,load:undefined,lineOhms:undefined,plane:'thru-midpoint'},parts,pause),line=(r:Seen):Complex=>typeof own==='object'?lineImpedance(r.gamma!,r.hz,own.farads):{re:job.lineOhms??z,im:0};
  for(const r of rows){if(!progress(done++/steps))return undefined;if(r!==held&&r.outcome)try{r.deviation=deviate(await seen(r.entry.job,parts,pause),lines,z,line)}catch{/* This method cannot be held against the lines. */}}
 }
 const fine=rows.filter(r=>r.outcome),lead=held??fine.find(r=>!r.entry.given)??fine[0];
 return {rows:rows.map(({entry,...r})=>({key:entry.key,shares:entry.shares,...r})),benchmark:held?.entry.key,lead:lead?.entry.key,top:fine.length?Math.min(...fine.map(r=>solved(r.outcome!).at(-1)!.hz)):0};
}
