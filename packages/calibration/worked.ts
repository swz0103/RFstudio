import {index,type NetworkView} from '../model/network';
import {add,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {guidedHz,standardResponse} from './kit-fit';
import type {InstrumentState} from '../model/instrument';
import {forgotten,termsAt} from './adapter';
import {splitFixture} from './fixture-split';
import {estimatePermittivity,velocityOf} from './line-delay';
import {unterminateMultiport} from './multiport';
import {solveOnePort} from './one-port';
import {exchange,reflectMatch,type LoadValue} from './reflect-match';
import {branches,pointOf} from './series-part';
import {prepareMultilineTrl} from './trl-multiline';
import {shownLengths} from './line-lengths';
import {expectation,nearestPropagation} from '../rf-core/propagation';
import {followSign} from './phase-sign';
import {matchedThru} from './adapter';
import {reciprocalTerms} from './unknown-thru';
import {admittanceOf,commonGrid,cutoffOf,delayOfThru,jobPicks,prepared,reflectsOf,type Definition,type Job,type Pick,type Reflect} from './workflow';
/* Every method at one frequency, written out step by step the way the page 「原理」 explains it, so that each value in
 * the text has a name. The solvers themselves hold the same things in forms that lose fewer digits; the tests hold both
 * against each other. Waves: [b1, a1] = T [a2, b2], so that parts one after the other multiply. */
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0},TAU=2*Math.PI;
const neg=(z:Complex)=>scale(z,-1),root=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}};
const angle=(z:Complex)=>Math.atan2(z.im,z.re),near=(a:Complex,b:Complex)=>magnitude(sub(a,b));
export const times=(...m:readonly ComplexMatrix[]):ComplexMatrix=>m.reduce((a,b)=>a.map(r=>[0,1].map(j=>add(mul(r[0],b[0][j]),mul(r[1],b[1][j])))));
export const determinant=([[a,b],[c,d]]:ComplexMatrix)=>sub(mul(a,d),mul(b,c));
export const inverse=(m:ComplexMatrix):ComplexMatrix=>{const q=determinant(m),[[a,b],[c,d]]=m;return [[div(d,q),div(neg(b),q)],[div(neg(c),q),div(a,q)]]};
/** T from S, and back. */
export const toWaves=(s:ComplexMatrix):ComplexMatrix=>{const [[a],[c,d]]=s,b=s[0][1];return [[div(sub(mul(b,c),mul(a,d)),c),div(a,c)],[div(neg(d),c),div(one,c)]]};
export const fromWaves=(t:ComplexMatrix):ComplexMatrix=>{const [[a,b],[c,d]]=t;return [[div(b,d),div(sub(mul(a,d),mul(b,c)),d)],[div(one,d),div(neg(c),d)]]};
/** The S-parameters of before · T · after for the reading `m` whose matrix is T. S21 is in the denominator of T, so a weak one loses its
 * digits there and none at all stops the calculation (Perez-Alvarez et al., SIAM J. Sci. Comput., 2015, 10.1137/140993442). T is taken
 * S21 times larger here, and the factor leaves again at the end; S12 comes from the determinant, which is S12 / S21 of a part. */
