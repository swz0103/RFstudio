import {add,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {scatteringToAbcd} from '../rf-core/two-port';
import {checkLines,lineError,type LineCheck} from './line-check';
import {seriesPart,type SeriesPart} from './series-part';
import {outcomeNetwork,runCalibration,withDevice,type Job,type Outcome,type Pick,type Row} from './workflow';
/* Every method the files allow, side by side. What decides is how well each one corrects lines it has not used, and
 * what it takes for granted; never how close the device comes to a value that is expected of it. */
export interface Entry{readonly key:string;readonly job:Job;/** Lines that this method leaves over. */readonly lines:readonly Pick[];/** How many kinds of standard it rests on. */readonly boards:number;/** It needs a value that none of the files gives, such as an ideal open or the impedance of a line that no load tells. */readonly given:boolean;/** There are lines, but this method has used them. */readonly used?:boolean|undefined}
export interface Compared{readonly key:string;readonly outcome?:Outcome|undefined;/** Why there is no result. */readonly reason?:string|undefined;readonly part?:SeriesPart|undefined;readonly check?:LineCheck|undefined;
 /** Error of the unused lines up to `top`. */readonly error?:number|undefined;/** Distance of the S-parameters from those of `lead`, over the same band. */readonly apart?:number|undefined}
export interface Comparison{readonly rows:readonly Compared[];/** Top of the band in which the errors are compared: the highest limit among methods that need no value from outside the files, or among all when there is none of those; 0 when nothing passes. */readonly top:number;readonly best?:string|undefined;/** The others are held against this one: the best, or the first that needs least from outside. */readonly lead?:string|undefined;
 /** The load of LRM worked out in a second way, from the lines, and how far that moves the device. */readonly second?:{readonly apart:number}|undefined}
type Solved=Extract<Row,{s:ComplexMatrix}>;
const solved=(o:Outcome)=>o.rows.filter((r):r is Solved=>'s' in r);
/** Points that all of the lines have. */
function shared(lines:readonly Outcome[]):Solved[][]{const at=lines.map(l=>new Map(solved(l).map(r=>[r.hz,r])));return at.map(m=>[...m.values()].filter(r=>at.every(o=>o.has(r.hz))))}
/** Root mean square distance of two results, over the frequencies both have up to `top`. */
export function distance(a:Outcome,b:Outcome,top:number):number|undefined{
 const other=new Map(solved(b).map(r=>[r.hz,r.s]));let sum=0,n=0;for(const r of solved(a)){const q=other.get(r.hz);if(!q||r.hz>top)continue;r.s.forEach((v,i)=>v.forEach((c,j)=>{sum+=(c.re-q[i][j].re)**2+(c.im-q[i][j].im)**2;n++}))}
 return n?Math.sqrt(sum/n):undefined;
}
/** Two errors closer than this are taken as equal; then the method with fewer boards is the better one. */
const LEVEL=1.1;
/** Errors below this one are none at all: no board is made that well. It is also the smallest one that is shown. */
export const NONE=1e-4;
export function recommended(rows:readonly Judged[]):string|undefined{
 const tested=rows.filter(r=>r.error!==undefined&&r.limit>0),own=tested.filter(r=>!r.given),from=own.length?own:tested;if(!from.length)return undefined;
 const least=Math.min(...from.map(r=>r.error!));return from.filter(r=>r.error!<=Math.max(least*LEVEL,NONE)).sort((a,b)=>a.boards-b.boards||a.error!-b.error!)[0].key;
}
interface Judged{readonly key:string;readonly error?:number|undefined;readonly limit:number;readonly given:boolean;readonly boards:number}
export async function compareMethods(entries:readonly Entry[],pause:()=>Promise<void>=async()=>{},progress:(done:number)=>boolean=()=>true):Promise<Comparison|undefined>{
 const rows:{entry:Entry;outcome?:Outcome;reason?:string;part?:SeriesPart|undefined;lines:Solved[][];check?:LineCheck}[]=[],steps=entries.reduce((n,e)=>n+1+e.lines.length,0);let done=0;
 for(const entry of entries){
  if(!progress(done++/steps))return undefined;
  try{
   const outcome=await runCalibration(entry.job,pause);if(!solved(outcome).length)throw Error(outcome.rows.flatMap(r=>'reason' in r?[r.reason]:[])[0]??'沒有共同的頻率點');
   const lines:Outcome[]=[];for(const l of entry.lines){if(!progress(done++/steps))return undefined;lines.push(await runCalibration(withDevice(entry.job,l),pause))}
   const each=lines.length?shared(lines):[];rows.push({entry,outcome,part:outcome.ports===2?seriesPart(outcomeNetwork(outcome)):undefined,lines:each,...(each[0]?.length>=8?{check:checkLines(each,outcome.z0)}:{})});await pause();
  }catch(e){rows.push({entry,reason:(e as Error).message,lines:[]})}
 }
 const own=rows.filter(r=>!r.entry.given&&r.check?.limit),top=Math.max(0,...(own.length?own:rows).map(r=>r.check?.limit??0)),errors=rows.map(r=>r.check&&top?lineError(r.lines,r.outcome!.z0,top):undefined),best=recommended(rows.map((r,i)=>({key:r.entry.key,error:errors[i],limit:r.check?.limit??0,given:r.entry.given,boards:r.entry.boards}))),solvedRows=rows.filter(r=>r.outcome),first=solvedRows.find(r=>r.entry.key===best)??solvedRows.find(r=>!r.entry.given)??solvedRows[0],lead=first?.outcome;
 const band=top||Infinity;let second:Comparison['second'];const lrm=rows.find(r=>r.entry.job.method==='lrm'&&r.outcome&&r.entry.lines.length);
 if(lrm)try{const o=await withLoadFromLines(lrm.entry,pause),apart=o&&distance(o,lrm.outcome!,band);if(apart!==undefined)second={apart}}catch{/* Lines too short or too alike: there is no second way. */}
 return {rows:rows.map((r,i)=>({key:r.entry.key,outcome:r.outcome,reason:r.reason,part:r.part,check:r.check,error:errors[i],apart:lead&&r.outcome&&r.outcome!==lead?distance(r.outcome,lead,band):undefined})),top,best,lead:first?.entry.key,second};
}
/** Least squares polynomial through complex values, x from 0 to 1. */
function polynomial(x:readonly number[],y:readonly Complex[],degree:number):(x:number)=>Complex{
 const n=degree+1,m=Array.from({length:n},(_,i)=>[...Array.from({length:n},(_,j)=>x.reduce((s,v)=>s+v**(i+j),0)),x.reduce((s,v,k)=>s+v**i*y[k].re,0),x.reduce((s,v,k)=>s+v**i*y[k].im,0)]);
 for(let i=0;i<n;i++){let p=i;for(let k=i+1;k<n;k++)if(Math.abs(m[k][i])>Math.abs(m[p][i]))p=k;[m[i],m[p]]=[m[p],m[i]];for(let k=0;k<n;k++)if(k!==i){const f=m[k][i]/m[i][i];for(let j=i;j<n+2;j++)m[k][j]-=f*m[i][j]}}
 return v=>{let re=0,im=0;for(let i=n-1;i>=0;i--){re=re*v+m[i][n]/m[i][i];im=im*v+m[i][n+1]/m[i][i]}return {re,im}};
}
const root=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}};
/** LRM with the load taken from the unused lines at every frequency. With the load as unit of impedance the longest
 * line less the shortest gives Zc / Z(load) and γ; Zc itself is γ / (jωC0), and C0 follows from the resistance of the
 * load at the low end (R. B. Marks and D. F. Williams, IEEE Microw. Guided Wave Lett. 1(6), 1991, 10.1109/75.91092). */
