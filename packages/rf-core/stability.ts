import {type Complex,assertComplex,magnitude,mul,sub,conjugate} from './complex';
import type {ComplexMatrix} from './matrix';

export interface StabilityResult {
 /** `k` is +Infinity or -Infinity for a part without reverse transmission, and null when it is 0/0 there. */
 readonly delta:Complex;readonly absDelta:number;readonly k:number|null;
 readonly mu:number|null;readonly muPrime:number|null;
 readonly verdict:'criteria-met'|'criteria-not-met'|'indeterminate';
 /** Largest |Γ| that source and load may both have, in any phase, without |Γ| at the other port passing 1; 1 when every
  * passive termination is safe. Colangeli et al. 2022, DOI 10.1109/LMWC.2022.3166280. */
 readonly radius:number;
 /** Largest ratio of the power that comes out of the two ports together to the power that goes in, for any pair of
  * incident waves: the larger eigenvalue of the conjugate transpose of S times S. A passive part cannot pass 1. */
 readonly power:number;
}
const ratio=(a:number,b:number):number|null=>{
 if(!Number.isFinite(a)||!Number.isFinite(b))throw Error('穩定度中間值超出可表示範圍');
 if(b===0)return a?a*Infinity:null;
 return a/b;
};
const UNIT=2**-53;
/** Both sides of 1 - |S11|² > |S22 - ΔS11*| + |S12S21|, and the rounding error that they can carry.
 * mu > 1 alone is necessary and sufficient (Edwards and Sinsky 1992, DOI 10.1109/22.179894); multiplied out, it also holds
 * without reverse transmission. Rounding: no path to either side has more than 20 operations, so Higham's γ₂₀ times the sum
 * of the absolute terms bounds it (Accuracy and Stability of Numerical Algorithms, 2nd ed., lemma 3.1). */
function sides(a2:number,cross:number,s22:Complex,turned:Complex,b:number){
 const left=1-a2,right=magnitude(sub(s22,turned))+cross;
 return {left,right,error:20*UNIT/(1-20*UNIT)*(1+a2+b+magnitude(turned)+cross)};
}
/** Small-signal stability of a two-port with a common real reference, at one frequency. It presumes that the part does not
 * oscillate by itself between two such resistors: oscillations between parallel devices inside do not show at the ports
 * (Ohtomo 1995, DOI 10.1109/22.382086). "indeterminate" is the border itself, where lossless parts are. */
export function twoPortStability(s:ComplexMatrix):StabilityResult{
 if(s.length!==2||s.some(row=>row.length!==2))throw Error('穩定度僅支援二埠矩陣');
 const [[s11,s12],[s21,s22]]=s;
 for(const v of [s11,s12,s21,s22])assertComplex(v);
 const loop=mul(s12,s21),delta=sub(mul(s11,s22),loop),absDelta=magnitude(delta);
 const c=magnitude(loop),a=magnitude(s11),b=magnitude(s22),f=magnitude(s21),r=magnitude(s12);
 if(c===0&&r!==0&&f!==0)throw Error('傳輸乘積下溢，穩定度無法可靠判定');
 const turned=mul(delta,conjugate(s11)),q=sides(a*a,c,s22,turned,b);
 const k=ratio(1-a*a-b*b+absDelta*absDelta,2*c),mu=ratio(q.left,q.right),muPrime=ratio(1-b*b,magnitude(sub(s11,mul(delta,conjugate(s22))))+c);
 const verdict=Math.abs(q.left-q.right)<=q.error?'indeterminate':q.left>q.right?'criteria-met':'criteria-not-met';
 const total=a*a+b*b+f*f+r*r,apart=Math.sqrt(Math.max(0,total*total-4*absDelta*absDelta));
 return {delta,absDelta,k,mu,muPrime,verdict,radius:verdict==='criteria-not-met'?safeRadius(a*a+c,s22,turned):1,power:(total+apart)/2};
}
/** The condition above for ρS, which is the same part with terminations up to |Γ| = ρ. A smaller ρ only takes terminations
 * away, so the safe ones are a range that starts at 0 and bisection finds its end. */
function safeRadius(own:number,s22:Complex,turned:Complex):number{
 let low=0,high=1;
 for(let i=0;i<52;i++){const t=(low+high)/2,x=t*t;if(1-x*own>t*Math.hypot(s22.re-x*turned.re,s22.im-x*turned.im))low=t;else high=t}
 return low;
}