export const between=(before:ComplexMatrix,m:ComplexMatrix,after:ComplexMatrix):ComplexMatrix=>{
 const [[a,b],[c,d]]=m,[[,y],[z,q]]=times(before,[[sub(mul(b,c),mul(a,d)),a],[neg(d),one]],after);return [[div(y,q),div(mul(b,mul(determinant(before),determinant(after))),q)],[div(c,q),div(neg(z),q)]];
};
/** One side of the set-up as three numbers: what is read without any device, what the device sees looking back, and the way there and back. */
export interface Box{readonly directivity:Complex;readonly match:Complex;readonly tracking:Complex}
/** The left matrix reads Γ as (A11 Γ + A12) / (A21 Γ + A22). */
export const boxOf=(a:ComplexMatrix):Box=>({directivity:div(a[0][1],a[1][1]),match:neg(div(a[1][0],a[1][1])),tracking:div(determinant(a),mul(a[1][1],a[1][1]))});
export const reflectionOf=(y:Complex):Complex=>div(sub(one,y),add(one,y));
const nearest=(hz:ArrayLike<number>,f:number)=>{let k=0;for(let i=1;i<hz.length;i++)if(Math.abs(hz[i]-f)<Math.abs(hz[k]-f))k=i;return k};
/** The files of a job at the measured frequency closest to `f`. The job has to be a prepared one. */
function readings(job:Job,f:number):{hz:Float64Array;k:number;z0:number;read:(p:Pick,i?:number)=>ComplexMatrix;clean:(p:Pick,i?:number)=>ComplexMatrix}{
 const nets=[...new Set(jobPicks(job).map(p=>p.network))],{hz,at}=commonGrid(nets);if(!hz.length)throw Error('這些檔案沒有共同的頻率點');const k=nearest(hz,f);
 const read=(p:Pick,i=k)=>{const n=p.network,row=at[nets.indexOf(n)][i];return p.ports.map(a=>p.ports.map(b=>{const q=index(n,row,a,b),z={re:n.data.at(q)!,im:n.data.at(q+1)!};if(!n.mask.at(q/2)||!Number.isFinite(z.re)||!Number.isFinite(z.im))throw Error('檔案在這個頻率沒有有效資料');return z}))};
 const sw='switches' in job?job.switches:undefined;return {hz,k,z0:job.dut.network.z0[0].re,read,clean:(p,i=k)=>{const m=read(p,i);return sw?unterminateMultiport(m,sw.map(s=>read(s,i)[0][0])):m}};
}
/** Reflections of the analyzer's own ends when it receives, for waves from port 1 and from port 2. */
export function workedSwitching(job:Job,f:number):readonly [Complex,Complex]|undefined{const sw='switches' in job?job.switches:undefined;if(!sw||sw.length!==2)return undefined;const {read}=readings(job,f);return [read(sw[1])[0][0],read(sw[0])[0][0]]}
/** Frequencies that all files of a job have. */
export const frequenciesOf=(job:Job):Float64Array=>commonGrid([...new Set(jobPicks(prepared(job)).map(p=>p.network))]).hz;
/** Value of a standard as it was set. */
function defined(kind:Reflect,d:Definition,f:number,z0:number,read:(p:Pick)=>ComplexMatrix,port:number):Complex{
 if(d.kind==='file')return read(d.picks[Math.min(port,d.picks.length-1)])[0][0];if(d.kind==='model')return standardResponse(kind,d.offset,d.parameters,f,z0)[0];return kind==='short'?neg(one):kind==='open'?one:zero;
}

// ---- LRM and LRRM ----
/** A pair of equal boards: read on the left port, on the right port, and the right one as the left port would read it. */
export interface PairReading{readonly left:Complex;readonly right:Complex;readonly moved:Complex}
export interface WorkedReflects{readonly hz:number;readonly load:LoadValue;readonly short:PairReading;readonly match:PairReading;/** Loads that differ: what port 2 reads of its own load, carried over. `match` holds what it would read of the load of port 1. */readonly own?:Complex|undefined;/** Admittance of both loads. */readonly loads:readonly [Complex,Complex];/** Besides the short: the load in LRM, the open in LRRM. */readonly other:PairReading;
 readonly alpha:Complex;readonly beta:Complex;readonly gamma:Complex;/** LRRM has one pair more than it needs: length of what the three equations, each of length one, leave over. */readonly misfit?:number|undefined;/** Readings an ideal open and an ideal short would give. */readonly open:Complex;readonly closed:Complex;
 readonly loadReading:Complex;/** q of the load, mean of both ports. */readonly scale:Complex;readonly loadAdmittance:Complex;/** The boards themselves, relative to the reference: known only now. */readonly shortAdmittance:Complex;readonly otherAdmittance:Complex;
 readonly box:Box;readonly raw:ComplexMatrix;readonly corrected:ComplexMatrix}
