import {index,type Network,type NetworkView} from '../model/network';
import {commonGrid,definitionFiles,jobPicks,prepared,runCalibration,type Job,type Outcome,type Pick,type Reflect} from './workflow';
/** How well the standards are known, as the user states it. What is left out counts as exact. */
export interface Tolerance{/** Half width of the length of a short, an open or a thru, in metres. */readonly lengthM?:number;/** Largest reflection of a load, and of each end of a thru, that the definition does not know of. */readonly reflection?:number;/** Half width of the resistance of the load of LRM and LRRM, as a part of it. */readonly ohms?:number}
/** How far the result can move when every reading repeats only so well, and the standards are known only so well. */
export interface ErrorRange{
 /** The repeatability (rms, linear) this was worked out for when it holds for no other, as the solution is not in proportion to it. */readonly only?:number;
 /** Radius of the 95 % circle around each S-parameter, by row, then port to and port from. */radius(repeat:number):readonly (readonly (readonly number[])[]|undefined)[];
 /** The same for the spare equation of a known thru (`Outcome.spare`), by row and then by thru. */spare(repeat:number):readonly (readonly number[]|undefined)[];
 readonly readings:number;readonly runs:number;
}
/** 95 % radius of a circular complex normal error with an rms length of one; JCGM 102:2011, 6.5.2.3: 2.45 standard deviations of one part. */
const REACH=Math.sqrt(Math.log(20));
/** Standard deviations of one part in the radius of that circle, and in the 95 % band of a length alone. */
const CIRCLE=Math.sqrt(2*Math.log(20)),BAND=1.959964;
/** The 95 % band of a magnitude whose complex value has a 95 % circle of this radius. The circle holds both parts at once and is too wide for
 * the length alone. There is no lower end as soon as the circle reaches zero: that rule is ours (docs/DERIVATIONS.md). */
export const magnitudeBand=(size:number,radius:number):readonly [number,number]=>{const u=radius/CIRCLE;return [radius>=size?0:size-BAND*u,size+BAND*u]};
const LIGHT=299792458,RUNS=100;
/** Readings only: a file that states what a standard is does not repeat badly. */
function measured(j:Job):Pick[]{return jobPicks(j.method==='sol'||j.method==='solt'?{...j,definitions:{short:{kind:'ideal'},open:{kind:'ideal'},load:{kind:'ideal'},thru:{kind:'ideal'}}}:j)}
/** The same job with another network in place of one of its files. */
function swap<T>(v:T,to:ReadonlyMap<NetworkView,NetworkView>):T{
 const own=to.get(v as NetworkView);if(own)return own as T;if(Array.isArray(v))return v.map(x=>swap(x,to)) as T;
 if(v&&typeof v==='object'&&!('freqHz' in v))return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,swap(x,to)])) as T;return v;
}
/** A copy with every value of the given paths changed; `change` gets the frequency and both parts. */
function moved(n:NetworkView,paths:readonly (readonly [number,number])[],change:(hz:number,re:number,im:number,own:boolean)=>readonly [number,number]):Network{
 const count=n.freqHz.length,size=n.ports*n.ports,data=Float64Array.from({length:2*size*count},(_,k)=>n.data.at(k)!);
 for(const [a,b] of paths)for(let k=0;k<count;k++){const q=index(n,k,a,b);[data[q],data[q+1]]=change(n.freqHz.at(k)!,data[q],data[q+1],a===b)}
 return {ports:n.ports,z0:n.z0,waveDef:n.waveDef,sourceId:n.sourceId,freqHz:Float64Array.from({length:count},(_,k)=>n.freqHz.at(k)!),data,mask:Uint8Array.from({length:size*count},(_,k)=>n.mask.at(k)!)};
}
/** Normal numbers, two at a time, the same ones every time the program runs: the even numbers of S. K. Park and K. W. Miller, Commun. ACM 31(10), 1988,
 * pp. 1192-1201, 10.1145/63039.63042, turned into normal ones (G. E. P. Box and M. E. Muller, Ann. Math. Stat. 29(2), 1958, pp. 610-611, 10.1214/aoms/1177706645). */
