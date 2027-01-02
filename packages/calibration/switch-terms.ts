import {type Complex,assertComplex,add,sub,mul,div,magnitude} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import type {OnePortTerms} from './one-port';
const one:Complex={re:1,im:0};
export interface SwitchTerms{readonly forward:Complex;readonly reverse:Complex;}
function check(s:ComplexMatrix,t:SwitchTerms){if(s.length!==2||s.some(r=>r.length!==2))throw Error('Two-port switch correction required');for(const r of s)for(const z of r)assertComplex(z);assertComplex(t.forward);assertComplex(t.reverse);}
/** The terms are less than one, so the feedback is never near one in a measurement; 1e-12 and, for the way back, 1e-9 only catch numbers that
 * rounding has spoiled. Ten times more or less of both changes no result of public measurements: docs/DERIVATIONS.md. */
function guarded(d:Complex,feedback:Complex){if(magnitude(d)/Math.max(1,magnitude(feedback))<1e-12)throw Error('Switch term feedback near singular');}
/** What a port of the analyzer reflects while another one sends, from its load match: R. B. Marks, 50th ARFTG Conf. Digest, 1997, pp. 115-126,
 * 10.1109/ARFTG.1997.327265; printed as eq. (10) of US 7,019,536 B1 (2006). */
export function switchTermFrom(p:OnePortTerms,loadMatch:Complex):Complex{const x=div(sub(loadMatch,p.sourceMatch),p.reflectionTracking);return div(x,add(one,mul(p.directivity,x)))}
/** And back, with what the idle end takes off the receiver behind it: eqs. (8) and (9) there. (In print, (8) has the other port's term in the second formula.) */
export function terminatedBy(p:OnePortTerms,gamma:Complex):{readonly loadMatch:Complex;readonly receiver:Complex}{
 const receiver=div(one,sub(one,mul(p.directivity,gamma)));return {loadMatch:add(p.sourceMatch,mul(mul(p.reflectionTracking,gamma),receiver)),receiver};
}
/** Forward source active: a2=Gamma_f*b2. Reverse source active:
 * a1=Gamma_r*b1. Measured columns use active incident wave normalization.
 * No isolation correction or switch-term estimation is performed here. */
export function terminateSwitchTerms(s:ComplexMatrix,t:SwitchTerms):Complex[][]{
 check(s,t);const [[a,b],[c,d]]=s,{forward:f,reverse:r}=t;
 const df=mul(d,f),ar=mul(a,r),u=sub(one,df),v=sub(one,ar);guarded(u,df);guarded(v,ar);
 const m21=div(c,u),m12=div(b,v);
 return [[add(a,mul(mul(b,f),m21)),m12],[m21,add(d,mul(mul(c,r),m12))]];
}
/** Recover the unterminated S matrix from the two measured wave columns.
 * S=M A^-1, with A=[[1,reverse*M12],[forward*M21,1]]. */
export function unterminateSwitchTerms(m:ComplexMatrix,t:SwitchTerms):Complex[][]{
 check(m,t);const [[a,b],[c,d]]=m,{forward:f,reverse:r}=t;
 const x=mul(r,b),y=mul(f,c),feedback=mul(x,y),den=sub(one,feedback);guarded(den,feedback);
 const s=[[div(sub(a,mul(b,y)),den),div(sub(b,mul(a,x)),den)],[div(sub(c,mul(d,y)),den),div(sub(d,mul(c,x)),den)]];
 const back=terminateSwitchTerms(s,t),size=Math.max(1,...m.flatMap(row=>row.map(magnitude)));
 const error=Math.max(...m.flatMap((row,i)=>row.map((z,j)=>magnitude(sub(z,back[i][j])))))/size;
 if(!Number.isFinite(error)||error>1e-9)throw Error('Switch term roundtrip residual exceeds tolerance');
 return s;
}