/** What port 1 reads for a board on port 2: its reading, seen through the thru. */
export const movedLeft=(thru:ComplexMatrix,reading:Complex):Complex=>add(thru[0][0],div(mul(thru[0][1],thru[1][0]),sub(reading,thru[1][1])));
export function workedReflects(given:Extract<Job,{method:'lrm'|'lrrm'}>,f:number):WorkedReflects{
 const job=prepared(given) as typeof given,{hz,k,read,clean}=readings(job,f),third=job.method==='lrrm'?job.measured.open:undefined;if(job.method==='lrrm'&&!third)throw Error('LRRM 還要兩埠的開路');
 const thru=clean(job.thru),{load,admittances,turned}=reflectsOf(job),pair=(p:readonly [Pick,Pick]):PairReading=>{const left=read(p[0])[0][0],right=read(p[1])[0][0];return {left,right,moved:movedLeft(thru,right)}};
 const short=pair(job.measured.short),both=pair(job.measured.load),third_=third&&pair(third),ys=job.value?[admittanceOf(read(job.value[0])[0][0]),admittanceOf(read(job.value[1])[0][0])] as const:admittances(hz[k]),[y]=ys;
 // From here on the load of port 2 stands for one like that of port 1, which changes nothing when they are the same.
 const solved=reflectMatch(thru,{short:[short.left,short.right],load:[both.left,both.right],...(third_?{open:[third_.left,third_.right] as const}:{})},ys,turned(hz[k])),match:PairReading={...both,moved:solved.carried},other=third_??match;
 // Two pairs tell the relation in closed form, three of them by least squares.
 const s=add(short.left,short.moved),p=mul(short.left,short.moved),t=add(other.left,other.moved),q=mul(other.left,other.moved),[alpha,beta,gamma]=third?exchange([short,other,match].map(b=>[b.left,[b.moved,one]] as const)):[sub(s,t),sub(q,p),sub(mul(p,t),mul(q,s))],w=root(sub(mul(beta,beta),mul(alpha,gamma)));
 const left=(b:PairReading)=>{const row=[mul(b.left,b.moved),add(b.left,b.moved),one],n=Math.hypot(...row.map(magnitude));return magnitude([alpha,beta,gamma].reduce((t,c,i)=>add(t,mul(c,row[i])),zero))/n},misfit=third?Math.hypot(...[short,other,match].map(left)):undefined;
 let open=div(sub(w,beta),alpha),closed=div(sub(neg(beta),w),alpha);const ratio=(m:Complex)=>div(sub(m,open),sub(m,closed)),middle=()=>scale(sub(ratio(match.left),ratio(match.moved)),.5),admittance=(m:Complex)=>div(mul(y,ratio(m)),middle());
 // Which of the two is the short follows from all frequencies of the boards together.
 const known=solved.short[0],seen=reflectionOf(admittance(short.left));if(seen.re*known.re+seen.im*known.im<0)[open,closed]=[closed,open];
 // The left matrix reads the two points and the load where they were found.
 const scaleAt=middle(),reading=div(sub(open,mul(scaleAt,closed)),sub(one,scaleAt)),g=reflectionOf(y),x=sub(one,g),up=add(one,g),c=div(sub(add(mul(open,up),mul(closed,x)),scale(reading,2)),add(sub(scale(mul(reading,g),2),mul(open,up)),mul(closed,x))),a=scale(sub(mul(open,add(one,c)),mul(closed,sub(one,c))),.5),b=scale(add(mul(open,add(one,c)),mul(closed,sub(one,c))),.5),A=[[a,b],[c,one]];
 const raw=clean(job.dut);return {hz:hz[k],load,loads:[ys[0],ys[1]],...(magnitude(sub(ys[0],ys[1]))>1e-12?{own:both.moved}:{}),short,match,other,alpha,beta,gamma,misfit,open,closed,loadReading:match.left,scale:scaleAt,loadAdmittance:y,shortAdmittance:admittance(short.left),otherAdmittance:admittance(other.left),box:boxOf(A),raw,corrected:between(inverse(A),raw,times(inverse(toWaves(thru)),A))};
}

