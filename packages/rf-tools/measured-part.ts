import {gapBetween,index,usable,type NetworkView} from '../model/network';
import {type Complex,add,div,mul,scale} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {scatteringToAbcd} from '../rf-core/two-port';
import {partImpedance,type Element,type LMatch} from '../rf-core/l-match';
import {componentImpedance,type Mount} from './component-model';
/** A component as it was measured: alone against ground, between the two ports, or from a through line to ground. */
export interface MeasuredPart{readonly net:NetworkView;readonly mount:Mount}
export type Place='series'|'shunt';
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
/** How a two-port file was measured. Of a part in series S11 + S21 is 1, of one to ground S21 − S11 is 1. */
export function mountOf(net:NetworkView):Mount{
 if(net.ports===1)return 'one';if(net.ports!==2)throw Error('需要一埠或二埠檔');
 const miss=[0,0];let n=0;
 for(let k=0;k<net.freqHz.length;k++){
  if(!usable(net,k,0,0)||!usable(net,k,1,0)||!usable(net,k,1,1))continue;n++;const v=(i:number,j:number)=>{const a=index(net,k,i,j);return {re:net.data.at(a)!,im:net.data.at(a+1)!}},t=v(1,0),r=scale(add(v(0,0),v(1,1)),.5);
  miss[0]+=Math.hypot(r.re+t.re-1,r.im+t.im);miss[1]+=Math.hypot(t.re-r.re-1,t.im-r.im);
 }
 if(!n)throw Error('這個檔案沒有可用的頻率點');return miss[0]<=miss[1]?'series':'shunt';
}
/** The two points of the file around a frequency and how far it lies from the first; nothing outside the file or in a stretch without a result. */
function around(net:NetworkView,hz:number):{a:number;b:number;w:number}|undefined{
 let a=0,b=net.freqHz.length-1;const f=(k:number)=>net.freqHz.at(k)!;if(!(hz>=f(0)&&hz<=f(b)))return undefined;
 while(b-a>1){const m=(a+b)>>1;if(f(m)<=hz)a=m;else b=m}
 if(f(b)===hz)a=b;if(f(a)===hz)return {a,b:a,w:0};return gapBetween(net,f(a),f(b))?undefined:{a,b,w:(hz-f(a))/(f(b)-f(a))};
}
/** Gain S21 in dB at a frequency inside the file. */
export function gainAt(net:NetworkView,hz:number):number|undefined{
 const at=net.ports===2?around(net,hz):undefined;if(!at||!usable(net,at.a,1,0)||!usable(net,at.b,1,0))return undefined;
 const db=(k:number)=>{const p=index(net,k,1,0);return 20*Math.log10(Math.hypot(net.data.at(p)!,net.data.at(p+1)!))},v=at.w?db(at.a)*(1-at.w)+db(at.b)*at.w:db(at.a);return Number.isFinite(v)?v:undefined;
}
/** S-parameters at any frequency inside the file, on straight lines between its points; nothing outside or beside a gap. */
function reading(net:NetworkView,hz:number):NetworkView|undefined{
 const at=around(net,hz);if(!at)return undefined;const {a,b,w}=at,size=net.ports**2,data=new Float64Array(2*size);
 for(let i=0;i<net.ports;i++)for(let j=0;j<net.ports;j++){
  if(!usable(net,a,i,j)||w>0&&!usable(net,b,i,j))return undefined;const p=index(net,a,i,j),q=index(net,b,i,j),to=2*(i*net.ports+j);for(const c of [0,1])data[to+c]=w?net.data.at(p+c)!*(1-w)+net.data.at(q+c)!*w:net.data.at(p+c)!;
 }
 return {...net,freqHz:Float64Array.of(hz),data,mask:new Uint8Array(size).fill(1),quality:undefined,gaps:undefined};
}
/** Chain matrix, in ohms, of the part in its place. The whole two-port is used where it was measured in that place;
 * a part measured in series has its far end grounded for a shunt place, pads included. */
export function partChain(part:MeasuredPart,place:Place,hz:number):ComplexMatrix|undefined{
 const at=reading(part.net,hz);if(!at)return undefined;
 const lone=(z:Complex):ComplexMatrix=>place==='series'?[[one,z],[zero,one]]:[[one,zero],[div(one,z),one]];
 try{
  if(part.mount==='one'||part.mount==='shunt'&&place==='series'){const z=componentImpedance(at,0,part.mount);return z&&lone(z)}
  const s=[0,1].map(i=>[0,1].map(j=>{const a=index(at,0,i,j);return {re:at.data.at(a)!,im:at.data.at(a+1)!}})),t=scatteringToAbcd(s,at.z0[0].re);
  return part.mount===place?t:lone(div(t[0][1],t[1][1]));
 }catch{return undefined}
}
/** An ideal element, or one whose Q was given at the design frequency, as a chain matrix. */
export function elementChain(e:Element,place:Place,hz:number,design:number,q:number):ComplexMatrix{
 if(e.kind==='none')return [[one,zero],[zero,one]];const z=partImpedance(e,hz,design,q);
 return place==='series'?[[one,z],[zero,one]]:[[one,zero],[div(one,z),one]];
}
export interface PartMatch{readonly reflection:number;/** Share of the available power that reaches the load. */readonly toLoad:number}
/** A match whose elements may be measured parts, in the order first series, first shunt, second series, second shunt. */
export function matchWithParts(q:{readonly first:LMatch;readonly second:LMatch},parts:readonly (MeasuredPart|undefined)[],load:Complex,hz:number,z0:number,inductorQ=Infinity,capacitorQ=Infinity):PartMatch|undefined{
 if(!(load.re>0)||!(z0>0))return undefined;let v:Complex=load,i:Complex=one;// Voltage and current at the load, for 1 A through it.
 for(const [k,s] of [[1,q.second],[0,q.first]] as const){
  const places=s.order==='series-shunt'?['shunt','series'] as const:['series','shunt'] as const;
  for(const place of places){
   const e=place==='series'?s.series:s.shunt,part=e.kind==='none'?undefined:parts[2*k+(place==='series'?0:1)],t=part?partChain(part,place,hz):elementChain(e,place,hz,s.frequencyHz,e.kind==='L'?inductorQ:capacitorQ);if(!t)return undefined;
   [v,i]=[add(mul(t[0][0],v),mul(t[0][1],i)),add(mul(t[1][0],v),mul(t[1][1],i))];
  }
 }
 const out=add(v,scale(i,z0)),back=add(v,scale(i,-z0)),size=Math.hypot(out.re,out.im);if(!(size>0)||!Number.isFinite(size))return undefined;
 return {reflection:Math.hypot(back.re,back.im)/size,toLoad:4*z0*load.re/size**2};
}
/** What the part amounts to in its place at one frequency: an inductance or a capacitance, and its Q. */
export function partValue(part:MeasuredPart,place:Place,hz:number):{kind:'L'|'C';value:number;q:number}|undefined{
 const t=partChain(part,place,hz);if(!t||!(hz>0))return undefined;const z=place==='series'?t[0][1]:t[1][0].re||t[1][0].im?div(one,t[1][0]):undefined;if(!z||!z.im)return undefined;
 const w=2*Math.PI*hz;return {kind:z.im>0?'L':'C',value:z.im>0?z.im/w:-1/(w*z.im),q:z.re>0?Math.abs(z.im)/z.re:Infinity};
}
