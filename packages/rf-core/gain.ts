import {type Complex,assertComplex,add,sub,mul,div,scale,conjugate,magnitude} from './complex';
import type {ComplexMatrix} from './matrix';
import {twoPortStability} from './stability';

const one:Complex={re:1,im:0};
function check(s:ComplexMatrix){
 if(s.length!==2||s.some(row=>row.length!==2))throw Error('增益與穩定度邊界僅支援二埠');
 for(const row of s)for(const v of row)assertComplex(v);
}
function power(v:Complex){const m=magnitude(v),p=m*m;if(!Number.isFinite(p)||(m!==0&&p===0))throw Error('功率比超出可表示範圍');return p;}
/** Passive source/load terminations. Algebraic small-signal GT, not a
 * guarantee of a stable operating point. Reject nearly singular feedback. */
export function transducerGain(s:ComplexMatrix,source:Complex,load:Complex):number{
 check(s);assertComplex(source);assertComplex(load);
 const gs=power(source),gl=power(load);
 if(gs>=1||gl>=1)throw Error('源與負載反射係數必須在開放單位圓內');
 const [[a,b],[c,d]]=s;
 const p=mul(sub(one,mul(a,source)),sub(one,mul(d,load)));
 const q=mul(mul(b,c),mul(source,load));
 const den=sub(p,q),m=magnitude(den);
 if(m<=1e-12*Math.max(1,magnitude(p),magnitude(q)))throw Error('增益回授分母近奇異');
 // Divide the complex transfer before squaring to avoid needless |S21|² overflow.
 const value=power(div(c,den))*(1-gs)*(1-gl);
 if(!Number.isFinite(value)||(magnitude(c)!==0&&value===0))throw Error('增益超出可表示範圍');
 return value;
}
/** Maximum available gain MSG/(K+√(K²-1)) and maximum stable gain |S21/S12| (Rollett 1962, DOI 10.1109/TCT.1962.1086854).
 * Without reverse transmission the first becomes |S21|²/((1-|S11|²)(1-|S22|²)) and the second has no limit. */
export function twoPortGain(s:ComplexMatrix):{matched:number;mag:number|null;msg:number|null}{
 check(s);const q=twoPortStability(s),f=magnitude(s[1][0]),r=magnitude(s[0][1]),matched=power(s[1][0]);
 // MSG ratio is explicitly not a claim that the gain is achievable.
 const ratio=r>0?f/r:NaN,msg=Number.isFinite(ratio)&&ratio>0?ratio:null;
 let mag:number|null=null;
 if(q.verdict==='criteria-met'&&matched>0){
  // K-sqrt(K²-1) = 1/(K+sqrt(K²-1)) keeps its digits for large K. Rounding can put K just below 1 at the border.
  const k=Math.max(1,q.k??1),v=msg===null||k===Infinity?matched/((1-power(s[0][0]))*(1-power(s[1][1]))):(msg/k)/(1+Math.sqrt(1-1/k)*Math.sqrt(1+1/k));
  if(Number.isFinite(v)&&v>0)mag=v;
 }
 return {matched,mag,msg};
}
export type StabilityBoundary=
 |{kind:'circle';center:Complex;radius:number;stableInside:boolean}
 |{kind:'line';normal:Complex;offset:number;stableLess:boolean}
 |{kind:'degenerate'};
/** Locus |Γother|=1 in source or load termination plane.
 * General implicit equation: D |Γ|² - 2 Re(c Γ) + E = 0.
 * A near-zero D is rejected unless exactly zero (then true line).
 * Positive implicit polynomial means |Γother|<1 where denominator is nonzero. */
