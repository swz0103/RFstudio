import {index,type Network,type NetworkView} from '../model/network';
import {ERROR_TERMS,type InstrumentState} from '../model/instrument';
import {add,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {correctTwelveTerm,embedTwelveTerm,type DirectionTerms,type TwelveTerms} from './twelve-term';
/* An adapter that was in the thru when the analyzer was calibrated, although the analyzer took the thru to have no length.
 * Both directions go through the same hardware, so their terms are not independent (R. B. Marks, 50th ARFTG Conf. Digest,
 * 1997, 10.1109/ARFTG.1997.327265):
 *   ETF ETR = [ERR + EDR (ELF − ESR)] [ERF + EDF (ELR − ESF)].
 * To find the adapter with it is a derivation of this program: docs/DERIVATIONS.md, section 1, has every step, and
 * tests/reference/adapter_derivation.py proves the equations in exact numbers. Equation numbers below are from there. */
const one:Complex={re:1,im:0};
const root=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}};
export function termsAt(s:InstrumentState,k:number):TwelveTerms{
 const way=(from:number)=>Object.fromEntries(ERROR_TERMS.map((t,i)=>{const a=2*(12*k+from+i);return [t,{re:s.terms.at(a)!,im:s.terms.at(a+1)!}]})) as unknown as DirectionTerms;return {forward:way(0),reverse:way(6)};
}
/** t² at one frequency, and what tells that it is the right one of two solutions. */
export interface Square{readonly value:Complex;/** Load match that the analyzer would need if the other solution were right. Nothing passive reflects more than 1. */readonly other:number;/** Relative error of t for an adapter that reflects 1 at either side, in first order. */readonly reflect:number}
/** Equations (5) to (7) and (11). */
export function forgotten({forward:f,reverse:r}:TwelveTerms):Square{
 const A=sub(r.reflectionTracking,mul(r.directivity,r.sourceMatch)),B=mul(r.directivity,f.loadMatch),C=sub(f.reflectionTracking,mul(f.directivity,f.sourceMatch)),D=mul(f.directivity,r.loadMatch);
 const a=mul(A,C),b=sub(add(mul(A,D),mul(B,C)),mul(f.transmissionTracking,r.transmissionTracking)),w=root(sub(mul(b,b),scale(mul(a,mul(B,D)),4))),up=add(b,w),down=sub(b,w);
 const u=div(scale(magnitude(up)>=magnitude(down)?up:down,-.5),a),second=magnitude(B)*magnitude(D)/(magnitude(a)*magnitude(u)),load=Math.max(magnitude(f.loadMatch),magnitude(r.loadMatch));
 const P=add(mul(A,u),B),Q=add(mul(C,u),D),den=magnitude(sub(sub(one,div(mul(A,u),P)),div(mul(C,u),Q)));
 const part=(d:Complex,p:Complex,l:Complex,e:Complex,q:Complex)=>magnitude(add(sub(div(d,p),div(l,u)),div(mul(e,div(mul(l,l),u)),q)));
 return {value:u,other:second>0?load/second:Infinity,reflect:(part(r.directivity,P,r.loadMatch,f.directivity,Q)+part(f.directivity,Q,f.loadMatch,r.directivity,P))/den/2};
}
export interface Adapter{/** Transmission at each frequency of the calibration, real and imaginary parts: of the thru over what the analyzer took it for. */readonly t:Float64Array;/** Negative when the analyzer took its thru for longer than it was. */readonly seconds:number;/** Its loss at the top, in dB. */readonly lossDb:number;/** Largest distance of its phase from that of a pure delay, in radians. */readonly bend:number;
 /** The same if t had the other sign. */readonly flip:number;/** Largest distance of t from 1. */readonly apart:number;/** Smallest load match, over all frequencies, that the other solution would need. */readonly other:number;/** Largest relative error of t for an adapter that reflects 1. */readonly reflect:number;
 /** No delay stands out: it is no larger than what is left without it. */readonly none:boolean;/** Why it cannot be told. */readonly odd?:string|undefined;/** Length that the analyzer gave its thru, from the reading of the thru. */readonly assumed?:number|undefined}
