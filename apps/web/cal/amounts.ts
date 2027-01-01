import {NONE,type Compared} from '../../../packages/calibration/compare';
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
export const partCells=(p:SeriesPart|undefined):string[]=>p?[p.farads===undefined?'—':quantity(p.farads,'F'),quantity(p.henries,'H'),ohms(p.ohms)]:['—','—','—'];
export const percent=(v:number)=>v<NONE?'小於 0.01 %':`${Number((v*100).toPrecision(2))} %`,giga=(hz:number)=>`${Number((hz/1e9).toPrecision(3))} GHz`;
/** Where a method stops being checked, in the words used everywhere. */
export const limitText=(c:Compared|undefined):string=>!c?.check?'沒有線可以驗證':c.check.whole?`整段到 ${giga(c.check.limit)} 都通過驗證`:c.check.limit?`${giga(c.check.limit)} 以上沒通過驗證`:'沒有一段通過驗證';
