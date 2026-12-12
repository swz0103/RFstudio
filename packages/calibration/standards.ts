import {type Complex,assertComplex,sub,add,div,mul,magnitude} from '../rf-core/complex';
const ONE:Complex={re:1,im:0};
export type ReflectionStandard={kind:'open';capacitanceF:number}|{kind:'short';inductanceH:number}|{kind:'load';impedance:Complex};
export interface MatchedOffset{delaySeconds:number;oneWayLossDb:number}
/** Lumped reflection standards + optional matched, nondispersive offset.
 * Offset delay/loss are ONE WAY: round-trip Γ factor exp(-j2ωτ) 10^(-lossDb/10).
 * Constant parasitics; no polynomial connector-kit, mismatch, or loss model.
 * Load impedance may be complex but is passive (Re Z >= 0). */
export function standardReflection(standard:ReflectionStandard,frequencyHz:number,z0:number,offset:MatchedOffset={delaySeconds:0,oneWayLossDb:0}):Complex{
 if(!Number.isFinite(frequencyHz)||frequencyHz<0||!Number.isFinite(z0)||z0<=0||!Number.isFinite(offset.delaySeconds)||offset.delaySeconds<0||!Number.isFinite(offset.oneWayLossDb)||offset.oneWayLossDb<0)throw Error('標準件參數或單位錯誤');
 let g:Complex;
 if(standard.kind==='open'){
  const c=standard.capacitanceF;if(!Number.isFinite(c)||c<0)throw Error('Open 電容無效');
  const y={re:0,im:2*Math.PI*frequencyHz*c*z0};g=div(sub(ONE,y),add(ONE,y));
 }else if(standard.kind==='short'){
  const l=standard.inductanceH;if(!Number.isFinite(l)||l<0)throw Error('Short 電感無效');
  const z={re:0,im:2*Math.PI*frequencyHz*l/z0};g=div(sub(z,ONE),add(z,ONE));
 }else if(standard.kind==='load'){
  assertComplex(standard.impedance);if(standard.impedance.re<0)throw Error('Load 必須為被動阻抗');
  const z={re:standard.impedance.re/z0,im:standard.impedance.im/z0};g=div(sub(z,ONE),add(z,ONE));
 }else throw Error('標準件類型錯誤');
 const phase=-4*Math.PI*frequencyHz*offset.delaySeconds,amp=10**(-offset.oneWayLossDb/10);
 if(!Number.isFinite(phase)||amp===0)throw Error('Offset 超出可表示範圍');
 const result=mul(g,{re:amp*Math.cos(phase),im:amp*Math.sin(phase)});
 if(magnitude(result)>1+1e-12)throw Error('被動標準件反射不合理');
 return result;
}
