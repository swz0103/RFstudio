import {index,type Network,type NetworkView} from '../model/network';
import {repeatsOf} from './repeats';
import {studentFactor} from '../rf-core/student';
import {guidedHz} from './kit-fit';
import {standardErrors,type Squares,type Told,type Tolerance} from './standard-errors';
import {commonGrid,cutoffOf,definitionFiles,jobPicks,lineName,prepared,readingsOnly,runCalibration,type Job,type Outcome,type Pick,type Reflect} from './workflow';
export type {Tolerance} from './standard-errors';
/** How far the result can move when every reading repeats only so well, and the standards are known only so well. */
export interface ErrorRange{
 /** The repeatability (rms, linear) this was worked out for when it holds for no other, as the solution is not in proportion to it. */readonly only?:number;
 /** Radius of the 95 % circle around each S-parameter, by row, then port to and port from. `files` when the repeatability was found from so few. */radius(repeat:number,files?:number):readonly (readonly (readonly number[])[]|undefined)[];
 /** The same for the spare equation of a known thru (`Outcome.spare`), by row and then by thru. */spare(repeat:number,files?:number):readonly (readonly number[]|undefined)[];
 /** Which part of the squares each cause makes, the largest first, as the mean over the frequencies and the S-parameters that `use` takes. */shares(repeat:number,use?:(to:number,from:number)=>boolean):readonly {readonly from:string;readonly part:number}[];
 /** What the files told about the standards, and rms what they told about the noise of the instrument without a signal. */readonly told:Told&{readonly noise?:number};
 readonly readings:number;readonly runs:number;
}
/** 95 % radius of a circular complex normal error with an rms length of one; JCGM 102:2011, 6.5.2.3: 2.45 standard deviations of one part. */
const REACH=Math.sqrt(Math.log(20));
/** Standard deviations of one part in the radius of that circle, and in the 95 % band of a length alone. */
const CIRCLE=Math.sqrt(2*Math.log(20)),BAND=1.959964;
/** The 95 % band of a magnitude whose complex value has a 95 % circle of this radius. The circle holds both parts at once and is too wide for
 * the length alone. There is no lower end as soon as the circle reaches zero: that rule is ours (docs/DERIVATIONS.md). */
export const magnitudeBand=(size:number,radius:number):readonly [number,number]=>{const u=radius/CIRCLE;return [radius>=size?0:size-BAND*u,size+BAND*u]};
const LIGHT=299792458;
/** Runs of the calibration with fresh noise, and which of the distances that come out, from the smallest, is the radius. The note of JCGM 101:2008, 7.2.3, names 50 or 100
 * runs for a model that takes long to solve. It goes on with their standard deviation as if they were normal. Large noise makes a few runs end far away, and that
 * circle held only 70 to 91 % for TRL (docs/DERIVATIONS.md, 6). So the distances themselves are used: part p of them lies within the radius (JCGM 102:2011, 7.7.2),
 * and the r-th of M holds r / (M + 1) of all others on average whatever their distribution is (JCGM 101:2008, 7.9.4, note 7): 96 / 101 = 95 %. */
const RUNS=100,HOLDS=96;
/** Up to this repeatability (-40 dB) the result of every method but LRM and LRRM is in proportion to the noise: the circle from small steps holds 93 to 95 % of
 * what fresh noise does to public measurements, at -35 dB 91 to 95 % with 72 % at the worst frequencies (docs/DERIVATIONS.md, 6). Above it there is noise in every run. */
