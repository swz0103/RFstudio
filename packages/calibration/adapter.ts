import {index,type Network,type NetworkView} from '../model/network';
import {ERROR_TERMS,type InstrumentState} from '../model/instrument';
import {add,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {correctTwelveTerm,embedTwelveTerm,type DirectionTerms,type TwelveTerms} from './twelve-term';
/* An adapter that was in the thru when the analyzer was calibrated, although the analyzer took the thru to have no length.
 * Both directions go through the same hardware, so their terms are not independent (R. B. Marks, 50th ARFTG Conf. Digest,
 * 1997, 10.1109/ARFTG.1997.327265):
 *   ETF ETR = [ERR + EDR (ELF − ESR)] [ERF + EDF (ELR − ESF)].
 * An adapter without reflection and with transmission t leaves t in both ETF and ETR and t² in ELF and ELR. Put into the
 * equation, that is a quadratic for t², so that the file of the calibration by itself tells what was forgotten. */
const one:Complex={re:1,im:0};
const root=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}};
export function termsAt(s:InstrumentState,k:number):TwelveTerms{
 const way=(from:number)=>Object.fromEntries(ERROR_TERMS.map((t,i)=>{const a=2*(12*k+from+i);return [t,{re:s.terms.at(a)!,im:s.terms.at(a+1)!}]})) as unknown as DirectionTerms;return {forward:way(0),reverse:way(6)};
}
/** t² at one frequency. */
export function forgotten({forward:f,reverse:r}:TwelveTerms):Complex{
 const A=sub(r.reflectionTracking,mul(r.directivity,r.sourceMatch)),B=mul(r.directivity,f.loadMatch),C=sub(f.reflectionTracking,mul(f.directivity,f.sourceMatch)),D=mul(f.directivity,r.loadMatch);
 const a=mul(A,C),b=sub(add(mul(A,D),mul(B,C)),mul(f.transmissionTracking,r.transmissionTracking)),w=root(sub(mul(b,b),scale(mul(a,mul(B,D)),4))),up=add(b,w),down=sub(b,w);
 return div(scale(magnitude(up)>=magnitude(down)?up:down,-.5),a);
}
export interface Adapter{/** Transmission at each frequency of the calibration, real and imaginary parts. */readonly t:Float64Array;readonly seconds:number;/** Its loss at the top, in dB. */readonly lossDb:number;/** Largest distance of its phase from that of a pure delay, in radians. */readonly bend:number;
 /** Nothing was forgotten: both directions agree as they are. */readonly none:boolean;/** Why this cannot be an adapter. */readonly odd?:string|undefined;/** Length that the analyzer gave its thru, from the reading of the thru. */readonly assumed?:number|undefined}
/** Closest delay to a phase that has to be 0 at 0 Hz. */
const delayOf=(hz:ArrayLike<number>,phase:ArrayLike<number>)=>{let a=0,b=0;for(let k=0;k<hz.length;k++){a+=phase[k]*hz[k];b+=hz[k]*hz[k]}return -a/b/(2*Math.PI)};
function unwrap(z:readonly Complex[]):number[]{let was=0,sum=0;return z.map((v,k)=>{const p=Math.atan2(v.im,v.re);sum=k?sum+p-was-2*Math.PI*Math.round((p-was)/(2*Math.PI)):p;was=p;return sum})}
export function findAdapter(s:InstrumentState):Adapter{
 const n=s.freqHz.length,hz=Array.from(s.freqHz),square=hz.map((_,k)=>forgotten(termsAt(s,k))),phase=unwrap(square);
 // Whole turns between 0 Hz and the first frequency come from the straight line through the phase.
 const mx=hz.reduce((q,f)=>q+f,0)/n,my=phase.reduce((q,p)=>q+p,0)/n,slope=hz.reduce((q,f,k)=>q+(f-mx)*(phase[k]-my),0)/hz.reduce((q,f)=>q+(f-mx)**2,0),start=my-slope*mx,turns=2*Math.PI*Math.round(start/(2*Math.PI));
 const half=phase.map(p=>(p-turns)/2),seconds=delayOf(hz,half),bend=Math.max(...half.map((p,k)=>Math.abs(p+2*Math.PI*hz[k]*seconds))),size=square.map(z=>Math.sqrt(magnitude(z))),t=new Float64Array(2*n);
 half.forEach((p,k)=>{t[2*k]=size[k]*Math.cos(p);t[2*k+1]=size[k]*Math.sin(p)});
 const none=Math.sqrt(half.reduce((q,_,k)=>q+(t[2*k]-1)**2+t[2*k+1]**2,0)/n)<.01,odd=none?undefined:bend>.35?'相位不像一段延遲':seconds<0?'延遲是負的':size.some(v=>v>1.05||v<.5)?'大小不像一段轉接頭':undefined;
 let assumed:number|undefined;if(s.thru){const z=hz.map((_,k)=>{const at=(i:number)=>({re:s.thru!.at(2*(4*k+i))!,im:s.thru!.at(2*(4*k+i)+1)!});return correctTwelveTerm([[at(0),at(1)],[at(2),at(3)]],termsAt(s,k)).value[1][0]});assumed=delayOf(hz,unwrap(z))}
 return {t,seconds,lossDb:-20*Math.log10(size[n-1]),bend,none,...(odd?{odd}:{}),...(assumed===undefined?{}:{assumed})};
}
/** The terms as they would be if the adapter had not been forgotten. */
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
const beyond=(v:readonly number[])=>Math.sqrt(v.reduce((q,x)=>q+Math.max(0,x-1)**2,0)/v.length);
/** `taken`: the adapter was taken off. `right`: the file is right as it is. `free`: the adapter makes no difference to it.
 * `other`: not measured with these settings. */
