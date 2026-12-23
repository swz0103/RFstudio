import {type Complex,assertComplex,add,sub,mul,div,magnitude} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {correctOnePort,type OnePortTerms} from './one-port';
const one:Complex={re:1,im:0};
export interface DirectionTerms extends OnePortTerms {loadMatch:Complex;transmissionTracking:Complex;isolation:Complex}
export interface TwelveTerms {forward:DirectionTerms;reverse:DirectionTerms}
function matrix(s:ComplexMatrix){if(s.length!==2||s.some(row=>row.length!==2))throw Error('十二項校正需要二埠矩陣');for(const row of s)for(const v of row)assertComplex(v);}
function terms(e:DirectionTerms){for(const v of [e.directivity,e.sourceMatch,e.reflectionTracking,e.loadMatch,e.transmissionTracking,e.isolation])assertComplex(v);if(magnitude(e.reflectionTracking)<=1e-12||magnitude(e.transmissionTracking)<=1e-12)throw Error('十二項追蹤過小');}
function quotient(a:Complex,b:Complex,scale=1){if(!Number.isFinite(scale)||magnitude(b)<=1e-12*Math.max(1,scale))throw Error('十二項校正分母近奇異');const q=div(a,b);assertComplex(q);return q;}
function directionDen(r:Complex,q:Complex,det:Complex,e:DirectionTerms){
 const a=mul(e.sourceMatch,r),b=mul(e.loadMatch,q),c=mul(mul(e.sourceMatch,e.loadMatch),det);
 return {value:add(sub(sub(one,a),b),c),scale:1+magnitude(a)+magnitude(b)+magnitude(c)};
}
/** Conventional 12-term model, common real Z0 power waves, row-major Sij.
 * Forward drives port 1; reverse drives port 2. Isolation is mandatory,
 * even when explicitly zero. Terms are not an 8-term error box. */
export function embedTwelveTerm(s:ComplexMatrix,e:TwelveTerms):Complex[][]{
 matrix(s);const f=e.forward,r=e.reverse;terms(f);terms(r);
 const [[a,c],[b,d]]=s,det=sub(mul(a,d),mul(c,b)),df=directionDen(a,d,det,f),dr=directionDen(d,a,det,r);
 return [[add(f.directivity,quotient(mul(f.reflectionTracking,sub(a,mul(f.loadMatch,det))),df.value,df.scale)),add(r.isolation,quotient(mul(r.transmissionTracking,c),dr.value,dr.scale))],
 [add(f.isolation,quotient(mul(f.transmissionTracking,b),df.value,df.scale)),add(r.directivity,quotient(mul(r.reflectionTracking,sub(d,mul(r.loadMatch,det))),dr.value,dr.scale))]];
}
/** Apply supplied coefficients; verify forward reconstruction before returning.
 * A residual is an algebraic consistency check, not VNA uncertainty. */
export function correctTwelveTerm(m:ComplexMatrix,e:TwelveTerms):{value:Complex[][];relativeResidual:number}{
 matrix(m);const f=e.forward,r=e.reverse;terms(f);terms(r);
 const a=quotient(sub(m[0][0],f.directivity),f.reflectionTracking),b=quotient(sub(m[1][0],f.isolation),f.transmissionTracking),c=quotient(sub(m[0][1],r.isolation),r.transmissionTracking),d=quotient(sub(m[1][1],r.directivity),r.reflectionTracking);
 const x=add(one,mul(a,f.sourceMatch)),y=add(one,mul(d,r.sourceMatch)),bc=mul(b,c),p=mul(x,y),q=mul(bc,mul(f.loadMatch,r.loadMatch)),den=sub(p,q),scale=magnitude(p)+magnitude(q);
 const value=[[quotient(sub(mul(a,y),mul(f.loadMatch,bc)),den,scale),quotient(mul(c,add(one,mul(a,sub(f.sourceMatch,r.loadMatch)))),den,scale)],
 [quotient(mul(b,add(one,mul(d,sub(r.sourceMatch,f.loadMatch)))),den,scale),quotient(sub(mul(d,x),mul(r.loadMatch,bc)),den,scale)]];
 const back=embedTwelveTerm(value,e);let residual=0;
 for(let i=0;i<2;i++)for(let j=0;j<2;j++)residual=Math.max(residual,magnitude(sub(back[i][j],m[i][j]))/Math.max(1,magnitude(m[i][j])));
 if(!Number.isFinite(residual)||residual>1e-10)throw Error('十二項重新嵌入殘差超限');
 return {value,relativeResidual:residual};
}
/** Flush ideal thru ONLY: S11=S22=0, S21=S12=1 at the reference plane.
 * Reflective standards must already have been solved for both ports.
 * Non-ideal thru requires a different solver; no default isolation. */
