import {type Complex,assertComplex,add,div,magnitude} from './complex';
import {nelderMead} from './nelder-mead';
export type Element={kind:'L'|'C'|'none';value:number};
export interface LMatch {order:'series-shunt'|'shunt-series';series:Element;shunt:Element;frequencyHz:number}
const one={re:1,im:0};
function element(v:number,w:number,shunt:boolean):Element{
 if(v===0)return {kind:'none',value:0};
 const inductive=shunt?v<0:v>0,kind=inductive?'L':'C',value=shunt?(inductive?-1/(w*v):v/w):(inductive?v/w:-1/(w*v));
 if(!Number.isFinite(value)||value<=0)throw Error('元件值超出可表示範圍');return {kind,value};
}
export function lMatchInput(q:LMatch,load:Complex,f:number):Complex{
 assertComplex(load);const w=2*Math.PI*f;if(!Number.isFinite(w)||w<=0||load.re<=0)throw Error('無效頻率或負載');
 const x=q.series.kind==='L'?w*q.series.value:q.series.kind==='C'?-1/(w*q.series.value):0;
 const b=q.shunt.kind==='C'?w*q.shunt.value:q.shunt.kind==='L'?-1/(w*q.shunt.value):0;
 const series=(z:Complex)=>add(z,{re:0,im:x}),shunt=(z:Complex)=>div(one,add(div(one,z),{re:0,im:b}));
 if(q.order==='series-shunt')return series(shunt(load));if(q.order==='shunt-series')return shunt(series(load));throw Error('無效拓撲');
}
/** Standard lossless two-reactance match to real positive R0. Enumerate
 * both sign branches of both arrangements in normalized impedance.
 * Ref https://quicksmith.online/help/examples/examples/EXAMPLE_2.html */
export function synthesizeLMatch(z0:number,load:Complex,f:number):LMatch[]{
 assertComplex(load);const w=2*Math.PI*f;if(!Number.isFinite(z0)||z0<=0||load.re<=0||!Number.isFinite(w)||w<=0)throw Error('需正實數參考阻抗、正負載電阻及正頻率');
 const r=load.re/z0,x=load.im/z0;if(!Number.isFinite(r)||!Number.isFinite(x)||r<=0)throw Error('正規化阻抗超出範圍');
 const y=div(one,{re:r,im:x}),out:LMatch[]=[];
 const push=(order:LMatch['order'],xs:number,bs:number)=>{const q:LMatch={order,frequencyHz:f,series:element(xs*z0,w,false),shunt:element(bs/z0,w,true)};const z=lMatchInput(q,load,f),err=magnitude({re:z.re/z0-1,im:z.im/z0});if(err>1e-8)throw Error('匹配殘差過大');if(!out.some(v=>JSON.stringify(v)===JSON.stringify(q)))out.push(q);};
 if(y.re>0&&y.re<=1){const g=y.re,t=Math.sqrt(g)*Math.sqrt(1-g);for(const b of [t,-t])push('series-shunt',b/g,b-y.im);}
 if(r<=1){const t=Math.sqrt(r)*Math.sqrt(1-r);for(const v of [t,-t])push('shunt-series',v-x,v/r);}
 if(!out.length)throw Error('沒有可表示的 L 型匹配解');return out;
}

/** Count observed frequency samples, not an interpolated bandwidth.
 * Zero reflection is valid and satisfies any finite return-loss threshold. */
export function matchBandSummary(samples:readonly {hz:number;reflection:number}[],min:number,max:number,thresholdDb:number){
 if(![min,max,thresholdDb].every(Number.isFinite)||min>max||min<0||thresholdDb>=0)throw Error('無效頻帶或 S11 門檻');
 const limit=10**(thresholdDb/20);let total=0,valid=0,pass=0,worst=0;
 for(const {hz,reflection:g} of samples){if(!Number.isFinite(hz)||hz<min||hz>max)continue;total++;if(!Number.isFinite(g)||g<0)continue;valid++;worst=Math.max(worst,g);if(g<=limit)pass++;}
 return {total,valid,pass,worstDb:valid?(worst===0?-Infinity:20*Math.log10(worst)):null};
}

/** Cascade two lossless L sections through a chosen real intermediate impedance.
 * Geometric mean is a design seed, not a proof of optimum broadband match.
 * Each section uses the same standard impedance synthesis as the single L. */