// ---- SOL and SOLT ----
export interface StandardReading{readonly known:Complex;readonly read:Complex}
export interface WorkedPort{readonly standards:Readonly<Record<Reflect,StandardReading>>;readonly box:Box}
const KINDS=['short','open','load'] as const;
function port(of:(k:Reflect)=>StandardReading):WorkedPort{
 const standards=Object.fromEntries(KINDS.map(k=>[k,of(k)])) as Record<Reflect,StandardReading>,{directivity,sourceMatch,reflectionTracking}=solveOnePort(KINDS.map(k=>standards[k].known),KINDS.map(k=>standards[k].read)).terms;return {standards,box:{directivity,match:sourceMatch,tracking:reflectionTracking}};
}
/** What lies behind one box, from its reading. */
export const behind=(m:Complex,b:Box):Complex=>{const q=sub(m,b.directivity);return div(q,add(b.tracking,mul(b.match,q)))};
export interface WorkedOnePort extends WorkedPort{readonly hz:number;readonly raw:Complex;readonly corrected:Complex}
export function workedOnePort(given:Extract<Job,{method:'sol'}>,f:number):WorkedOnePort{
 const job=prepared(given) as typeof given,{hz,k,z0,read}=readings(job,f),p=port(q=>({known:defined(q,job.definitions[q],hz[k],z0,read,0),read:read(job.measured[q])[0][0]})),raw=read(job.dut)[0][0];return {...p,hz:hz[k],raw,corrected:behind(raw,p.box)};
}
/** One direction: what the thru adds to the three numbers of its own port. */
export interface Direction{readonly loadMatch:Complex;readonly tracking:Complex;/** Input of the other port seen through the thru, with the own port taken off. */readonly seen:Complex}
export interface WorkedTwoPort{readonly hz:number;readonly left:WorkedPort;readonly right:WorkedPort;readonly forward:Direction;readonly reverse:Direction;/** With an unknown thru: the thru as it came out, */readonly thru?:ComplexMatrix|undefined;/** and the square of its transmission where it was taken for one without reflections. */readonly square?:Complex|undefined;readonly raw:ComplexMatrix;readonly corrected:ComplexMatrix}
export function workedTwoPort(given:Extract<Job,{method:'solt'}>,f:number):WorkedTwoPort{
 const job=prepared(given) as typeof given,{hz,k,z0,read,clean}=readings(job,f),side=(p:number,i=k)=>port(q=>({known:defined(q,job.definitions[q],hz[i],z0,s=>read(s,i),p),read:read(job.measured[q][p],i)[0][0]})),left=side(0),right=side(1),l=left.box,r=right.box,d=job.definitions.thru;
 const thru=clean(job.thru[0]),leak=job.isolation?read(job.isolation):[[zero,zero],[zero,zero]];let forward:Direction,reverse:Direction,found:ComplexMatrix|undefined,square:Complex|undefined;
 if(d.kind==='unknown'){
  const cut=cutoffOf(job),terms=(b:Box)=>({directivity:b.directivity,sourceMatch:b.match,reflectionTracking:b.tracking}),solve=d.matched&&!job.switches?matchedThru:reciprocalTerms,all=Array.from(hz,(_,i)=>{try{return solve(terms(side(0,i).box),terms(side(1,i).box),clean(job.thru[0],i)).thru[1][0]}catch{return undefined}}),turned=followSign(cut?hz.map(f=>f>cut?guidedHz(f,cut):0):hz,all,1,delayOfThru(d,0)).turned[k];
  const seen=[behind(thru[0][0],l),behind(thru[1][1],r)] as const;
  if(solve===matchedThru){
   // What comes back from behind a matched thru has gone through it twice, and both directions share their hardware: a quadratic for t = S21 squared.
   const own=(b:Box)=>sub(b.tracking,mul(b.directivity,b.match)),p=[own(l),own(r)] as const,near=mul(mul(mul(thru[1][0],thru[0][1]),sub(one,mul(l.match,seen[0]))),sub(one,mul(r.match,seen[1]))),back=[mul(r.directivity,seen[0]),mul(l.directivity,seen[1])] as const;
   const A=mul(p[0],p[1]),B=sub(add(mul(p[1],back[1]),mul(p[0],back[0])),near),w=root(sub(mul(B,B),scale(mul(A,mul(back[0],back[1])),4))),[u,v]=[sub(w,B),neg(add(w,B))],t=div(scale(magnitude(u)>magnitude(v)?u:v,.5),A),size=root(t),s=turned?neg(size):size;
   const way=(x:Complex,b:Box,y:Complex):Direction=>({seen:y,loadMatch:div(y,t),tracking:div(mul(x,sub(one,mul(b.match,y))),s)});forward=way(thru[1][0],l,seen[0]);reverse=way(thru[0][1],r,seen[1]);square=t;
  }else{
   const size=root(div(mul(mul(l.tracking,r.tracking),thru[1][0]),thru[0][1])),way=turned?neg(size):size;
   forward={loadMatch:r.match,tracking:way,seen:seen[0]};reverse={loadMatch:l.match,tracking:div(mul(l.tracking,r.tracking),way),seen:seen[1]};
  }
 }else{
  const s=d.kind==='file'?read(d.picks[0]):d.kind==='model'?(([a,b,c,e])=>[[a,b],[c,e]])(standardResponse('thru',d.offset,d.parameters,hz[k],z0)):[[zero,one],[one,zero]];
  const solve=(m:Complex,x:Complex,own:Box,input:Complex,output:Complex,go:Complex,back:Complex):Direction=>{const seen=behind(m,own),q=sub(seen,input),loadMatch=div(q,add(mul(go,back),mul(output,q)));
   return {seen,loadMatch,tracking:div(mul(x,sub(mul(sub(one,mul(own.match,input)),sub(one,mul(loadMatch,output))),mul(mul(own.match,loadMatch),mul(go,back)))),go)}};
  forward=solve(thru[0][0],sub(thru[1][0],leak[1][0]),l,s[0][0],s[1][1],s[1][0],s[0][1]);reverse=solve(thru[1][1],sub(thru[0][1],leak[0][1]),r,s[1][1],s[0][0],s[0][1],s[1][0]);
 }
 const correct=(m:ComplexMatrix):ComplexMatrix=>{
  const a=div(sub(m[0][0],l.directivity),l.tracking),b=div(sub(m[1][0],leak[1][0]),forward.tracking),c=div(sub(m[0][1],leak[0][1]),reverse.tracking),e=div(sub(m[1][1],r.directivity),r.tracking),x=add(one,mul(a,l.match)),y=add(one,mul(e,r.match)),bc=mul(b,c),D=sub(mul(x,y),mul(bc,mul(forward.loadMatch,reverse.loadMatch)));
  return [[div(sub(mul(a,y),mul(forward.loadMatch,bc)),D),div(mul(c,add(one,mul(a,sub(l.match,reverse.loadMatch)))),D)],[div(mul(b,add(one,mul(e,sub(r.match,forward.loadMatch)))),D),div(sub(mul(e,x),mul(reverse.loadMatch,bc)),D)]];
 };
 if(d.kind==='unknown')found=correct(thru);const raw=clean(job.dut);return {hz:hz[k],left,right,forward,reverse,...(found?{thru:found}:{}),...(square?{square}:{}),raw,corrected:correct(raw)};
}

