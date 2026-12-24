import type {ComplexMatrix} from '../rf-core/matrix';
import type {NoiseRow} from '../parsers/touchstone';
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
/** Highest useful available gain in dB: the real maximum when stable, otherwise the maximum stable gain. */
export function topGain(s:ComplexMatrix):{db:number;stable:boolean;k:number}{
 const {c,l,k,delta}=parts(s),stable=k>1&&sq(delta)<1;if(!l)throw Error('S12 是 0，沒有增益上限');const msg=sq(c)/l;
 return {db:10*Math.log10(stable?msg*(k-Math.sqrt(k*k-1)):msg),stable,k};
}
/** Source reflections that give the available gain `db`. */
export function gainCircle(s:ComplexMatrix,db:number):Circle|undefined{
 const {a,c,d,delta,l,k}=parts(s),g=10**(db/10)/sq(c),den=1+g*(sq(a)-sq(delta)),root=1-2*k*l*g+l*l*g*g;if(root<-1e-12||Math.abs(den)<1e-12)return undefined;
 const c1=conj(sub(a,mul(delta,conj(d))));return {center:{re:g*c1.re/den,im:g*c1.im/den},radius:Math.sqrt(Math.max(0,root))/Math.abs(den)};
}