const SMALL=.01;
/** Whether one error range of a method that is not worked out for one repeatability only (`ErrorRange.only`) also serves this one. */
export const inProportion=(repeat:number)=>repeat<=SMALL;
const PIECES:Readonly<Record<Reflect|'thru',string>>={short:'短路',open:'開路',load:'匹配',thru:'直通'};
/** What each file is a reading of, in the words of the page. The first use of a file counts. */
function pieces(j:Job):Map<NetworkView,string>{
 const out=new Map<NetworkView,string>(),name=(t:string,...p:readonly (Pick|undefined)[])=>{for(const q of p)if(q&&!out.has(q.network))out.set(q.network,t)};name('待測件',j.dut);
 if('measured' in j)for(const k of ['short','open','load'] as const)name(PIECES[k],...[(j.measured as Partial<Record<Reflect,Pick|readonly Pick[]>>)[k]].flat());
 if('lines' in j){j.lines.forEach((l,k)=>name(lineName(k,j.lines.length),...l.picks));name('反射標準',...j.reflect.flat())}
 if('thru' in j)name('直通',...[j.thru].flat());if('line' in j)name('傳輸線',j.line);if('isolation' in j)name('隔離',j.isolation);if('switches' in j)name('切換項',...j.switches??[]);if('left' in j){name('左側治具',j.left);name('右側治具',j.right)}
 return out;
}
/** What the instrument reads of a transmission when nothing lets a wave through: that is its noise, and its leakage, which no one can tell from it
 * (EURAMET cg-12, version 3.0, 2018, 5.3.5.3 and G.1: shorts or opens on both ports, and the scatter of S21 and S12 around zero). The files of the
 * reflects and loads hold such readings when they have two ports. The guide takes a few hundred readings at each frequency and an envelope over them. Here there
 * are a few, so their mean square counts with as many degrees of freedom. A measured isolation has been subtracted, and then the
 * distance from it is what is left. */
function quiet(j:Job,base:Outcome):({readonly square:number;readonly count:number}|undefined)[]{
 const sum=base.rows.map(()=>({square:0,count:0}));if(j.method==='deembed'||j.method==='split'||j.dut.ports.length<2||repeatsOf(j.dut.network))return sum.map(()=>undefined);
 const busy=new Set([j.dut,...('lines' in j?j.lines.flatMap(l=>[...l.picks]):[]),...('thru' in j?[j.thru].flat():[])].map(p=>p.network)),still=('lines' in j?j.reflect.flat():[...Object.values(j.measured).flat()] as Pick[]).filter(p=>!busy.has(p.network)&&p.network.ports>1),hz=Float64Array.from(base.rows,r=>r.hz);
 const iso='isolation' in j&&j.isolation?j.isolation:undefined;
 for(const n of new Set(still.map(p=>p.network))){
  const at=commonGrid([n,{...n,freqHz:hz}]).at[0],r=repeatsOf(n),from=iso&&commonGrid([iso.network,{...iso.network,freqHz:hz}]).at[0];if(iso&&(iso.network.ports!==n.ports||iso.network===n))continue;
  hz.forEach((_,k)=>{for(let a=0;a<n.ports;a++)for(let b=0;b<n.ports;b++){
   if(a===b)continue;const q=index(n,at[k],a,b);if(!n.mask.at(q/2))continue;const o=from?index(iso!.network,from[k],a,b):0,re=n.data.at(q)!-(from?iso!.network.data.at(o)!:0),im=n.data.at(q+1)!-(from?iso!.network.data.at(o+1)!:0);
   // Written as zero, it was not measured. A mean of several files hides the scatter of each of them.
   if(!re&&!im)continue;sum[k].square+=re*re+im*im+(r?r.spread[q/2]*(r.count-1)/r.count:0);sum[k].count++;
  }});
 }
 return sum.map(q=>q.count?{square:q.square/q.count,count:q.count}:undefined);
}
/** Readings only: a file that states what a standard is does not repeat badly. */
function measured(j:Job):Pick[]{return [...jobPicks(readingsOnly(j)),...('line' in j&&j.line&&!j.value?[j.line]:[])]}
/** The same job with another network in place of one of its files. */
function swap<T>(v:T,to:ReadonlyMap<NetworkView,NetworkView>):T{
 const own=to.get(v as NetworkView);if(own)return own as T;if(Array.isArray(v))return v.map(x=>swap(x,to)) as T;
 if(v&&typeof v==='object'&&!('freqHz' in v))return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,swap(x,to)])) as T;return v;
}
/** A copy with every value of the given paths changed; `change` gets the frequency and both parts. */
function moved(n:NetworkView,paths:readonly (readonly [number,number])[],change:(hz:number,re:number,im:number,own:boolean,at:number)=>readonly [number,number]):Network{
 const count=n.freqHz.length,size=n.ports*n.ports,data=Float64Array.from({length:2*size*count},(_,k)=>n.data.at(k)!);
 for(const [a,b] of paths)for(let k=0;k<count;k++){const q=index(n,k,a,b);[data[q],data[q+1]]=change(n.freqHz.at(k)!,data[q],data[q+1],a===b,q/2)}
 return {ports:n.ports,z0:n.z0,waveDef:n.waveDef,sourceId:n.sourceId,freqHz:Float64Array.from({length:count},(_,k)=>n.freqHz.at(k)!),data,mask:Uint8Array.from({length:size*count},(_,k)=>n.mask.at(k)!)};
}
/** Normal numbers, two at a time, the same ones every time the program runs: the even numbers of S. K. Park and K. W. Miller, Commun. ACM 31(10), 1988,
 * pp. 1192-1201, 10.1145/63039.63042, turned into normal ones (G. E. P. Box and M. E. Muller, Ann. Math. Stat. 29(2), 1958, pp. 610-611, 10.1214/aoms/1177706645). */