// ---- lines ----
/** About how fast waves run on the lines, which come sorted, as the calibration takes it. */
function speedOf(job:Extract<Job,{method:'trl'|'mtrl'}>,lines:Extract<Job,{method:'trl'|'mtrl'}>['lines']):number{
 const seen=job.timed?undefined:estimatePermittivity(lines.map(l=>({lengthM:l.lengthM,network:l.picks[0].network})))?.value,permittivity=seen??job.permittivity;if(!permittivity)throw Error('從這幾條線看不出傳播速度，請填等效介電常數');return velocityOf(permittivity);
}
/** Points over which the page follows the propagation, where the calibration itself follows it over all of them: only for speed, and our own
 * choice (docs/DERIVATIONS.md, section 6). */
const MOST=600;
/** What the propagation per metre is expected to be at point k, followed from the lowest frequency. */
function expectedAt(speed:number,lengths:readonly number[],k:number,hz:Float64Array,found:(i:number,expected:Complex)=>Complex):Complex{
 const e=expectation(speed),step=Math.max(1,Math.ceil(k/MOST));for(let i=k%step;i<k;i+=step)try{e.learn(hz[i],found(i,e.at(hz[i])),lengths)}catch{/* A point without a result teaches nothing. */}
 return e.at(hz[k]);
}
/** √ε of the line from its phase constant. */
export const permittivityOf=(gamma:Complex,hz:number)=>(299792458*gamma.im/(TAU*hz))**2;
export interface WorkedLine{readonly hz:number;/** Metres that the line is longer than the thru. */readonly longer:number;/** Transmission of that length, and the other value, which has to be its inverse. */readonly transmission:Complex;readonly other:Complex;readonly gamma:Complex;
 /** Phase of the extra length, in degrees. */readonly degrees:number;/** What the left and the right reading say about the reflect, each with one unknown factor: p Γ and Γ / p. */readonly leftReflect:Complex;readonly rightReflect:Complex;readonly reflect:Complex;readonly box:Box;readonly raw:ComplexMatrix;readonly corrected:ComplexMatrix}
