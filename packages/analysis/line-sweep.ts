import type {NetworkView} from '../model/network';
import {type Complex,div,mul,scale} from '../rf-core/complex';
import {sampleScattering} from '../rf-core/network-matrix';
import {CLEAR,expectation} from '../rf-core/propagation';
import {characterizeLinePoint} from './line-characterization';
import {checkSweep} from './network-sweep';
const C0=299792458,TAU=2*Math.PI;
export interface LineInput{
 readonly longer:NetworkView;readonly lengthM:number;readonly shorter?:{readonly network:NetworkView;readonly lengthM:number};
 /** Whether the files are corrected up to the line itself. With connectors or pads still in them two lines give the
  * propagation all the same, but no impedance (M. B. Steer, S. B. Goldberg and others, 10.1109/22.120117). */
 readonly calibratedEnds:boolean;
 /** About what the effective permittivity is; nothing takes it from the slope of the phase. */
 readonly permittivity?:number;
}
export type LineRow={readonly index:number;readonly frequencyHz:number}&({readonly status:'ok';readonly gammaPerM:Complex;readonly effectivePermittivity:number;
 /** The line is less than 20° long, so its phase is small beside the errors of the measurement; or what one line is longer
  * than the other is that close to half a wave, where the two eigenvalues meet. */readonly weak?:'short'|'half-wave';
 readonly modelResidual:number;/** From this frequency alone. */readonly seenOhms?:Complex;readonly line?:LineConstants}|{readonly status:'invalid';readonly diagnostic:string});
export interface LineConstants{readonly ohms:Complex;readonly resistance:number;readonly inductance:number;readonly conductance:number;readonly capacitance:number}
/** Y/(jω) = C₁·(jω/ω₀)^−κ, ω₀ at 1 GHz: what a dielectric does whose loss angle κπ/2 is the same at all frequencies. */
export interface ShuntLaw{/** At 1 GHz, farad per metre. */readonly capacitance:number;readonly lossTangent:number;
 /** As the readings had it: below zero, which no dielectric can be, when something else is in the files. */readonly rawLossTangent:number;
 /** Root mean square difference between the readings and the law, as a part of it. */readonly misfit:number}
export interface LineResult{readonly rows:readonly LineRow[];readonly law?:ShuntLaw}
/** Effective permittivity from the slope of the phase between two lines, or along one. */
export function slopePermittivity(a:NetworkView,b:NetworkView|undefined,length:number):number|undefined{
 let phase=0,last:number|undefined,sw=0,sp=0;const rows:[number,number][]=[];
 const read=(n:NetworkView,k:number)=>{const i=k*n.ports*n.ports+n.ports;return n.mask.at(i)?Math.atan2(n.data.at(2*i+1)!,n.data.at(2*i)!):NaN};
 for(let k=0;k<a.freqHz.length;k++){const p=read(a,k)-(b?read(b,k):0);if(!Number.isFinite(p))continue;if(last!==undefined){const d=p-last;phase+=d-TAU*Math.round(d/TAU)}last=p;rows.push([TAU*a.freqHz.at(k)!,phase])}
 if(rows.length<2)return undefined;const mw=rows.reduce((t,r)=>t+r[0],0)/rows.length,mp=rows.reduce((t,r)=>t+r[1],0)/rows.length;for(const [w,p] of rows){sw+=(w-mw)**2;sp+=(w-mw)*(p-mp)}
 const delay=-sp/sw,e=(delay*C0/length)**2;return delay>0&&Number.isFinite(e)?e:undefined;
}
/** Propagation, impedance and the four line constants at every frequency.
 *
 * The impedance of a single frequency, √(B/C), is worthless near a half wave. So the shunt admittance γ/Z of all frequencies is
 * laid on one law, and Z = γ/Y at every frequency. With a constant capacitance this is R. B. Marks, D. F. Williams, IEEE MGWL
 * 1(6), 1991, 10.1109/75.91092; with a causal admittance S. Amakawa and others, 93rd ARFTG, 2019, 10.1109/ARFTG.2019.8637225. The
 * law here is the causal one of a constant loss angle (E. Kjartansson, J. Geophys. Res. 84(B9), 1979, 10.1029/JB084iB09p04737;
 * to the first order in the loss the same as A. R. Djordjević and others, IEEE Trans. EMC 43(4), 2001, 10.1109/15.974647). */
