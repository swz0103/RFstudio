import {FINE,index,WEAK as LARGER,type Network,type NetworkView} from '../model/network';
import type {ResultCheck} from '../model/calibration-setup';
import {sharedPoints} from '../model/frequency-grid';
import {add,div,magnitude,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {removeFixtures,renormalizeFromLine,renormalizeRealScattering,sampleScattering} from '../rf-core/network-matrix';
import {commonGrid,connectionRows,equalFixtureRows,sameReference,type EqualFixtureRow} from '../analysis/two-port-workspace';
export {commonGrid,referredTo,sameReference} from '../analysis/two-port-workspace';
import {guidedHz,standardResponse,type KitOffset} from './kit-fit';
import {estimatePermittivity,LIGHT,lineDelay,velocityOf} from './line-delay';
import {lineFromLoad,lineImpedance,lineLevel,MOST_TANGENT,partsAdmittance,type LineValue} from './line-impedance';
import {loadSlot,type LoadSlot} from './load-slot';
import {matchedThru} from './adapter';
import {correctMultiport,joined,starTerms,termsOfCorrection,treeTerms,unterminateMultiport} from './multiport';
import {splitFixture,splitFixturePair,type SplitQuality} from './fixture-split';
import {solveOnePort} from './one-port';
import {solRows} from './session';
import {switchCheck,type SwitchFinding} from './switch-check';
import {loadAdmittance,loadInductance,reflectMatch,type BoardPair,type LoadValue,type ReflectReading} from './reflect-match';
import {calibrateSeparateSoltBatch} from './solt-sweep';
import {correctTwelveTerm,solveKnownThru,spareEquation,type TwelveTerms} from './twelve-term';
import {switchTermFrom} from './switch-terms';
import {negated,reciprocalTermsBetween} from './unknown-thru';
import {followSign,type FollowedSign} from './phase-sign';
import {largestPower,passivityLoss,passivityPercent} from '../rf-core/passivity';
import {prepareMeasuredTrl} from './trl-known-reflect';
import {lightLines,manyLines,prepareMultilineTrl} from './trl-multiline';
import {CLEAR,expectation,toldApart} from '../rf-core/propagation';
import {calibrateMultilineDutSweep} from './trl-multiline-sweep';
import {shownLengths} from './line-lengths';
import {calibrateTrlSweep} from './trl-sweep';

export type Reflect='short'|'open'|'load';
/** Ports of one file, in the order the standard uses them. */
export interface Pick{readonly network:NetworkView;readonly ports:readonly number[]}
export type Definition={readonly kind:'ideal'}|{readonly kind:'model';readonly offset:KitOffset;readonly parameters:Readonly<Record<string,number>>}|{readonly kind:'file';readonly picks:readonly Pick[]}
 /** A thru that only has to be reciprocal (SOLR). */
 |{readonly kind:'unknown';/** About how long the thru takes; one value for each thru, or one for all. */readonly delayPs?:number|readonly (number|undefined)[]|undefined;/** It reflects nothing, so that without files of the switch terms they come out of it. */readonly matched?:boolean|undefined};
/** The typed delay of one of the thrus. */
export const delayOfThru=(d:Extract<Definition,{kind:'unknown'}>,k:number):number|undefined=>typeof d.delayPs==='object'?d.delayPs[k]:d.delayPs;
export type Definitions=Readonly<Record<Reflect|'thru',Definition>>;
/** Cut-off frequency of the guide that a kit is made of; nothing for a coaxial one. */
export const cutoffOf=(j:Job):number|undefined=>j.method==='sol'||j.method==='solt'?j.cutoffHz??Object.values(j.definitions).flatMap(d=>d.kind==='model'&&d.offset.cutoffHz?[d.offset.cutoffHz]:[])[0]:undefined;
export type Plane='thru-midpoint'|'thru-ends';
interface Lines{readonly lines:readonly {readonly lengthM:number;readonly picks:readonly Pick[]}[];/** The lengths are those of `timedLines`, found from the files. */readonly timed?:true|undefined;readonly reflect:readonly (readonly [Pick,Pick])[];readonly reflectKind:'short'|'open';readonly plane:Plane;readonly permittivity?:number|undefined;readonly switches?:readonly Pick[]|undefined;/** Impedance of the lines, when it is known. */readonly lineOhms?:number|undefined;/** Loss tangent of their board. With a known impedance, only this makes it follow the propagation instead of being the same at all frequencies. */readonly lossTangent?:number|undefined;/** Two ports: a load on either one, from which the impedance is found when it is not known. Without both it is that of the files. */readonly load?:readonly [Pick,Pick]|undefined;/** Resistance of those loads at 0 Hz; without it, the reference impedance of the files. */readonly loadOhms?:number|undefined;/** What `load` told for almost the same readings; the search goes on from there. */readonly near?:LineValue|undefined;/** Multiline TRL between two ports: how much each line counts at every frequency, the shortest first, as an earlier run found for almost the same readings. */readonly weights?:readonly (readonly number[]|undefined)[]|undefined}
/** Everything is in waveguide with this cut-off frequency: also for files that say what a standard is, and for a thru that is not known. */
interface Guide{readonly cutoffHz?:number|undefined}
/** Ports that a thru joins, from 0. `unknown`: nobody knows it, and it only has to be reciprocal. */
export interface Join{readonly ports:readonly [number,number];readonly unknown?:boolean|undefined;/** About how long an unknown one takes. */readonly delayPs?:number|undefined}
/** One calibration as chosen on screen. In four-port jobs `picks` follow the pairs 1-2, 1-3, 1-4. */
export type Job={readonly dut:Pick}&(
 |({readonly method:'sol';readonly measured:Readonly<Record<Reflect,Pick>>;readonly definitions:Definitions}&Guide)
 |(Guide&{readonly method:'solt';readonly measured:Readonly<Record<Reflect,readonly Pick[]>>;readonly thru:readonly Pick[];/** What each thru joins, and whether it is unknown although the others are not. Without this they are 1-2, 1-3, 1-4 and all like `definitions.thru`. */readonly joins?:readonly Join[]|undefined;readonly definitions:Definitions;readonly isolation?:Pick|undefined;/** Only used with an unknown thru. */readonly switches?:readonly Pick[]|undefined})
 |({readonly method:'trl'|'mtrl'}&Lines)
 /** Nothing has to be known of the reflects, only that both ports see the same one and that one of them has no losses: the short of LRM, the open of LRRM. LRM uses short and load, LRRM short and open. */
 |{readonly method:'lrm'|'lrrm';readonly measured:Readonly<Record<'short'|'load',readonly [Pick,Pick]>>&{readonly open?:readonly [Pick,Pick]|undefined};readonly thru:Pick;readonly switches?:readonly Pick[]|undefined;/** Resistance of the load at 0 Hz; without it, the reference impedance of the files. */readonly loadOhms?:number|undefined;/** Loss tangent of the board, for `line`. */readonly lossTangent?:number|undefined;/** A line longer than the thru, which tells what the load of either port is beside that. */readonly line?:Pick|undefined;/** What that line told for almost the same readings. */readonly near?:LineValue|undefined;/** Reflection of the load on either port, known from elsewhere. It goes before everything else. */readonly value?:readonly [Pick,Pick]|undefined}
 |{readonly method:'deembed';readonly left:Pick;readonly right:Pick}
 |{readonly method:'split';readonly thru:Pick;readonly symmetryTolerance:number;/** The two sides may differ: they are told apart in time (IEEE 370 without impedance correction). */readonly inTime?:boolean|undefined});
export type Row={readonly hz:number;readonly s:ComplexMatrix;/** Line methods: the propagation constant of the lines, in the unit of their lengths. */readonly gamma?:Complex|undefined;readonly residual?:number|undefined;/** Multiline TRL between two ports: the squares of how far the lines are from ideal ones, all lines as far as they count and both directions together. */readonly missed?:{readonly reflected:number;readonly passed:number}|undefined;/** Multiline TRL: how much each line counted, the shortest first. */readonly weights?:readonly number[]|undefined;readonly weak?:boolean|undefined;/** SOLT with a known thru between two ports: its error terms. */readonly terms?:TwelveTerms|undefined}|{readonly hz:number;readonly reason:string};
/** `weak`: no pair of lines is long enough at this frequency. `residual`, line methods: how far the corrected standards are from what this calibration takes
 * them for. It says whether the standards agree with each other and not whether the result is right, so it is shown and nothing is judged by it
 * (docs/DERIVATIONS.md, section 6). */
export interface Outcome{readonly rows:readonly Row[];readonly z0:number;readonly ports:number;/** Cut-off frequency of the guide of the standards. Delays are those of the lengths in free space then. */readonly cutoffHz?:number|undefined;readonly permittivity?:number|undefined;/** Line methods, when nobody gave the lengths: seconds that each line takes longer than the shortest. */readonly delays?:readonly number[]|undefined;/** Unknown thrus, in the order of `joinsOf`: how its sign was found, and the largest reflection that it came out with. */readonly thruSigns?:readonly (FollowedSign&{readonly reflection:number})[]|undefined;/** The largest switch term that the thrus showed: an unknown one taken for one without reflections, or known ones beside it. */readonly thruSwitch?:number|undefined;/** With an unknown thru: ports whose switch term nothing told, so that they count as free of it. */readonly untold?:readonly number[]|undefined;/** Several known thrus at one port each show its load match: how far two of them are apart at most, where, and the one that is furthest from the mean of the others. */readonly loads?:readonly {readonly port:number;readonly most:number;readonly hz:number;readonly thru?:number}[]|undefined;/** LRM and LRRM: the same for which of two points is the short. Its phase goes there and back. */readonly shortSign?:FollowedSign|undefined;/** Multiline TRL: the lengths that the lines themselves show, in the order of the lines of the job. */readonly lengths?:readonly number[]|undefined;/** Multiline TRL: lines of the job that hardly counted, and where. */readonly light?:readonly {readonly line:number;readonly from:number;readonly to:number}[]|undefined;/** LRRM has an equation to spare: how far the boards of each kind are apart between the ports, at most, and where. */readonly apart?:Readonly<Record<Reflect,{readonly most:number;readonly hz:number}>>|undefined;/** Line methods: what the lines say about the switch terms. */readonly switching?:SwitchFinding|undefined;/** Thru board split in time: impedance and delay at the cut, and its length in waves at the top frequency. */readonly cut?:{readonly ohms:number;readonly delaySeconds:number;readonly waves:number;/** Widest frequency step times the delay. */readonly crowding:number;readonly resampled:boolean;readonly quality:SplitQuality}|undefined;/** Thru board taken as two equal halves: their IEEE 370 passivity in percent. */readonly halfPassive?:number|undefined;/** The same: delay of the whole board, from its phase. */readonly halfSeconds?:number|undefined;/** Known thru, for each of them and at every row: 1 where the standards agree with each other. */readonly spare?:readonly (readonly (Complex|undefined)[])[]|undefined;/** SOL and SOLT: frequencies that lie between the points of a file that says what a standard is. */readonly between?:number|undefined;/** Widest step of those files that a value was filled into, in hertz. */readonly bridged?:number|undefined;/** SOL and SOLT: ports whose load file seems to be in another place. */readonly misplaced?:readonly (LoadSlot&{readonly port:number})[]|undefined;/** LRM and LRRM: the load that set the scale. */readonly load?:LoadValue|undefined;/** Line methods: the impedance of the lines as it was found from a load, */readonly line?:LineValue|undefined;/** What a typed impedance and loss tangent came to; */readonly level?:{readonly farads:number;readonly tangent:number}|undefined;/** or why that could not be done; the lines are then taken to have the impedance of the files. */readonly lineLost?:string|undefined}

/** What the thrus of a SOLT job join, in their order. */
export const joinsOf=(j:Extract<Job,{method:'solt'}>):readonly Join[]=>{const d=j.definitions.thru;return j.thru.map((_,k)=>{const q=j.joins?.[k]??{ports:[0,k+1] as const};return d.kind==='unknown'?{ports:q.ports,unknown:true,delayPs:q.delayPs??delayOfThru(d,k)}:q})};
/** The same standards with another device. */
export const withDevice=(j:Job,dut:Pick):Job=>({...j,dut});
/** Chosen ports of a file at chosen samples, as a network of its own. */
function take(p:Pick,hz:Float64Array,at:Int32Array):Network{
 const n=p.network,k=p.ports.length,data=new Float64Array(2*k*k*hz.length),mask=new Uint8Array(k*k*hz.length);
 for(let i=0;i<hz.length;i++)for(let a=0;a<k;a++)for(let b=0;b<k;b++){const from=index(n,at[i],p.ports[a],p.ports[b]),to=2*(i*k*k+a*k+b),re=n.data.at(from)!,im=n.data.at(from+1)!;data[to]=re;data[to+1]=im;mask[to/2]=n.mask.at(from/2)&&Number.isFinite(re)&&Number.isFinite(im)?1:0}
 return {ports:k,waveDef:'power',freqHz:hz,data,mask,z0:p.ports.map(q=>({...n.z0[q]})),sourceId:n.sourceId+'#'+p.ports.map(q=>q+1).join('')};
}
/** One reflection as a file of its own. */
function oneReflection(hz:Float64Array,z:number,of:(i:number)=>Complex|undefined):Network{
 const data=new Float64Array(2*hz.length),mask=new Uint8Array(hz.length);hz.forEach((_,i)=>{const v=of(i);if(v&&Number.isFinite(v.re+v.im)){data[2*i]=v.re;data[2*i+1]=v.im;mask[i]=1}});return {ports:1,waveDef:'power',freqHz:hz,data,mask,z0:[{re:z,im:0}],sourceId:'worked-out'};
}
/** Files that say what a standard is. They are no readings. */
export const definitionPicks=(j:Job):Pick[]=>j.method==='sol'||j.method==='solt'?Object.values(j.definitions).flatMap(v=>v.kind==='file'?[...v.picks]:[]):j.method==='lrm'||j.method==='lrrm'?[...(j.value??[])]:[];
/** Everything that has to be there at every frequency. A load that only tells the impedance of the lines is not among it, nor a line that only tells the value of the loads. */
export function jobPicks(j:Job):Pick[]{
 const files=definitionPicks(j);
 switch(j.method){
  case 'sol':return [j.dut,...Object.values(j.measured),...files];
  case 'solt':return [j.dut,...Object.values(j.measured).flat(),...j.thru,...(j.isolation?[j.isolation]:[]),...(j.switches??[]),...files];
  case 'lrm':case 'lrrm':return [j.dut,...j.measured.short,...(j.method==='lrrm'?j.measured.open??[]:[]),...j.measured.load,j.thru,...(j.switches??[]),...files];
  case 'deembed':return [j.dut,j.left,j.right];case 'split':return [j.dut,j.thru];
  default:return [j.dut,...j.lines.flatMap(l=>[...l.picks]),...j.reflect.flat(),...(j.switches??[])];
 }
}
/** Radians of arc that a definition may run forwards, from any of its points to a later one. */
const FORWARD=2;
/** Steps of a definition file, one for each pair of neighbours, where the phase turned by half a turn or more. A phase is known only but for whole turns, so a
 * step of t turns looks like one of t - 1. Two things in the file itself tell the two apart.
 * Steps of half the width or less show the delay, and so how far the wide one turns; its whole turns are added before it counts for wider ones. Together they have to be a tenth as wide as it, or their noise would decide.
 * And no standard answers before the wave has reached it: its phase runs backwards as the frequency rises. Where the short way round goes forwards, on and on,
 * the long way is the true one. The limit is our own (docs/DERIVATIONS.md): a reference plane behind the standard, or noise, turns a little forwards as well.
 * With even steps, one whole turn and up to half of another looks like a short step, and nothing can tell: the page names the delay from which on that happens.
 * An angle counts by the size of what turns, as a load may circle any way. */
function tooWide(n:NetworkView):Uint8Array{
 const size=n.ports*n.ports,steps=Math.max(0,n.freqHz.length-1),out=new Uint8Array(steps),width=Float64Array.from(out,(_,k)=>n.freqHz.at(k+1)!-n.freqHz.at(k)!),order=Array.from(out.keys()).sort((a,b)=>width[a]-width[b]),uneven=steps>1&&width[order[0]]*2<=width[order[steps-1]];
 for(let c=0;c<size;c++){
  const at=(k:number)=>{const x=2*(k*size+c);return n.mask.at(x/2)?{re:n.data.at(x)!,im:n.data.at(x+1)!}:undefined},turned=Array.from(out,(_,k)=>{const u=at(k),v=at(k+1);return u&&v?{by:Math.atan2(v.im*u.re-v.re*u.im,v.re*u.re+v.im*u.im),large:Math.sqrt(magnitude(u)*magnitude(v))}:undefined});
  if(uneven){const real=turned.map(t=>t?.by??0);let j=0,span=0,sum=0;for(const k of order){for(;width[order[j]]*2<=width[k];j++)if(turned[order[j]]){span+=width[order[j]];sum+=real[order[j]]}if(span*10<width[k])continue;const way=sum/span*width[k];real[k]+=2*Math.PI*Math.round((way-real[k])/2/Math.PI);if(Math.abs(way)*(turned[k]?.large??0)>Math.PI)out[k]=1}}
  let sum=0,from=0,peak=0,top=0;const close=(next:number)=>{if(peak>FORWARD)out.fill(1,from,top+1);sum=peak=0;from=next};
  turned.forEach((t,k)=>{if(t)sum+=t.large*t.by;if(!t||sum<=0)close(k+1);else if(sum>peak){peak=sum;top=k}});close(0);
 }
 return out;
}
/** What a standard is, between the points of its file: magnitude and phase go straight from one point to the next, the phase the short way round. So the
 * points have to be less than half a turn apart, a quarter of one over the delay of the standard; where they are seen not to be, there is no value. Outside the file there is no value. Standards may be
 * interpolated as their reflection is smooth (M. G. Cox et al., IEEE Trans. Instrum. Meas. 52(1), 2003, pp. 27-37, 10.1109/TIM.2003.809101); this rule was the best of
 * three that were tried (docs/DERIVATIONS.md). Readings are never filled in. */
function between(n:NetworkView,hz:Float64Array):NetworkView{
 const [own,there]=sharedPoints([hz,Float64Array.from(n.freqHz)]);if(own.length===hz.length)return n;
 const last=n.freqHz.length-1,exact=new Map(own.map((i,k)=>[i,there[k]])),keep=Array.from(hz.keys()).filter(i=>exact.has(i)||hz[i]>n.freqHz.at(0)!&&hz[i]<n.freqHz.at(last)!),size=n.ports*n.ports,data=new Float64Array(2*size*keep.length),mask=new Uint8Array(size*keep.length),wide=tooWide(n);
 let q=0;keep.forEach((i,k)=>{
  const at=exact.get(i);while(q<last-1&&n.freqHz.at(q+1)!<hz[i])q++;const a=at??q,b=at??q+1,t=at===undefined?(hz[i]-n.freqHz.at(q)!)/(n.freqHz.at(q+1)!-n.freqHz.at(q)!):0;
  for(let c=0;c<size;c++){
   const x=2*(a*size+c),y=2*(b*size+c),u={re:n.data.at(x)!,im:n.data.at(x+1)!},v={re:n.data.at(y)!,im:n.data.at(y+1)!},to=2*(k*size+c);mask[to/2]=n.mask.at(x/2)&&n.mask.at(y/2)&&!(t&&wide[q])?1:0;if(!t){data[to]=u.re;data[to+1]=u.im;continue}
   const m=(1-t)*Math.hypot(u.re,u.im)+t*Math.hypot(v.re,v.im),p=Math.atan2(u.im,u.re)+t*Math.atan2(v.im*u.re-v.re*u.im,v.re*u.re+v.im*u.im);data[to]=m*Math.cos(p);data[to+1]=m*Math.sin(p);
  }
 });
 return {...n,freqHz:Float64Array.from(keep,i=>hz[i]),data,mask,sourceId:n.sourceId+'~'};
}
/** The job without the files that say what its standards are. */
export function readingsOnly(j:Job):Job{
 const ideal={kind:'ideal'} as const;return j.method==='sol'||j.method==='solt'?{...j,definitions:{short:ideal,open:ideal,load:ideal,thru:ideal}}:j.method==='lrm'||j.method==='lrrm'?{...j,value:undefined}:j;
}
/** The job with the files of its definitions at the frequencies of its readings; the device counts among them unless it is left out. */
export function prepared(j:Job,device=true):Job{
 if(!definitionPicks(j).length)return j;
 const {hz}=commonGrid([...new Set(jobPicks(readingsOnly(j)).filter(p=>device||p!==j.dut).map(p=>p.network))]),made=new Map<NetworkView,NetworkView>();let changed=false;
 const fill=(p:Pick):Pick=>{let n=made.get(p.network);if(!n)made.set(p.network,n=between(p.network,hz));if(n===p.network)return p;changed=true;return {...p,network:n}};
 if(j.method==='lrm'||j.method==='lrrm'){const [a,b]=j.value!.map(fill);return changed?{...j,value:[a,b]}:j}if(j.method!=='sol'&&j.method!=='solt')return j;
 const definitions=Object.fromEntries(Object.entries(j.definitions).map(([k,d])=>[k,d.kind==='file'?{...d,picks:d.picks.map(fill)}:d])) as Definitions;return changed?{...j,definitions}:j;
}
const of=(n:NetworkView,i:number)=>sampleScattering(n,i).value;
export type MatchJob=Extract<Job,{method:'lrm'|'lrrm'}>;
/** Besides the short and the load: none in LRM, the open in LRRM. */
function thirdOf(j:MatchJob):readonly [Pick,Pick]|undefined{if(j.method==='lrm')return undefined;if(!j.measured.open)throw Error('LRRM 還要兩埠的開路');return j.measured.open}
/** Resistance of a load at 0 Hz: as it was given, or else the reference impedance. */
function resistance(given:number|undefined,z:number):LineValue['load']{const ohms=given??z;if(!(ohms>0&&Number.isFinite(ohms)))throw Error('匹配的直流電阻要大於 0');return {ohms,assumed:given===undefined}}
/** What the boards of an LRM or LRRM job say without the device. */
interface Reflects{readonly load:LoadValue;/** Admittance of the load of either port relative to the reference, unless files tell it. */readonly admittances:(hz:number)=>BoardPair;/** Which of the two points that no exchange moves is the short. */readonly turned:(hz:number)=>boolean;readonly sign?:FollowedSign|undefined}
/** Every frequency that the boards have counts, also where the device was not measured. */
function findReflects(j:MatchJob):Reflects{
 const third=thirdOf(j),boards=[...j.measured.short,...j.measured.load,...(third??[]),j.thru,...(j.switches??[])],value=j.value&&(filled=>filled.method===j.method?filled.value:undefined)(prepared(j,false)),picks=[...boards,...(value??[])],{hz,at}=commonGrid(picks.map(p=>p.network)),z=j.thru.network.z0[0]?.re??NaN,r=resistance(j.loadOhms,z);
 const nets=picks.map((p,k)=>take(p,hz,at[k])),[s1,s2,l1,l2]=nets,[o1,o2]=third?nets.slice(4):[],[thru,...gammas]=nets.slice(third?6:4,boards.length),told=nets.slice(boards.length),g=(n:Network,i:number)=>of(n,i)[0][0];
 const line=j.value?undefined:lineOfMatch(j),parts=typeof line==='object'?line.value:undefined,alone:BoardPair=[{re:z/r.ohms,im:0},{re:z/r.ohms,im:0}],by=(f:number):BoardPair=>parts?[partsAdmittance(parts.parts[0],r.ohms,f,z),partsAdmittance(parts.parts[1],r.ohms,f,z)]:alone;
 const solve=(i:number,turned=false)=>{try{return reflectMatch(gammas.length?unterminateMultiport(of(thru,i),gammas.map(n=>g(n,i))):of(thru,i),{short:[g(s1,i),g(s2,i)],load:[g(l1,i),g(l2,i)],...(third?{open:[g(o1,i),g(o2,i)] as const}:{})},told.length?[admittanceOf(g(told[0],i)),admittanceOf(g(told[1],i))]:by(hz[i]),turned)}catch{/* A point without a reading is left out. */return undefined}};
 // A short turns the wave around, as seen from the load, and its phase goes on from there. One point alone has to be near to it.
 const side=Array.from(hz,(_,i)=>solve(i)?.side),many=side.filter(q=>q).length,sign=many?followSign(hz,side,-1,many<2?0:undefined):undefined,turned=sign?.turned??[];
 const known=!!told.length||!!parts,read=known?[]:Array.from(hz).flatMap((f,i):ReflectReading[]=>{const q=solve(i,turned[i]);return q?[{hz:f,seen:third?q.open!:q.short}]:[]}),alike=known?{henries:0,from:parts?.from??0,to:parts?.to??0,points:parts?.points??0}:loadInductance(read,r.ohms),load:LoadValue={...r,...alike,...(told.length?{given:true}:typeof line==='object'?{line:line.value,turn:360*hz[hz.length-1]*line.seconds}:line?{lost:line}:{})};
 return {load,admittances:f=>{if(parts)return by(f);const y=loadAdmittance(load,f,z);return [y,y]},sign,turned:f=>{let a=0,b=hz.length-1;while(b-a>1){const m=(a+b)>>1;if(hz[m]<=f)a=m;else b=m}return !!turned[Math.abs(hz[b]-f)<Math.abs(hz[a]-f)?b:a]}};
}
const zero:Complex={re:0,im:0},one:Complex={re:1,im:0},turnedOver=(v:Complex):Complex=>div(sub(one,v),add(one,v));
/** From a reflection and back, both relative to the reference: the same formula. */
export const admittanceOf=turnedOver;export const reflectionOf=turnedOver;
function known(kind:Reflect|'thru',d:Definition,hz:Float64Array,z:number,get:(p:Pick)=>Network,port=0):Network{
 if(d.kind==='unknown')throw Error('未知的標準件沒有已知值');
 if(d.kind==='file')return get(d.picks[Math.min(port,d.picks.length-1)]);
 const k=kind==='thru'?2:1,data=new Float64Array(2*k*k*hz.length),mask=new Uint8Array(k*k*hz.length).fill(1),cut=d.kind==='model'&&d.offset.cutoffHz||-1;
 hz.forEach((f,i)=>{if(f<=cut){mask.fill(0,i*k*k,(i+1)*k*k);return}const v:Complex[]=d.kind==='model'?standardResponse(kind,d.offset,d.parameters,f,z):kind==='thru'?[zero,one,one,zero]:[kind==='short'?{re:-1,im:0}:kind==='open'?one:zero];v.forEach((c,q)=>{data[2*(i*k*k+q)]=c.re;data[2*(i*k*k+q)+1]=c.im})});
 return {ports:k,waveDef:'power',freqHz:hz,data,mask,z0:Array.from({length:k},()=>({re:z,im:0})),sourceId:'known:'+kind+':'+port};
}
/** What the standards of a job are at these frequencies, each as a file, by kind and then by port. An unknown thru is not among them. */
export function definitionFiles(j:Extract<Job,{method:'sol'|'solt'}>,hz:Float64Array):Map<Reflect|'thru',Pick[]>{
 const z=j.dut.network.z0[0]?.re??NaN,get=(p:Pick)=>take(p,hz,commonGrid([p.network,{...p.network,freqHz:hz}]).at[0]),out=new Map<Reflect|'thru',Pick[]>();
 for(const kind of ['short','open','load','thru'] as const){const d=j.definitions[kind];if(d.kind==='unknown'||kind==='thru'&&j.method==='sol')continue;
  const made=new Map<Pick|undefined,Pick>();out.set(kind,(d.kind==='file'?d.picks:[undefined]).map(p=>{let n=made.get(p);if(!n){const network=known(kind,d,hz,z,()=>get(p!));made.set(p,n={network,ports:Array.from({length:network.ports},(_,i)=>i)})}return n}))}
 return out;
}
/** Delay from the first to the last frequency, when the phase turns less than half a turn from one point to the next. */
function delayFromSteps(hz:Float64Array,through:(i:number)=>Complex):number{
 let turned=0,was=through(0);for(let i=1;i<hz.length;i++){const now=through(i);turned+=Math.atan2(now.im*was.re-now.re*was.im,now.re*was.re+now.im*was.im);was=now}
 return -turned/(2*Math.PI*(hz[hz.length-1]-hz[0]));
}
/** Plain wording for a point that could not be solved. */
export function reasonOf(e:unknown):string{
 const t=e instanceof Error?e.message:String(e);
 if(/branch|degenerate|propagation pairs|eigen|told apart|settle|separation/i.test(t))return '線長差太短，或太接近半波長';
 if(/Invalid sample|無效|masked|mask/i.test(t))return '檔案在這個頻率沒有有效資料';
 if(/[Rr]eflect/.test(t))return '反射標準分不出正負';
 if(/^[\x00-\x7f]*$/.test(t))return '這個頻率解不出來';
 return t;
}
export type LineJob=Extract<Job,{method:'trl'|'mtrl'}>;
type Get=(p:Pick)=>Network;
export const lineName=(k:number,lines:number)=>k?lines>2?'傳輸線 '+k:'傳輸線':'直通';
/** What the lines say before anything is corrected with them. Lengths are taken from the shortest line, which acts as the thru. */
function ruleLines(j:LineJob,get:Get){
 const lines=[...j.lines].sort((a,b)=>a.lengthM-b.lengthM),lengths=lines.map(l=>l.lengthM);
 if(lengths.some(l=>!Number.isFinite(l)||l<0)||!(lengths[lengths.length-1]>lengths[0]))throw Error('每條線的長度要不一樣');
 if(j.method==='mtrl'&&!manyLines(lines))throw Error('多線 TRL 要 3 到 16 條線，連直通在內');
 const held=new Map<string,string>(),file=(p:Pick)=>number(p.network)+':'+p.ports.join(',');
 for(const [k,l] of j.lines.entries())for(const p of l.picks){const name=lineName(k,j.lines.length),twin=held.get(file(p));if(twin)throw Error(`${twin}和${name}是同一個檔案`);held.set(file(p),name)}
 const own=held.get(file(j.dut));if(own)throw Error(`待測件和${own}是同一個檔案`);
 // The files know the speed better than a typed value, which may be for a neighbouring board.
 const seen=j.timed?undefined:estimatePermittivity(lines.map(l=>({lengthM:l.lengthM,network:get(l.picks[0])})))?.value,permittivity=j.permittivity??seen;
 if(!permittivity)throw Error('從這幾條線看不出傳播速度，請填等效介電常數');
 return {lines,permittivity,phaseVelocity:velocityOf(seen??permittivity),base:lengths[0],expected:j.reflectKind==='short'?Math.PI:0,/** How well the lines are told apart where their propagation is this, from 0 to 1. */clear:(gamma:Complex)=>toldApart(gamma.im,lengths),/** Lengths that the lines themselves show, sorted as `lines`. */shown:undefined as readonly number[]|undefined};
}
/** A two-port device between the lines, relative to their impedance, at the frequencies that `get` gives. */
function* betweenLines(j:LineJob,ruled:ReturnType<typeof ruleLines>,get:Get,dut:Network):Generator<Row>{
 const {lines,phaseVelocity,base,expected,clear}=ruled;
 const [r1,r2]=j.reflect[0],sw=j.switches,switchTerms=sw?{kind:'measured' as const,forward:get(sw[1]),reverse:get(sw[0])}:{kind:'resolved' as const};
 // A reflect kept as one two-port file can have its switch terms removed like the lines.
 const paired=r1.network===r2.network&&r1.network.ports===2&&r1.ports[0]===0&&r2.ports[0]===1,both=paired?get({network:r1.network,ports:[0,1]}):undefined;
 const isolation='explicit-zero-assumption' as const;
 if(j.method==='mtrl')for(const q of calibrateMultilineDutSweep({lines:lines.map(l=>({lengthM:l.lengthM,network:get(l.picks[0])})),phaseVelocity,isolation,switchTerms,reflect1:get(r1),reflect2:get(r2),dut,reflectOffsetM:base/2,expectedReflectPhaseRad:expected,outputPlane:j.plane,weights:j.weights})){
  if(q.status==='ok')ruled.shown??=q.diagnostics.perLine.map(l=>l.lengthM);
  yield q.status==='ok'?{hz:q.frequencyHz,s:q.calibrated,gamma:q.diagnostics.gammaPerM,residual:q.diagnostics.residual,missed:{reflected:q.diagnostics.perLine.reduce((t,l)=>t+l.reflected,0),passed:q.diagnostics.perLine.reduce((t,l)=>t+l.passed,0)},weights:q.diagnostics.perLine.map(l=>l.weight),weak:toldApart(q.diagnostics.gammaPerM.im,q.diagnostics.perLine.map(l=>l.lengthM))<CLEAR}:{hz:q.frequencyHz,reason:reasonOf(q.diagnostic)};
 }else for(const q of calibrateTrlSweep({thru:get(lines[0].picks[0]),line:get(lines[1].picks[0]),reflect1:both??get(r1),reflect2:both??get(r2),reflectInput:both?'paired-s2p':'separate-s1p',dut,thruLengthM:base,lineLengthM:lines[1].lengthM,phaseVelocity,expectedReflectPhaseRad:expected,reflectPlane:'thru-midpoint',outputPlane:j.plane,isolation,switchTerms,solver:{kind:'measured-qr'}})){
  yield q.status==='ok'?{hz:q.frequencyHz,s:q.value.calibrated,...('gammaPerM' in q.value?{gamma:q.value.gammaPerM,weak:clear(q.value.gammaPerM)<CLEAR}:{}),residual:'standardFitResidual' in q.value?q.value.standardFitResidual:undefined}:{hz:q.frequencyHz,reason:reasonOf(q.diagnostic)};
 }
}
/** Frequencies that the impedance of the lines is worked out from, evenly spread: more of them only take longer. */
const MOST=200;
function findLine(j:LineJob,load:readonly [Pick,Pick],picks:readonly Pick[]):LineValue{
 const z=j.lines[0]?.picks[0]?.network.z0[0]?.re??NaN;if(picks.some(p=>p.ports.some(q=>p.network.z0[q]?.re!==z||p.network.z0[q]?.im!==0)))throw Error('匹配檔的參考阻抗和其他檔案不一樣');
 const nets=[...new Set(picks.map(p=>p.network))],{hz,at}=commonGrid(nets);if(!hz.length)throw Error('匹配和線沒有共同的頻率點');
 const ruled=ruleLines({...j,plane:'thru-midpoint'},p=>take(p,hz,at[nets.indexOf(p.network)])),some=Array.from({length:Math.min(hz.length,MOST)},(_,k)=>hz.length>MOST?Math.round(k*(hz.length-1)/(MOST-1)):k).filter(i=>hz[i]>0);
 const few=Float64Array.from(some,i=>hz[i]),kept=new Map<string,Network>(),get:Get=p=>{const key=nets.indexOf(p.network)+':'+p.ports.join();let n=kept.get(key);if(!n)kept.set(key,n=take(p,few,Int32Array.from(some,i=>at[nets.indexOf(p.network)][i])));return n};
 // Both loads at once, as a device that lets nothing through.
 const [a,b]=load.map(get),data=new Float64Array(8*few.length),mask=new Uint8Array(4*few.length).fill(1);some.forEach((_,i)=>{data.set(a.data.slice(2*i,2*i+2),8*i);data.set(b.data.slice(2*i,2*i+2),8*i+6);mask[4*i]=a.mask[i];mask[4*i+3]=b.mask[i]});
 const rows=[...betweenLines({...j,plane:'thru-midpoint'},ruled,get,{...a,ports:2,data,mask,z0:[a.z0[0],b.z0[0]]})],why=rows.find(r=>'reason' in r);if(why&&'reason' in why&&!rows.some(r=>'s' in r))throw Error(why.reason);
 return lineFromLoad(rows.flatMap(r=>'s' in r&&r.gamma?[{hz:r.hz,weight:ruled.clear(r.gamma)**2,gamma:r.gamma,s:r.s}]:[]),resistance(j.loadOhms,z),j.near,j.lossTangent);
}
/** Files are told apart by what they are, not by their names: one that was corrected has the name of the original. */
const numbers=new WeakMap<object,number>(),number=(n:object)=>{let k=numbers.get(n);if(!k)numbers.set(n,k=++numbered);return k},lineValues=new WeakMap<object,Map<string,LineValue|string>>(),reflectValues=new WeakMap<object,Map<string,Reflects>>();let numbered=0;
/** Load of an LRM or LRRM job by itself. */
export const loadOf=(j:Job):LoadValue|undefined=>j.method==='lrm'||j.method==='lrrm'?reflectsOf(j).load:undefined;
/** What one more line says about the loads of an LRM or LRRM job: with the thru, a board and the loads it makes a TRL calibration, whose lines
 * get their impedance from the loads (D. F. Williams, R. B. Marks, IEEE Trans. Microw. Theory Techn. 43(2), 1995, 10.1109/22.348112). Nothing
 * without such a line, and a text when it does not tell. */
function lineOfMatch(j:MatchJob):{readonly value:LineValue;readonly seconds:number}|string|undefined{
 if(!j.line)return undefined;const delays=delaysOf([j.thru,j.line],j.switches);if(typeof delays==='string')return delays;if(!(delays[1]>delays[0]))return '傳輸線要比直通長';
 const {lengths,permittivity,timed}=timedLines(delays),third=thirdOf(j);
 const value=lineOf({method:'trl',dut:j.dut,lines:[j.thru,j.line].map((p,k)=>({lengthM:lengths[k],picks:[p]})),timed,permittivity,reflect:[third??j.measured.short],reflectKind:third?'open':'short',plane:'thru-midpoint',switches:j.switches,load:j.measured.load,loadOhms:j.loadOhms,lossTangent:j.lossTangent,near:j.near});return typeof value==='object'?{value,seconds:delays[1]-delays[0]}:value;
}
/** What thru and line, which are the same both ways, say about the switch terms. The device may be an amplifier, so it is only asked when there is no line. */
function switched(j:MatchJob,device:()=>SwitchFinding):SwitchFinding{
 if(!j.line)return device();const picks=[j.thru,j.line,...(j.switches??[])],{hz,at}=commonGrid(picks.map(p=>p.network));if(!hz.length)return device();
 const [thru,line,a,b]=picks.map((p,k)=>take(p,hz,at[k]));return switchCheck([{lines:[thru,line],gammas:a&&b&&[a,b]}]);
}
/** Worked out once for the same files. */
export function reflectsOf(j:MatchJob):Reflects{
 const key=JSON.stringify([j.method,j.loadOhms,j.lossTangent,[...j.measured.short,...j.measured.load,...(thirdOf(j)??[]),j.thru,...(j.switches??[])].map(p=>[number(p.network),p.ports]),[j.line?[j.line]:[],j.value??[]].map(l=>l.map(p=>[number(p.network),p.ports]))]);let kept=reflectValues.get(j.thru.network);if(!kept)reflectValues.set(j.thru.network,kept=new Map());
 let v=kept.get(key);if(!v)kept.set(key,v=findReflects(j));return v;
}
const delayValues=new WeakMap<object,Map<string,readonly number[]|string>>();
/** Lines that differ by less than this at the top frequency are the same one, in turns. */
const SAME=1/360;
/** Seconds that each line takes longer than the shortest one, from the files of the lines alone, or a text that says why they
 * do not tell. Worked out once for the same files. */
export function delaysOf(lines:readonly Pick[],switches:readonly Pick[]=[]):readonly number[]|string{
 const picks=[...lines,...switches],key=JSON.stringify(picks.map(p=>[number(p.network),p.ports]).concat([[lines.length,[]]]));let kept=delayValues.get(lines[0].network);if(!kept)delayValues.set(lines[0].network,kept=new Map());
 let v=kept.get(key);if(v===undefined){try{v=findDelays(lines,switches)}catch(e){v=reasonOf(e)}kept.set(key,v)}return v;
}
function findDelays(lines:readonly Pick[],switches:readonly Pick[]):readonly number[]{
 const {hz,at}=commonGrid([...lines,...switches].map(p=>p.network));if(!hz.length)throw Error('線的檔案沒有共同的頻率點');const nets=[...lines,...switches].map((p,k)=>take(p,hz,at[k])),gammas=nets.slice(lines.length);
 const clean=nets.slice(0,lines.length).map(n=>Array.from(hz,(_,i):ComplexMatrix|undefined=>{try{const m=of(n,i);return gammas.length?unterminateMultiport(m,gammas.map(g=>of(g,i)[0][0])):m}catch{return undefined}}));
 const found=clean.map((c,k)=>k?lineDelay(hz,i=>clean[0][i],i=>c[i]):0),lost=found.findIndex(t=>t===undefined);if(lost>=0)throw Error(`${lineName(lost,lines.length)}和直通的相位對不起來`);
 const all=found as number[],least=Math.min(...all),order=all.map((t,k)=>({t,k})).sort((a,b)=>a.t-b.t),name=(k:number)=>lineName(k,lines.length),close=(a:number,b:number)=>(b-a)*hz[hz.length-1]<SAME,/** Three lines or more may hold the same one twice. */twin=lines.length>2&&!close(least,Math.max(...all))?-1:order.findIndex((o,i)=>i>0&&close(order[i-1].t,o.t));if(twin>0){const [a,b]=[order[twin-1].k,order[twin].k].sort((x,y)=>x-y);throw Error(`${name(a)}和${name(b)}一樣長`)}
 return all.map(t=>t-least);
}
/** The same as lengths for a job: as far as light goes in that time. The permittivity is 1 then, and `timed` says so. */
export const timedLines=(delays:readonly number[]):{readonly lengths:readonly number[];readonly permittivity:1;readonly timed:true}=>({lengths:delays.map(t=>t*LIGHT),permittivity:1,timed:true});
/** Impedance of the lines of a job from its files, or a text that says why it could not be found. Nothing when it is given,
 * or when there is no load on both ports. Worked out once for the same files. */
export function lineOf(j:Job):LineValue|string|undefined{
 if(j.method!=='trl'&&j.method!=='mtrl'||!j.load||j.lineOhms!==undefined||j.lines.some(l=>l.picks.length!==1))return undefined;
 const picks=[...j.lines.flatMap(l=>[...l.picks]),...j.reflect.flat(),...(j.switches??[]),...j.load],key=JSON.stringify([j.method,j.reflectKind,j.permittivity,j.loadOhms,j.lossTangent,j.lines.map(l=>l.lengthM),!!j.switches,picks.map(p=>[number(p.network),p.ports])]);
 let kept=lineValues.get(j.load[0].network);if(!kept)lineValues.set(j.load[0].network,kept=new Map());let v=kept.get(key);if(v===undefined){try{v=findLine(j,j.load,picks)}catch(e){v=reasonOf(e)}kept.set(key,v)}return v;
}
/** Ports whose source match says that the load file is not where the load belongs. */
function misplacedLoads(j:Extract<Job,{method:'sol'|'solt'}>,hz:Float64Array,z:number,get:(p:Pick)=>Network):(LoadSlot&{port:number})[]{
 const order=['short','load','open'] as const,picks=(k:Reflect):readonly Pick[]=>[j.measured[k]].flat(),value=(n:Network,i:number)=>sampleScattering(n,i).value[0][0];
 return picks('short').flatMap((_,port)=>{const ideal=order.map(k=>known(k,j.definitions[k],hz,z,get,port)),read=order.map(k=>get(picks(k)[port])),q=loadSlot(hz.length,i=>ideal.map(n=>value(n,i)),i=>read.map(n=>value(n,i)));return q?[{port,...q}]:[]});
}
/** At how many of these frequencies some definition had to be filled in. */
function filledIn(j:Job,hz:Float64Array):{readonly count:number;/** Frequencies where a file is too coarse to say. */readonly blind:ReadonlySet<number>;/** Widest step that was bridged. */readonly gap:number}{
 const lost=new Set<number>(),blind=new Set<number>();let gap=0;
 for(const n of new Set(definitionPicks(j).map(p=>p.network))){
  const list=Float64Array.from(n.freqHz),own=new Set(sharedPoints([hz,list])[0]),wide=own.size<hz.length?tooWide(n):undefined;let q=0;
  hz.forEach((f,i)=>{if(own.has(i))return;while(q<list.length-2&&list[q+1]<f)q++;lost.add(i);if(wide?.[q])blind.add(f);else gap=Math.max(gap,list[q+1]-list[q])});
 }
 return {count:lost.size-blind.size,blind,gap};
}
/** Load match of a port from every known thru that reaches it: how far two are apart at most. With three or more, the one that is furthest from the mean of the
 * others is named, by the root mean square over frequency. */
function loadsApart(hz:Float64Array,ties:readonly (readonly [number,number])[],all:readonly (readonly (TwelveTerms|undefined)[]|undefined)[]):NonNullable<Outcome['loads']>{
 const ports=[...new Set(ties.flat())].sort((a,b)=>a-b);return ports.flatMap(port=>{
  let most=0,top=0;const off=new Map<number,number>();all.forEach((pairs,i)=>{
   const seen=(pairs??[]).flatMap((t,k)=>!t?[]:ties[k][0]===port?[{k,v:t.reverse.loadMatch}]:ties[k][1]===port?[{k,v:t.forward.loadMatch}]:[]);if(seen.length<2)return;
   for(const a of seen){for(const b of seen){const d=magnitude(sub(a.v,b.v));if(d>=most){most=d;top=hz[i]}}const rest=seen.filter(q=>q!==a);off.set(a.k,(off.get(a.k)??0)+magnitude(sub(a.v,scale(rest.map(q=>q.v).reduce(add),1/rest.length)))**2)}
  });
  const odd=[...off].sort((a,b)=>b[1]-a[1]);return odd.length<2?[]:[{port,most,hz:top,...(odd.length>2?{thru:odd[0][0]}:{})}];
 });
}
/** What the spare equation of a known thru says: how far it misses at most, and the delay that is too much in the thru or missing in short and open. */
export interface SpareSummary{readonly worst:number;readonly seconds?:number}
const summary=(o:Outcome,lists:NonNullable<Outcome['spare']>):SpareSummary|undefined=>{
 const all=lists.flatMap(v=>v.flatMap((q,i)=>q?[{w:2*Math.PI*guidedHz(o.rows[i].hz,o.cutoffHz),q}]:[]));if(!all.length)return undefined;
 // Nearer than one to one, the phase is less than a quarter turn and cannot be mistaken. It is twice the delay of both ends.
 const worst=Math.max(...all.map(({q})=>Math.hypot(q.re-1,q.im)));if(!(worst<1))return {worst};
 return {worst,seconds:all.reduce((s,{w,q})=>s+w*Math.atan2(q.im,q.re),0)/all.reduce((s,{w})=>s+2*w*w,0)};
};
export const spareSummary=(o:Outcome):SpareSummary|undefined=>summary(o,o.spare??[]);
/** The same for each thru by itself; nothing for one that is not known. */
export const spareByThru=(o:Outcome):readonly (SpareSummary|undefined)[]=>(o.spare??[]).map(v=>summary(o,[v]));
/** How far the corrected standards of a line method are from what the calibration takes them for: usually, and at most. Where no two lines are told apart it says nothing. */
export function misfitOf(job:Job,o:Outcome):{readonly usual:number;readonly most:number;readonly hz:number}|undefined{
 if(!('lines' in job))return undefined;const all=o.rows.flatMap(r=>'s' in r&&r.residual!==undefined&&!r.weak?[{hz:r.hz,by:r.residual}]:[]).sort((a,b)=>a.by-b.by),top=all.at(-1);
 return top&&{usual:all[all.length>>1].by,most:top.by,hz:top.hz};
}
/** How passive the result is, in percent as IEEE 370 counts it (passivity.ts), and where most power comes out for what goes in. */
export function passivityOf(o:Outcome):{readonly share:number;readonly power:number;readonly hz:number}|undefined{
 let power=0,hz=0;const loss:number[]=[];for(const r of o.rows)if('s' in r){const p=largestPower(r.s);loss.push(passivityLoss(p));if(p>power){power=p;hz=r.hz}}
 return loss.length?{share:passivityPercent(loss),power,hz}:undefined;
}
/** Run in slices, so a long sweep never blocks the screen. */
export async function runCalibration(given:Job,pause:()=>Promise<void>=async()=>{}):Promise<Outcome>{
 // A known fixture may have been measured with another reference; the files of a calibration may not.
 const as=(p:Pick):Pick=>({...p,network:sameReference(p.network,given.dut.network.z0[0]?.re??NaN)}),j:Job=given.method==='deembed'?{...given,left:as(given.left),right:as(given.right)}:prepared(given);
 const picks=jobPicks(j),nets=[...new Set(picks.map(p=>p.network))],grid=commonGrid(nets),{hz}=grid,z=j.dut.network.z0[0]?.re??NaN;
 if(!hz.length)throw Error('這些檔案沒有共同的頻率點');if(!(z>0)||picks.some(p=>p.ports.some(q=>p.network.z0[q]?.re!==z||p.network.z0[q]?.im!==0)))throw Error('檔案的參考阻抗不一樣');
 const kept=new Map<string,Network>(),key=(p:Pick)=>nets.indexOf(p.network)+':'+p.ports.join(','),get=(p:Pick)=>{let n=kept.get(key(p));if(!n)kept.set(key(p),n=take(p,hz,grid.at[nets.indexOf(p.network)]));return n};
 const rows:Row[]=[];let last=performance.now();
 const cut=cutoffOf(j),push=async(r:Row)=>{rows.push(cut&&r.hz<=cut?{hz:r.hz,reason:'低於波導的截止頻率'}:filled?.blind.has(r.hz)?{hz:r.hz,reason:'已知值的檔案點太疏，相位轉了幾圈分不出來'}:r);if(performance.now()-last>24){await pause();last=performance.now()}};
 const each=async(solve:(i:number)=>{s:ComplexMatrix;residual?:number;weak?:boolean;weights?:readonly number[]|undefined})=>{for(let i=0;i<hz.length;i++){let r:Row;try{r={hz:hz[i],...solve(i)}}catch(e){r={hz:hz[i],reason:reasonOf(e)}}await push(r)}};
 const at=(n:NetworkView,i:number)=>sampleScattering(n,i).value,dut=get(j.dut),ports=dut.ports,places=j.method==='sol'||j.method==='solt'?misplacedLoads(j,hz,z,get):[],spare:(Complex|undefined)[][]=[],filled=j===given||j.method==='deembed'?undefined:filledIn(given,hz),done=(permittivity?:number):Outcome=>({rows,z0:z,ports,permittivity,...(cut?{cutoffHz:cut}:{}),...(places.length?{misplaced:places}:{}),...(spare.length?{spare}:{}),...(filled?.count?{between:filled.count,bridged:filled.gap}:{})});
 const told=(pairs:readonly TwelveTerms[],i:number)=>pairs.forEach((t,k)=>{(spare[k]??=Array.from(hz,()=>undefined))[i]=spareEquation(t)});
 if(j.method==='sol'){
  const order=['short','load','open'] as const;
  for(const q of solRows({known:order.map(k=>known(k,j.definitions[k],hz,z,get)),measured:order.map(k=>get(j.measured[k])),dut}))await push(q.status==='ok'?{hz:q.frequencyHz,s:[[q.corrected]],residual:q.solution.relativeResidual}:{hz:q.frequencyHz,reason:reasonOf(q.diagnostic)});
  return done();
 }
 if(j.method==='split'&&j.inTime){
  const thru=get(j.thru),matrices=Array.from(hz,(_,i)=>at(thru,i)),cut=(ports===4?splitFixturePair:splitFixture)(hz,matrices,z);await pause();
  await each(i=>{if(cut.losses[i]>=1)throw Error('直通板在這個頻率分不開');const m=at(dut,i),q=removeFixtures(m,cut.left[i],cut.right[i]);return {s:q.value}});
  return {...done(),cut:{ohms:cut.ohms,delaySeconds:cut.delaySeconds,waves:cut.delaySeconds*hz[hz.length-1],crowding:cut.crowding,resampled:cut.resampled,quality:cut.quality}};
 }
 if(j.method==='deembed'||j.method==='split'){
  if(j.method==='split'&&!(hz[0]>0))throw Error('直通板的資料要從大於 0 Hz 開始');
  const source=j.method==='split'?equalFixtureRows({thru:get(j.thru),measured:dut,symmetryTolerance:j.symmetryTolerance,model:'identical-oriented-halves'}):connectionRows('deembed',[dut,get(j.left),get(j.right)]);
  const losses:number[]=[];for(const q of source){const half=(q as EqualFixtureRow).fixture,loss=half?passivityLoss(largestPower(half)):0;if(j.method==='split'&&q.status==='ok')losses.push(loss);await push(loss>=1?{hz:q.frequencyHz,reason:'直通板在這個頻率分不開'}:q.status==='ok'?{hz:q.frequencyHz,s:q.value,residual:q.reembedResidual}:{hz:q.frequencyHz,reason:/continuity|anchor|phase step/.test(q.diagnostic)?'直通板的相位接不起來':/symmetr|reciproc/i.test(q.diagnostic)?'直通板左右不對稱，不能對半分':reasonOf(q.diagnostic)})}
  return losses.length&&j.method==='split'?{...done(),halfPassive:passivityPercent(losses),halfSeconds:delayFromSteps(hz,i=>at(get(j.thru),i)[1][0])}:done();
 }
 if(j.method==='solt'){
  const order=['short','load','open'] as const,ideal=(k:Reflect,p:number)=>known(k,j.definitions[k],hz,z,get,p),d=j.definitions.thru;
  const joins=joinsOf(j),loose=joins.flatMap((q,k)=>q.unknown?[k]:[]);
  if(ports===2&&!loose.length){
   const batch=calibrateSeparateSoltBatch({known:order.map(k=>[ideal(k,0),ideal(k,1)] as const),measured:order.map(k=>[get(j.measured[k][0]),get(j.measured[k][1])] as const),knownThru:known('thru',j.definitions.thru,hz,z,get),measuredThru:get(j.thru[0]),isolation:j.isolation?{kind:'measured',network:get(j.isolation)}:{kind:'explicit-zero'},duts:[dut]});
   for(const {index:i,rows:[q]} of batch){if(q.status==='ok')told([q.terms],i);await push(q.status==='ok'?{hz:q.frequencyHz,s:q.corrected,terms:q.terms}:{hz:q.frequencyHz,reason:reasonOf(q.diagnostic)})}
   return done();
  }
  // Thrus between any pairs of ports that join all of them, each of them known or only reciprocal.
  const ties=joined(ports,joins.map(q=>q.ports))?joins.map(q=>q.ports):undefined;if(!ties||ties.length!==j.thru.length)throw Error('直通要把每一埠都連起來，而且不多不少');
  const models=order.map(k=>Array.from({length:ports},(_,p)=>ideal(k,p))),gammas=j.switches?.map(get),own=d.kind==='unknown'&&!!d.matched&&!gammas,known1=joins.map((q,k)=>q.unknown?undefined:known('thru',d,hz,z,get,k)),all:{pairs?:{terms:TwelveTerms;thru?:ComplexMatrix}[];ends?:(Complex|undefined)[];error?:unknown}[]=[];
  for(let i=0;i<hz.length;i++){try{
    const port=Array.from({length:ports},(_,p)=>solveOnePort(models.map(m=>at(m[p],i)[0][0]),order.map(k=>at(get(j.measured[k][p]),i)[0][0])).terms);
    const told=ties.map(([a,b],k):{terms:TwelveTerms;thru?:ComplexMatrix}|undefined=>known1[k]?{terms:solveKnownThru(port[a],port[b],at(known1[k]!,i),at(get(j.thru[k]),i),{forward:zero,reverse:zero})}:own?matchedThru(port[a],port[b],at(get(j.thru[k]),i)):undefined);
    // A thru that is known shows the load match of its two ports, and with it what these send back while another one drives. That holds for every pair they are in
    // (US 7,019,536 B1, claim 9). Files of the switch terms say it more directly: with errors of 0.003 in every reading the result was up to 5 % better (docs/EVIDENCE.md).
    const ends=port.map((p,q)=>{if(gammas)return at(gammas[q],i)[0][0];const seen=ties.flatMap(([a,b],k)=>{const t=told[k]?.terms;return !t?[]:a===q?[t.reverse.loadMatch]:b===q?[t.forward.loadMatch]:[]});return seen.length?switchTermFrom(p,scale(seen.reduce(add),1/seen.length)):undefined});
    all.push({ends,pairs:ties.map(([a,b],k)=>told[k]??reciprocalTermsBetween(port[a],port[b],at(get(j.thru[k]),i),[ends[a]??zero,ends[b]??zero]))});
   }catch(e){all.push({error:e})}if(performance.now()-last>24){await pause();last=performance.now()}}
  const turn=loose.map(k=>({...followSign(cut?hz.map(f=>f>cut?guidedHz(f,cut):0):hz,all.map(a=>a.pairs?.[k].thru![1][0]),1,joins[k].delayPs),reflection:all.reduce((m,a)=>a.pairs?Math.max(m,magnitude(a.pairs[k].thru![0][0]),magnitude(a.pairs[k].thru![1][1])):m,0)}));
  await each(i=>{
   const a=all[i];if(!a.pairs)throw a.error;if(loose.length<joins.length)a.pairs.forEach((t,k)=>{(spare[k]??=Array.from(hz,()=>undefined))[i]=joins[k].unknown?undefined:spareEquation(t.terms)});
   return {s:correctMultiport(at(dut,i),treeTerms(ports,a.pairs.map(({terms},k)=>({between:ties[k],terms:joins[k].unknown&&turn[loose.indexOf(k)].turned[i]?negated(terms):terms}))))};
  });
  const loads=loadsApart(hz,ties,all.map(a=>a.pairs?.map((t,k)=>joins[k].unknown?undefined:t.terms)));if(!loose.length)return {...done(),...(loads.length?{loads}:{})};
  const first=all.find(a=>a.ends)?.ends??[],untold=first.flatMap((v,p)=>v?[]:[p]),seen=new Set(ties.flatMap((t,k)=>joins[k].unknown&&!own?[]:t)),shown=gammas?[]:all.flatMap(a=>(a.ends??[]).filter((_,p)=>seen.has(p))),nets=untold.length<ports?first.map((_,p)=>oneReflection(hz,z,i=>all[i].ends&&(all[i].ends![p]??zero))):undefined;
  // The device can say whether they are right, and how much is missing without them.
  const {verdict,...left}=switchCheck(ties.map(([a,b],k)=>{const ends=nets&&[nets[a],nets[b]] as const;return {lines:[get(j.thru[k]),ports===2?dut:{network:dut,ports:[a,b] as const,ends:nets}],gammas:ends}}),true);
  // Better than nothing is not right while some port has no switch term.
  const switching:SwitchFinding=!verdict||verdict==='fine'&&untold.length?left:{...left,verdict};
  return {...done(),thruSigns:turn,...(untold.length?{untold}:{}),...(loads.length?{loads}:{}),...(shown.length?{thruSwitch:shown.reduce((m:number,v)=>v?Math.max(m,magnitude(v)):m,0)}:{}),switching};
 }
 if(!('lines' in j)){
  if(ports!==2)throw Error('LRM 和 LRRM 用在二埠');const third=thirdOf(j),{load,admittances,turned,sign}=reflectsOf(j),apart={short:{most:0,hz:0},open:{most:0,hz:0},load:{most:0,hz:0}};
  const gammas=j.switches?.map(get),clean=(p:Pick,i:number)=>{const m=at(get(p),i);return gammas?unterminateMultiport(m,gammas.map(n=>at(n,i)[0][0])):m},read=(p:readonly [Pick,Pick],i:number):readonly [Complex,Complex]=>[at(get(p[0]),i)[0][0],at(get(p[1]),i)[0][0]];
  await each(i=>{
   const given=j.value&&read(j.value,i),y:BoardPair=given?[admittanceOf(given[0]),admittanceOf(given[1])]:admittances(hz[i]),q=reflectMatch(clean(j.thru,i),{short:read(j.measured.short,i),load:read(j.measured.load,i),...(third?{open:read(third,i)}:{})},y,turned(hz[i])),s=correctTwelveTerm(clean(j.dut,i),q.terms).value;
   // What is known to differ between the loads does not count.
   if(third)for(const [k,[a,b],of] of [['short',q.short,zero],['open',q.open!,zero],['load',q.load,sub(reflectionOf(y[0]),reflectionOf(y[1]))]] as const){const most=magnitude(sub(sub(a,b),of));if(most>apart[k].most)apart[k]={most,hz:hz[i]}}
   return {s};
  });
  return {...done(),load,...(third?{apart}:{}),shortSign:sign,switching:switched(j,()=>switchCheck([{lines:[get(j.thru),dut],gammas:gammas&&[gammas[0],gammas[1]]}],true))};
 }
 const ruled=ruleLines(j,get),{permittivity,lines,base,expected}=ruled,multi=j.method==='mtrl',own=ports===2?lineOf(j):undefined,lineZ=j.lineOhms??z;if(!(lineZ>0&&Number.isFinite(lineZ)))throw Error('線的阻抗要大於 0');if(j.lossTangent!==undefined&&!(j.lossTangent>=0&&j.lossTangent<=MOST_TANGENT))throw Error(`損耗正切要在 0 到 ${MOST_TANGENT} 之間`);
 // The lines set the reference of the result; from there it is brought to the impedance of the files. A load tells the
 // impedance of the lines at every frequency; a typed value is the same at all of them.
 // A typed impedance is one number. With the loss tangent of the board, the propagation says how it goes with the frequency.
 const level=():Outcome['level']=>j.lineOhms===undefined||j.lossTangent===undefined||ports!==2?undefined:{tangent:j.lossTangent,farads:lineLevel(rows.flatMap(r=>'s' in r&&r.gamma?[{hz:r.hz,weight:ruled.clear(r.gamma)**2,gamma:r.gamma}]:[]),lineZ,j.lossTangent)};
 const checked=():Outcome=>{const given=rows.some(r=>'s' in r)?level():undefined,line=typeof own==='object'?own:given;return {...(j.timed?{...done(),delays:j.lines.map(l=>l.lengthM/LIGHT)}:done(permittivity)),...(ruled.shown?{lengths:j.lines.map(l=>ruled.shown![lines.indexOf(l)])}:{}),...(multi?{light:lightLines(rows.map(r=>'s' in r?r.weights:undefined)).map(l=>({line:j.lines.indexOf(lines[l.line]),from:hz[l.from],to:hz[l.to]}))}:{}),switching,...(typeof own==='object'?{line:own}:own?{lineLost:own}:{}),...(given?{level:given}:{}),rows:rows.map(r=>{if(!('s' in r))return r;if(!line&&lineZ===z)return r;try{return {...r,s:(line?renormalizeFromLine(r.s,lineImpedance(r.gamma!,r.hz,line.farads,line.tangent),z):renormalizeRealScattering(r.s,lineZ,z)).value}}catch(e){return {hz:r.hz,reason:reasonOf(e)}}})}};
 const switching=switchCheck(lines[0].picks.map((_,k)=>({lines:lines.map(l=>get(l.picks[k])),gammas:j.switches&&[get(j.switches[0]),get(j.switches[k+1])] as const})));
 if(ports===2){for(const r of betweenLines(j,ruled,get,dut))await push(r);return checked()}
 const gammas=j.switches?.map(get),typed=lines.map(l=>l.lengthM),state='common-error-boxes-switch-terms-resolved' as const;
 // Each pair of ports has its own lines, and so its own lengths.
 const clean=(p:Pick,k:number,i:number)=>{const m=at(get(p),i);return gammas?unterminateMultiport(m,[0,k+1].map(q=>at(gammas[q],i)[0][0])):m};
 const many=(k:number,i:number,lengths:readonly number[],expectedPerM:Complex)=>prepareMultilineTrl({expectedPerM,expectedReflectPhaseRad:expected,measurementState:state,measuredPort1Reflect:at(get(j.reflect[k][0]),i)[0][0],measuredPort2Reflect:at(get(j.reflect[k][1]),i)[0][0],lines:lines.map((l,q)=>({lengthM:lengths[q],measured:clean(l.picks[k],k,i)})),reflectOffsetM:base/2,isolation:'explicit-zero-assumption',outputPlane:j.plane});
 const shown=j.reflect.map((_,k)=>multi?shownLengths({hz,lengths:typed,speed:ruled.phaseVelocity,line:(q,i)=>{try{return clean(lines[q].picks[k],k,i)}catch{return undefined}},solve:(i,l,e)=>many(k,i,l,e).diagnostics}):{lengths:typed,speed:ruled.phaseVelocity}),expect=shown.map(q=>expectation(q.speed));if(multi)ruled.shown=shown[0].lengths;
 await each(i=>{
  const g=gammas?.map(n=>at(n,i)[0][0]),frequencyHz=hz[i];let residual=0,weak=false,weights:readonly number[]|undefined;const learn=(k:number,gamma:Complex)=>{expect[k].learn(frequencyHz,gamma,shown[k].lengths);weak||=toldApart(gamma.im,shown[k].lengths)<CLEAR};
  const pairs=j.reflect.map(([a,b],k)=>{
   if(multi){const p=many(k,i,shown[k].lengths,expect[k].at(frequencyHz));learn(k,p.diagnostics.gammaPerM);residual=Math.max(residual,p.diagnostics.residual);weights=p.diagnostics.perLine.map((l,q)=>Math.min(l.weight,weights?.[q]??1));return termsOfCorrection(p.apply,clean(lines[0].picks[k],k,i))}
   const measured=lines.map(l=>({lengthM:l.lengthM,measured:clean(l.picks[k],k,i)})),common={expectedPerM:expect[k].at(frequencyHz),expectedReflectPhaseRad:expected,measurementState:state,measuredPort1Reflect:at(get(a),i)[0][0],measuredPort2Reflect:at(get(b),i)[0][0]};
   const p=prepareMeasuredTrl({...common,referenceOhms:z,frequencyHz,thru:measured[0].measured,line:measured[1].measured,thruLengthM:0,deltaLengthM:lines[1].lengthM-base});learn(k,p.gammaPerM);
   const turn=(m:ComplexMatrix)=>{const r=p.apply(m);residual=Math.max(residual,r.standardFitResidual);if(j.plane!=='thru-ends'||!base)return r.calibrated;const t=Math.exp(-r.gammaPerM.re*base),c={re:t*Math.cos(r.gammaPerM.im*base),im:-t*Math.sin(r.gammaPerM.im*base)};return r.calibrated.map(q=>q.map(x=>({re:x.re*c.re-x.im*c.im,im:x.re*c.im+x.im*c.re})))};
   return termsOfCorrection(turn,measured[0].measured);
  });
  const m=at(dut,i);return {s:correctMultiport(g?unterminateMultiport(m,g):m,starTerms(pairs)),residual,weak,weights};
 });
 return checked();
}
/** Solved points only, with what is known about each: the network says which are doubtful and where there was no result. */
export function outcomeNetwork(o:Outcome):Network{
 const good=o.rows.filter((r):r is Extract<Row,{s:ComplexMatrix}>=>'s' in r),n=o.ports;if(!good.length)throw Error('沒有任何頻率解得出來');
 const data=new Float64Array(2*n*n*good.length);good.forEach((r,k)=>r.s.forEach((row,a)=>row.forEach((c,b)=>{const i=2*(k*n*n+a*n+b);data[i]=c.re;data[i+1]=c.im})));
 return {ports:n,waveDef:'power',freqHz:Float64Array.from(good,r=>r.hz),data,mask:new Uint8Array(n*n*good.length).fill(1),z0:Array.from({length:n},()=>({re:o.z0,im:0})),sourceId:'',...(o.rows.some(r=>!('s' in r)||r.weak)?{quality:Uint8Array.from(good,r=>r.weak?LARGER:FINE),gaps:bands(o.rows,r=>'reason' in r).map(b=>[b.from,b.to] as const)}:{})};
}
/** Neighbouring frequencies with the same verdict, joined into bands. */
/** A few numbers of a result, enough to see later whether the same files and settings still give the same. */
export function resultCheck(o:Outcome,samples=24):ResultCheck{
 const good=o.rows.filter((r):r is Extract<Row,{s:unknown}>=>'s' in r),n=Math.min(samples,good.length),values:number[]=[];
 for(let k=0;k<n;k++)for(const row of good[n>1?Math.round(k*(good.length-1)/(n-1)):0].s)for(const c of row)values.push(c.re,c.im);
 return {points:o.rows.length,solved:good.length,values};
}
/** How many times a difference in how two lines are connected comes back as loss: with the planes at the ends of the
 * thru, the loss found over the length difference is applied to the whole thru. */
export function lossGrowth(j:Job):number{
 if(!('lines' in j)||j.plane!=='thru-ends')return 0;const l=j.lines.map(q=>q.lengthM),short=Math.min(...l);return short/(Math.max(...l)-short);
}
/** Largest distance between two results of the same job, or infinity when they do not have the same points. */
export function checkDistance(a:ResultCheck,b:ResultCheck):number{
 if(a.points!==b.points||a.solved!==b.solved||a.values.length!==b.values.length)return Infinity;
 let d=0;for(let k=0;k+1<a.values.length;k+=2)d=Math.max(d,Math.hypot(a.values[k]-b.values[k],a.values[k+1]-b.values[k+1]));return d;
}
export function bands(rows:readonly Row[],test:(r:Row)=>boolean):{from:number;to:number;points:number}[]{
 const out:{from:number;to:number;points:number}[]=[];let open=false;
 for(const r of rows){if(!test(r)){open=false;continue}if(open){const b=out.at(-1)!;b.to=r.hz;b.points++}else{out.push({from:r.hz,to:r.hz,points:1});open=true}}
 return out;
}