export function workedLine(job:Extract<Job,{method:'trl'|'mtrl'}>,f:number):WorkedLine{
 const {hz,k,read,clean}=readings(job,f),sorted=[...job.lines].sort((a,b)=>a.lengthM-b.lengthM),[short,long]=sorted,longer=long.lengthM-short.lengthM,thru=toWaves(clean(short.picks[0])),Q=times(toWaves(clean(long.picks[0])),inverse(thru));
 const eigenvalues=(q:ComplexMatrix):readonly [Complex,Complex]=>{const half=scale(add(q[0][0],q[1][1]),.5),w=root(sub(mul(half,half),determinant(q)));return [add(half,w),sub(half,w)]};
 const at=(roots:readonly [Complex,Complex],e:Complex)=>nearestPropagation(roots,scale(e,longer)),expected=expectedAt(speedOf(job,sorted),sorted.map(l=>l.lengthM),k,hz,(i,e)=>scale(at(eigenvalues(times(toWaves(clean(long.picks[0],i)),inverse(toWaves(clean(short.picks[0],i))))),e).turned,1/longer));
 const {transmission,other,turned}=at(eigenvalues(Q),expected),gamma=scale(turned,1/longer);
 // A direction that the ratio only stretches, by its eigenvalue.
 const own=(l:Complex):readonly [Complex,Complex]=>{const u=[Q[0][1],sub(l,Q[0][0])] as const,v=[sub(l,Q[1][1]),Q[1][0]] as const;return Math.hypot(...u.map(magnitude))>=Math.hypot(...v.map(magnitude))?u:v},u=own(transmission),v=own(other),basis=[[u[0],v[0]],[u[1],v[1]]];
 const [a,b]=job.reflect[0],m=read(a)[0][0],n=read(b)[0][0],leftReflect=div(sub(v[0],mul(m,v[1])),sub(mul(m,u[1]),u[0])),[[x],[y]]=times(inverse(basis),thru,[[one,zero],[n,zero]]),rightReflect=div(y,x);
 const size=root(mul(leftReflect,rightReflect)),reflect=size.re*(job.reflectKind==='short'?-1:1)>=0?size:neg(size),p=div(leftReflect,reflect),A=[[mul(u[0],p),v[0]],[mul(u[1],p),v[1]]],raw=clean(job.dut);
 // The text writes both directions with Q12 on top, whichever form was the larger one here; p is relative to that.
 const fair=magnitude(Q[0][1])>0?div(u[0],v[0]):one;
 return {hz:hz[k],longer,transmission,other,gamma,degrees:turned.im*360/TAU,leftReflect:mul(leftReflect,fair),rightReflect:div(rightReflect,fair),reflect,box:boxOf(A),raw,corrected:between(inverse(A),raw,times(inverse(thru),A))};
}
export interface WorkedLines{readonly hz:number;readonly lengths:readonly number[];/** The two lines that differ most in length: trace of the inverse of the one times the other, 2 cosh γΔℓ. */readonly pair:{readonly longer:number;readonly trace:Complex;readonly expected:Complex};readonly gamma:Complex;readonly reflect:Complex;/** How far each corrected line is from a line of its length. */readonly misses:readonly number[];/** How much each line counted. */readonly weights:readonly number[];readonly raw:ComplexMatrix;/** In the middle of the thru, relative to the impedance of the lines. */readonly corrected:ComplexMatrix}
export function workedLines(job:Extract<Job,{method:'trl'|'mtrl'}>,f:number):WorkedLines{
 const {hz,k,read,clean}=readings(job,f),sorted=[...job.lines].sort((a,b)=>a.lengthM-b.lengthM),[a,b]=job.reflect[0];
 const solve=(i:number,lengths:readonly number[],expectedPerM:Complex)=>prepareMultilineTrl({expectedPerM,expectedReflectPhaseRad:job.reflectKind==='short'?Math.PI:0,measurementState:'common-error-boxes-switch-terms-resolved',measuredPort1Reflect:read(a,i)[0][0],measuredPort2Reflect:read(b,i)[0][0],lines:sorted.map((l,q)=>({lengthM:lengths[q],measured:clean(l.picks[0],i)})),reflectOffsetM:sorted[0].lengthM/2,isolation:'explicit-zero-assumption',outputPlane:'thru-midpoint'});
 const {lengths,speed}=shownLengths({hz,lengths:sorted.map(l=>l.lengthM),speed:speedOf(job,sorted),line:(q,i)=>{try{return clean(sorted[q].picks[0],i)}catch{return undefined}},solve:(i,l,e)=>solve(i,l,e).diagnostics}),lines=sorted.map((l,q)=>({lengthM:lengths[q],measured:clean(l.picks[0])}));
 const {diagnostics:d,apply}=solve(k,lengths,expectedAt(speed,lengths,k,hz,(i,e)=>solve(i,lengths,e).diagnostics.gammaPerM)),raw=clean(job.dut);
 const last=lines[lines.length-1],longer=last.lengthM-lines[0].lengthM,t=times(inverse(toWaves(last.measured)),toWaves(lines[0].measured)),x=scale(d.gammaPerM,longer),expected={re:2*Math.cosh(x.re)*Math.cos(x.im),im:2*Math.sinh(x.re)*Math.sin(x.im)};
 return {hz:hz[k],lengths:lines.map(l=>l.lengthM),pair:{longer,trace:add(t[0][0],t[1][1]),expected},gamma:d.gammaPerM,reflect:d.solvedReflect,misses:d.perLine.map(l=>l.maxComplexSResidual),weights:d.perLine.map(l=>l.weight),raw,corrected:apply(raw)};
}

