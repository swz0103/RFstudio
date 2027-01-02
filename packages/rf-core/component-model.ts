import {index,usable,type NetworkView} from '../model/network';
import {largestPower,passivityLoss,passivityPercent} from './passivity';
import type {Complex as C} from './complex';
export type Mount='one'|'series'|'shunt';
export interface ComponentModel{
 readonly kind:'inductor'|'capacitor';/** H or F. */readonly value:number;/** Parallel C of an inductor, series L of a capacitor. */readonly parasitic:number;
 /** Resistance at 0 Hz, and of an inductor what comes on top for every root of a hertz. */readonly ohms:number;readonly skin:number;
 readonly resonanceHz:number|undefined;readonly measured:boolean;/** Median relative error over the fitted points. */readonly error:number;readonly fitTo:number;
 readonly rows:readonly {readonly f:number;readonly z:C;readonly model:C;readonly q:number}[];
}
const div=(a:C,b:C):C=>{const d=b.re**2+b.im**2;return {re:(a.re*b.re+a.im*b.im)/d,im:(a.im*b.re-a.re*b.im)/d}},median=(v:number[])=>{const s=[...v].sort((a,b)=>a-b);return s[s.length>>1]};
/** S-parameters at one point with a line of some delay, both ports together, taken off. */
const at=(n:NetworkView,k:number,lead:number):C[][]|undefined=>{const a=2*Math.PI*n.freqHz.at(k)!*lead,c=Math.cos(a),d=Math.sin(a),all=[0,1].flatMap(i=>[0,1].map(j=>{if(!usable(n,k,i,j))return undefined;const p=index(n,k,i,j),x=n.data.at(p)!,y=n.data.at(p+1)!;return {re:x*c-y*d,im:x*d+y*c}}));return all.every(v=>v)?[[all[0]!,all[1]!],[all[2]!,all[3]!]]:undefined};
/** Impedance in ohms at one point of the file. A part in line is the branch between the ports, −1/Y21, and one to ground is
 * the transfer impedance Z21: what the board has to ground beside the one, and in line beside the other, stays out of it.
 * `lead` is the delay of the line that is still in the file; it is taken off a part to ground only, because in line it
 * belongs to the length of the part. Without all four S-parameters S21 has to do. */
export function componentImpedance(n:NetworkView,k:number,mount:Mount,lead=0):C|undefined{
 const r=n.z0[0].re;
 if(mount==='one'){if(!usable(n,k,0,0))return undefined;const a=index(n,k,0,0),g={re:n.data.at(a)!,im:n.data.at(a+1)!},z=div({re:1+g.re,im:g.im},{re:1-g.re,im:-g.im});return {re:z.re*r,im:z.im*r}}
 const s=at(n,k,mount==='shunt'?lead:0);
 if(s){const [[a,b],[t,d]]=s,sign=mount==='series'?1:-1,p={re:1+sign*a.re,im:sign*a.im},q={re:1+sign*d.re,im:sign*d.im},size={re:p.re*q.re-p.im*q.im-b.re*t.re+b.im*t.im,im:p.re*q.im+p.im*q.re-b.re*t.im-b.im*t.re},z=mount==='series'?div(size,t):div(t,size);return {re:z.re*r*(mount==='series'?.5:2),im:z.im*r*(mount==='series'?.5:2)}}
 if(!usable(n,k,1,0))return undefined;const p=index(n,k,1,0),t={re:n.data.at(p)!,im:n.data.at(p+1)!};// Exact for a lone series or shunt element between equal ports.
 const z=mount==='series'?div({re:2*(1-t.re),im:-2*t.im},t):div(t,{re:2*(1-t.re),im:-2*t.im});return {re:z.re*r,im:z.im*r};
}
export interface Mounting{readonly mount:Mount;/** Delay in seconds of the line that is still in the file, both ports together. */readonly lead:number}
/** Longest line that is looked for, and points that are looked at. */
const LONGEST=1e-9,ENOUGH=300;
/** How a lone part sits between the ports, from what is true of every such part: in line S11 + S21 = 1, to ground
 * S21 − S11 = 1. A line before and behind the part turns both by its delay, so each is compared with exp(−jωτ) at the τ
 * that suits it best, and the smaller remainder wins. It cannot be left to S21 alone, which reads as a capacitor one way
 * and as an inductor the other. A part is the same from either side, so both directions are averaged. When nothing comes through, only the reflection says something. `as`: only this one. */
