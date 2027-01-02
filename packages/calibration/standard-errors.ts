import type {Network} from '../model/network';
import {magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {renormalizeFromLine} from '../rf-core/network-matrix';
import {lineImpedance} from './line-impedance';
import {prepareMeasuredTrl} from './trl-known-reflect';
import {prepareMultilineTrl} from './trl-multiline';
import {commonGrid,lineName,reflectionOf,reflectsOf,runCalibration,type Job,type LineJob,type MatchJob,type Outcome,type Pick} from './workflow';
/* How far a result moves when the standards of a line method, of LRM or of LRRM are not what the method takes them for. A line is taken to
 * reflect nothing, and a reflect to be the same on both ports. U. Stumper, Adv. Radio Sci. 3, 2005, pp. 51-58, 10.5194/ars-3-51-2005, eqs. 45-49,
 * gives what comes of it for TRL with one line, and Adv. Radio Sci. 5, 2007, pp. 5-12, 10.5194/ars-5-5-2007, for a thru with a match and a reflect.
 * Here the standards are moved in the solver of the product itself, which serves many lines too; tests/reference/reference_standard_errors.py
 * holds it against those equations. A calibration takes out whatever is the same in all its readings, so everything is done as seen from
 * the plane of the result, without the error boxes: there the standards are ideal, the device is the result, and one of the
 * standards after the other is moved (docs/DERIVATIONS.md, 9). */
/** How well the standards are known, as the user states it. What is left out counts as exact, or comes from the files where they can tell. */
export interface Tolerance{/** Half width of the length of a short, an open or a thru, in metres. */readonly lengthM?:number;
 /** Largest reflection of a load, and of each end of a thru, that the definition does not know of. For the line methods, LRM and LRRM: what each connection
  * of a standard reflects that it should not. */readonly reflection?:number;
 /** Half width of the resistance of the load of LRM and LRRM, or of the impedance of the lines, as a part of it. */readonly ohms?:number}
/** What the files themselves say about the standards, in place of a stated tolerance. */
export interface Told{/** Rms distance of a reflection of the lines from none, over the sweep, */readonly lines?:number;/** half the difference between the impedances that the two ports give, as a part. */readonly ohms?:number}
/** Squares of the change that one cause makes, by row, port to and port from; nothing where there is no result. */
export type Squares=(number[][]|undefined)[];
export interface StandardErrors{readonly causes:readonly {readonly from:string;readonly squares:Squares}[];
 /** Squares that rest on the same few readings, with how many of them there are to spare. */readonly few:readonly {readonly squares:Squares;readonly freedom:number}[];readonly told:Told;
 /** The changes scatter along a line, not evenly around. */readonly straight?:boolean}
const NONE:StandardErrors={causes:[],few:[],told:{}},zero:Complex={re:0,im:0},one:Complex={re:1,im:0};
/** Moved this far: small enough for the change to be in proportion, large enough for its digits (docs/DERIVATIONS.md, 6). */
const STEP=1e-5;
/** A line that counts less was left out of the calibration. */
const COUNTS=1e-3;
/** A network made from values, without a reading where there is none. */
function made(like:Pick['network'],hz:ArrayLike<number>,ports:number,at:(k:number)=>ComplexMatrix|undefined):Pick{
 const size=ports*ports,data=new Float64Array(2*size*hz.length),mask=new Uint8Array(size*hz.length);
 for(let k=0;k<hz.length;k++)at(k)?.forEach((r,a)=>r.forEach((v,b)=>{const q=k*size+a*ports+b;data[2*q]=v.re;data[2*q+1]=v.im;mask[q]=1}));
 const network:Network={ports,waveDef:'power',freqHz:Float64Array.from(hz),data,mask,z0:Array.from({length:ports},()=>({...like.z0[0]})),sourceId:`seen-from-the-plane-${++count}`};return {network,ports:Array.from({length:ports},(_,i)=>i)};
}
let count=0;
/** Two reflections at once, as a device that lets nothing through. */
function pairOf([a,b]:readonly [Pick,Pick]):Pick{
 const {hz,at}=commonGrid([a.network,b.network]),value=(p:Pick,k:number):Complex|undefined=>{const n=p.network,q=k*n.ports**2+p.ports[0]*(n.ports+1);return n.mask.at(q)?{re:n.data.at(2*q)!,im:n.data.at(2*q+1)!}:undefined};
 return made(a.network,hz,2,k=>{const u=value(a,at[0][k]),v=value(b,at[1][k]);return u&&v&&[[u,zero],[zero,v]]});
}
const apart=(a:ComplexMatrix,b:ComplexMatrix,by:number):number[][]=>a.map((r,i)=>r.map((v,j)=>(magnitude(sub(v,b[i][j]))/by)**2));
const values=(o:Outcome):(ComplexMatrix|undefined)[]=>o.rows.map(r=>'s' in r?r.s:undefined);
/** Adds `weight` times the squares at one frequency. */
function put(to:Squares,k:number,squares:readonly (readonly number[])[],weight:number):void{const m=to[k]??=squares.map(r=>r.map(()=>0));squares.forEach((r,i)=>r.forEach((v,j)=>{m[i][j]+=weight*v}))}
export async function standardErrors(j:Job,base:Outcome,t:Tolerance,pause:()=>Promise<void>=async()=>{}):Promise<StandardErrors>{
 if(base.ports!==2)return NONE;return j.method==='trl'||j.method==='mtrl'?ofLines(j,base,t,pause):j.method==='lrm'||j.method==='lrrm'?ofReflects(j,base,t,pause):NONE;
}
/** What the connections of a standard with reflection `size` do to the difference between the two ports, as a square, where a line between two such connections reflects
 * `reflected` at either end and passes `passed` more or less, both as squares. A connection is a small two-port: it adds e11 + 2 t Γ + e22 Γ²
 * to a reflection and e11 + e22 L² to that of a line, t + t' to what the line passes (docs/DERIVATIONS.md, 9.3). */
const connected=(size:number,reflected:number,passed:number)=>reflected*(1+size**4)+4*passed*size**2;
/** TRL and multiline TRL between two ports.
 * - Each connection of a line, the thru among them, reflects as much as stated. A thin thing in line or across the line that reflects e changes what passes by e as well
 *   (S21 = 1 - S11 or 1 + S11), and lines are about as far off in both on public measurements, so both count.
 * - With three lines or more nobody has to state it. n lines give 2 n reflections for 4 unknown numbers, and n transmissions, the same both ways, for 2. What the
 *   calibration leaves over shows how unlike ideal ones the lines are, connections and noise included (docs/DERIVATIONS.md, 9.3; D. F. Williams, J. C. M. Wang and
 *   U. Arz, IEEE Trans. Microw. Theory Techn. 51(12), 2003, 10.1109/TMTT.2003.819211, take the scatter from what the fit leaves as well).
 * - The lines keep the weights that the calibration gave them. Among ideal lines, one that is moved would be the only bad one and be left out, however little it is
 *   moved. A line that counts w is taken to scatter 1/w as much, as in any weighted fit.
 * - The reflects go through the same connections.
 * - What all lines have in common stays hidden. Their impedance is what the result refers to, so a wrong one is a wrong reference: as much as stated,
 *   or as the two loads that it was found from differ (JCGM 100:2008, eq. 5, with two readings). */
async function ofLines(j:LineJob,base:Outcome,t:Tolerance,pause:()=>Promise<void>):Promise<StandardErrors>{
 const z=base.z0,rest=base.line&&t.ohms===undefined?Math.abs(base.line.ports[0]-base.line.ports[1])/2/base.line.ohms:0,wrong=t.ohms?t.ohms/Math.sqrt(3):rest;
 const n=j.lines.length,left=j.method==='mtrl'&&t.reflection===undefined?base.rows.map(r=>{if(!('s' in r)||!r.missed)return undefined;const spare=2*(r.weights?.filter(w=>w>COUNTS).length??n)-4;return {reflected:r.missed.reflected/spare,passed:r.missed.passed/spare,spare}}):undefined;
 if(!left?.some(v=>v)&&!t.reflection&&!wrong)return NONE;
 const plain:LineJob={...j,plane:'thru-midpoint',load:undefined,lineOhms:undefined,lossTangent:undefined,near:undefined},[dut,both]=[await runCalibration(plain,pause),await runCalibration({...plain,dut:pairOf(j.reflect[0])},pause)].map(values);
 const order=j.lines.map((l,i)=>({i,length:l.lengthM})).sort((a,b)=>a.length-b.length).map(({i})=>({name:lineName(i,n),length:base.lengths?.[i]??j.lines[i].lengthM})),short=Math.min(...j.lines.map(l=>l.lengthM)),blank=():Squares=>base.rows.map(()=>undefined);
 const spare=Math.min(...left?.flatMap(v=>v?[v.spare]:[])??[],2*n-4),causes=new Map<string,Squares>(),cause=(name:string)=>{let s=causes.get(name);if(!s)causes.set(name,s=blank());return s},reflected=blank(),passed=blank(),ohms=blank();let last=performance.now();
 for(const [k,r] of base.rows.entries()){
  const s=dut[k],g=both[k],spread=left?.[k],gamma='s' in r?r.gamma:undefined;if(!('s' in r)||!gamma||!s||!g)continue;if(performance.now()-last>24){await pause();last=performance.now()}
  const reflect=scale({re:g[0][0].re+g[1][1].re,im:g[0][0].im+g[1][1].im},.5),pass=(l:number):Complex=>{const a=Math.exp(-gamma.re*l);return {re:a*Math.cos(gamma.im*l),im:-a*Math.sin(gamma.im*l)}},lines=order.map(l=>l.length-order[0].length),ideal=lines.map((l):ComplexMatrix=>[[zero,pass(l)],[pass(l),zero]]);
  const known=base.line??base.level,own:Complex=known?lineImpedance(gamma,r.hz,known.farads,known.tangent):{re:j.lineOhms??z,im:0},turn=j.plane==='thru-ends'?pass(short):one,out=(v:ComplexMatrix,by=1)=>renormalizeFromLine(v.map(q=>q.map(c=>mul(c,turn))),scale(own,by),z).value;
  const common={expectedPerM:gamma,expectedReflectPhaseRad:Math.atan2(reflect.im,reflect.re),measurementState:'common-error-boxes-switch-terms-resolved' as const,measuredPort2Reflect:reflect};
  const solve=(m:readonly ComplexMatrix[],mine:Complex):ComplexMatrix=>out(n>2?prepareMultilineTrl({...common,measuredPort1Reflect:mine,lines:m.map((measured,i)=>({lengthM:lines[i],measured})),reflectOffsetM:0,weights:'s' in r?r.weights:undefined,isolation:'resolved',outputPlane:'thru-midpoint'}).apply(s)
   :prepareMeasuredTrl({...common,measuredPort1Reflect:mine,thru:m[0],line:m[1],thruLengthM:0,deltaLengthM:lines[1],frequencyHz:r.hz,referenceOhms:z}).apply(s).calibrated);
  try{
   const at=solve(ideal,reflect);
   if(spread||t.reflection){
    const [u,v]=spread?[spread.reflected,spread.passed]:[t.reflection!**2,t.reflection!**2],size=magnitude(reflect),share=(i:number)=>spread?r.weights?.[i]??1:1;
    const add=(name:string,change:number[][],r:number,p:number)=>{put(cause(name),k,change,r+p);if(spread){put(reflected,k,change,r);put(passed,k,change,p)}};
    // One end, the other end, and what passes both ways.
    order.forEach(({name},i)=>{for(const spots of [['00'],['11'],['01','10']])add(name,apart(solve(ideal.map((m,q)=>q===i?m.map((row,x)=>row.map((c,y)=>spots.includes(`${x}${y}`)?{re:c.re+STEP,im:c.im}:c)):m),reflect),at,STEP),...(spots.length>1?[0,v/share(i)]:[u/share(i),0]) as [number,number])});
    add('反射標準',apart(solve(ideal,{re:reflect.re+STEP,im:reflect.im}),at,STEP),connected(size,u,0),connected(size,0,v));
   }
   if(wrong){const change=apart(out(s,1+STEP),out(s),STEP);put(cause('線的阻抗'),k,change,wrong**2);if(rest)put(ohms,k,change,wrong**2)}
  }catch{/* Too near to half a wave: no range can be told. */for(const c of [...causes.values(),reflected,passed])if(c[k])c[k]=r.s.map(q=>q.map(()=>Infinity));put(cause('傳輸線'),k,r.s.map(q=>q.map(()=>1)),Infinity)}
 }
 const shown=left?.flatMap(v=>v?[v.reflected]:[])??[];
 return {causes:[...causes].map(([from,squares])=>({from,squares})),few:[...(left?[{squares:reflected,freedom:spare},{squares:passed,freedom:spare}]:[]),...(rest?[{squares:ohms,freedom:1}]:[])],told:{...(shown.length?{lines:Math.sqrt(shown.reduce((a,b)=>a+b,0)/shown.length)}:{}),...(rest?{ohms:rest}:{})}};
}
/** LRM and LRRM: the thru and the boards go through connections as above, and each load reflects as much as stated that its value does not tell. The load is found from
 * the whole sweep, so the whole calibration is solved again for each, as seen from the plane. A change counts in both of its directions, as a load
 * that only looks inductive is mostly found out and one with another resistance is not. */
async function ofReflects(j:MatchJob,base:Outcome,t:Tolerance,pause:()=>Promise<void>):Promise<StandardErrors>{
 if(!t.reflection)return NONE;const u=t.reflection**2,hz=base.rows.map(r=>r.hz),like=j.thru.network,kinds=(['short','open','load'] as const).filter(k=>k!=='open'||j.method==='lrrm');
 const seen=new Map<string,readonly (ComplexMatrix|undefined)[]>();for(const k of kinds){const o=await runCalibration({...j,dut:pairOf(j.measured[k]!)},pause),by=new Map(o.rows.map((r,i)=>[r.hz,values(o)[i]]));seen.set(k,hz.map(f=>by.get(f)))}
 const board=(kind:string,port:0|1,by:Complex=zero)=>made(like,hz,1,k=>{const v=seen.get(kind)![k]?.[port][port];return v&&[[{re:v.re+by.re,im:v.im+by.im}]]}),both=(kind:string):readonly [Pick,Pick]=>[board(kind,0),board(kind,1)];
 const told=base.load?.line&&reflectsOf(j).admittances,value=j.value??(told?([0,1] as const).map(p=>made(like,hz,1,k=>[[reflectionOf(told(hz[k])[p])]])) as unknown as [Pick,Pick]:undefined);
 const plane:MatchJob={method:j.method,dut:made(like,hz,2,k=>values(base)[k]),thru:made(like,hz,2,()=>[[zero,one],[one,zero]]),measured:{short:both('short'),load:both('load'),...(j.method==='lrrm'?{open:both('open')}:{})},loadOhms:j.loadOhms,value};
 const at=values(await runCalibration(plane,pause)),causes:{from:string;squares:Squares}[]=[],size=(kind:string,k:number)=>{const v=seen.get(kind)![k];return v?(magnitude(v[0][0])+magnitude(v[1][1]))/2:0};
 const thru=(spots:readonly string[],by:Complex)=>({thru:made(like,hz,2,()=>[[zero,one],[one,zero]].map((r,x)=>r.map((c,y)=>spots.includes(`${x}${y}`)?{re:c.re+by.re,im:by.im}:c)))});
 const moved=(kind:'short'|'open'|'load',port:0|1)=>(by:Complex)=>{const was=plane.measured[kind]!;return {measured:{...plane.measured,[kind]:port?[was[0],board(kind,1,by)]:[board(kind,0,by),was[1]]}}};
 for(const [from,change,square] of [['直通',(by:Complex)=>thru(['00'],by),()=>u],['直通',(by:Complex)=>thru(['11'],by),()=>u],['直通',(by:Complex)=>thru(['01','10'],by),()=>u],['短路',moved('short',0),(k:number)=>connected(size('short',k),u,u)],
  ...(j.method==='lrrm'?[['開路',moved('open',0),(k:number)=>connected(size('open',k),u,u)] as const]:[]),['匹配',moved('load',0),()=>u],['匹配',moved('load',1),()=>u]] as const){
  let squares=causes.find(c=>c.from===from)?.squares;if(!squares)causes.push({from,squares:squares=base.rows.map(()=>undefined)});
  for(const by of [{re:STEP,im:0},{re:0,im:STEP}]){const q=values(await runCalibration({...plane,...change(by)},pause));
   base.rows.forEach((r,k)=>{if(!('s' in r))return;const a=q[k],b=at[k];put(squares!,k,a&&b?apart(a,b,STEP):r.s.map(m=>m.map(()=>Infinity)),square(k)/2)})}
 }
 // Only the resistive part of a change gets far, as the rest is found out with the load: the result scatters along a line.
 return {causes,few:[],told:{},straight:true};
}
