import {div,magnitude,mul,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import type {OnePortTerms} from './one-port';
import {correctTwelveTerm,type TwelveTerms} from './twelve-term';
/* SOLR (Ferrero and Pisani, 1992): both ports are known from short, open and load; the thru only has to be
 * reciprocal. That fixes the ratio of the two transmission paths up to its sign, which phase-sign.ts settles. Readings must be free of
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