// ---- fixtures ----
export interface WorkedFixture{readonly hz:number;readonly left:ComplexMatrix;readonly right:ComplexMatrix;readonly cut?:{readonly ohms:number;readonly seconds:number}|undefined;readonly raw:ComplexMatrix;readonly corrected:ComplexMatrix}
/** Half of a board that is made of two equal halves, each the same from either end: [T + I] / √(tr T + 2), by the theorem of Cayley and Hamilton.
 * Where that root should be 0 it comes out as about 1e-8, half of the digits of a number, so below 1e-7 it says nothing. */
export function halfOf(thru:ComplexMatrix,sign=1):ComplexMatrix{const t=toWaves(thru),q=root(determinant(t)),n=scale(root(add(add(t[0][0],t[1][1]),scale(q,2))),sign);if(!(magnitude(n)>1e-7))throw Error('直通板在這個頻率正好是半個波長，看不出一半是什麼');return fromWaves([[div(add(t[0][0],q),n),div(t[0][1],n)],[div(t[1][0],n),div(add(t[1][1],q),n)]])}
export function workedFixture(job:Extract<Job,{method:'deembed'|'split'}>,f:number):WorkedFixture{
 const {hz,k,z0,read}=readings(job,f),raw=read(job.dut),done=(left:ComplexMatrix,right:ComplexMatrix,cut?:WorkedFixture['cut']):WorkedFixture=>({hz:hz[k],left,right,cut,raw,corrected:between(inverse(toWaves(left)),raw,inverse(toWaves(right)))});
 if(job.method==='deembed')return done(read(job.left),read(job.right));if(job.inTime){const s=splitFixture(hz,Array.from(hz,(_,i)=>read(job.thru,i)),z0);return done(s.left[k],s.right[k],{ohms:s.ohms,seconds:s.delaySeconds})}
 // The half turns half as far as the whole board, counted from 0 Hz.
 let was=0,sum=0;for(let i=0;i<=k;i++){const a=angle(read(job.thru,i)[1][0]);sum=i?sum+a-was-TAU*Math.round((a-was)/TAU):a;was=a}const h=halfOf(read(job.thru)),turned=Math.cos(angle(h[1][0])-sum/2)<0?halfOf(read(job.thru),-1):h;return done(turned,turned);
}

