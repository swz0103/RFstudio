import type {NetworkView} from '../model/network';
import {index} from '../model/network';
import {add,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
/** Speed of light, in metres per second. */
export const LIGHT=299792458;const C=LIGHT;
/** Most frequencies that a delay or a permittivity is worked out from, evenly spread: one number needs no more, and six times as
 * many are not waited for. And the least that the phases have to agree with it, as the mean of the cosines of what is left, one
 * when they all do: below a half it is not a line. Our own choices, docs/DERIVATIONS.md. */
const MOST=600,AGREES=.5;
export interface LineOnGrid{readonly lengthM:number;readonly network:NetworkView}
/** Effective permittivity from the phase of each longer line over the shortest one. Every
 * candidate is compared with all frequencies at once, so no phase unwrapping is needed: over frequency the phases
 * are a single tone, and what fits it best is where the sum is largest, as in a Fourier transform (D. C. Rife, R. R. Boorstyn, IEEE
 * Trans. Inf. Theory 20(5), 1974, 591-598, 10.1109/TIT.1974.1055282). It is looked for on a coarse grid and then on a fine one
 * around the best. So that the coarse one does not step over the peak, no phase turns by more than a quarter turn from one candidate
 * to the next. Up to 13.7, which is more than silicon and gallium arsenide have. Grid and end: docs/DERIVATIONS.md. */
export function estimatePermittivity(lines:readonly LineOnGrid[]):{value:number;fit:number}|null{
 const sorted=[...lines].sort((a,b)=>a.lengthM-b.lengthM),base=sorted[0],count=base?.network.freqHz.length??0,use:{w:number;re:number;im:number}[]=[];
 if(sorted.length<2||count<4)return null;
 const s21=(n:NetworkView,k:number)=>{const o=index(n,k,1,0);return {re:n.data.at(o)!,im:n.data.at(o+1)!}};
 const step=Math.max(1,Math.ceil(count/MOST));
 for(const l of sorted.slice(1)){const d=l.lengthM-base.lengthM;if(!(d>0))return null;for(let k=0;k<count;k+=step){
  const a=s21(l.network,k),b=s21(base.network,k),re=a.re*b.re+a.im*b.im,im=a.im*b.re-a.re*b.im,m=Math.hypot(re,im);
  if(m>0&&Number.isFinite(m))use.push({w:2*Math.PI*base.network.freqHz.at(k)!*d/C,re:re/m,im:im/m});
 }}
 if(use.length<4)return null;
 const score=(root:number)=>{let s=0;for(const u of use){const p=u.w*root;s+=u.re*Math.cos(p)-u.im*Math.sin(p)}return s/use.length};
 let best=1,top=-2;const scan=(from:number,to:number,by:number)=>{for(let r=from;r<=to;r+=by){const v=score(r);if(v>top){top=v;best=r}}};
 const by=Math.min(.004,Math.PI/2/use.reduce((m,u)=>Math.max(m,u.w),0));scan(1,3.7,by);scan(Math.max(1,best-1.5*by),best+1.5*by,by/20);
 return top>AGREES?{value:best*best,fit:top}:null;
}
export const velocityOf=(permittivity:number)=>C/Math.sqrt(permittivity);
const TAU=2*Math.PI;
/** Root of a complex number, and the sum and the product of the eigenvalues of long · thru⁻¹, both as transfer matrices. */
const root=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}};
function eigenvalues(thru:ComplexMatrix,long:ComplexMatrix):readonly [Complex,Complex]{
 const waves=([[a,b],[c,d]]:ComplexMatrix)=>[[sub(mul(b,c),mul(a,d)),a],[{re:-d.re,im:-d.im},{re:1,im:0}]] as const,det=([[a,b],[c,d]]:ReturnType<typeof waves>)=>sub(mul(a,d),mul(b,c)),L=waves(long),T=waves(thru);
 // Both were left without their factor 1 / S21, which goes into the ratio here.
 const factor=div(thru[1][0],mul(long[1][0],det(T))),sum=mul(factor,sub(add(mul(L[0][0],T[1][1]),mul(L[1][1],T[0][0])),add(mul(L[0][1],T[1][0]),mul(L[1][0],T[0][1])))),product=mul(mul(factor,factor),mul(det(L),det(T))),half=scale(sum,.5),w=root(sub(mul(half,half),product));
 return [add(half,w),sub(half,w)];
}
/** How many seconds later a line lets a wave out than the thru does; below zero when it is the shorter one. Nobody has to
 * know a length for that. S21 tells roughly how many, as it holds the connectors as well; the eigenvalues of TRL, from which
 * these drop out, tell exactly. Nothing when the two do not behave like lines. Frequencies far apart cannot tell a delay from one
 * that is a whole turn per step longer; then it is the one nearest to `near`. */
export function lineDelay(hz:ArrayLike<number>,thru:(i:number)=>ComplexMatrix|undefined,line:(i:number)=>ComplexMatrix|undefined,near?:number):number|undefined{
 const step=Math.max(1,Math.ceil(hz.length/MOST)),use:{w:number;r:Complex;both:readonly [Complex,Complex]}[]=[];let turned=0,over=0,was:{w:number;r:Complex}|undefined;const gaps=Array.from({length:hz.length-1},(_,i)=>hz[i+1]-hz[i]).sort((a,b)=>a-b),usual=gaps[gaps.length>>1]??0;
 for(let i=0;i<hz.length;i++){
  const a=thru(i),b=line(i);if(!a||!b||!(hz[i]>0))continue;const q=div(b[1][0],a[1][0]),m=magnitude(q);if(!(m>0&&Number.isFinite(m)))continue;const r=scale(q,1/m),w=TAU*hz[i];
  // From one point to the next the phase is followed without a doubt; that says about how long the line is. Not over a point that is
  // missing: a step and a half lies between one step and two.
  if(was&&w-was.w<=TAU*usual*1.5){turned-=Math.atan2(r.im*was.r.re-r.re*was.r.im,r.re*was.r.re+r.im*was.r.im);over+=w-was.w}was={w,r};if(i%step===0){const both=eigenvalues(a,b);if(both.every(v=>Number.isFinite(v.re)&&Number.isFinite(v.im)&&magnitude(v)>0))use.push({w,r,both})}
 }
 if(use.length<4||!over)return undefined;
 const top=use[use.length-1].w/TAU,about=turned/over,score=(t:number)=>use.reduce((s,u)=>s+u.r.re*Math.cos(u.w*t)-u.r.im*Math.sin(u.w*t),0)/use.length;
 // The phase followed from point to point may be a part of a turn off at the highest frequency, so a whole turn there to both sides, by hundredths.
 let t=about,best=-2;for(let k=-100;k<=100;k++){const v=about+k*.01/top,s=score(v);if(s>best){best=s;t=v}}
 if(best<AGREES)return undefined;
 // As good but for rounding.
 if(near!==undefined&&usual>0){const other=t+Math.round((near-t)*usual)/usual;if(score(other)>best-1e-9)t=other}
 const nearest=(z:Complex,want:number)=>{const a=-Math.atan2(z.im,z.re);return a+TAU*Math.round((want-a)/TAU)};
 for(let k=0;k<4;k++){let up=0,down=0;for(const u of use){const want=u.w*t,[p,q]=u.both.map(z=>nearest(z,want)),turn=Math.abs(p-want)<=Math.abs(q-want)?p:q,weight=Math.sin(turn)**2;up+=weight*u.w*turn;down+=weight*u.w*u.w}if(down>0)t=up/down}
 return t;
}
