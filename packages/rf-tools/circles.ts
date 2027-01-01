import type {ComplexMatrix} from '../rf-core/matrix';
import type {NoiseRow} from '../parsers/touchstone';
import {twoPortGain} from '../rf-core/gain';
import {twoPortStability} from '../rf-core/stability';
export interface C{readonly re:number;readonly im:number}
export interface Circle{readonly center:C;readonly radius:number}
const mul=(a:C,b:C):C=>({re:a.re*b.re-a.im*b.im,im:a.re*b.im+a.im*b.re}),sub=(a:C,b:C):C=>({re:a.re-b.re,im:a.im-b.im}),conj=(a:C):C=>({re:a.re,im:-a.im}),sq=(a:C)=>a.re**2+a.im**2;
export const noiseFactorAt=(n:NoiseRow,g:C):number=>10**(n.fminDb/10)+4*n.rn*sq(sub(g,n.gopt))/((1-sq(g))*sq({re:1+n.gopt.re,im:n.gopt.im}));
/** Source reflections that give the noise figure `nfDb`. */
export function noiseCircle(n:NoiseRow,nfDb:number):Circle|undefined{
 const N=(10**(nfDb/10)-10**(n.fminDb/10))/(4*n.rn)*sq({re:1+n.gopt.re,im:n.gopt.im});if(!(N>=0)||!Number.isFinite(N))return undefined;
 return {center:{re:n.gopt.re/(1+N),im:n.gopt.im/(1+N)},radius:Math.sqrt(N*(N+1-sq(n.gopt)))/(1+N)};
}
function parts(s:ComplexMatrix){
 const [[a,b],[c,d]]=s,delta=sub(mul(a,d),mul(b,c)),loop=mul(b,c),l=Math.sqrt(sq(loop));
 return {a,c,d,delta,l,k:l?(1-sq(a)-sq(d)+sq(delta))/(2*l):Infinity};
}
/** Available gain with source reflection `g`, as a power ratio. */
export function availableGain(s:ComplexMatrix,g:C):number{
 const {a,c,d,delta}=parts(s),one=sub({re:1,im:0},mul(a,g)),out=sub(d,mul(delta,g));return sq(c)*(1-sq(g))/(sq(one)-sq(out));
}
export interface TopGain{/** K; +∞ without reverse transmission, null when it is 0/0. */readonly k:number|null;readonly stable:boolean;
 /** Maximum available gain in dB, for a part that every passive termination keeps stable. */readonly mag?:number;/** Maximum stable gain in dB. */readonly msg?:number;
 /** Gain in dB from which circles are worth drawing. With the output matched, the input of a part with K < 1 turns back more than it takes
  * above 2K·MSG (Edwards, Cheng and Sinsky 1995, DOI 10.1109/22.392916); with K ≤ 0 it always does, and there is no such gain. */readonly circles?:number}
export function topGain(s:ComplexMatrix):TopGain{
 const g=twoPortGain(s),q=twoPortStability(s),db=(x:number)=>10*Math.log10(x),stable=q.verdict==='criteria-met',k=q.k;
 const from=g.mag??(g.msg!==null&&k!==null&&k>0?Math.min(1,2*k)*g.msg:undefined);
 return {k,stable,...(g.mag!==null?{mag:db(g.mag)}:{}),...(g.msg!==null?{msg:db(g.msg)}:{}),...(from!==undefined?{circles:db(from)}:{})};
}
/** Mismatch of the input, as |Γ| of the source that sees it, for any source on the circle of available gain `db` and the output matched:
 * √(1 − 2Kx + x²), x = G/MSG (Ghione and Pirola 2023, DOI 10.1109/JMW.2023.3289979, eq. 4), written so that S12 may be 0. */