function normals(seed:number):()=>readonly [number,number]{
 const even=()=>(seed=seed*48271%2147483647)/2147483647;return ()=>{const r=Math.sqrt(-2*Math.log(even())),t=2*Math.PI*even();return [r*Math.cos(t),r*Math.sin(t)]};
}
/** Each of the ways a definition can be wrong by itself, as a job with that change, one rms step large. */
function definitions(j:Job,base:Outcome,t:Tolerance):{readonly from:string;readonly job:(step:number)=>Job}[]{
 // Half the width over the square root of three: nothing is known but the limits (JCGM 100:2008, 4.3.7).
 // A reflection of a stated size and any phase has that size as its rms length.
 const out:{from:string;job:(step:number)=>Job}[]=[],way=(t.lengthM??0)/Math.sqrt(3)/LIGHT,cut=cutoffOf(j);
 if(j.method==='lrm'||j.method==='lrrm'){const ohms=j.loadOhms??j.thru.network.z0[0]?.re;const by=(t.ohms??0)/Math.sqrt(3);if(!by||!ohms)return out;
  // A resistance that is a part larger makes the admittance that much smaller: dΓ = (1 - Γ²) / 2 times that part.
  out.push({from:'匹配的電阻',job:step=>j.value?{...j,value:[0,1].map((k):Pick=>{const p=j.value![k],a=p.ports[0];return {...p,network:moved(p.network,[[a,a]],(_,re,im)=>[re+step*by*(1-re*re+im*im)/2,im-step*by*re*im])}}) as [Pick,Pick]}:{...j,loadOhms:ohms*(1+step*by)}});return out}
 if(j.method!=='sol'&&j.method!=='solt')return out;const files=definitionFiles(prepared(j) as typeof j,Float64Array.from(base.rows,r=>r.hz));
 const put=(kind:Reflect|'thru',from:NetworkView,to:NetworkView):Job=>({...j,...(cut?{cutoffHz:cut}:{}),definitions:{...j.definitions,...Object.fromEntries([...files].map(([k,picks])=>[k,{kind:'file',picks:k===kind?picks.map(p=>p.network===from?{...p,network:to}:p):picks}]))}} as Job);
 // A file used at both ports is one and the same definition and moves at both of them.
 for(const [kind,picks] of files)for(const n of new Set(picks.map(p=>p.network))){
  const turn=(paths:readonly (readonly [number,number])[],times:number)=>out.push({from:PIECES[kind]+'的已知值',job:step=>put(kind,n,moved(n,paths,(hz,re,im)=>{if(cut&&hz<=cut)return [re,im];const a=-2*Math.PI*guidedHz(hz,cut)*way*times*step,c=Math.cos(a),s=Math.sin(a);return [re*c-im*s,re*s+im*c]}))}),add=(a:number)=>out.push({from:PIECES[kind]+'的已知值',job:step=>put(kind,n,moved(n,[[a,a]],(_,re,im)=>[re+step*t.reflection!,im]))});
  const flush=kind==='thru'&&j.definitions.thru.kind==='ideal';
  if(way&&kind!=='load'&&!flush)turn(kind==='thru'?[[0,1],[1,0]]:[[0,0]],kind==='thru'?1:2);if(t.reflection&&(kind==='load'||kind==='thru'&&!flush)){add(0);if(kind==='thru')add(1)}
 }
 return out;
}
/** Each measured S-parameter is moved a little on its own and the whole calibration is solved again; the changes add as independent errors
 * do (JCGM 100:2008, eq. 10). A reading of a transmission repeats in proportion to its size, as a contact changes the wave that goes through
 * it (V. Teppati and A. Ferrero, IEEE Trans. Instrum. Meas. 63(4), 2014, pp. 935-942, 10.1109/TIM.2013.2287796); the noise of the instrument,
 * which matters for a very weak one, is not in it. What the user says about the standards is moved in the same way.
 * LRM and LRRM find the load from the whole sweep, which is not linear in the noise, and no method is when the noise is large: there the calibration is
 * solved with fresh noise on every reading and frequency (JCGM 101:2008, clause 7), 100 times.
 * A reading that is the mean of n files moves by their own scatter over the root of n (JCGM 100:2008, eq. 5) in place of the stated repeatability.
 * Scatter from few files is itself uncertain: the contributions are added up to effective degrees of freedom (JCGM 100:2008, eq. G.2b,
 * interpolated between whole numbers as G.4.1 allows) and the factor is Student's. Files show their own shape of scatter, and that of connectors is far from round, so the
 * circle is the one for a scatter along a single line, the widest for its size at 95 % (G. J. Szekely and N. K. Bakirov, Probab. Theory Relat.
 * Fields 126(2), 2003, pp. 184-202, 10.1007/s00440-003-0262-6). */
