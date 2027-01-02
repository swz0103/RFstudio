import {index,type Network,type NetworkView} from '../model/network';
import {sharedPoints} from '../model/frequency-grid';
import {ERROR_TERMS,type InstrumentState} from '../model/instrument';
import {add,div,magnitude,mul,scale,sqrt,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import type {OnePortTerms} from './one-port';
import {unterminateSwitchTerms,type SwitchTerms} from './switch-terms';
import {correctTwelveTerm,embedTwelveTerm,solveKnownThru,type DirectionTerms,type TwelveTerms} from './twelve-term';
import {reciprocalTerms} from './unknown-thru';
/* An adapter that was in the thru when the analyzer was calibrated, although the analyzer took the thru to have no length.
 * Both directions go through the same hardware, so their terms are not independent (R. B. Marks, 50th ARFTG Conf. Digest,
 * 1997, 10.1109/ARFTG.1997.327265):
 *   ETF ETR = [ERR + EDR (ELF − ESR)] [ERF + EDF (ELR − ESF)].
 * To find the adapter with it is a derivation of this program: docs/DERIVATIONS.md, section 1, has every step, and
 * tests/reference/adapter_derivation.py proves the equations in exact numbers. Equation numbers below are from there. */
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
export function termsAt(s:InstrumentState,k:number):TwelveTerms{
 const way=(from:number)=>Object.fromEntries(ERROR_TERMS.map((t,i)=>{const a=2*(12*k+from+i);return [t,{re:s.terms.at(a)!,im:s.terms.at(a+1)!}]})) as unknown as DirectionTerms;return {forward:way(0),reverse:way(6)};
}
/** t² at one frequency, and what tells that it is the right one of two solutions. */
export interface Square{readonly value:Complex;/** Load match that the analyzer would need if the other solution were right. Nothing passive reflects more than 1. */readonly other:number;/** Relative error of t for an adapter that reflects 1 at either side, in first order. */readonly reflect:number}
/** Equations (5) to (7) and (11). */
export function forgotten({forward:f,reverse:r}:TwelveTerms):Square{
 const A=sub(r.reflectionTracking,mul(r.directivity,r.sourceMatch)),B=mul(r.directivity,f.loadMatch),C=sub(f.reflectionTracking,mul(f.directivity,f.sourceMatch)),D=mul(f.directivity,r.loadMatch);
 const a=mul(A,C),b=sub(add(mul(A,D),mul(B,C)),mul(f.transmissionTracking,r.transmissionTracking)),w=sqrt(sub(mul(b,b),scale(mul(a,mul(B,D)),4))),up=add(b,w),down=sub(b,w);
 const u=div(scale(magnitude(up)>=magnitude(down)?up:down,-.5),a),second=magnitude(B)*magnitude(D)/(magnitude(a)*magnitude(u)),load=Math.max(magnitude(f.loadMatch),magnitude(r.loadMatch));
 const P=add(mul(A,u),B),Q=add(mul(C,u),D),den=magnitude(sub(sub(one,div(mul(A,u),P)),div(mul(C,u),Q)));
 const part=(d:Complex,p:Complex,l:Complex,e:Complex,q:Complex)=>magnitude(add(sub(div(d,p),div(l,u)),div(mul(e,div(mul(l,l),u)),q)));
 return {value:u,other:second>0?load/second:Infinity,reflect:(part(r.directivity,P,r.loadMatch,f.directivity,Q)+part(f.directivity,Q,f.loadMatch,r.directivity,P))/den/2};
}
/** What the two ends of the analyzer reflect while the other one sends: equation (1) solved for it, from a calibration that is right. */
export function switchTermsOf({forward:f,reverse:r}:TwelveTerms):SwitchTerms{
 const end=(own:DirectionTerms,far:DirectionTerms)=>{const x=div(sub(own.loadMatch,far.sourceMatch),far.reflectionTracking);return div(x,add(one,mul(far.directivity,x)))};return {forward:end(f,r),reverse:end(r,f)};
}
/** The same from two files, one reflection in each: first what port 1 shows while port 2 sends, then the other way round. */
export function switchTermsFrom(s:InstrumentState,files:readonly [readonly [NetworkView,number],readonly [NetworkView,number]]):SwitchTerms[]{
 const hz=Array.from(s.freqHz),[reverse,forward]=files.map(([n,port])=>{const [own,at]=sharedPoints([hz,Array.from(n.freqHz)]);if(own.length<hz.length)throw Error('切換項的檔案沒有校正檔的每個頻率');
  return at.map(k=>{const q=index(n,k,port,port);if(!n.mask.at(q/2))throw Error('切換項的檔案有缺值');return {re:n.data.at(q)!,im:n.data.at(q+1)!}})});return hz.map((_,k)=>({forward:forward[k],reverse:reverse[k]}));
}
/** Or from another calibration of the same analyzer, which has to be right. */
export function switchTermsOfState(s:InstrumentState,other:InstrumentState):SwitchTerms[]{
 const [own,at]=sharedPoints([Array.from(s.freqHz),Array.from(other.freqHz)]);if(own.length<s.freqHz.length)throw Error('兩份校正檔的頻率不同');return at.map(k=>switchTermsOf(termsAt(other,k)));
}
/** With the switch terms nothing has to be assumed about the reflections of the adapter. The reading of the thru is freed of them
 * (Marks 1997), and then it is the unknown reciprocal thru of A. Ferrero and U. Pisani (IEEE Microw. Guided Wave Lett. 2, 1992,
 * 10.1109/75.173410): equations (15) to (17). The sign of `thru` is still open. */
function whole(e:TwelveTerms,g:SwitchTerms,assumed:ComplexMatrix){
 const {forward:f,reverse:r}=e,raw=embedTwelveTerm(assumed,e),m:ComplexMatrix=[[raw[0][0],sub(raw[0][1],r.isolation)],[sub(raw[1][0],f.isolation),raw[1][1]]];
 return {thru:reciprocalTerms(f,r,unterminateSwitchTerms(m,g)).thru,/** The terms that belong to a thru. */terms:(thru:ComplexMatrix)=>solveKnownThru(f,r,thru,raw,{forward:f.isolation,reverse:r.isolation})};
}
export interface Adapter{/** With the switch terms: what it reflects at either port, at most, and the terms of a calibration that knew it. */readonly whole?:{readonly reflects:readonly [number,number];readonly terms:readonly TwelveTerms[]}|undefined;/** Transmission at each frequency of the calibration, real and imaginary parts: of the thru over what the analyzer took it for. */readonly t:Float64Array;/** Negative when the analyzer took its thru for longer than it was. */readonly seconds:number;/** Its loss at the top, in dB. */readonly lossDb:number;/** Largest distance of its phase from that of a pure delay, in radians. */readonly bend:number;
 /** The same if t had the other sign. */readonly flip:number;/** Largest distance of t from 1. */readonly apart:number;/** Smallest load match, over all frequencies, that the other solution would need. */readonly other:number;/** Largest relative error of t for an adapter that reflects 1. */readonly reflect:number;
 /** No delay stands out: it is no larger than what is left without it. */readonly none:boolean;/** Why it cannot be told. */readonly odd?:string|undefined;/** Length that the analyzer gave its thru, from the reading of the thru. */readonly assumed?:number|undefined}
/** Closest delay to a phase that has to be 0 at 0 Hz: equation (9). */
const delayOf=(hz:ArrayLike<number>,phase:ArrayLike<number>)=>{let a=0,b=0;for(let k=0;k<hz.length;k++){a+=phase[k]*hz[k];b+=hz[k]*hz[k]}return -a/b/(2*Math.PI)};
function unwrap(z:readonly Complex[]):number[]{let was=0,sum=0;return z.map((v,k)=>{const p=Math.atan2(v.im,v.re);sum=k?sum+p-was-2*Math.PI*Math.round((p-was)/(2*Math.PI)):p;was=p;return sum})}
const largest=(v:readonly number[])=>v.reduce((q,x)=>Math.max(q,x),0),middle=(v:readonly number[])=>{const s=[...v].sort((a,b)=>a-b),h=s.length>>1;return s.length%2?s[h]:(s[h-1]+s[h])/2};
export function findAdapter(s:InstrumentState,/** For every frequency of the calibration. */switches?:readonly SwitchTerms[]):Adapter{
 const n=s.freqHz.length,hz=Array.from(s.freqHz),terms=hz.map((_,k)=>termsAt(s,k));
 const taken=s.thru&&terms.map((e,k)=>{const at=(i:number)=>({re:s.thru!.at(2*(4*k+i))!,im:s.thru!.at(2*(4*k+i)+1)!});return correctTwelveTerm([[at(0),at(1)],[at(2),at(3)]],e).value});
 if(switches&&switches.length!==n)throw Error('切換項的頻率和校正檔不同');
 const flush:ComplexMatrix=[[zero,one],[one,zero]],solved=switches?.map((g,k)=>({...whole(terms[k],g,taken?.[k]??flush),own:taken?.[k]??flush}));
 const squares:Square[]=solved?solved.map(({thru,own})=>({value:div(mul(thru[1][0],thru[0][1]),mul(own[1][0],own[0][1])),other:Infinity,reflect:0})):terms.map(forgotten),phase=unwrap(squares.map(q=>q.value));
 // The phase of t² is known but for whole turns, that of t but for half turns: equation (8). The right number leaves the
 // phase closest to a line through 0 Hz. It is one of the two next to what a free straight line has there.
 const fit=(turns:number)=>{const half=phase.map(p=>p/2-Math.PI*turns),seconds=delayOf(hz,half),off=half.map((p,k)=>p+2*Math.PI*hz[k]*seconds);return {half,seconds,bend:largest(off.map(Math.abs)),sum:off.reduce((q,v)=>q+v*v,0)}};
 const mx=hz.reduce((q,f)=>q+f,0)/n,my=phase.reduce((q,p)=>q+p,0)/n,slope=hz.reduce((q,f,k)=>q+(f-mx)*(phase[k]-my),0)/hz.reduce((q,f)=>q+(f-mx)**2,0),near=Math.floor((my-slope*mx)/(2*Math.PI));
 const [best,next]=[near-1,near,near+1,near+2].map(fit).sort((a,b)=>a.sum-b.sum),{half,seconds,bend}=best,size=squares.map(q=>Math.sqrt(magnitude(q.value))),t=new Float64Array(2*n);
 half.forEach((p,k)=>{t[2*k]=size[k]*Math.cos(p);t[2*k+1]=size[k]*Math.sin(p)});
 const unsure=squares.filter(q=>!(q.other>1)).length,loss=middle(size.map(v=>Math.abs(Math.log(v)))),none=!unsure&&2*Math.PI*hz[n-1]*Math.abs(seconds)<=bend&&loss<=bend,odd=unsure?`有 ${unsure} 個頻率點兩個解都說得通`:undefined;
 const assumed=taken&&delayOf(hz,unwrap(taken.map(m=>m[1][0])));
 // Of the two signs the one that belongs to t.
 const known=solved&&{reflects:[0,1].map(p=>largest(solved.map(({thru,own})=>magnitude(sub(thru[p][p],own[p][p]))))) as [number,number],terms:solved.map(({thru,own,terms},k)=>{
  const q=div(thru[1][0],own[1][0]),turned=q.re*t[2*k]+q.im*t[2*k+1]<0,turn=(z:Complex)=>turned?sub(zero,z):z;return terms([[thru[0][0],turn(thru[0][1])],[turn(thru[1][0]),thru[1][1]]])})};
 return {...(known?{whole:known}:{}),t,seconds,lossDb:-20*Math.log10(size[n-1]),bend,flip:next.bend,apart:largest(half.map((_,k)=>Math.hypot(t[2*k]-1,t[2*k+1]))),other:squares.reduce((q,v)=>Math.min(q,v.other),Infinity),reflect:largest(squares.map(q=>q.reflect)),none,...(odd?{odd}:{}),...(assumed===undefined?{}:{assumed})};
}
/** The terms as they would be if the adapter had not been forgotten: equation (12). */
export function withoutAdapter({forward:f,reverse:r}:TwelveTerms,t:Complex):TwelveTerms{
 const u=div(one,t),v=mul(u,u),way=(e:DirectionTerms):DirectionTerms=>({...e,loadMatch:mul(e.loadMatch,v),transmissionTracking:mul(e.transmissionTracking,u)});return {forward:way(f),reverse:way(r)};
}
/** An unknown thru that reflects nothing, in readings that still hold their switch terms. Taken for one without length it gives the terms of a
 * calibration that forgot an adapter, and the adapter is the thru itself: equations (5) to (7) find it and (12) takes it off (section 1.12). So both load
 * matches come out as well. What the thru does reflect ends up in the result. That a matched thru shows the load match is from US 6,060,888 (2000); that
 * three receivers do with a 50 ohm line of unknown length instead of a standard of SOLT, from W. Zhao, H.-B. Qin and L. Qiang, PIER Letters 29, 2012,
 * pp. 35-42, 10.2528/PIERL11112102. The sign of `thru` is still open. */
export function matchedThru(first:OnePortTerms,second:OnePortTerms,measured:ComplexMatrix):{terms:TwelveTerms;thru:ComplexMatrix}{
 if(magnitude(measured[0][1])<1e-9||magnitude(measured[1][0])<1e-9)throw Error('直通沒有訊號通過');
 const taken=solveKnownThru(first,second,[[zero,one],[one,zero]],measured,{forward:zero,reverse:zero}),q=forgotten(taken),t=sqrt(q.value),terms=withoutAdapter(taken,t);
 // Nothing passive reflects more than 1: neither may the other solution be possible, nor this one be impossible.
 if(!(q.other>1)||[terms.forward,terms.reverse].some(e=>!(magnitude(e.loadMatch)<=1)))throw Error('直通的反射太大，不能當作沒有反射');
 return {terms,thru:[[zero,t],[t,zero]]};
}
/** Place of every frequency of a file in the calibration, or nothing when it was not measured with these settings. */
function places(n:NetworkView,s:InstrumentState):number[]|undefined{const [own,at]=sharedPoints([Array.from(n.freqHz),Array.from(s.freqHz)]);return own.length&&own.length===n.freqHz.length?at:undefined}
/** Largest wave that can come out for a wave of 1 sent in: the largest singular value, at most 1 for a passive part. */
export function largestGain([[a,b],[c,d]]:ComplexMatrix):number{
 const p=[a,b,c,d].reduce((q,z)=>q+z.re**2+z.im**2,0),m=magnitude(sub(mul(a,d),mul(b,c)))**2;return Math.sqrt((p+Math.sqrt(Math.max(0,p*p-4*m)))/2);
}
const beyond=(v:readonly number[])=>largest(v.map(x=>x-1));
/** How far the two directions of a part are apart, as a share of their mean. */
const uneven=([[,b],[c]]:ComplexMatrix)=>{const s=magnitude(b)+magnitude(c);return s?2*magnitude(sub(c,b))/s:0};
/** The state file keeps its numbers in single precision (relative error 2^-24), and twelve of them are used twice. A difference
 * below that says nothing. */
const SINGLE=24*2**-24;
/** `taken`: the adapter was taken off. `right`: the file is right as it is. `free`: the adapter makes no difference to it.
 * `unclear`: no file tells, so nothing is changed. `other`: not measured with these settings. */
export type Fate='taken'|'right'|'free'|'unclear'|'other';
export interface Judged{readonly fate:Fate;/** The file does not show it by itself and goes with the others. */readonly follows?:boolean|undefined;/** The file to go on with. */readonly network:NetworkView;
 /** How far the file goes beyond a passive part, as it is and without the adapter. */readonly before?:number|undefined;readonly after?:number|undefined;/** How far the two directions are apart, as a share of their mean and in the middle of all frequencies, as it is and without the adapter. */readonly uneven?:readonly [number,number]|undefined;/** Largest change of an S-parameter between the two. */readonly change?:number|undefined;readonly gains?:{readonly hz:readonly number[];readonly before:readonly number[];readonly after:readonly number[]}|undefined}
interface Weighed{readonly taken:Network;readonly before:number;readonly after:number;readonly change:number;readonly gains:NonNullable<Judged['gains']>;readonly uneven:readonly [number,number]}
/** Undo the calibration of the file, and calibrate again with the right terms. */
function weigh(n:NetworkView,s:InstrumentState,a:Adapter,at:readonly number[]):Weighed{
 const count=n.freqHz.length,data=new Float64Array(8*count),mask=new Uint8Array(4*count),hz:number[]=[],before:number[]=[],after:number[]=[],was:number[]=[],now:number[]=[];let change=0;
 for(let k=0;k<count;k++){
  const from=index(n,k,0,0);if([0,1,2,3].some(i=>!n.mask.at(from/2+i)))continue;const m=[0,1].map(i=>[0,1].map(j=>{const q=index(n,k,i,j);return {re:n.data.at(q)!,im:n.data.at(q+1)!}})),e=termsAt(s,at[k]);
  try{const v=correctTwelveTerm(embedTwelveTerm(m,e),a.whole?.terms[at[k]]??withoutAdapter(e,{re:a.t[2*at[k]],im:a.t[2*at[k]+1]})).value;
   v.forEach((r,i)=>r.forEach((z,j)=>{const q=8*k+4*i+2*j;data[q]=z.re;data[q+1]=z.im;mask[q/2]=1;change=Math.max(change,magnitude(sub(z,m[i][j])))}));hz.push(n.freqHz.at(k)!);before.push(largestGain(m));after.push(largestGain(v));was.push(uneven(m));now.push(uneven(v));
  }catch{/* This point stays without a value. */}
 }
 if(!hz.length)throw Error('沒有一個頻率點算得出來');
 return {taken:{ports:2,waveDef:n.waveDef,freqHz:Float64Array.from(n.freqHz),data,mask,z0:n.z0.map(z=>({...z})),sourceId:n.sourceId+'~adapter',...(n.quality?{quality:Uint8Array.from(n.quality)}:{}),...(n.gaps?{gaps:n.gaps.map(([p,q])=>[p,q] as [number,number])}:{})},before:beyond(before),after:beyond(after),change,gains:{hz,before,after},uneven:[middle(was),middle(now)]};
}
/** What a file says by itself, or nothing.
 * First the two directions: most parts let as much through one way as the other, and the forgotten adapter spoils that as soon as the
 * part reflects, because it turns the load match of both directions, which are not alike. That S12 = S21 of a part shows a wrong number
 * in a calibration is from J. B. Scott (IEEE Trans. Microw. Theory Tech. 53, 2005, 10.1109/TMTT.2005.854225); to ask it only for yes or
 * no, and the rule when it stays silent, are our own: the difference has to be larger than what is left, equations (18) and (19).
 * Then the gain: files taken with the wrong calibration look as if they gave out more power than they got, and so do files from which
 * the adapter is taken a second time. A passive part that shows a gain of 1 + e was measured with an error of at least e
 * (H. Weyl, Math. Ann. 71, 1912, 10.1007/BF01456804, for singular values). Of the two ways to read a file, the one that
 * needs the smaller error is taken, if the two differ by more than the calibration contradicts itself: equation (14). A part that
 * gains either way is an amplifier, for which that bound says nothing. */
function tells({before,after,uneven:[u,v]}:Weighed,bend:number):'taken'|'right'|undefined{
 const d=Math.abs(u-v);if(d>Math.min(u,v)&&d>SINGLE)return u>v?'taken':'right';
 return Math.min(before,after)>bend||Math.abs(before-after)<=bend?undefined:before>after?'taken':'right';
}
export class AdapterCheck{
 readonly adapter:Adapter;/** Frequencies of the calibration. */readonly hz:InstrumentState['freqHz'];private readonly known=new WeakMap<NetworkView,Weighed|'free'|'other'>();
 constructor(readonly state:InstrumentState,switches?:readonly SwitchTerms[]){this.adapter=findAdapter(state,switches);this.hz=state.freqHz}
 private look(n:NetworkView):Weighed|'free'|'other'{
  const old=this.known.get(n);if(old)return old;const at=n.ports===2&&n.z0.every(z=>z.re===n.z0[0].re&&z.im===0)?places(n,this.state):undefined;
  let v:Weighed|'free'|'other';if(n.ports===1)v='free';else if(!at)v='other';else try{v=weigh(n,this.state,this.adapter,at)}catch{v='other'}this.known.set(n,v);return v;
 }
 /** What either port reflects while the other one sends, as a file of both would hold it: S11 while port 2 sends, S22 while port 1 does. It is there
  * for readings that were taken without this calibration. A forgotten adapter turns the load match, so it is taken off first. */
 switchFile(ohms:number):Network{
  const n=this.hz.length,data=new Float64Array(8*n),mask=new Uint8Array(4*n),{odd,none,t,whole}=this.adapter;if(odd)throw Error('這份校正檔看不出有沒有漏算轉接頭');
  for(let k=0;k<n;k++)try{const e=termsAt(this.state,k),{forward,reverse}=switchTermsOf(none?e:whole?.terms[k]??withoutAdapter(e,{re:t[2*k],im:t[2*k+1]}));
   [reverse,forward].forEach((z,p)=>{if(!Number.isFinite(z.re+z.im))return;const q=4*k+3*p;data[2*q]=z.re;data[2*q+1]=z.im;mask[q]=1})}catch{/* This point stays without a value. */}
  return {ports:2,waveDef:'power',freqHz:Float64Array.from(this.hz),data,mask,z0:[0,1].map(()=>({re:ohms,im:0})),sourceId:'switch-terms'};
 }
 /** `asked`: somebody said that the adapter is to be taken off; that settles files that do not tell. */
 judge(nets:readonly NetworkView[],asked=false):Judged[]{
  if(this.adapter.none||this.adapter.odd)return nets.map(network=>({fate:'free',network}));
  const all=nets.map(n=>({n,v:this.look(n)})),clear=all.map(({v})=>typeof v==='string'?undefined:tells(v,this.adapter.bend)),usual=clear.includes('taken')?'taken':clear.includes('right')?'right':asked?'taken':'unclear';
  return all.map(({n,v},i)=>{if(typeof v==='string')return {fate:v,network:n};const fate=clear[i]??usual;return {fate,network:fate==='taken'?v.taken:n,before:v.before,after:v.after,uneven:v.uneven,change:v.change,gains:v.gains,...(clear[i]?{}:{follows:true})}});
 }
}