export function synthesizeTwoSectionMatch(z0:number,load:Complex,f:number,mid:number):{first:LMatch;second:LMatch}[]{
 if(!Number.isFinite(mid)||mid<=0)throw Error('中間參考阻抗須為正數');
 const first=synthesizeLMatch(z0,{re:mid,im:0},f),second=synthesizeLMatch(mid,load,f);
 return first.flatMap(a=>second.map(b=>({first:a,second:b})));
}
export function twoSectionInput(q:{first:LMatch;second:LMatch},load:Complex,f:number):Complex{
 return lMatchInput(q.first,lMatchInput(q.second,load,f),f);
}
export function twoSectionReflection(q:{first:LMatch;second:LMatch},load:Complex,f:number,z0:number):number{
 try{if(!Number.isFinite(z0)||z0<=0)return NaN;const z=twoSectionInput(q,load,f);return magnitude(div({re:z.re-z0,im:z.im},{re:z.re+z0,im:z.im}));}catch{return NaN;}
}

/** Edit the four physical element values without changing topology or initial candidate. */
export function tuneTwoSection(q:{first:LMatch;second:LMatch},values:readonly number[]):{first:LMatch;second:LMatch}{
 if(values.length!==4)throw Error('需四個元件值');
 const edit=(v:Element,n:number):Element=>{if(!Number.isFinite(n)||(v.kind==='none'?n!==0:n<=0))throw Error('有效元件值須為正數；略過元件須為零');return {...v,value:n};};
 return {first:{...q.first,series:edit(q.first.series,values[0]),shunt:edit(q.first.shunt,values[1])},second:{...q.second,series:edit(q.second.series,values[2]),shunt:edit(q.second.shunt,values[3])}};
}

/** Bounded, deterministic grid search over real intermediate impedances.
 * Uses original load samples and the existing exact single-frequency synthesis.
 * Optimize only observed points, never claim continuous or global optimum. */
export function scanTwoSectionMatch(z0:number,load:Complex,f:number,samples:readonly {hz:number;z?:Complex}[],bandMin:number,bandMax:number,threshold:number,midMin:number,midMax:number){
 matchBandSummary([],bandMin,bandMax,threshold);
 if(![midMin,midMax].every(Number.isFinite)||midMin<=0||midMax<midMin)throw Error('無效中間阻抗搜尋範圍');
 const band=samples.filter(s=>Number.isFinite(s.hz)&&s.hz>=bandMin&&s.hz<=bandMax);
 if(!band.length)throw Error('指定頻帶沒有取樣點');
 // The ends exactly: a last digit off 1 would ask for a part of next to nothing.
 const mids=midMin===midMax?[midMin]:Array.from({length:17},(_,i)=>i===0?midMin:i===16?midMax:Math.exp(Math.log(midMin)+(Math.log(midMax)-Math.log(midMin))*i/16));
 // At most 16 topology combinations per intermediate impedance.
 if(band.length*mids.length*16>2_000_000)throw Error('搜尋容量超限，請縮小評估頻帶；不自動略過資料點');
 let best:{mid:number;candidate:{first:LMatch;second:LMatch};band:ReturnType<typeof matchBandSummary>}|undefined,evaluated=0,rejected=0;
 for(const mid of mids){let candidates:ReturnType<typeof synthesizeTwoSectionMatch>;try{candidates=synthesizeTwoSectionMatch(z0,load,f,mid);}catch{rejected++;continue;}
 for(const candidate of candidates){const m=matchBandSummary(band.map(s=>({hz:s.hz,reflection:s.z?twoSectionReflection(candidate,s.z,s.hz,z0):NaN})),bandMin,bandMax,threshold);evaluated++;
 if(!m.valid)continue;
 if(!best||m.pass>best.band.pass||(m.pass===best.band.pass&&(m.valid>best.band.valid||(m.valid===best.band.valid&&(m.worstDb??Infinity)<(best.band.worstDb??Infinity)))))best={mid,candidate,band:m};}}
 if(!best)throw Error('搜尋未取得有效候選');
 return {...best,evaluated,rejected,gridPoints:mids.length};
}

const FURTHEST=Math.log(5);
/** The same circuit with the four values that make the largest reflection in the band smallest, near the values given. A perfect match
 * in the middle is no longer asked for. To judge a ladder by sample points of the load, without a model of the load, is the
 * real-frequency technique (H. J. Carlin, IEEE Trans. Circuits Syst. 24(4), 1977, 10.1109/TCS.1977.1084325; H. J. Carlin and
 * B. S. Yarman, 30(1), 1983, 10.1109/TCS.1983.1085281). The logarithms of the values are varied, twice, from a step of 15 % and then of
 * 5 %, and stay within a fifth and five times the start, so that no part grows or shrinks beyond what can be bought
 * (docs/DERIVATIONS.md). The search looks at 201 points at most, the answer is checked at all of them and never worse than what was given. */