export async function errorRange(given:Job,base:Outcome,repeat:number,tolerance:Tolerance={},pause:()=>Promise<void>=async()=>{},progress:(done:number)=>boolean=()=>true):Promise<ErrorRange|undefined>{
 if(!(repeat>0&&repeat<=.1))throw Error('重複性要在 −20 dB 以下');
 // What the loads say about the lines, or a line about the loads, is found by a search. It starts from where the first run ended.
 const near=base.line??base.load?.line,j:Job=near&&('lines' in given||'measured' in given)?{...given,near} as Job:given,unlike=await standardErrors(j,base,tolerance,pause),names=pieces(j);
 // A small step is taken with the weights that the lines got in the calibration: found anew, they stop at another round now and then, and that is more than the step
 // itself makes. Where noise is drawn it is large, and the lines are weighted again, as they would be in another measurement.
 const held:Job=j.method==='mtrl'&&base.ports===2?{...j,weights:base.rows.map(r=>'s' in r?r.weights:undefined)}:j;
 // What the lines leave over holds the scatter of their own readings already.
 const counted=new Set('lines' in j&&unlike.told.lines!==undefined?j.lines.flatMap(l=>l.picks.map(p=>p.network)):[]),used=new Map<NetworkView,Set<string>>();for(const p of measured(j)){if(counted.has(p.network))continue;const s=used.get(p.network)??new Set();for(const a of p.ports)for(const b of p.ports)s.add(a+','+b);used.set(p.network,s)}
 const own=new Map([...used.keys()].map(n=>{const r=repeatsOf(n);return [n,r?Math.sqrt(r.spread.reduce((a,b)=>Math.max(a,b),0)/r.count):undefined] as const}));
 const readings=[...used].flatMap(([n,s])=>[...s].map(k=>[n,k.split(',').map(Number) as [number,number]] as const)),values=(o:Outcome,k:number)=>{const r=o.rows[k];return r&&'s' in r?[...r.s,...(o.spare?[o.spare.map(v=>v[k]??{re:NaN,im:NaN})]:[])]:undefined},first=base.rows.map((_,k)=>values(base,k)),blank=()=>first.map(v=>v?.map(q=>q.map(()=>0)));
 // At each point of the device: the noise, and the row it belongs to.
 const still=quiet(j,base),device=j.dut.network,noise=new Float64Array(device.freqHz.length);if(still.some(q=>q)){const at=commonGrid([device,{...device,freqHz:Float64Array.from(base.rows,r=>r.hz)}]).at[0];still.forEach((q,k)=>{if(q)noise[at[k]]=q.square})}
 const weak=(n:NetworkView,[a,b]:readonly [number,number])=>n===device&&a!==b&&still.some(q=>q),drawn=j.method==='lrm'||j.method==='lrrm'||[...own.values()].some(v=>!inProportion(v??repeat)),known=definitions(j,base,tolerance),total=(drawn?RUNS:0)+readings.length+known.length;
 // `take` gets the square of each change, and without limit where this run has no value.
 let done=0;const run=async(job:Job,take:(square:number,k:number,x:number,y:number)=>void)=>{
  if(!progress(done++/total))return false;const o=await runCalibration(job,pause);
  first.forEach((r,k)=>{const q=r&&values(o,k);r?.forEach((row,x)=>row.forEach((v,y)=>take(q?(q[x][y].re-v.re)**2+(q[x][y].im-v.im)**2:Infinity,k,x,y)))});return true;
 };
 // What repeats only as well as stated, all that does not depend on it, and the squares of what rests on few readings over their degrees of freedom. Each cause by itself as well.
 type Sums=(number[][]|undefined)[];const read=blank(),fixed=blank(),few=blank(),STEP=1e-5,KNOWN=1e-3,causes=new Map<string,{stated:Sums;fixed:Sums}>(),cause=(from:string)=>{let c=causes.get(from);if(!c)causes.set(from,c={stated:blank(),fixed:blank()});return c};
 let least=Infinity;for(const n of used.keys())least=Math.min(least,(repeatsOf(n)?.count??Infinity)-1);
 const both=(squares:Squares,from:string)=>{const c=cause(from).fixed;squares.forEach((m,k)=>{if(first[k])m?.forEach((q,x)=>q.forEach((v,y)=>{fixed[k]![x][y]+=v;c[k]![x][y]+=v}))})};
 for(const {from,squares} of unlike.causes)both(squares,from);for(const {squares,freedom} of unlike.few)squares.forEach((m,k)=>{if(first[k])m?.forEach((q,x)=>q.forEach((v,y)=>{few[k]![x][y]+=v*v/freedom}))});
 if(drawn){
  const draw=normals(20_1),all=first.map(r=>r?.map(row=>row.map(()=>[] as number[])));for(let k=0;k<RUNS;k++){
   const noisy=new Map([...used].map(([n,s])=>[n,moved(n,[...s].map(k=>k.split(',').map(Number) as [number,number]),(_,re,im,own,at)=>{const r=repeatsOf(n),[a,b]=draw(),u=(r?Math.sqrt(r.spread[at]/r.count):repeat*(own?1:Math.hypot(re,im)))/Math.SQRT2;return [re+u*a,im+u*b]})] as const));
   if(!await run(swap(j,noisy),(square,k,x,y)=>all[k]![x][y].push(square)))return undefined;
  }
  all.forEach((r,k)=>r?.forEach((row,x)=>row.forEach((v,y)=>{read[k]![x][y]=v.some(Number.isNaN)?NaN:v.sort((a,b)=>a-b)[HOLDS-1]/REACH**2})));
 }
 // One reading after the other. Where noise was drawn this only tells which part each of them has.
 for(const [n,at] of readings){
  const r=repeatsOf(n),most=own.get(n),c=cause(names.get(n)??'其他檔案');if(r&&!most)continue;const size=n.ports**2;
  if(r&&most){if(!await run(swap(held,new Map([[n,moved(n,[at],(_,re,im,_own,q)=>[re+STEP*Math.sqrt(r.spread[q]/r.count)/most,im])]])),(square,k,x,y)=>{const v=square*(most/STEP)**2;c.fixed[k]![x][y]+=v;if(!drawn){fixed[k]![x][y]+=v;few[k]![x][y]+=v*v/(r.count-1)}}))return undefined;continue}
  // A transmission far below the noise is moved by as much as the noise, so that the change keeps its digits.
  const quietly=weak(n,at),far=(re:number,im:number,own:boolean,q:number)=>own?1:quietly?Math.max(Math.hypot(re,im),Math.sqrt(noise[Math.floor(q/size)])):Math.hypot(re,im),spot=quietly?commonGrid([n,{...n,freqHz:Float64Array.from(base.rows,r=>r.hz)}]).at[0]:undefined,loud=quietly?cause('儀器的雜訊').fixed:undefined;
  if(!await run(swap(held,new Map([[n,moved(n,[at],(_,re,im,own,q)=>[re+STEP*far(re,im,own,q),im])]])),(square,k,x,y)=>{
   const v=square/STEP**2,i=spot?.[k];if(i===undefined||!still[k]){if(!drawn)read[k]![x][y]+=v;c.stated[k]![x][y]+=v;return}
   const q=index(n,i,at[0],at[1]),s=Math.hypot(n.data.at(q)!,n.data.at(q+1)!),by=v/far(n.data.at(q)!,n.data.at(q+1)!,false,q/2)**2,loss=by*still[k]!.square;if(!drawn)read[k]![x][y]+=by*s*s;c.stated[k]![x][y]+=by*s*s;
   loud![k]![x][y]+=loss;fixed[k]![x][y]+=loss;few[k]![x][y]+=loss*loss/still[k]!.count;
  }))return undefined;
 }
 for(const {from,job} of known){const c=cause(from).fixed;if(!await run(job(KNOWN),(square,k,x,y)=>{const v=square/KNOWN**2;fixed[k]![x][y]+=v;c[k]![x][y]+=v}))return undefined}
 // Files show their own shape of scatter.
 const shaped=Number.isFinite(least)||unlike.few.length>0||unlike.straight,whole=(r:number,files=Infinity)=>read.map((m,k)=>{const all=m?.map((q,x)=>q.map((v,y)=>{
  // Where the noise is drawn, its contributions are not known one by one. Their effective number is never below the smallest of them.
  const stated=v*(drawn?1:r*r),sum=stated+fixed[k]![x][y],freedom=drawn?Math.min(least,files-1):files-1,lost=(Number.isFinite(freedom)?stated*stated/freedom:0)+few[k]![x][y];if(sum===Infinity)return sum;
  const nu=lost>0?sum*sum/lost:Infinity;return Math.sqrt(sum)*(shaped?along(nu):reachOf(nu))}));return all?.flat().includes(Infinity)?undefined:all});
 const shares=(r:number,use:(to:number,from:number)=>boolean=()=>true)=>{
  const parts=new Map([...causes.keys()].map(k=>[k,0]));let count=0;first.forEach((_,k)=>{for(let x=0;x<base.ports;x++)for(let y=0;y<base.ports;y++){if(!first[k]||!use(x,y))continue;const all=[...causes].map(([from,c])=>[from,c.stated[k]![x][y]*r*r+c.fixed[k]![x][y]] as const),sum=all.reduce((t,[,v])=>t+v,0);if(!(sum>0&&Number.isFinite(sum)))continue;count++;for(const [from,v] of all)parts.set(from,parts.get(from)!+v/sum)}});
  return [...parts].map(([from,v])=>({from,part:count?v/count:0})).filter(p=>p.part>0).sort((a,b)=>b.part-a.part);
 },heard=still.flatMap(q=>q?[q.square]:[]);
 return {...(drawn?{only:repeat}:{}),shares,told:{...unlike.told,...(heard.length?{noise:Math.sqrt(heard.reduce((a,b)=>a+b,0)/heard.length)}:{})},readings:readings.length,runs:total,radius:(r,files)=>whole(r,files).map(m=>m?.slice(0,base.ports)),spare:(r,files)=>whole(r,files).map(m=>base.spare?m?.[base.ports]:undefined)};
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
export const fewer=(n:number):number=>reachOf(n-1)/REACH;
const FACTORS=new Map<number,number>(),student=(n:number):number=>{let t=FACTORS.get(n);if(t===undefined)FACTORS.set(n,t=studentFactor(n,.95));return t};
/** Student's factor at 95 %, by a straight line over 1/nu between whole numbers: the factor bends upwards there, so the line is never too low.
 * Above a thousand degrees of freedom it is within 0.2 % of its limit. */
function along(nu:number):number{const x=Math.max(1,Math.min(1e3,nu)),n=Math.floor(x),part=x>n?(1/n-1/x)/(1/n-1/(n+1)):0;return student(n)+(part?part*(student(n+1)-student(n)):0)}
/** The radius itself for that many degrees of freedom, which need not be whole. */
function reachOf(nu:number):number{return nu>1e6?REACH:Math.sqrt(nu*(20**(1/nu)-1))}
