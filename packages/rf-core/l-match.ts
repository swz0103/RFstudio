import {type Complex,assertComplex,add,div,magnitude} from './complex';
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

/** S11 in dB at an actual load sample. Invalid/singular or exactly zero
 * reflection has no finite plotted ordinate; never invent a floor. */
export function lMatchReflection(q:LMatch,load:Complex,f:number,z0:number):number{
 try{if(!Number.isFinite(z0)||z0<=0)return NaN;const z=lMatchInput(q,load,f);return magnitude(div({re:z.re-z0,im:z.im},{re:z.re+z0,im:z.im}));}catch{return NaN;}
}
export function lMatchReturnLoss(q:LMatch,load:Complex,f:number,z0:number):number{
 const g=lMatchReflection(q,load,f,z0);return g>0?20*Math.log10(g):NaN;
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