/** Closest delay to a phase that has to be 0 at 0 Hz: equation (9). */
const delayOf=(hz:ArrayLike<number>,phase:ArrayLike<number>)=>{let a=0,b=0;for(let k=0;k<hz.length;k++){a+=phase[k]*hz[k];b+=hz[k]*hz[k]}return -a/b/(2*Math.PI)};
function unwrap(z:readonly Complex[]):number[]{let was=0,sum=0;return z.map((v,k)=>{const p=Math.atan2(v.im,v.re);sum=k?sum+p-was-2*Math.PI*Math.round((p-was)/(2*Math.PI)):p;was=p;return sum})}
const largest=(v:readonly number[])=>v.reduce((q,x)=>Math.max(q,x),0);
export function findAdapter(s:InstrumentState):Adapter{
 const n=s.freqHz.length,hz=Array.from(s.freqHz),squares=hz.map((_,k)=>forgotten(termsAt(s,k))),phase=unwrap(squares.map(q=>q.value));
 // The phase of t² is known but for whole turns, that of t but for half turns: equation (8). The right number leaves the
 // phase closest to a line through 0 Hz. It is one of the two next to what a free straight line has there.
 const fit=(turns:number)=>{const half=phase.map(p=>p/2-Math.PI*turns),seconds=delayOf(hz,half),off=half.map((p,k)=>p+2*Math.PI*hz[k]*seconds);return {half,seconds,bend:largest(off.map(Math.abs)),sum:off.reduce((q,v)=>q+v*v,0)}};
 const mx=hz.reduce((q,f)=>q+f,0)/n,my=phase.reduce((q,p)=>q+p,0)/n,slope=hz.reduce((q,f,k)=>q+(f-mx)*(phase[k]-my),0)/hz.reduce((q,f)=>q+(f-mx)**2,0),near=Math.floor((my-slope*mx)/(2*Math.PI));
 const [best,next]=[near-1,near,near+1,near+2].map(fit).sort((a,b)=>a.sum-b.sum),{half,seconds,bend}=best,size=squares.map(q=>Math.sqrt(magnitude(q.value))),t=new Float64Array(2*n);
 half.forEach((p,k)=>{t[2*k]=size[k]*Math.cos(p);t[2*k+1]=size[k]*Math.sin(p)});
 const unsure=squares.filter(q=>!(q.other>1)).length,none=!unsure&&!(2*Math.PI*hz[n-1]*Math.abs(seconds)>bend),odd=unsure?`有 ${unsure} 個頻率點兩個解都說得通`:undefined;
 let assumed:number|undefined;if(s.thru){const z=hz.map((_,k)=>{const at=(i:number)=>({re:s.thru!.at(2*(4*k+i))!,im:s.thru!.at(2*(4*k+i)+1)!});return correctTwelveTerm([[at(0),at(1)],[at(2),at(3)]],termsAt(s,k)).value[1][0]});assumed=delayOf(hz,unwrap(z))}
 return {t,seconds,lossDb:-20*Math.log10(size[n-1]),bend,flip:next.bend,apart:largest(half.map((_,k)=>Math.hypot(t[2*k]-1,t[2*k+1]))),other:squares.reduce((q,v)=>Math.min(q,v.other),Infinity),reflect:largest(squares.map(q=>q.reflect)),none,...(odd?{odd}:{}),...(assumed===undefined?{}:{assumed})};
}
/** The terms as they would be if the adapter had not been forgotten: equation (12). */
export function withoutAdapter({forward:f,reverse:r}:TwelveTerms,t:Complex):TwelveTerms{
 const u=div(one,t),v=mul(u,u),way=(e:DirectionTerms):DirectionTerms=>({...e,loadMatch:mul(e.loadMatch,v),transmissionTracking:mul(e.transmissionTracking,u)});return {forward:way(f),reverse:way(r)};
}
/** Place of every frequency of a file in the calibration, or nothing when it was not measured with these settings. */
function places(n:NetworkView,s:InstrumentState):number[]|undefined{
 const from=s.freqHz.at(0)!,step=(s.freqHz.at(s.freqHz.length-1)!-from)/(s.freqHz.length-1),out:number[]=[];
 for(const f of n.freqHz){const k=Math.round((f-from)/step),g=s.freqHz.at(k);if(k<0||g===undefined||Math.abs(f-g)>Math.max(1,1e-6*f))return undefined;out.push(k)}return out.length?out:undefined;
}
/** Largest wave that can come out for a wave of 1 sent in: the largest singular value, at most 1 for a passive part. */
export function largestGain([[a,b],[c,d]]:ComplexMatrix):number{
 const p=[a,b,c,d].reduce((q,z)=>q+z.re**2+z.im**2,0),m=magnitude(sub(mul(a,d),mul(b,c)))**2;return Math.sqrt((p+Math.sqrt(Math.max(0,p*p-4*m)))/2);
}
const beyond=(v:readonly number[])=>largest(v.map(x=>x-1));
/** `taken`: the adapter was taken off. `right`: the file is right as it is. `free`: the adapter makes no difference to it.
 * `unclear`: no file tells, so nothing is changed. `other`: not measured with these settings. */