export type Fate='taken'|'right'|'free'|'other';
export interface Judged{readonly fate:Fate;/** The file does not show it by itself and goes with the others. */readonly follows?:boolean|undefined;/** The file to go on with. */readonly network:NetworkView;
 /** How far the file goes beyond a passive part, as it is and without the adapter. */readonly before?:number|undefined;readonly after?:number|undefined;readonly gains?:{readonly hz:readonly number[];readonly before:readonly number[];readonly after:readonly number[]}|undefined}
/** Boards that let less than this through are read by their reflections, which an adapter in the thru leaves as they were. */
const NOTHING=.05;
interface Weighed{readonly taken:Network;readonly before:number;readonly after:number;readonly gains:NonNullable<Judged['gains']>;readonly through:number}
/** Undo the calibration of the file, and calibrate again with the right terms. */
function weigh(n:NetworkView,s:InstrumentState,a:Adapter,at:readonly number[]):Weighed{
 const count=n.freqHz.length,data=new Float64Array(8*count),mask=new Uint8Array(4*count),hz:number[]=[],before:number[]=[],after:number[]=[];let through=0;
 for(let k=0;k<count;k++){
  const from=index(n,k,0,0);if([0,1,2,3].some(i=>!n.mask.at(from/2+i)))continue;const m=[0,1].map(i=>[0,1].map(j=>{const q=index(n,k,i,j);return {re:n.data.at(q)!,im:n.data.at(q+1)!}})),e=termsAt(s,at[k]);
  try{const v=correctTwelveTerm(embedTwelveTerm(m,e),withoutAdapter(e,{re:a.t[2*at[k]],im:a.t[2*at[k]+1]})).value;
   v.forEach((r,i)=>r.forEach((z,j)=>{const q=8*k+4*i+2*j;data[q]=z.re;data[q+1]=z.im;mask[q/2]=1}));through=Math.max(through,magnitude(m[0][1]),magnitude(m[1][0]));hz.push(n.freqHz.at(k)!);before.push(largestGain(m));after.push(largestGain(v));
  }catch{/* This point stays without a value. */}
 }
 if(!hz.length)throw Error('沒有一個頻率點算得出來');
 return {taken:{ports:2,waveDef:n.waveDef,freqHz:Float64Array.from(n.freqHz),data,mask,z0:n.z0.map(z=>({...z})),sourceId:n.sourceId+'~adapter',...(n.quality?{quality:Uint8Array.from(n.quality)}:{}),...(n.gaps?{gaps:n.gaps.map(([p,q])=>[p,q] as [number,number])}:{})},before:beyond(before),after:beyond(after),gains:{hz,before,after},through};
}
/** Files taken with the wrong calibration look as if they gave out more power than they got, and so do files from which
 * the adapter is taken a second time. That tells for each file whether it still has to be corrected. */
export class AdapterCheck{
 readonly adapter:Adapter;/** Frequencies of the calibration. */readonly hz:InstrumentState['freqHz'];private readonly known=new WeakMap<NetworkView,Weighed|'free'|'other'>();
 constructor(private readonly state:InstrumentState){this.adapter=findAdapter(state);this.hz=state.freqHz}
 private look(n:NetworkView):Weighed|'free'|'other'{
  const old=this.known.get(n);if(old)return old;const at=n.ports===2&&n.z0.every(z=>z.re===n.z0[0].re&&z.im===0)?places(n,this.state):undefined;
  let v:Weighed|'free'|'other';if(n.ports===1)v='free';else if(!at)v='other';else try{v=weigh(n,this.state,this.adapter,at);if(v.through<NOTHING)v='free'}catch{v='other'}this.known.set(n,v);return v;
 }
 judge(nets:readonly NetworkView[]):Judged[]{
  if(this.adapter.none||this.adapter.odd)return nets.map(network=>({fate:'free',network}));
  const all=nets.map(n=>({n,v:this.look(n)})),clear=all.map(({v})=>typeof v==='string'?undefined:Math.abs(v.before-v.after)<.002?undefined:v.before>2*v.after?'taken' as const:v.after>2*v.before?'right' as const:undefined),usual=clear.includes('taken')||!clear.includes('right')?'taken':'right';
  return all.map(({n,v},i)=>{if(typeof v==='string')return {fate:v,network:n};const fate=clear[i]??usual;return {fate,network:fate==='taken'?v.taken:n,before:v.before,after:v.after,gains:v.gains,...(clear[i]?{}:{follows:true})}});
 }
}
