import type {AdapterCheck} from '../../../packages/calibration/adapter';
import {closest,floorAt,largest,worst,type Compared,type Comparison} from '../../../packages/calibration/compare';
import {seriesPart,spread} from '../../../packages/calibration/series-part';
import type {Job,Outcome} from '../../../packages/calibration/workflow';
import {LIGHT} from '../../../packages/calibration/line-delay';
import {lineOf,outcomeNetwork} from '../../../packages/calibration/workflow';
import {frequenciesOf,permittivityOf,workedAdapter,workedFixture,workedLine,workedLines,workedOnePort,workedPart,workedReflects,workedSwitching,workedTwoPort,type Box} from '../../../packages/calibration/worked';
import {add,div,magnitude,mul,scale,sqrt,sub,type Complex} from '../../../packages/rf-core/complex';
import type {InstrumentState} from '../../../packages/model/instrument';
import type {NetworkView} from '../../../packages/model/network';
import type {PadsFound} from '../cal/pads';
import {ohms,partCells,partsText,percent,quantity,reading} from '../cal/amounts';
import type {PlaneDots} from './figures';
import type {ChapterId} from './types';
/* The numbers beside the text of 「原理」, all of them out of the files in the project. Nothing here touches the page. */
export interface Shown{/** Frequency that was really measured, in Hz. */readonly hz?:number|undefined;/** Lowest and highest frequency to choose from. */readonly band?:readonly [number,number]|undefined;
 readonly text:Readonly<Record<string,string>>;/** Lists without fixed names: one row for each line or method. */readonly rows:Readonly<Record<string,readonly (readonly [string,string])[]>>;readonly plane?:PlaneDots|undefined}
const TAU=2*Math.PI,one:Complex={re:1,im:0},minus=(t:string)=>t.replace(/-/g,'−');
/** Four digits that count, so that a reader who repeats a step with the numbers shown comes to the next one shown (JCGM 100:2008, 7.2.6:
 * keep further digits so that later calculations do not suffer from rounding). An error needs only two. */