export type Fate='taken'|'right'|'free'|'unclear'|'other';
export interface Judged{readonly fate:Fate;/** The file does not show it by itself and goes with the others. */readonly follows?:boolean|undefined;/** The file to go on with. */readonly network:NetworkView;
 /** How far the file goes beyond a passive part, as it is and without the adapter. */readonly before?:number|undefined;readonly after?:number|undefined;/** Largest change of an S-parameter between the two. */readonly change?:number|undefined;readonly gains?:{readonly hz:readonly number[];readonly before:readonly number[];readonly after:readonly number[]}|undefined}
interface Weighed{readonly taken:Network;readonly before:number;readonly after:number;readonly change:number;readonly gains:NonNullable<Judged['gains']>}
/** Undo the calibration of the file, and calibrate again with the right terms. */
function weigh(n:NetworkView,s:InstrumentState,a:Adapter,at:readonly number[]):Weighed{
 const count=n.freqHz.length,data=new Float64Array(8*count),mask=new Uint8Array(4*count),hz:number[]=[],before:number[]=[],after:number[]=[];let change=0;
 for(let k=0;k<count;k++){
  const from=index(n,k,0,0);if([0,1,2,3].some(i=>!n.mask.at(from/2+i)))continue;const m=[0,1].map(i=>[0,1].map(j=>{const q=index(n,k,i,j);return {re:n.data.at(q)!,im:n.data.at(q+1)!}})),e=termsAt(s,at[k]);
  try{const v=correctTwelveTerm(embedTwelveTerm(m,e),withoutAdapter(e,{re:a.t[2*at[k]],im:a.t[2*at[k]+1]})).value;
   v.forEach((r,i)=>r.forEach((z,j)=>{const q=8*k+4*i+2*j;data[q]=z.re;data[q+1]=z.im;mask[q/2]=1;change=Math.max(change,magnitude(sub(z,m[i][j])))}));hz.push(n.freqHz.at(k)!);before.push(largestGain(m));after.push(largestGain(v));
  }catch{/* This point stays without a value. */}
 }
 if(!hz.length)throw Error('沒有一個頻率點算得出來');
 return {taken:{ports:2,waveDef:n.waveDef,freqHz:Float64Array.from(n.freqHz),data,mask,z0:n.z0.map(z=>({...z})),sourceId:n.sourceId+'~adapter',...(n.quality?{quality:Uint8Array.from(n.quality)}:{}),...(n.gaps?{gaps:n.gaps.map(([p,q])=>[p,q] as [number,number])}:{})},before:beyond(before),after:beyond(after),change,gains:{hz,before,after}};
}
/** Files taken with the wrong calibration look as if they gave out more power than they got, and so do files from which
 * the adapter is taken a second time. A passive part that shows a gain of 1 + e was measured with an error of at least e
 * (H. Weyl, Math. Ann. 71, 1912, 10.1007/BF01456804, for singular values). Of the two ways to read a file, the one that
 * needs the smaller error is taken, if the two differ by more than the calibration contradicts itself: equation (14). */
export class AdapterCheck{
 readonly adapter:Adapter;/** Frequencies of the calibration. */readonly hz:InstrumentState['freqHz'];private readonly known=new WeakMap<NetworkView,Weighed|'free'|'other'>();
 constructor(readonly state:InstrumentState){this.adapter=findAdapter(state);this.hz=state.freqHz}
 private look(n:NetworkView):Weighed|'free'|'other'{
  const old=this.known.get(n);if(old)return old;const at=n.ports===2&&n.z0.every(z=>z.re===n.z0[0].re&&z.im===0)?places(n,this.state):undefined;
  let v:Weighed|'free'|'other';if(n.ports===1)v='free';else if(!at)v='other';else try{v=weigh(n,this.state,this.adapter,at)}catch{v='other'}this.known.set(n,v);return v;
 }
 /** `asked`: somebody said that the adapter is to be taken off; that settles files that do not tell. */
 judge(nets:readonly NetworkView[],asked=false):Judged[]{
  if(this.adapter.none||this.adapter.odd)return nets.map(network=>({fate:'free',network}));
  const all=nets.map(n=>({n,v:this.look(n)})),clear=all.map(({v})=>typeof v==='string'||Math.abs(v.before-v.after)<=this.adapter.bend?undefined:v.before>v.after?'taken' as const:'right' as const),usual=clear.includes('taken')?'taken':clear.includes('right')?'right':asked?'taken':'unclear';
  return all.map(({n,v},i)=>{if(typeof v==='string')return {fate:v,network:n};const fate=clear[i]??usual;return {fate,network:fate==='taken'?v.taken:n,before:v.before,after:v.after,change:v.change,gains:v.gains,...(clear[i]?{}:{follows:true})}});
 }
}
