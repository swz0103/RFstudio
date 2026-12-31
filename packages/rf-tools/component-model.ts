import {index,usable,type NetworkView} from '../model/network';
import type {C} from './circles';
export type Mount='one'|'series'|'shunt';
export interface ComponentModel{
 readonly kind:'inductor'|'capacitor';/** H or F. */readonly value:number;/** Parallel C of an inductor, series L of a capacitor. */readonly parasitic:number;readonly ohms:number;
 readonly resonanceHz:number|undefined;readonly measured:boolean;/** Median relative error over the fitted points. */readonly error:number;readonly fitTo:number;
 readonly rows:readonly {readonly f:number;readonly z:C;readonly model:C;readonly q:number}[];
}
const div=(a:C,b:C):C=>{const d=b.re**2+b.im**2;return {re:(a.re*b.re+a.im*b.im)/d,im:(a.im*b.re-a.re*b.im)/d}},median=(v:number[])=>{const s=[...v].sort((a,b)=>a-b);return s[s.length>>1]};
/** Impedance in ohms at one point of the file. */
export function componentImpedance(n:NetworkView,k:number,mount:Mount):C|undefined{
 const r=n.z0[0].re,s=(i:number,j:number):C=>{const a=index(n,k,i,j);return {re:n.data.at(a)!,im:n.data.at(a+1)!}},ok=(i:number,j:number)=>usable(n,k,i,j);
 if(mount==='one'){if(!ok(0,0))return undefined;const g=s(0,0),z=div({re:1+g.re,im:g.im},{re:1-g.re,im:-g.im});return {re:z.re*r,im:z.im*r}}
 if(!ok(1,0))return undefined;const t=s(1,0);// Exact for a lone series or shunt element between equal ports.
 const z=mount==='series'?div({re:2*(1-t.re),im:-2*t.im},t):div(t,{re:2*(1-t.re),im:-2*t.im});return {re:z.re*r,im:z.im*r};
}
/** How a lone part sits between the ports, from what is true of every such part: in line S11 + S21 = 1, to ground S21 − S11 = 1.
 * It cannot be left to S21 alone, which reads as a capacitor one way and as an inductor the other. When nothing comes through, only the reflection says something. */
export function likelyMount(n:NetworkView):Mount{
 if(n.ports!==2)return 'one';let line=0,ground=0,most=0;
 for(let k=0;k<n.freqHz.length;k++){if(!usable(n,k,0,0)||!usable(n,k,1,0))continue;const a=index(n,k,0,0),b=index(n,k,1,0),r=n.data.at(a)!,x=n.data.at(a+1)!,t=n.data.at(b)!,u=n.data.at(b+1)!;line+=Math.hypot(r+t-1,x+u);ground+=Math.hypot(t-r-1,u-x);most=Math.max(most,Math.hypot(t,u))}
 return most<.01?'one':line<=ground?'series':'shunt';
}
/** Capacitance or inductance that the reactance alone stands for at one frequency; it runs away towards the resonance, and beyond it there is none. */
export const valueAt=(kind:ComponentModel['kind'],f:number,x:number)=>{const v=kind==='inductor'?x/(2*Math.PI*f):-1/(2*Math.PI*f*x);return v>0?v:NaN};
/** R-L with parallel C, or R-L-C in series. Lossless reactances are straight lines in ω², so two
 * least-squares lines give L and C below the first resonance; no iteration, no starting guess. */
export function componentModel(n:NetworkView,mount:Mount):ComponentModel{
 if(mount!=='one'&&n.ports!==2)throw Error('需要二埠檔');
 const all:{f:number;w:number;z:C}[]=[];for(let k=0;k<n.freqHz.length;k++){const f=n.freqHz.at(k)!,z=f>0?componentImpedance(n,k,mount):undefined;if(z&&Number.isFinite(z.re)&&Number.isFinite(z.im))all.push({f,w:2*Math.PI*f,z})}
 if(all.length<4)throw Error('頻率點太少');
 const low=median(all.slice(0,Math.min(5,all.length)).map(r=>r.z.im)),kind=low>0?'inductor' as const:'capacitor' as const,turn=all.findIndex((r,i)=>i>0&&Math.sign(r.z.im)!==Math.sign(low)&&Math.sign(all[Math.min(i+1,all.length-1)].z.im)!==Math.sign(low));
 const measuredAt=turn>0?(()=>{const a=all[turn-1],b=all[turn],y=(r:typeof a)=>kind==='inductor'?1/r.z.im:r.z.im;return a.f+(b.f-a.f)*y(a)/(y(a)-y(b))})():undefined;
 const use=all.filter(r=>r.f<=(measuredAt?measuredAt*.8:Infinity));if(use.length<3)throw Error('共振點以下的頻率點太少');
 // Relative weights: every point counts by its own size.
 let a=0,b=0,c=0,d=0,e=0;for(const r of use){const x=r.w*r.w,y=kind==='inductor'?r.w/r.z.im:r.w*r.z.im,g=1/(y*y);a+=g;b+=g*x;c+=g*x*x;d+=g*y;e+=g*x*y}
 const det=a*c-b*b,q=(c*d-b*e)/det,m=(a*e-b*d)/det,value=kind==='inductor'?1/q:-1/q,parasitic=Math.max(0,kind==='inductor'?-m:m);
 if(!(value>0)||!Number.isFinite(value))throw Error('這個檔案不像電感或電容');
 const ohms=Math.max(0,median(use.map(r=>r.z.re*(kind==='inductor'?(1-r.w*r.w*value*parasitic)**2:1)))),model=(w:number):C=>{if(kind==='capacitor')return {re:ohms,im:w*parasitic-1/(w*value)};const y=div({re:1,im:0},{re:ohms,im:w*value});return div({re:1,im:0},{re:y.re,im:y.im+w*parasitic})};
 const rows=all.map(r=>({f:r.f,z:r.z,model:model(r.w),q:r.z.re>0?Math.abs(r.z.im)/r.z.re:NaN})),fitTo=use[use.length-1].f,error=median(rows.filter(r=>r.f<=fitTo).map(r=>Math.hypot(r.z.re-r.model.re,r.z.im-r.model.im)/Math.hypot(r.z.re,r.z.im)));
 return {kind,value,parasitic,ohms,resonanceHz:measuredAt??(parasitic>0?1/(2*Math.PI*Math.sqrt(value*parasitic)):undefined),measured:measuredAt!==undefined,error,fitTo,rows};
}