const size=(v:number,digits=4)=>v===0?'0':v>=1e-4?v.toPrecision(digits):v.toExponential(digits-1).replace(/e-(\d+)$/,(_,n:string)=>' × 10⁻'+[...n].map(d=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join(''));
const degrees=(a:number)=>`${(a*180/Math.PI).toFixed(2)}°`.replace(/^-(0\.00°)$/,'$1');
export const polar=(z:Complex)=>minus(`${size(magnitude(z))} ∠ ${degrees(Math.atan2(z.im,z.re))}`);
export const rect=(z:Complex,unit='',digits=2)=>`${minus(z.re.toFixed(digits))} ${z.im<0?'−':'+'} j${Math.abs(z.im).toFixed(digits)}${unit&&' '+unit}`;
export const hertz=(f:number)=>f>=1e9?`${Number((f/1e9).toPrecision(3))} GHz`:f>=1e6?`${Number((f/1e6).toPrecision(3))} MHz`:`${Number((f/1e3).toPrecision(3))} kHz`;
const span=(a:number,b:number)=>{const [x,y]=[hertz(a),hertz(b)];return x.split(' ')[1]===y.split(' ')[1]?`${x.split(' ')[0]}–${y}`:`${x}–${y}`};
const mm=(m:number)=>`${Number((m*1e3).toPrecision(5))} mm`,ps=(s:number)=>minus(`${(s*1e12).toFixed(1)} ps`);
const impedance=(g:Complex,z0:number):Complex=>scale(div(add(one,g),sub(one,g)),z0);
/** What a reflecting board is at one frequency, as the one part that it looks like. */
export function looksLike(y:Complex,hz:number,z0:number):string{const z=scale(div(one,y),z0),w=TAU*hz;if(magnitude(z)<z0)return z.im>=0?quantity(z.im/w,'H',3):'電抗 '+rect(z,'Ω');const b=y.im/z0;return b>=0?quantity(b/w,'F',3):'導納 '+rect(scale(y,1e3/z0),'mS')}
const named=(b:Box,more='')=>({['ed'+more]:polar(b.directivity),['es'+more]:polar(b.match),['er'+more]:polar(b.tracking)});
const before=(raw:readonly (readonly Complex[])[],done:readonly (readonly Complex[])[])=>({raw21:polar(raw[1][0]),done21:polar(done[1][0]),raw11:polar(raw[0][0]),done11:polar(done[0][0])});
const through=(s:readonly (readonly Complex[])[],z0:number):Complex=>scale(div(sub(mul(add(one,s[0][0]),add(one,s[1][1])),mul(s[0][1],s[1][0])),scale(s[1][0],2)),z0);
const band=(hz:ArrayLike<number>):readonly [number,number]=>[hz[0],hz[hz.length-1]];
/** What one line of a job whose lengths came from its files says: there is no metre to refer to. */
const timedLine=(w:{readonly longer:number},g:Complex)=>({longer:late(w.longer),alpha:minus(`整段 ${(g.re*w.longer*20/Math.LN10).toPrecision(3)} dB`),beta:`整段 ${(g.im*w.longer*180/Math.PI).toFixed(1)}°`});
const late=(m:number)=>`${(m/LIGHT*1e12).toFixed(1)} ps`,lineName=(i:number)=>i?`線 ${i}`:'直通',isLine=(g:Complex,hz:number)=>({alpha:minus(`${(g.re*20/Math.LN10).toPrecision(3)} dB/m`),beta:`${g.im.toPrecision(4)} rad/m`,eps:(e=>e.toFixed(2)+(e<1?'，不可能小於 1，檢查線長':''))(permittivityOf(g,hz))});
/** Values of a method at the measured frequency closest to `f`. */
export function methodValues(id:ChapterId,job:Job,f:number):Shown{
 const z0=job.dut.network.z0[0].re,hzs=frequenciesOf(job),all=band(hzs);
 if(id==='model'){
  const {hz,box,raw}=job.method==='sol'?(w=>({hz:w.hz,box:w.box,raw:[[w.raw]]}))(workedOnePort(job,f)):job.method==='solt'?(w=>({hz:w.hz,box:w.left.box,raw:w.raw}))(workedTwoPort(job,f)):job.method==='lrm'||job.method==='lrrm'?workedReflects(job,f):'lines' in job?workedLine(job,f):(()=>{throw Error('去嵌入沒有這三個誤差')})(),sw=workedSwitching(job,f);
  return {hz,band:all,rows:{},text:{m11:polar(raw[0][0]),...(raw.length>1?{m21:polar(raw[1][0]),m12:polar(raw[0][1]),m22:polar(raw[1][1])}:{}),...named(box),...(sw?{gf:polar(sw[0]),gr:polar(sw[1])}:{})}};
 }
 if(job.method==='sol'){const w=workedOnePort(job,f),s=w.standards;return {hz:w.hz,band:all,rows:{},text:{ms:polar(s.short.read),mo:polar(s.open.read),ml:polar(s.load.read),gs:polar(s.short.known),go:polar(s.open.known),gl:polar(s.load.known),...named(w.box),raw:polar(w.raw),done:polar(w.corrected),z:rect(impedance(w.corrected,z0),'Ω')}}}
 if(job.method==='solt'){const w=workedTwoPort(job,f);return {hz:w.hz,band:all,rows:{},text:{...named(w.left.box),...named(w.right.box,'2'),elf:polar(w.forward.loadMatch),elr:polar(w.reverse.loadMatch),etf:polar(w.forward.tracking),etr:polar(w.reverse.tracking),...before(w.raw,w.corrected),...(w.thru?{t21:polar(w.thru[1][0]),t12:polar(w.thru[0][1]),t11:polar(w.thru[0][0])}:{})}}}
 if(job.method==='lrm'||job.method==='lrrm'){
  const w=workedReflects(job,f),{short:s,other:o,match:m,load}=w,turned=(y:Complex)=>div(sub(one,y),add(one,y));
  return {hz:w.hz,band:all,rows:{},plane:{pairs:[s.left,s.moved,o.left,o.moved],...(job.method==='lrrm'?{load:w.loadReading}:{}),short:w.closed,open:w.open},text:{ws:polar(s.left),m2s:polar(s.right),zs:polar(s.moved),wo:polar(o.left),m2o:polar(o.right),zo:polar(w.own&&o===m?w.own:o.moved),wl:polar(m.left),m2l:polar(m.right),zl:polar(w.own??m.moved),...(w.own?{zlc:polar(m.moved)}:{}),alpha:polar(w.alpha),beta:polar(w.beta),gamma:polar(w.gamma),...(w.misfit===undefined?{}:{misfit:percent(w.misfit)}),closed:polar(w.closed),open:polar(w.open),
   ...(load.given?{}:{ohms:ohms(load.ohms)+(load.assumed?'（沒有填）':'')}),...(load.given?{load1:polar(turned(w.loads[0])),load2:polar(turned(w.loads[1]))}:load.line?{load1:partsText(load.ohms,load.line.parts[0]),load2:partsText(load.ohms,load.line.parts[1]),lineBand:span(load.from,load.to),lineMisfit:percent(load.line.misfit)}:{henries:quantity(load.henries,'H',3)+(load.henries<0?'（偏電容）':''),band:load.points?span(load.from,load.to):'—'}),
   yl:rect(w.loadAdmittance,'',3),...(w.own?{yl2:rect(w.loads[1],'',3)}:{}),ml:polar(w.loadReading),shortIs:looksLike(w.shortAdmittance,w.hz,z0),openIs:looksLike(w.otherAdmittance,w.hz,z0),...before(w.raw,w.corrected),series:rect(through(w.corrected,z0),'Ω')}};
 }
 if(job.method==='deembed'||job.method==='split'){const w=workedFixture(job,f);return {hz:w.hz,band:all,rows:{},text:{...(w.cut?{cutOhms:ohms(w.cut.ohms),cutDelay:ps(w.cut.seconds)}:{}),l21:polar(w.left[1][0]),l11:polar(w.left[0][0]),r21:polar(w.right[1][0]),r22:polar(w.right[1][1]),...before(w.raw,w.corrected)}}}
 const own=lineOf(job),line:Record<string,string>=typeof own==='object'?{zc:ohms(own.ohms),zc1:ohms(own.ports[0]),zc2:ohms(own.ports[1]),zl:ohms(own.load.ohms)+(own.load.assumed?'（沒有填）':''),zl1:partsText(own.load.ohms,own.parts[0]),zl2:partsText(own.load.ohms,own.parts[1]),zcMisfit:percent(own.misfit),zcBand:span(own.from,own.to)}:{};
 const reflects=(g:Complex,hz:number)=>({reflect:polar(g),reflectIs:looksLike(div(sub(one,g),add(one,g)),hz,z0)});
 if(job.method==='trl'){const w=workedLine(job,f);return {hz:w.hz,band:all,rows:{},text:{l1:polar(w.transmission),l2:polar(w.other),product:polar(mul(w.transmission,w.other)),longer:mm(w.longer),degrees:`${w.degrees.toFixed(1)}°`,...line,...(job.timed?timedLine(w,w.gamma):isLine(w.gamma,w.hz)),pg:polar(w.leftReflect),gp:polar(w.rightReflect),...reflects(w.reflect,w.hz),...before(w.raw,w.corrected)}}}
 if(!('lines' in job))throw Error('沒有這個方法');const w=workedLines(job,f);return {hz:w.hz,band:all,rows:{lengths:w.lengths.map((l,i)=>[lineName(i),job.timed?late(l):mm(l)] as const),misses:w.misses.map((m,i)=>[lineName(i),size(m,2)] as const),shares:w.weights.map((m,i)=>[lineName(i),m.toFixed(2)] as const)},text:{longer:mm(w.pair.longer),trace:rect(w.pair.trace,'',3),expected:rect(w.pair.expected,'',3),...line,...(job.timed?timedLine(w.pair,w.gamma):isLine(w.gamma,w.hz)),...reflects(w.reflect,w.hz),...before(w.raw,w.corrected)}};
}
/** What the calibration of the analyzer left out. */
export function adapterValues(state:InstrumentState,q:{readonly check:AdapterCheck;readonly files:readonly {readonly name:string;readonly judged:{readonly fate:string}}[]},f:number):Shown{
 const w=workedAdapter(state,f),a=q.check.adapter,k=Array.from(state.freqHz).indexOf(w.hz),t={re:a.t[2*k],im:a.t[2*k+1]},none=!!a.odd||a.none,taken=none?0:q.files.filter(x=>x.judged.fate==='taken').length,own=sqrt(w.square),flat=own.re*t.re+own.im*t.im<0?scale(own,-1):own,ends=a.whole?.reflects.map(percent);
 return {hz:w.hz,band:[state.freqHz.at(0)!,state.freqHz.at(state.freqHz.length-1)!],rows:{},text:{tracks:polar(w.tracks),paths:polar(w.paths),square:polar(w.square),other:String(Number(w.other.toPrecision(2))),t:polar(flat),r1:ends?.[0]??'不知道',r2:ends?.[1]??'不知道',ends:ends?'有':'沒有選',delay:ps(a.seconds),loss:`${minus(a.lossDb.toFixed(2))} dB`,bend:a.bend<1.7e-4?'小於 0.01°':`${Number((a.bend*180/Math.PI).toPrecision(2))}°`,flip:`${(a.flip*180/Math.PI).toFixed(0)}°`,taken:`${taken} 個`,kept:`${q.files.length-taken} 個`}};
}
/** The part between the ports, and its pads once they have been worked out. */
export function partValues(outcome:Outcome,f:number,pads?:PadsFound):Shown{
 const n:NetworkView=pads?.raw??outcomeNetwork(outcome),w=workedPart(n,f),p=seriesPart(n),to=(y:Complex)=>rect(scale(y,1e3),'mS'),part=(m:NetworkView|undefined)=>{const q=m&&seriesPart(m);return q?partCells(q).filter(t=>t!=='—').join('，'):'量不到'};
 const text:Record<string,string>={s21:polar(w.s[1][0]),s11:polar(w.s[0][0]),z:rect(w.impedance,'Ω'),y1:to(w.shunt[0]),y2:to(w.shunt[1]),ceff:quantity(w.farads,'F')};
 if(p){const srf=p.resonanceHz;Object.assign(text,{c:p.farads===undefined?'量不到':quantity(p.farads,'F'),l:quantity(p.henries,'H'),r:ohms(p.ohms),to:'到 '+hertz(p.to),misfit:percent(p.misfit),srf:srf===undefined?'頻率範圍內沒有':hertz(srf),srfLC:p.farads===undefined||p.henries<=0?'量不到':hertz(1/(TAU*Math.sqrt(p.farads*p.henries)))})}
 if(pads){const b=pads.bridged,to='到 '+hertz(pads.to),l=pads.henries===undefined?'量不到':quantity(pads.henries,'H',3);
  Object.assign(text,{before:part(pads.raw),...(pads.open?{opened:part(pads.open)}:{}),...(pads.both?{bare:part(pads.both)}:{})},b?{half:quantity(b.farads,'F',3),both:l,below:to,uneven:b.uneven.toFixed(3),apart:spread(b).map(([hz,d])=>`${hertz(hz)} 以下 ${d.toFixed(3)}`).join('，'),...(pads.bridgeHenries===undefined?{}:{bridge:quantity(pads.bridgeHenries,'H',3)})}
   :{c1:quantity(pads.farads[0],'F',3),c2:quantity(pads.farads[1],'F',3),cKind:pads.cKind,cTo:to,l,...(pads.henries===undefined?{}:{lKind:pads.lKind})});
  if(b)delete text.l}
 return {hz:w.hz,band:band(Array.from(n.freqHz)),rows:{},text};
}
/** How far every method is from the one with the lines. */
export function comparisonValues(list:readonly {readonly key:string;readonly name:string}[],d:Comparison,top=d.top):Shown{
 const name=(r:Compared|undefined)=>r?(list.find(c=>c.key===r.key)?.name??r.key).replace('　',' '):'沒有',near=closest(d,top),held=d.rows.filter(r=>r.deviation),most=largest(near?.deviation,top);
 return {rows:{most:held.map(r=>{const e=largest(r.deviation,top);return [name(r),e===undefined?'比不出來':percent(e)] as const}),shown:held.map(r=>{const k=worst(r.deviation,top);return [name(r),k===undefined?'比不出來':`${reading(r.deviation!.shown[k])}，剩 ${percent(r.deviation!.rest(k))}`] as const}),moves:held.map(r=>{const k=worst(r.deviation,top),e=k===undefined?undefined:floorAt(d.floor,r.deviation!.hz[k]);return [name(r),e===undefined?'不知道':percent(e)] as const}),planes:held.map(r=>[name(r),minus(`${Number((r.deviation!.seconds*1e12).toFixed(2))} ps`)] as const)},text:{benchmark:name(d.rows.find(r=>r.key===d.benchmark)),near:name(near),error:most===undefined?'沒有':percent(most),top:d.top?hertz(top):'沒有',lines:d.floor?.lines?`${d.floor.lines} 條`:'線不夠多',reflect:d.floor?.reflect?d.floor.reflect==='short'?'短路':'開路':'沒有'}};
}
/** Steps of 1, 2 and 5 inside a band. */
export function steps([low,high]:readonly [number,number]):number[]{const out:number[]=[];for(let e=Math.floor(Math.log10(Math.max(1,low)));e<=Math.log10(high);e++)for(const m of [1,2,5]){const f=m*10**e;if(f>=low*.999&&f<=high*1.001)out.push(f)}return out.length?out:[low]}