export function stabilityBoundary(s:ComplexMatrix,plane:'source'|'load'):StabilityBoundary{
 check(s);if(plane!=='source'&&plane!=='load')throw Error('穩定度邊界平面錯誤');
 const [[a,b],[g,d]]=s,cross=mul(b,g);
 // If transmission product is zero, the apparent circle is a removable
 // singularity, not a physical |Γother|=1 circle.
 if(magnitude(cross)===0)return {kind:'degenerate'};
 const delta=sub(mul(a,d),cross),p=plane==='source'?a:d,other=plane==='source'?d:a;
 const p2=power(p),delta2=power(delta),D=p2-delta2,E=1-power(other),c=sub(p,mul(delta,conjugate(other)));
 if(!Number.isFinite(D)||!Number.isFinite(E))throw Error('邊界超出可表示範圍');
 if(D===0){
  const n=conjugate(c),m=magnitude(n);
  if(m===0)return {kind:'degenerate'};
  return {kind:'line',normal:scale(n,1/m),offset:E/(2*m),stableLess:true};
 }
 if(Math.abs(D)<=1e-12*Math.max(1,p2,delta2))throw Error('邊界接近直線，圓心計算病態');
 const center=div(conjugate(c),{re:D,im:0}),radius=magnitude(cross)/Math.abs(D);
 if(!Number.isFinite(radius)||radius===0)throw Error('邊界半徑超出可表示範圍');
 return {kind:'circle',center,radius,stableInside:D<0};
}

/** One-sided conjugate match with the opposite termination held fixed.
 * Standard loaded two-port reflection formula. Not a simultaneous match or stability proof.
 * Reference: Pozar, Microwave Engineering, amplifier gain and stability. */
export function conjugateTermination(s:ComplexMatrix,side:'source'|'load',fixed:Complex){
 check(s);assertComplex(fixed);if(magnitude(fixed)>=1)throw Error('固定終端必須在開放單位圓內');
 if(side!=='source'&&side!=='load')throw Error('無效終端');
 const [[a,b],[c,d]]=s,other=side==='source'?d:a,base=side==='source'?a:d,feedback=mul(other,fixed),den=sub(one,feedback);
 if(magnitude(den)<=1e-12*Math.max(1,magnitude(feedback)))throw Error('終端反射計算近奇異');
 const gamma=conjugate(add(base,div(mul(mul(b,c),fixed),den)));
 if(magnitude(gamma)>=1)throw Error('不存在開放單位圓內的被動共軛終端');
 return gamma;
}
export function terminationImpedance(gamma:Complex,z0:number):Complex{
 assertComplex(gamma);if(!Number.isFinite(z0)||z0<=0||magnitude(gamma)>=1)throw Error('無效被動終端或參考阻抗');
 return scale(div(add(one,gamma),sub(one,gamma)),z0);
}

/** Bilateral simultaneous conjugate matching at one frequency.
 * Standard B1/B2, C1/C2 solution, rationalized to avoid cancellation.
 * Ref: https://www.allaboutcircuits.com/technical-articles/bilateral-rf-amplifier-design-simultaneous-conjugate-matching-for-maximum-gain/
 * A passive candidate is shown only when the unconditional stability
 * criteria are satisfied (or the strictly unilateral case is stable). */
export function simultaneousConjugateMatch(s:ComplexMatrix){
 check(s);const [[a,b],[c,d]]=s,cross=mul(b,c),delta=sub(mul(a,d),cross),p=power(a),q=power(d),D=power(delta);
 if(magnitude(cross)===0){if(p>=1||q>=1)throw Error('此頻點不符合無條件穩定條件');const source=conjugate(a),load=conjugate(d);return {source,load,gain:transducerGain(s,source,load)};}
 if(twoPortStability(s).verdict!=='criteria-met')throw Error('此頻點不符合無條件穩定條件；可改用單側匹配候選');
 const root=(B:number,C:Complex):Complex=>{
  const m=magnitude(C);if(!Number.isFinite(B)||B<=0||B<=2*m)throw Error('共軛匹配根近奇異或無有效解');
  // 2*C* / (B + sqrt(B² - 4|C|²)); C=0 returns exactly 0.
  const v=2*m/B,den=1+Math.sqrt(1-v)*Math.sqrt(1+v);
  const out=scale(conjugate(C),2/B/den);
  if(magnitude(out)>=1)throw Error('無被動共軛匹配終端');return out;
 };
 const source=root(1+p-q-D,sub(a,mul(delta,conjugate(d)))),load=root(1+q-p-D,sub(d,mul(delta,conjugate(a))));
 const error=Math.max(magnitude(sub(source,conjugateTermination(s,'source',load))),magnitude(sub(load,conjugateTermination(s,'load',source))));
 if(!Number.isFinite(error)||error>1e-8)throw Error('共軛匹配數值殘差過大');
 return {source,load,gain:transducerGain(s,source,load)};
}
