import {index,type Network,type NetworkView} from '../model/network';
import {jobPicks,runCalibration,type Job,type Outcome,type Pick} from './workflow';
/** How far the result can move when every reading repeats only to within `repeat` (rms, linear).
 * Each measured S-parameter is moved a little on its own and the whole calibration is solved again; the changes
 * add as independent errors do. The definitions of the standards are taken as exact, so this is a lower bound. */
export interface ErrorRange{/** Radius of the 95 % circle around each S-parameter, by row, then port to and port from. */readonly radius:readonly (readonly (readonly number[])[]|undefined)[];readonly readings:number}
/** 95 % radius of a circular complex normal error with an rms length of one. */
const REACH=Math.sqrt(Math.log(20));
/** Readings only: a file that states what a standard is does not repeat badly. */
function measured(j:Job):Pick[]{return jobPicks(j.method==='sol'||j.method==='solt'?{...j,definitions:{short:{kind:'ideal'},open:{kind:'ideal'},load:{kind:'ideal'},thru:{kind:'ideal'}}}:j)}
/** The same job with another network in place of one of its files. */
function swap<T>(v:T,from:NetworkView,to:NetworkView):T{
 if(v===from)return to as T;if(Array.isArray(v))return v.map(x=>swap(x,from,to)) as T;
 if(v&&typeof v==='object'&&!('freqHz' in v))return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,swap(x,from,to)])) as T;return v;
}
function moved(n:NetworkView,to:number,from:number,step:number):Network{
 const count=n.freqHz.length,size=n.ports*n.ports,data=Float64Array.from({length:2*size*count},(_,k)=>n.data.at(k)!);for(let k=0;k<count;k++)data[index(n,k,to,from)]+=step;
 return {ports:n.ports,z0:n.z0,waveDef:n.waveDef,sourceId:n.sourceId,freqHz:Float64Array.from({length:count},(_,k)=>n.freqHz.at(k)!),data,mask:Uint8Array.from({length:size*count},(_,k)=>n.mask.at(k)!)};
}
export async function errorRange(j:Job,base:Outcome,repeat:number,pause:()=>Promise<void>=async()=>{},progress:(done:number)=>boolean=()=>true):Promise<ErrorRange|undefined>{
 if(!(repeat>0&&repeat<.1))throw Error('重複性要小於 −20 dB');
 const used=new Map<NetworkView,Set<string>>();for(const p of measured(j)){const s=used.get(p.network)??new Set();for(const a of p.ports)for(const b of p.ports)s.add(a+','+b);used.set(p.network,s)}
 const list=[...used].flatMap(([n,s])=>[...s].map(k=>[n,...k.split(',').map(Number)] as [NetworkView,number,number])),sum=base.rows.map(r=>'s' in r?r.s.map(q=>q.map(()=>0)):undefined),step=Math.min(1e-5,repeat);let done=0;
 for(const [n,a,b] of list){
  if(!progress(done++/list.length))return undefined;const o=await runCalibration(swap(j,n,moved(n,a,b,step)),pause);
  base.rows.forEach((r,k)=>{const q=o.rows[k];if(!('s' in r)||!sum[k])return;if(!('s' in q)){sum[k]=undefined;return}r.s.forEach((row,x)=>row.forEach((v,y)=>{sum[k]![x][y]+=((q.s[x][y].re-v.re)**2+(q.s[x][y].im-v.im)**2)/step**2}))});
 }
 return {radius:sum.map(m=>m?.map(q=>q.map(v=>REACH*repeat*Math.sqrt(v)))),readings:list.length};
}