function normals(seed:number):()=>readonly [number,number]{
 const even=()=>(seed=seed*48271%2147483647)/2147483647;return ()=>{const r=Math.sqrt(-2*Math.log(even())),t=2*Math.PI*even();return [r*Math.cos(t),r*Math.sin(t)]};
}
/** Each of the ways a definition can be wrong by itself, as a job with that change, one rms step large. */
function definitions(j:Job,base:Outcome,t:Tolerance):((step:number)=>Job)[]{
 // Half the width over the square root of three: nothing is known but the limits (JCGM 100:2008, 4.3.7).
 // A reflection of a stated size and any phase has that size as its rms length.
 const out:((step:number)=>Job)[]=[],way=(t.lengthM??0)/Math.sqrt(3)/LIGHT;
 if(j.method==='lrm'||j.method==='lrrm'){const ohms=j.loadOhms??j.thru.network.z0[0]?.re;if(t.ohms&&ohms)out.push(step=>({...j,loadOhms:ohms*(1+step*t.ohms!/Math.sqrt(3))}));return out}
 if(j.method!=='sol'&&j.method!=='solt')return out;const files=definitionFiles(prepared(j) as typeof j,Float64Array.from(base.rows,r=>r.hz));
 const put=(kind:Reflect|'thru',from:NetworkView,to:NetworkView):Job=>({...j,definitions:{...j.definitions,...Object.fromEntries([...files].map(([k,picks])=>[k,{kind:'file',picks:k===kind?picks.map(p=>p.network===from?{...p,network:to}:p):picks}]))}} as Job);
 // A file used at both ports is one and the same definition and moves at both of them.
 for(const [kind,picks] of files)for(const n of new Set(picks.map(p=>p.network))){
  const turn=(paths:readonly (readonly [number,number])[],times:number)=>out.push(step=>put(kind,n,moved(n,paths,(hz,re,im)=>{const a=-2*Math.PI*hz*way*times*step,c=Math.cos(a),s=Math.sin(a);return [re*c-im*s,re*s+im*c]}))),add=(a:number)=>out.push(step=>put(kind,n,moved(n,[[a,a]],(_,re,im)=>[re+step*t.reflection!,im])));
  const flush=kind==='thru'&&j.definitions.thru.kind==='ideal';
  if(way&&kind!=='load'&&!flush)turn(kind==='thru'?[[0,1],[1,0]]:[[0,0]],kind==='thru'?1:2);if(t.reflection&&(kind==='load'||kind==='thru'&&!flush)){add(0);if(kind==='thru')add(1)}
 }
 return out;
}
/** Each measured S-parameter is moved a little on its own and the whole calibration is solved again; the changes add as independent errors
 * do (JCGM 100:2008, eq. 10). A reading of a transmission repeats in proportion to its size, as a contact changes the wave that goes through
 * it (V. Teppati and A. Ferrero, IEEE Trans. Instrum. Meas. 63(4), 2014, pp. 935-942, 10.1109/TIM.2013.2287796); the noise of the instrument,
 * which matters for a very weak one, is not in it. What the user says about the standards is moved in the same way.
 * LRM and LRRM find the load from the whole sweep, which is not linear in the noise: there the calibration is solved with fresh noise on every
 * reading and frequency (JCGM 101:2008, clause 7), 100 times, which settles the radius to 5 %. */
