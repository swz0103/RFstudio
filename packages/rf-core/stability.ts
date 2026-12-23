import {type Complex,assertComplex,magnitude,mul,sub,conjugate} from './complex';
import type {ComplexMatrix} from './matrix';

export interface StabilityResult {
 readonly delta:Complex;readonly absDelta:number;readonly k:number|null;
 readonly mu:number|null;readonly muPrime:number|null;
 readonly verdict:'criteria-met'|'criteria-not-met'|'indeterminate';
}
const ratio=(a:number,b:number):number|null=>{
 if(!Number.isFinite(a)||!Number.isFinite(b))throw Error('穩定度中間值超出可表示範圍');
 if(b===0)return null;
 const v=a/b;return Number.isFinite(v)?v:null;
};
/** Two-port small-signal, common-real-reference power-wave criteria only.
 * Strict K>1, |Delta|<1 and independent mu/muPrime agreement. No stability
 * claim at singular/near-boundary points or outside the sampled frequency. */
export function twoPortStability(s:ComplexMatrix):StabilityResult{
 if(s.length!==2||s.some(row=>row.length!==2))throw Error('穩定度僅支援二埠矩陣');
 const [[s11,s12],[s21,s22]]=s;
 for(const v of [s11,s12,s21,s22])assertComplex(v);
 const cross=mul(s12,s21),delta=sub(mul(s11,s22),cross),absDelta=magnitude(delta);
 const c=magnitude(cross),a=magnitude(s11),b=magnitude(s22);
 if(c===0&&magnitude(s12)!==0&&magnitude(s21)!==0)throw Error('傳輸乘積下溢，穩定度無法可靠判定');
 const k=ratio(1-a*a-b*b+absDelta*absDelta,2*c);
 const mu=ratio(1-a*a,magnitude(sub(s22,mul(delta,conjugate(s11))))+c);
 const muPrime=ratio(1-b*b,magnitude(sub(s11,mul(delta,conjugate(s22))))+c);
 const tol=1e-12;
 let verdict:StabilityResult['verdict']='indeterminate';
 if(k!==null&&mu!==null&&muPrime!==null&&Number.isFinite(absDelta)){
  const margins=[k-1,1-absDelta,mu-1,muPrime-1];
  if(margins.every(v=>v>tol))verdict='criteria-met';
  else if(margins.every(v=>Math.abs(v)>tol)&&(k<1||absDelta>1)&&(mu<1||muPrime<1))verdict='criteria-not-met';
 }
 return {delta,absDelta,k,mu,muPrime,verdict};
}