export function refineTwoSection(q:{first:LMatch;second:LMatch},samples:readonly {hz:number;z?:Complex}[],z0:number,from:number,to:number):{first:LMatch;second:LMatch}{
 const band=samples.filter((s):s is {hz:number;z:Complex}=>!!s.z&&s.hz>=from&&s.hz<=to),parts=[q.first.series,q.first.shunt,q.second.series,q.second.shunt],active=parts.flatMap((p,i)=>p.kind==='none'?[]:[i]);if(!band.length||!active.length)return q;
 const few=band.length<=201?band:Array.from({length:201},(_,i)=>band[Math.round(i*(band.length-1)/200)]),chain=([[q.second,2],[q.first,0]] as const).flatMap(([s,at])=>s.order==='series-shunt'?[at+1,at]:[at,at+1]).filter(i=>active.includes(i)).map(i=>({i,coil:parts[i].kind==='L',shunt:i%2===1}));
 const values=(x:readonly number[])=>{const v=parts.map(p=>p.value);active.forEach((i,k)=>{v[i]*=Math.exp(x[k])});return v};
 const worst=(points:typeof band)=>(x:readonly number[])=>{
  if(x.some(t=>Math.abs(t)>FURTHEST))return Infinity;
  const v=values(x);let most=0;
  for(const {hz,z} of points){const w=2*Math.PI*hz;let re=z.re,im=z.im;
   for(const {i,coil,shunt} of chain){
    if(!shunt){im+=coil?w*v[i]:-1/(w*v[i]);continue}
    // Admittance, the part beside it, and back.
    const a=re*re+im*im,g=re/a,b=-im/a+(coil?-1/(w*v[i]):w*v[i]),c=g*g+b*b;re=g/c;im=-b/c;
   }
   const g=((re-z0)**2+im*im)/((re+z0)**2+im*im);if(!(g<=most))most=g;
  }
  return Math.sqrt(most);
 };
 const ask=worst(few),all=worst(band),none=active.map(()=>0),once=nelderMead(ask,none,.15,500),best=nelderMead(ask,once.x,.05,500).x;
 return all(best)<all(none)?tuneTwoSection(q,values(best)):q;
}

/** What no lossless circuit of any size can beat in a band: the smallest possible largest |S11|, for a resistance in series with a coil
 * or a capacitor whose reactance at `hz` is x. R. M. Fano, J. Franklin Inst. 249(1), 1950, pp. 57-83, 10.1016/0016-0032(50)90006-8:
 * the integral of ln 1/|S11| over the angular frequency is at most pi R/L, and of ln 1/|S11| over its square pi R C. */
export function losslessLimit(r:number,x:number,hz:number,from:number,to:number):number{
 if(!(r>0&&hz>0&&from>0&&to>from)||!Number.isFinite(x))throw Error('無效負載或頻帶');if(x===0)return 0;const w=2*Math.PI;
 return Math.exp(-(x>0?Math.PI*r/(x/(w*hz)*w*(to-from)):Math.PI*r*(-1/(w*hz*x))*w*from*to/(to-from)));
}

/** Every combination of parts at either end of their tolerance, and the nominal one. The corners are the worst case: the power that
 * reaches the load is 4 Rs RL / |D|^2, and D is linear in the reactance of each series part and in the susceptance of each shunt part,
 * so |D|^2 is convex in each of them and largest at an end; without losses the largest |S11| belongs to the least power. The smallest
 * |S11| may lie between the corners. */
export function twoSectionTolerance(q:{first:LMatch;second:LMatch},samples:readonly {hz:number;z?:Complex}[],z0:number,percent:number){
 if(!Number.isFinite(percent)||percent<0||percent>=100||!Number.isFinite(z0)||z0<=0)throw Error('容差須為 0 至小於 100%');
 const parts=[q.first.series,q.first.shunt,q.second.series,q.second.shunt],active=parts.map((p,i)=>p.kind==='none'?-1:i).filter(i=>i>=0),nominal=parts.map(p=>p.value);
 const count=percent===0?0:2**active.length;
 if(samples.length*(count+1)>2_000_000)throw Error('容差分析容量超限，請縮小資料範圍');
 const candidates=[q];for(let mask=0;mask<count;mask++){const values=nominal.slice();active.forEach((i,k)=>{values[i]*=1+((mask>>k)&1?1:-1)*percent/100;});candidates.push(tuneTwoSection(q,values));}
 const rows=samples.map(({hz,z})=>{const values=candidates.map(c=>z?twoSectionReflection(c,z,hz,z0):NaN),valid=values.every(v=>Number.isFinite(v)&&v>=0);return {hz,nominal:values[0],best:valid?Math.min(...values):NaN,worst:valid?Math.max(...values):NaN};});
 return {rows,scenarios:candidates.length};
}

