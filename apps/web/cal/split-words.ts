import type {Outcome} from '../../../packages/calibration/workflow';
import {frequencyRange} from '../files';
/* How good the split of a thru board is, in words. The levels are those of IEEE 370, as in scikit-rf 2.0.0. */
const level=(p:number)=>p>99.9?'好':p>99?'可以接受':p>80?'不確定':'差';
export const passivityShare=(p:number)=>`${p>99.99?'99.99% 以上':Number(p.toPrecision(4))+'%'}（${level(p)}）`;
/** Above this one, splitting both modes on their own is no longer backed by measurements (Rother et al. 2023 and 2024, fixture-split.ts). */
const MIXED=-30,db=(v:number)=>20*Math.log10(v);
export function splitNotes(o:Outcome):string[]{
 const q=o.cut?.quality,passive=q?.passive??o.halfPassive;
 return passive===undefined?[]:[`治具兩半的被動性 ${passivityShare(passive)}${q?`；反射的誤差在治具內側最多放大 ${q.growth.toPrecision(2)} 倍`:''}`];
}
/** Reasons to doubt the split. `unequal` turns to the way that does not take the halves as equal, where there is one. */
export function splitDoubts(o:Outcome,unequal?:()=>void):{say:string;fix?:{label:string;run:()=>void}}[]{
 const q=o.cut?.quality,loud=q?.loud??[],mixed=q?.conversion===undefined?-Infinity:db(q.conversion);
 return [...(loud.length?[{say:`直通板在 ${frequencyRange(loud[0],loud[loud.length-1])} 之間有 ${loud.length} 點反射比穿透大，這些頻率分不準`}]:[]),
  ...(mixed>MIXED?[{say:`直通板的差模與共模會互相轉換，最大 ${mixed.toFixed(0).replace('-','−')} dB；超過 −30 dB 時，兩個模態分開算就不可靠`}]:[]),
  ...(!q&&o.halfPassive!==undefined&&o.halfPassive<=80?[{say:`當作左右一樣時，分出來的治具會放大訊號，被動性只有 ${passivityShare(o.halfPassive)}，左右多半不一樣`,...(unequal?{fix:{label:'當作左右不一樣再算',run:unequal}}:{})}]:[])];
}
