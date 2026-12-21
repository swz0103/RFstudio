/**
 * Calibration-standard models (Keysight/HP style polynomial definitions).
 * Units follow the common cal-kit convention: C0 [fF], C1 [1e-27 F/Hz], C2 [1e-36 F/Hz²], C3 [1e-45 F/Hz³];
 * L0 [pH], L1 [1e-24 H/Hz], L2 [1e-33 H/Hz²], L3 [1e-42 H/Hz³]; offset delay [ps] (lossless, Z0-matched offset).
 */
import {C,c,div,sub,add,mul,expj} from './complex';
export interface OpenDef {c0:number;c1:number;c2:number;c3:number;delayPs:number}
export interface ShortDef {l0:number;l1:number;l2:number;l3:number;delayPs:number}
export interface StandardDefs {open:OpenDef;short:ShortDef;/** Thru one-way delay in ps (0 = flush thru). */thruDelayPs:number}
export const IDEAL:StandardDefs={open:{c0:0,c1:0,c2:0,c3:0,delayPs:0},short:{l0:0,l1:0,l2:0,l3:0,delayPs:0},thruDelayPs:0};
const gammaFromZ=(z:C,z0:number):C=>div(sub(z,c(z0)),add(z,c(z0)));
/** Round-trip offset: Γ·e^{-j2ωτ}. */
const offset=(g:C,f:number,ps:number):C=>ps?mul(g,expj(-2*2*Math.PI*f*ps*1e-12)):g;
export function openGamma(d:OpenDef,f:number,z0:number):C{
 const C=(d.c0*1e-15+d.c1*1e-27*f+d.c2*1e-36*f*f+d.c3*1e-45*f*f*f);
 const w=2*Math.PI*f;
 // Z = 1/(jωC); with C=0 (or f=0) the open is ideal: Γ = 1.
 const g=C===0||w===0?c(1):gammaFromZ(c(0,-1/(w*C)),z0);
 return offset(g,f,d.delayPs);
}
export function shortGamma(d:ShortDef,f:number,z0:number):C{
 const L=(d.l0*1e-12+d.l1*1e-24*f+d.l2*1e-33*f*f+d.l3*1e-42*f*f*f);
 const g=gammaFromZ(c(0,2*Math.PI*f*L),z0);
 return offset(g,f,d.delayPs);
}
export const loadGamma=():C=>c(0);
/** Thru standard S-parameters [S11,S21,S12,S22] (lossless matched line). */
export function thruS(d:StandardDefs,f:number):[C,C,C,C]{const t=expj(-2*Math.PI*f*d.thruDelayPs*1e-12);return [c(0),t,t,c(0)]}
export function validateDefs(d:StandardDefs){
 const nums=[...Object.values(d.open),...Object.values(d.short),d.thruDelayPs];
 if(nums.some(v=>typeof v!=='number'||!Number.isFinite(v)))throw Error('標準件係數須為有限數值');
 if(d.open.delayPs<0||d.short.delayPs<0||d.thruDelayPs<0)throw Error('延遲不可為負值');
}
