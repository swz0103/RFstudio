import {div,magnitude,mul,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import type {OnePortTerms} from './one-port';
import {correctTwelveTerm,type TwelveTerms} from './twelve-term';
/* SOLR (Ferrero and Pisani, 1992): both ports are known from short, open and load; the thru only has to be
 * reciprocal. That fixes the ratio of the two transmission paths up to its sign. Readings must be free of
 * switch terms, because one error box then serves both directions. */
const root=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}},zero:Complex={re:0,im:0};
/** Error terms with one of the two signs, and the thru they lead to. */
export function reciprocalTerms(one:OnePortTerms,two:OnePortTerms,measured:ComplexMatrix):{terms:TwelveTerms;thru:ComplexMatrix}{
 if(magnitude(measured[0][1])<1e-9||magnitude(measured[1][0])<1e-9)throw Error('直通沒有訊號通過');
 const both=mul(one.reflectionTracking,two.reflectionTracking),forward=root(mul(both,div(measured[1][0],measured[0][1]))),terms:TwelveTerms={
  forward:{...one,loadMatch:two.sourceMatch,transmissionTracking:forward,isolation:zero},
  reverse:{...two,loadMatch:one.sourceMatch,transmissionTracking:div(both,forward),isolation:zero}};
 return {terms,thru:correctTwelveTerm(measured,terms).value};
}
export function negated(t:TwelveTerms):TwelveTerms{const turn=(z:Complex)=>sub(zero,z);return {forward:{...t.forward,transmissionTracking:turn(t.forward.transmissionTracking)},reverse:{...t.reverse,transmissionTracking:turn(t.reverse.transmissionTracking)}}}
/** For every frequency, whether the sign has to be turned. With a delay the phase of the thru is known to better
 * than a quarter turn. Without one the phase is followed over frequency and has to point at zero for 0 Hz, as it
 * does for any cable, line or adapter; when it does not, the caller has to ask. Points without a value are skipped. */
export function signs(hz:ArrayLike<number>,s21:readonly (Complex|undefined)[],delayPs?:number):boolean[]{
 const wrap=(v:number)=>v-2*Math.PI*Math.round(v/(2*Math.PI)),angle=(z:Complex)=>Math.atan2(z.im,z.re);
 if(delayPs!==undefined)return s21.map((z,k)=>!!z&&Math.abs(wrap(angle(z)+2*Math.PI*hz[k]*delayPs*1e-12))>Math.PI/2);
 const at=s21.flatMap((z,k)=>z?[k]:[]);if(at.length<3)throw Error('頻率點太少，請填直通的大約延遲');
 // Twice the phase does not depend on the sign.
 const twice=at.map(k=>2*angle(s21[k]!));let jump=0;for(let i=1;i<at.length;i++){const d=wrap(twice[i]-twice[i-1]);jump=Math.max(jump,Math.abs(d));twice[i]=twice[i-1]+d}
 const n=at.length,mx=at.reduce((t,k)=>t+hz[k],0)/n,my=twice.reduce((t,v)=>t+v,0)/n;let xx=0,xy=0;at.forEach((k,i)=>{xx+=(hz[k]-mx)**2;xy+=(hz[k]-mx)*(twice[i]-my)});
 const start=my-xy/xx*mx,turns=Math.round(start/(2*Math.PI));if(jump>2.2||Math.abs(start-2*Math.PI*turns)>1.2)throw Error('看不出直通的正負，請填大約延遲');
 const out=s21.map(()=>false);at.forEach((k,i)=>{out[k]=Math.abs(wrap(angle(s21[k]!)-(twice[i]-2*Math.PI*turns)/2))>Math.PI/2});return out;
}