export async function errorRange(j:Job,base:Outcome,repeat:number,tolerance:Tolerance={},pause:()=>Promise<void>=async()=>{},progress:(done:number)=>boolean=()=>true):Promise<ErrorRange|undefined>{
 if(!(repeat>0&&repeat<=.1))throw Error('重複性要在 −20 dB 以下');
 const used=new Map<NetworkView,Set<string>>();for(const p of measured(j)){const s=used.get(p.network)??new Set();for(const a of p.ports)for(const b of p.ports)s.add(a+','+b);used.set(p.network,s)}
 const readings=[...used].flatMap(([n,s])=>[...s].map(k=>[n,k.split(',').map(Number) as [number,number]] as const)),values=(o:Outcome,k:number)=>{const r=o.rows[k];return r&&'s' in r?[...r.s,...(o.spare?[o.spare.map(v=>v[k]??{re:NaN,im:NaN})]:[])]:undefined},first=base.rows.map((_,k)=>values(base,k)),blank=()=>first.map(v=>v?.map(q=>q.map(()=>0))),drawn=j.method==='lrm'||j.method==='lrrm',known=definitions(j,base,tolerance),total=(drawn?RUNS:readings.length)+known.length;
 let done=0;const run=async(job:Job,sum:(number[][]|undefined)[],weight:number)=>{
  if(!progress(done++/total))return false;const o=await runCalibration(job,pause);
  first.forEach((r,k)=>{if(!r||!sum[k])return;const q=values(o,k);if(!q){sum[k]=undefined;return}r.forEach((row,x)=>row.forEach((v,y)=>{sum[k]![x][y]+=((q[x][y].re-v.re)**2+(q[x][y].im-v.im)**2)*weight}))});return true;
 };
 const read=blank(),told=blank(),STEP=1e-5;
 if(drawn){
  const draw=normals(20_1);for(let k=0;k<RUNS;k++){
   const noisy=new Map([...used].map(([n,s])=>[n,moved(n,[...s].map(k=>k.split(',').map(Number) as [number,number]),(_,re,im,own)=>{const [a,b]=draw(),u=repeat*(own?1:Math.hypot(re,im))/Math.SQRT2;return [re+u*a,im+u*b]})] as const));
   if(!await run(swap(j,noisy),read,1/RUNS))return undefined;
  }
 }else for(const [n,at] of readings)if(!await run(swap(j,new Map([[n,moved(n,[at],(_,re,im,own)=>[re+STEP*(own?1:Math.hypot(re,im)),im])]])),read,1/STEP**2))return undefined;
 for(const change of known)if(!await run(change(1e-3),told,1e6))return undefined;
 const whole=(r:number)=>read.map((m,k)=>{const d=told[k];return m&&d&&m.map((q,x)=>q.map((v,y)=>REACH*Math.sqrt(v*(drawn?1:r*r)+d[x][y])))});
 return {...(drawn?{only:repeat}:{}),readings:readings.length,runs:total,radius:r=>whole(r).map(m=>m?.slice(0,base.ports)),spare:r=>whole(r).map(m=>base.spare?m?.[base.ports]:undefined)};
}
/** How well a connection repeats, from files of the same standard that was taken off and put on again: the rms distance of the reflections from their mean,
 * with one file fewer than there are as the divisor (JCGM 100:2008, eqs. 4 and, over ports and frequencies, H.3.6's pooling), and how much wider a range has to be
 * when it rests on so few of them. */
export function repeatability(nets:readonly NetworkView[]):{readonly rms:number;readonly wider:number;readonly points:number}{
 if(nets.length<2)throw Error('至少要兩個檔案');const ports=nets[0].ports;if(nets.some(n=>n.ports!==ports))throw Error('這些檔案的埠數不同');if(nets.some(n=>n.z0.some((z,k)=>z.re!==nets[0].z0[k].re||z.im!==nets[0].z0[k].im)))throw Error('這些檔案的參考阻抗不同');
 const {hz,at}=commonGrid(nets);let sum=0,count=0;
 for(let k=0;k<hz.length;k++)for(let p=0;p<ports;p++){
  const v=nets.map((n,i)=>{const q=index(n,at[i][k],p,p);return n.mask.at(q/2)?[n.data.at(q)!,n.data.at(q+1)!]:undefined});if(v.some(q=>!q))continue;const all=v as number[][],re=all.reduce((s,q)=>s+q[0],0)/all.length,im=all.reduce((s,q)=>s+q[1],0)/all.length;
  sum+=all.reduce((s,q)=>s+(q[0]-re)**2+(q[1]-im)**2,0)/(all.length-1);count++;
 }
 if(!count)throw Error('這些檔案沒有相同的頻率點');return {rms:Math.sqrt(sum/count),wider:fewer(nets.length),points:hz.length};
}
/** 95 % radius over the rms length when that length was found from n connections, as a part of the same for a length that is known: the error and the
 * scatter follow an F distribution with 2 and 2(n-1) degrees of freedom, whose 95 % point can be written out (docs/DERIVATIONS.md). */
export const fewer=(n:number):number=>Math.sqrt((n-1)*(20**(1/(n-1))-1))/REACH;