/** Impedance of a part whose Q = |X|/R was given at the design frequency. Away from it the resistance of a coil follows the square
 * root of the frequency, as in any wire thicker than the skin depth (H. A. Wheeler, Proc. IRE 30(9), 1942, pp. 412-424,
 * 10.1109/JRPROC.1942.232015), and that of a capacitor stays: on measured parts, used at twice the frequency where their Q was read,
 * the loss is then wrong by a factor of 1.27 and 1.15 in the median, against 1.57 and 1.83 for the same Q everywhere.
 * The self-resonance is left out. */
export function partImpedance(e:Element,f:number,design:number,q:number):Complex{
 if(e.kind==='none')return {re:0,im:0};if(!Number.isFinite(e.value)||e.value<=0)throw Error('無效元件');
 const w=2*Math.PI*f,z=e.kind==='L'?{re:2*Math.PI*design*e.value*Math.sqrt(f/design)/q,im:w*e.value}:{re:1/(2*Math.PI*design*e.value*q),im:-1/(w*e.value)};assertComplex(z);return z;
}
/** Input impedance of one section of such parts. */
export function finiteQLMatchInput(q:LMatch,load:Complex,f:number,inductorQ:number,capacitorQ:number):Complex{
 assertComplex(load);const w=2*Math.PI*f;
 if(load.re<=0||!Number.isFinite(w)||w<=0||![inductorQ,capacitorQ].every(v=>v>0&&(Number.isFinite(v)||v===Infinity)))throw Error('無效負載、頻率或 Q');
 const impedance=(v:Element)=>partImpedance(v,f,q.frequencyHz,v.kind==='L'?inductorQ:capacitorQ);
 const series=(z:Complex)=>add(z,impedance(q.series)),shunt=(z:Complex)=>q.shunt.kind==='none'?z:div(one,add(div(one,z),div(one,impedance(q.shunt))));
 if(q.order==='series-shunt')return series(shunt(load));
 if(q.order==='shunt-series')return shunt(series(load));throw Error('無效拓撲');
}
export function finiteQTwoSectionReflection(q:{first:LMatch;second:LMatch},load:Complex,f:number,z0:number,inductorQ:number,capacitorQ:number):number{
 try{if(!Number.isFinite(z0)||z0<=0)return NaN;const z=finiteQLMatchInput(q.first,finiteQLMatchInput(q.second,load,f,inductorQ,capacitorQ),f,inductorQ,capacitorQ);return magnitude(div({re:z.re-z0,im:z.im},{re:z.re+z0,im:z.im}));}catch{return NaN;}
}

/** Power budget of a finite-Q matching cascade, using RMS phasors and
 * the actual load. Source is a 1 V Thevenin generator with real Z0.
 * Distinguishes reflection loss from dissipated component power. */
export function finiteQMatchPower(sections:readonly LMatch[],load:Complex,f:number,z0:number,inductorQ:number,capacitorQ:number){
 if(!sections.length||sections.length>16||!Number.isFinite(z0)||z0<=0)throw Error('無效匹配網路');
 const mul=(a:Complex,b:Complex)=>({re:a.re*b.re-a.im*b.im,im:a.re*b.im+a.im*b.re});
 let input=load;for(let i=sections.length-1;i>=0;i--)input=finiteQLMatchInput(sections[i],input,f,inductorQ,capacitorQ);
 let current=div(one,add(input,{re:z0,im:0})),voltage=mul(input,current);const accepted= magnitude(current)**2*input.re,available=1/(4*z0);
 const losses:number[]=[];
 for(const q of sections){let loss=0;const z=(e:Element)=>partImpedance(e,f,q.frequencyHz,e.kind==='L'?inductorQ:capacitorQ);const series=()=>{const p=z(q.series),drop=mul(current,p);loss+=magnitude(current)**2*p.re;voltage=add(voltage,{re:-drop.re,im:-drop.im});};const shunt=()=>{if(q.shunt.kind==='none')return;const p=z(q.shunt),i=div(voltage,p);loss+=magnitude(i)**2*p.re;current=add(current,{re:-i.re,im:-i.im});};if(q.order==='series-shunt'){series();shunt();}else{shunt();series();}losses.push(loss);}
 const delivered=magnitude(current)**2*load.re,dissipated=losses.reduce((a,b)=>a+b,0),reflection=magnitude(div({re:input.re-z0,im:input.im},{re:input.re+z0,im:input.im}));const balance=accepted-delivered-dissipated;
 if(![accepted,delivered,dissipated,reflection,balance].every(Number.isFinite)||Math.abs(balance)>1e-8*available)throw Error('功率守恆數值檢查失敗');
 return {input,reflection,transducerGain:delivered/available,acceptedFraction:accepted/available,dissipatedFraction:dissipated/available,sectionLossFractions:losses.map(v=>v/available),balance};
}

