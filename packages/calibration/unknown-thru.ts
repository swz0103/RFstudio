import {div,magnitude,mul,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import type {OnePortTerms} from './one-port';
import {terminatedBy,unterminateSwitchTerms} from './switch-terms';
import {correctTwelveTerm,type TwelveTerms} from './twelve-term';
/* SOLR (Ferrero and Pisani, 1992): both ports are known from short, open and load; the thru only has to be
 * reciprocal. That fixes the ratio of the two transmission paths up to its sign, which phase-sign.ts settles. Readings must be free of
 * switch terms, because one error box then serves both directions. */
/** As in twelve-term.ts: what passes less connects nothing. Only the ratio of both readings is used, so a weak thru loses no digits. */
const SMALL=1e-12;
const root=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}},zero:Complex={re:0,im:0};
/** Error terms with one of the two signs, and the thru they lead to. */
export function reciprocalTerms(one:OnePortTerms,two:OnePortTerms,measured:ComplexMatrix):{terms:TwelveTerms;thru:ComplexMatrix}{
 if(magnitude(measured[0][1])<SMALL||magnitude(measured[1][0])<SMALL)throw Error('直通沒有訊號通過');
 const both=mul(one.reflectionTracking,two.reflectionTracking),forward=root(mul(both,div(measured[1][0],measured[0][1]))),terms:TwelveTerms={
  forward:{...one,loadMatch:two.sourceMatch,transmissionTracking:forward,isolation:zero},
  reverse:{...two,loadMatch:one.sourceMatch,transmissionTracking:div(both,forward),isolation:zero}};
 return {terms,thru:correctTwelveTerm(measured,terms).value};
}
/** The same for readings that still hold their switch terms, which are known: `ends` is what either port reflects while the other one sends. The terms that come
 * out fit such readings too, like those of a known thru, so that pairs of both kinds can stand in one calibration of more than two ports (K. F. Anderson,
 * D. V. Blackham, B. R. Hokkanen and K. H. Wong, US 7,019,536 B1, 2006, eqs. (4) to (11)). */
export function reciprocalTermsBetween(one:OnePortTerms,two:OnePortTerms,measured:ComplexMatrix,ends:readonly [Complex,Complex]):{terms:TwelveTerms;thru:ComplexMatrix}{
 const q=reciprocalTerms(one,two,unterminateSwitchTerms(measured,{reverse:ends[0],forward:ends[1]})),near=terminatedBy(one,ends[0]),far=terminatedBy(two,ends[1]),{forward:f,reverse:r}=q.terms;
 return {thru:q.thru,terms:{forward:{...f,loadMatch:far.loadMatch,transmissionTracking:mul(f.transmissionTracking,far.receiver)},reverse:{...r,loadMatch:near.loadMatch,transmissionTracking:mul(r.transmissionTracking,near.receiver)}}};
}
export function negated(t:TwelveTerms):TwelveTerms{const turn=(z:Complex)=>sub(zero,z);return {forward:{...t.forward,transmissionTracking:turn(t.forward.transmissionTracking)},reverse:{...t.reverse,transmissionTracking:turn(t.reverse.transmissionTracking)}}}