export function characterizeLine(input:LineInput):LineResult{
 const {longer,shorter,lengthM}=input,length=lengthM-(shorter?.lengthM??0);checkSweep(longer,'abcd');
 if(shorter){checkSweep(shorter.network,'abcd');if(shorter.network.freqHz.length!==longer.freqHz.length||shorter.network.z0[0].re!==longer.z0[0].re||Array.from(longer.freqHz).some((f,i)=>f!==shorter.network.freqHz.at(i)))throw Error('Line frequency grid mismatch')}
 if(!(length>0)||!Number.isFinite(length)||shorter&&!(shorter.lengthM>0))throw Error('Invalid line length');
 const about=input.permittivity??slopePermittivity(longer,shorter?.network,length);if(!(about!>0)||!Number.isFinite(about))throw Error('相位沒有隨頻率落後，不像傳輸線');
 const follow=expectation(C0/Math.sqrt(about!)),seen:{row:number;w:number;y:Complex;weight:number}[]=[],rows:LineRow[]=[];
 for(let index=0;index<longer.freqHz.length;index++){
  const frequencyHz=longer.freqHz.at(index)!,w=TAU*frequencyHz;
  try{
   if(!(w>0))throw Error('頻率 0 沒有波長');
   const s=sampleScattering(longer,index),p=characterizeLinePoint({scattering:s.value,referenceOhms:s.z0,lengthM,expected:follow.at(frequencyHz),...(shorter?{shorter:{scattering:sampleScattering(shorter.network,index).value,lengthM:shorter.lengthM}}:{})}),turn=p.gammaPerM.im*length;
   follow.learn(frequencyHz,p.gammaPerM,[0,length]);
   if(input.calibratedEnds&&p.characteristicOhms)seen.push({row:index,w,y:scale(div(p.gammaPerM,p.characteristicOhms),1/w),weight:Math.sinh(p.gammaPerM.re*length)**2+Math.sin(turn)**2});
   rows.push({index,frequencyHz,status:'ok',gammaPerM:p.gammaPerM,effectivePermittivity:(C0*p.gammaPerM.im/w)**2,...(Math.abs(turn)<Math.asin(CLEAR)?{weak:'short' as const}:shorter&&Math.abs(Math.sin(turn))<CLEAR?{weak:'half-wave' as const}:{}),modelResidual:p.modelResidual,...(input.calibratedEnds&&p.characteristicOhms?{seenOhms:p.characteristicOhms}:{})});
  }catch(e){rows.push({index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)})}
 }
 const law=seen.length?shuntLaw(seen):undefined;if(!law)return {rows};
 return {law:law.law,rows:rows.map(r=>{
  if(r.status!=='ok')return r;const w=TAU*r.frequencyHz,y=law.at(w),shunt={re:-y.im*w,im:y.re*w},series=mul(r.gammaPerM,div(r.gammaPerM,shunt));
  return {...r,line:{ohms:div(r.gammaPerM,shunt),resistance:series.re,inductance:series.im/w,conductance:shunt.re,capacitance:y.re}};
 })};
}
/** ln(Y/jω) = ln C₁ − κ·ln(jω/ω₀) is linear in ln C₁ and κ. A small error of B and C moves ln √(C/B) in proportion to 1/|sinh γℓ|,
 * so every reading counts by |sinh γℓ|²; what then still stands out counts less (P. J. Huber, Ann. Math. Statist. 35, 1964,
 * 10.1214/aoms/1177703732, with the constant 1.345 that keeps 95 % of the efficiency and the scale from the median). 50 rounds, and
 * 1e-12 for what is rounding, are our own, and matter by 4e-7 of the impedance at most (docs/DERIVATIONS.md). A dielectric
 * gives no energy back: κ is not below zero. */
function shuntLaw(seen:readonly {readonly w:number;readonly y:Complex;readonly weight:number}[]){
 // y is Y/ω = G/ω + jC, so Y/(jω) = C − jG/ω has the size of y and the angle atan2(−y.re, y.im).
 const turn=-Math.PI/2,points=seen.map(({w,y,weight})=>({x:-Math.log(w/(TAU*1e9)),re:Math.log(Math.hypot(y.re,y.im)),im:Math.atan2(-y.re,y.im),weight,size:Math.sqrt(weight),a:1,b:1}));
 let level=0,slope=0,raw=0;
 for(let pass=0;pass<50;pass++){
  let n=0,sx=0,sxx=0,sy=0,sxy=0;for(const p of points){const a=p.weight*p.a,b=p.weight*p.b;n+=a;sx+=a*p.x;sxx+=a*p.x*p.x+b*turn*turn;sy+=a*p.re;sxy+=a*p.x*p.re+b*turn*p.im}
  const before=[level,slope];raw=(n*sxy-sx*sy)/(n*sxx-sx*sx);slope=Math.max(0,raw);level=(sy-slope*sx)/n;if(!Number.isFinite(level+raw))return undefined;
  if(pass&&Math.abs(level-before[0])+Math.abs(slope-before[1])<1e-12)break;
  const off=points.flatMap(p=>[Math.abs(p.re-level-slope*p.x)*p.size,Math.abs(p.im-slope*turn)*p.size]),scale=median(off)/.6745;if(!(scale>1e-12))break;
  points.forEach((p,i)=>{p.a=Math.min(1,1.345*scale/off[2*i]);p.b=Math.min(1,1.345*scale/off[2*i+1])});
 }
 let off=0,n=0;for(const p of points){off+=p.weight*((p.re-level-slope*p.x)**2+(p.im-slope*turn)**2);n+=p.weight}
 const at=(w:number):Complex=>{const size=Math.exp(level-slope*Math.log(w/(TAU*1e9)));return {re:size*Math.cos(slope*turn),im:size*Math.sin(slope*turn)}};
 return {at,law:{capacitance:Math.exp(level)*Math.cos(slope*turn),lossTangent:Math.tan(slope*Math.PI/2),rawLossTangent:Math.tan(raw*Math.PI/2),misfit:Math.sqrt(off/n)}};
}
const median=(v:readonly number[])=>{const a=[...v].sort((x,y)=>x-y),h=a.length>>1;return a.length%2?a[h]:(a[h-1]+a[h])/2};