export function inputMismatch(s:ComplexMatrix,db:number):number{
 const {a,c,d,delta}=parts(s),g=10**(db/10)/sq(c);return Math.sqrt(Math.max(0,1-g*(1-sq(a)-sq(d)+sq(delta))+g*g*sq(s[0][1])*sq(c)));
}
/** Source reflections that give the available gain `db`. */
export function gainCircle(s:ComplexMatrix,db:number):Circle|undefined{
 const {a,c,d,delta,l,k}=parts(s),g=10**(db/10)/sq(c),den=1+g*(sq(a)-sq(delta)),root=1-2*k*l*g+l*l*g*g;if(root<-1e-12||Math.abs(den)<1e-12)return undefined;
 const c1=conj(sub(a,mul(delta,conj(d))));return {center:{re:g*c1.re/den,im:g*c1.im/den},radius:Math.sqrt(Math.max(0,root))/Math.abs(den)};
}

/** (p|Γ|² + 2Re(q·Γ*) + r)/(1 − |Γ|²). Both F − 1 and 1/GA are such a surface over the source reflection Γ (Fukui 1966,
 * DOI 10.1109/TCT.1966.1082556), and so is every sum of them. */
interface Surface{readonly p:number;readonly q:C;readonly r:number}
const noiseSurface=(n:NoiseRow):Surface=>{const e=10**(n.fminDb/10)-1,k=4*n.rn/sq({re:1+n.gopt.re,im:n.gopt.im});return {p:k-e,q:{re:-k*n.gopt.re,im:-k*n.gopt.im},r:k*sq(n.gopt)+e}};
function gainSurface(s:ComplexMatrix):Surface{
 const {a,c,d,delta}=parts(s),f=sq(c),t=mul(d,conj(delta));return {p:(sq(a)-sq(delta))/f,q:{re:(t.re-a.re)/f,im:(t.im+a.im)/f},r:(1-sq(d))/f};
}
/** Source with the lowest value of the surface: (p+L)(r−L) = |q|², Γ = −q/(p+L). */
function lowest({p,q,r}:Surface):C|undefined{
 const root=(r+p)**2-4*sq(q);if(!(root>=0))return undefined;const w=p+(r-p+Math.sqrt(root))/2,g={re:-q.re/w,im:-q.im/w};return w>0&&sq(g)<1?g:undefined;
}
/** Source with the lowest noise figure among those with the available gain `db`. All best compromises of noise and gain are lowest points of
 * (F − 1) + u/GA, u ≥ 0 (Link and Gudimetla 1995, DOI 10.1109/22.466187); u rises until the gain is reached. Undefined when it cannot be. */
export function quietestAt(n:NoiseRow,s:ComplexMatrix,db:number):C|undefined{
 const a=noiseSurface(n),b=gainSurface(s),want=10**(db/10),at=(u:number)=>lowest({p:a.p+u*b.p,q:{re:a.q.re+u*b.q.re,im:a.q.im+u*b.q.im},r:a.r+u*b.r});
 const enough=(u:number)=>{const g=at(u),v=g?availableGain(s,g):NaN;return !(v>0&&v<want)};
 if(availableGain(s,n.gopt)>=want)return n.gopt;let low=0,high=1;while(!enough(high)){low=high;high*=4;if(high>1e30)return undefined}
 for(let i=0;i<200;i++){const m=(low+high)/2;if(enough(m))high=m;else low=m}
 const g=at(high),v=g?availableGain(s,g):NaN;return Math.abs(v/want-1)<1e-6?g:undefined;
}
/** Two correlated noise sources cannot be more than fully correlated: 4N ≥ Fmin − 1 with N = rn(1 − |Γopt|²)/|1 + Γopt|²
 * (Pospieszalski and Wiatr 1986, DOI 10.1109/TMTT.1986.1133309). */
export const possibleNoise=(n:NoiseRow):boolean=>4*n.rn*(1-sq(n.gopt))/sq({re:1+n.gopt.re,im:n.gopt.im})>=10**(n.fminDb/10)-1;