export function mounting(n:NetworkView,as?:Mount):Mounting{
 if(n.ports===1||as==='one')return {mount:'one',lead:0};if(n.ports!==2)throw Error('需要一埠或二埠檔');
 const step=Math.max(1,n.freqHz.length/ENOUGH),w:number[]=[],line:C[]=[],ground:C[]=[];let most=0;
 for(let i=0;i<n.freqHz.length;i+=step){
  const k=Math.floor(i),f=n.freqHz.at(k)!;if(!(f>0)||!usable(n,k,0,0)||!usable(n,k,1,0))continue;
  const v=(i:number,j:number):C=>{const a=index(n,k,i,j);return {re:n.data.at(a)!,im:n.data.at(a+1)!}},mean=(p:C,i:number,j:number)=>{const q=usable(n,k,i,j)?v(i,j):p;return {re:(p.re+q.re)/2,im:(p.im+q.im)/2}},r=mean(v(0,0),1,1),t=mean(v(1,0),0,1);
  w.push(2*Math.PI*f);line.push({re:r.re+t.re,im:r.im+t.im});ground.push({re:t.re-r.re,im:t.im-r.im});most=Math.max(most,Math.hypot(t.re,t.im));
 }
 if(!w.length)throw Error('這個檔案沒有可用的頻率點');if(!as&&most<.01)return {mount:'one',lead:0};
 const best=(x:C[])=>{
  // What pads add to either relation grows with frequency: every point counts by what it can be expected to miss.
  const miss=(t:number)=>x.reduce((sum,v,i)=>sum+Math.hypot(v.re-Math.cos(w[i]*t),v.im+Math.sin(w[i]*t))/w[i],0);
  // Steps of a twentieth of a turn at the last frequency find the valley, a golden section its floor.
  const wide=Math.PI/10/w[w.length-1],steps=Math.ceil(LONGEST/wide);let lead=0,least=miss(0);for(let i=1;i<=steps;i++){const m=miss(i*wide);if(m<least){least=m;lead=i*wide}}
  let a=Math.max(0,lead-wide),b=lead+wide;const g=(3-Math.sqrt(5))/2;for(let i=0;i<30;i++){const c=a+g*(b-a),d=b-g*(b-a);if(miss(c)<miss(d))b=d;else a=c}
  const t=(a+b)/2,m=miss(t);return m<least?{lead:t,least:m}:{lead,least};
 },l=as==='shunt'?undefined:best(line),g=as==='series'?undefined:best(ground);
 return !g||l&&l.least<=g.least?{mount:'series',lead:l!.lead}:{mount:'shunt',lead:g.lead};
}
/** Passivity of the file of a part in percent, IEEE 370. A part cannot give out more than it takes in: then the file was not
 * calibrated well, and its losses and its Q mean nothing. */
export function partPassivity(n:NetworkView):number|undefined{
 const loss:number[]=[];for(let k=0;k<n.freqHz.length;k++){if(n.ports===2){const s=at(n,k,0);if(s)loss.push(passivityLoss(largestPower(s)))}else if(usable(n,k,0,0)){const a=index(n,k,0,0);loss.push(passivityLoss(n.data.at(a)!**2+n.data.at(a+1)!**2))}}
 return loss.length?passivityPercent(loss):undefined;
}
/** Capacitance or inductance that the reactance alone stands for at one frequency; it runs away towards the resonance, and beyond it there is none. */
export const valueAt=(kind:ComponentModel['kind'],f:number,x:number)=>{const v=kind==='inductor'?x/(2*Math.PI*f):-1/(2*Math.PI*f*x);return v>0?v:NaN};
/** One point as the fits use it: how much of an error of the S-parameters it takes to move the impedance by an ohm. */
interface Reading{readonly f:number;readonly w:number;readonly z:C;readonly keen:number}
/** The impedance at every frequency above 0 Hz. An error of S moves Z by |2Z₀ + Z|²/2Z₀ times as much for a part in line,
 * |Z₀ + 2Z|²/2Z₀ for one to ground and |Z₀ + Z|²/2Z₀ for a reflection, the derivative of each formula (JCGM 100:2008,
 * 5.1.2); least squares counts every point by the inverse. */
function readings(n:NetworkView,mount:Mount,lead:number):Reading[]{
 const r=n.z0[0].re,own=mount==='series'?2*r:mount==='shunt'?r/2:r,rise=mount==='one'?2*r:own,out:Reading[]=[];
 for(let k=0;k<n.freqHz.length;k++){const f=n.freqHz.at(k)!,z=f>0?componentImpedance(n,k,mount,lead):undefined;if(z&&Number.isFinite(z.re)&&Number.isFinite(z.im))out.push({f,w:2*Math.PI*f,z,keen:rise/((own+z.re)**2+z.im**2)})}
 return out;
}
/** Where the reactance first changes its sign for good: two points in a row have to agree. */
function firstResonance(all:readonly Reading[],kind:ComponentModel['kind']):number|undefined{
 const low=kind==='inductor'?1:-1,turn=all.findIndex((r,i)=>i>0&&Math.sign(r.z.im)!==low&&Math.sign(all[Math.min(i+1,all.length-1)].z.im)!==low);if(turn<=0)return undefined;
 const a=all[turn-1],b=all[turn],y=(r:Reading)=>kind==='inductor'?1/r.z.im:r.z.im;return a.f+(b.f-a.f)*y(a)/(y(a)-y(b));
}
/** R-L with parallel C, or R-L-C in series, which describe a part up to its first resonance (K. Naishadham, IEEE Trans.
 * Electromagn. Compat. 43(4), 2001, 10.1109/15.974635). Lossless reactances are straight lines in ω², so two least-squares
 * lines give L and C; no iteration, no starting guess. The loss of a coil grows with the root of the frequency, the skin
 * effect (H. A. Wheeler, Proc. IRE 30(9), 1942, 10.1109/JRPROC.1942.232015). `signed`: a parasitic below zero stays, which
 * tells that too much was taken off a board. */