// ---- calibration of the analyzer ----
export interface WorkedAdapter{readonly hz:number;/** Both sides of the relation between the two directions, with the values of the file. */readonly tracks:Complex;readonly paths:Complex;/** Coefficients of a x² + b x + c = 0 for x = t². */readonly a:Complex;readonly b:Complex;readonly c:Complex;readonly square:Complex;/** Load match that the other solution would need. */readonly other:number}
export function workedAdapter(state:InstrumentState,f:number):WorkedAdapter{
 const k=nearest(Array.from(state.freqHz),f),{forward:e,reverse:r}=termsAt(state,k),A=sub(r.reflectionTracking,mul(r.directivity,r.sourceMatch)),B=mul(r.directivity,e.loadMatch),C=sub(e.reflectionTracking,mul(e.directivity,e.sourceMatch)),D=mul(e.directivity,r.loadMatch),tracks=mul(e.transmissionTracking,r.transmissionTracking);
 return {hz:state.freqHz.at(k)!,tracks,paths:mul(add(A,B),add(C,D)),a:mul(A,C),b:sub(add(mul(A,D),mul(B,C)),tracks),c:mul(B,D),...(({value,other})=>({square:value,other}))(forgotten({forward:e,reverse:r}))};
}

// ---- part ----
export interface WorkedPart{readonly hz:number;readonly s:ComplexMatrix;readonly impedance:Complex;readonly shunt:readonly [Complex,Complex];/** Capacitance that the reactance at this frequency alone would mean; negative above the resonance. */readonly farads:number}
export function workedPart(n:NetworkView,f:number):WorkedPart{
 const k=nearest(Array.from(n.freqHz),f),hz=n.freqHz.at(k)!,s=pointOf(n,k),{series,shunt}=branches(s,n.z0[0].re);return {hz,s,impedance:series,shunt,farads:-1/(TAU*hz*series.im)};
}
/** Distance of two readings. */
export const apart=near;