export function solveIdealThru(forward:OnePortTerms,reverse:OnePortTerms,measured:ComplexMatrix,isolation:{forward:Complex;reverse:Complex}):TwelveTerms{
 matrix(measured);assertComplex(isolation.forward);assertComplex(isolation.reverse);
 function solve(e:OnePortTerms,reflection:Complex,transmission:Complex,x:Complex):DirectionTerms{
  const loadMatch=correctOnePort(reflection,e);
  const transmissionTracking=mul(sub(transmission,x),sub(one,mul(e.sourceMatch,loadMatch)));
  const out={...e,loadMatch,transmissionTracking,isolation:x};terms(out);return out;
 }
 const result={forward:solve(forward,measured[0][0],measured[1][0],isolation.forward),reverse:solve(reverse,measured[1][1],measured[0][1],isolation.reverse)};
 const back=embedTwelveTerm([[{re:0,im:0},one],[one,{re:0,im:0}]],result);
 for(let i=0;i<2;i++)for(let j=0;j<2;j++)if(magnitude(sub(back[i][j],measured[i][j]))>1e-10*Math.max(1,magnitude(measured[i][j])))throw Error('Thru 殘差超限');
 return result;
}

/** Fully known non-ideal thru at the same reference plane. Both directions
 * must transmit measurably; asymmetric reflections/transmission are allowed.
 * First undo the one-port errors to find the loaded input reflection rho;
 * solve rho = S11 + S12*S21*EL/(1-S22*EL) for EL, then transmission tracking.
 * No assumed reciprocity, lossless line or guessed reference-plane delay. */
export function solveKnownThru(forward:OnePortTerms,reverse:OnePortTerms,known:ComplexMatrix,measured:ComplexMatrix,isolation:{forward:Complex;reverse:Complex}):TwelveTerms{
 matrix(known);matrix(measured);assertComplex(isolation.forward);assertComplex(isolation.reverse);
 const [[a,c],[b,d]]=known,det=sub(mul(a,d),mul(c,b)),product=mul(b,c);
 if(magnitude(b)<=1e-12||magnitude(c)<=1e-12)throw Error('已知 Thru 雙向傳輸過小');
 function solve(e:OnePortTerms,reflection:Complex,transmission:Complex,x:Complex,input:Complex,output:Complex,through:Complex):DirectionTerms{
  const rho=correctOnePort(reflection,e),delta=sub(rho,input),q=mul(output,delta);
  const loadMatch=quotient(delta,add(product,q),magnitude(product)+magnitude(q));
  const provisional={...e,loadMatch,transmissionTracking:one,isolation:x};
  const den=directionDen(input,output,det,provisional);
  const transmissionTracking=quotient(mul(sub(transmission,x),den.value),through);
  const out={...provisional,transmissionTracking};terms(out);return out;
 }
 const result={forward:solve(forward,measured[0][0],measured[1][0],isolation.forward,a,d,b),reverse:solve(reverse,measured[1][1],measured[0][1],isolation.reverse,d,a,c)};
 const back=embedTwelveTerm(known,result);
 for(let i=0;i<2;i++)for(let j=0;j<2;j++)if(magnitude(sub(back[i][j],measured[i][j]))>1e-10*Math.max(1,magnitude(measured[i][j])))throw Error('已知 Thru 殘差超限');
 return result;
}