export async function withLoadFromLines(entry:Entry,pause:()=>Promise<void>=async()=>{}):Promise<Outcome|undefined>{
 const job=entry.job;if(job.method!=='lrm')return undefined;const unit=(j:Job):Job=>({...j,admittance:()=>({re:1,im:0})}) as Job,runs:Outcome[]=[];for(const l of entry.lines)runs.push(await runCalibration(unit(withDevice(job,l)),pause));
 const load=runs[0]?.load;if(!load)return undefined;const all=shared(runs),z0=runs[0].z0,turn=(p:Solved[])=>{let was=0,t=0;for(const r of p){const a=Math.atan2(r.s[1][0].im,r.s[1][0].re);t+=was-a-2*Math.PI*Math.round((was-a)/(2*Math.PI));was=a}return t},order=all.map(p=>({p,t:turn(p)})).sort((a,b)=>a.t-b.t),long=order[order.length-1].p,short=order.length>1?order[0].p:undefined;
 const points=long.map((r,k)=>{
  const [[a,b],[c,d]]=scatteringToAbcd(r.s,z0),[[e,f],[g,h]]=short?scatteringToAbcd(short[k].s,z0):[[{re:1,im:0},{re:0,im:0}],[{re:0,im:0},{re:1,im:0}]],det=sub(mul(e,h),mul(f,g)),over=(x:Complex)=>div(x,det);
  const A=over(sub(mul(a,h),mul(b,g))),B=over(sub(mul(b,e),mul(a,f))),C=over(sub(mul(c,h),mul(d,g))),D=over(sub(mul(d,e),mul(c,f))),half=scale(add(A,D),.5),q=root(sub(mul(half,half),{re:1,im:0})),x=add(half,q),t:Complex={re:Math.log(magnitude(x)),im:Math.atan2(x.im,x.re)};
  const z=scale(root(div(B,C)),1/z0);return {hz:r.hz,z:z.re<0?scale(z,-1):z,t:t.im<0?scale(t,-1):t};
 }),first=points.findIndex(p=>p.t.im>5*Math.PI/180),use=points.slice(Math.max(0,first)).filter(p=>p.t.im<2.6);
 // Below a few degrees the difference says nothing, and near half a wave it says nothing again.
 if(first<0||use.length<12||use.length<points.length-first)return undefined;
 const end=use[use.length-1].hz,x=use.map(p=>p.hz/end),zc=polynomial(x,use.map(p=>p.z),5),slope=polynomial(x,use.map(p=>scale(div(p.t,{re:0,im:p.hz}),end)),3),y=(hz:number)=>div(zc(hz/end),slope(hz/end));
 // Value at 0 Hz, from a straight line over the square of the frequency.
 const low=x.filter(v=>v<.3);if(low.length<4)return undefined;let sx=0,sy=0,xx=0,xy=0;for(const v of low){const u=v*v,w=y(v*end).re;sx+=u;sy+=w;xx+=u*u;xy+=u*w}const n=low.length,start=(sy*xx-sx*xy)/(n*xx-sx*sx),to=z0/load.ohms/start;
 return runCalibration({...job,admittance:hz=>scale(y(hz),to)},pause);
}