export function componentModel(n:NetworkView,mount:Mount,lead=0,signed=false):ComponentModel{
 if(mount!=='one'&&n.ports!==2)throw Error('需要二埠檔');const all=readings(n,mount,lead);if(all.length<4)throw Error('頻率點太少');
 const kind=median(all.slice(0,5).map(r=>r.z.im))>0?'inductor' as const:'capacitor' as const,coil=kind==='inductor',measuredAt=firstResonance(all,kind),use=all.filter(r=>r.f<=(measuredAt??Infinity));if(use.length<3)throw Error('共振點以下的頻率點太少，請確認接法');
 // ω/X of a coil is 1/L − ω²C, ωX of a capacitor −1/C + ω²L. Sizes stay near one.
 const last=use[use.length-1],u=last.w*last.w,rows=use.map(r=>{const y=coil?r.w/r.z.im:r.w*r.z.im,slope=coil?r.z.im**2/r.w:1/r.w;return {x:r.w*r.w/u,y,g:(slope*r.keen)**2}});
 const [q,m]=straight(rows),only=!signed&&(coil?-m:m)<0,first=only?mean(rows):q,value=coil?1/first:-1/first,parasitic=only?0:(coil?-m:m)/u;
 if(!(value>0)||!Number.isFinite(value))throw Error('這個檔案不像電感或電容');
 // A coil without its parallel C: 1/(1/Z − jωC) = R + jωL. An error of that C turns the coil, which leaves R alone to first order.
 const loss=use.map(r=>{if(!coil)return {x:1,y:r.z.re,g:1};const y=div({re:1,im:0},r.z),bare=div({re:1,im:0},{re:y.re,im:y.im-r.w*parasitic});return {x:Math.sqrt(r.f/last.f),y:bare.re,g:(r.keen*(r.z.re**2+r.z.im**2)/(bare.re**2+bare.im**2))**2}});
 let [ohms,skin]=coil?straight(loss):[median(loss.map(r=>r.y)),0];if(skin<0)[ohms,skin]=[mean(loss),0];if(ohms<0){ohms=0;if(coil)skin=Math.max(0,loss.reduce((s,r)=>s+r.g*r.x*r.y,0)/loss.reduce((s,r)=>s+r.g*r.x*r.x,0))}skin/=Math.sqrt(last.f);
 const model=(f:number):C=>{const w=2*Math.PI*f;if(!coil)return {re:ohms,im:w*parasitic-1/(w*value)};const y=div({re:1,im:0},{re:ohms+skin*Math.sqrt(f),im:w*value});return div({re:1,im:0},{re:y.re,im:y.im+w*parasitic})};
 const shown=all.map(r=>({f:r.f,z:r.z,model:model(r.f),q:r.z.re>0?Math.abs(r.z.im)/r.z.re:NaN})),error=median(shown.filter(r=>r.f<=last.f).map(r=>Math.hypot(r.z.re-r.model.re,r.z.im-r.model.im)/Math.hypot(r.z.re,r.z.im)));
 return {kind,value,parasitic,ohms,skin,resonanceHz:measuredAt??(parasitic>0?1/(2*Math.PI*Math.sqrt(value*parasitic)):undefined),measured:measuredAt!==undefined,error,fitTo:last.f,rows:shown};
}
export interface Weighed{readonly x:number;readonly y:number;readonly g:number}
const mean=(v:readonly Weighed[])=>v.reduce((s,r)=>s+r.g*r.y,0)/v.reduce((s,r)=>s+r.g,0);
/** Weighted straight line y = a + b·x, about the mean so that little is lost to rounding. */
export function straight(v:readonly Weighed[]):[number,number]{
 const g=v.reduce((s,r)=>s+r.g,0),x=v.reduce((s,r)=>s+r.g*r.x,0)/g,y=mean(v),b=v.reduce((s,r)=>s+r.g*(r.x-x)*(r.y-y),0)/v.reduce((s,r)=>s+r.g*(r.x-x)**2,0);return [y-b*x,b];
}
