import {largest,type Compared} from '../../../packages/calibration/compare';
import type {Outcome} from '../../../packages/calibration/workflow';
import type {LoadValue} from '../../../packages/calibration/reflect-match';
import type {LoadParts} from '../../../packages/calibration/line-impedance';
import type {SeriesPart} from '../../../packages/calibration/series-part';
/* Values in words, the same wherever a calibration is shown. */
/** A number with its unit in steps of a thousand. */
export function quantity(v:number,unit:string,digits=4):string{
 if(!Number.isFinite(v))return '—';const steps=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p'],[1e-15,'f']] as const,[by,letter]=steps.find(([s])=>Math.abs(v)>=s*.99995)??(v?steps[8]:steps[3]);
 return `${Number((v/by).toPrecision(digits))}`.replace('-','−')+' '+letter+unit;
}
/** Resistances stay in ohms, however small they are. */
export const ohms=(v:number)=>v.toFixed(Math.abs(v)<10?2:1).replace('-','−')+' Ω';
/** How much longer than the thru lines are, when only the time is known. */
export const longer=(seconds:number|readonly number[])=>{const all=[seconds].flat() as number[];return `比直通${all.every(t=>t<0)?'短':'長'} ${all.map(t=>(all.every(q=>q<0)?-t*1e12:t*1e12).toFixed(1).replace('-','−')).join('、')} ps`};
/** A load whose reactance is a capacitance comes out with an inductance below zero. */
export const loadText=(l:{readonly ohms:number;readonly henries:number},digits=3)=>`${ohms(l.ohms)} 串聯 ${quantity(l.henries,'H',digits)}${l.henries<0?'（偏電容）':''}`;
/** A femtohenry or an attofarad turns the reflection by less than 2e-5 even at 100 GHz: what a fit leaves below that is nothing. */
const something=(v:number,least:number)=>Math.abs(v)<least?0:v;
/** The same with what else was found in a load, when the whole reflection was used. */
export const partsText=(ohm:number,l:LoadParts)=>`${ohms(ohm)} 串聯 ${quantity(something(l.henries,1e-15),'H',3)}、並聯 ${quantity(something(l.farads,1e-18),'F',3)}${l.line?`，前面有 ${ohms(l.line.ohms)} 的線 ${quantity(l.line.seconds,'s',2)}`:''}`;
/** Either of them, or what files say, for the loads of LRM and LRRM. */
export const loadWords=(l:LoadValue,digits=3)=>l.given?'照檔案的值':l.line?l.line.parts.map((p,k)=>`埠 ${k+1} 是 ${partsText(l.ohms,p)}`).join('；'):loadText(l,digits);
export const partCells=(p:SeriesPart|undefined):string[]=>p?[p.farads===undefined?'—':quantity(p.farads,'F'),quantity(p.henries,'H'),ohms(p.ohms)]:['—','—','—'];
/** What the spare equation of a known thru says (`spareSummary`), in words. A delay below half a thousandth of a ps is none. */
export const spareText=(q:{readonly worst:number;readonly seconds?:number}):string=>`直通多出一條式子可以檢查：最多差 ${percent(q.worst)}${q.seconds===undefined?'，直通和短路、開路的定義對不起來':Math.abs(q.seconds)<5e-16?'':`，像是直通的定義${q.seconds>0?'長':'短'}了 ${Number((Math.abs(q.seconds)*1e12).toPrecision(2))} ps，或短路、開路${q.seconds>0?'短':'長'}了這麼多`}`;
/** The same for several thrus, `pairs` naming them, with the one that fits worst first; then what those that meet at a port say about its load match. */
export function sparesText(pairs:readonly string[],all:readonly ({readonly worst:number;readonly seconds?:number}|undefined)[],loads:Outcome['loads']):string[]{
 const list=all.flatMap((q,k)=>q?[{q,name:pairs[k]}]:[]).sort((a,b)=>b.q.worst-a.q.worst);if(!list.length)return [];const [{q,name},...rest]=list;
 return [spareText(q).replace('直通多出一條式子可以檢查：',`每條已知的直通多出一條式子可以檢查：${name} `)+(rest.length?`；${rest.map(r=>`${r.name} ${percent(r.q.worst)}`).join('、')}`:''),
  ...(loads??[]).map(l=>`埠 ${l.port+1} 的負載匹配，碰到它的已知直通各算一次，最多差 ${l.most<5e-5?'小於 0.0001':Number(l.most.toPrecision(2))}（${giga(l.hz)}）${l.thru===undefined||l.most<5e-5?'':`；離其他直通最遠的是 ${pairs[l.thru]}`}`)];
}
/** Files have four or five digits, so nothing smaller is told apart: only the wording changes there. */
export const percent=(v:number)=>v===Infinity?'沒有上限':v<1e-4?'小於 0.01 %':`${Number((v*100).toPrecision(2))} %`,giga=(hz:number)=>`${Number((hz/1e9).toPrecision(3))} GHz`;
/** How far the boards of the two ports are apart after LRRM, as differences of their reflections. */
export const apartText=(q:NonNullable<Outcome['apart']>)=>`左右兩埠的板子最多差：${([['short','短路'],['open','開路'],['load','匹配']] as const).map(([k,name])=>`${name} ${q[k].most<5e-5?'小於 0.0001':Number(q[k].most.toPrecision(2))}${q[k].most<5e-5?'':`（${giga(q[k].hz)}）`}`).join('、')}；0 是完全一樣`;
export const atMost=(v:number)=>v===Infinity?'會差多少沒有上限':v<1e-4?'差不到 0.01 %':'最多差 '+percent(v);
/** An impedance with its reactance. */
export const reading=(z:{readonly re:number;readonly im:number})=>{const d=Math.hypot(z.re,z.im)<1000?1:0,x=Math.abs(z.im).toFixed(d);return `${z.re.toFixed(d).replace('-','−')}${Number(x)?` ${z.im<0?'−':'+'} j${x}`:''} Ω`};
/** What the lines say about a method, in the words used everywhere. */
export function againstText(c:Compared,benchmark:string,top:number):string|undefined{const e=largest(c.deviation,top);return e===undefined?undefined:`和 ${benchmark} 比，到 ${giga(top)} ${atMost(e)}`}
