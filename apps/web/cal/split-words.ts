import {CROWDED} from '../../../packages/calibration/fixture-split';
import type {Outcome} from '../../../packages/calibration/workflow';
import {frequencyRange} from '../files';
import {picoseconds} from './adapter';
/* How good the split of a thru board is, in words. The levels are those of IEEE 370, as in scikit-rf 2.0.0. */
/** Above this share IEEE 370 calls a file good. */
export const PASSIVE=99.9;
const level=(p:number)=>p>PASSIVE?'好':p>99?'可以接受':p>80?'不確定':'差';
export const passivityShare=(p:number)=>`${p>99.99?'99.99% 以上':Number(p.toPrecision(4))+'%'}（${level(p)}）`;
/** Above this one, splitting both modes on their own is no longer backed by measurements (Rother et al. 2023 and 2024, fixture-split.ts). */
const MIXED=-30,db=(v:number)=>20*Math.log10(v);
export function splitNotes(o:Outcome):string[]{
 const q=o.cut?.quality,passive=q?.passive??o.halfPassive;
 return passive===undefined?[]:[...(o.halfSeconds===undefined?[]:[`直通板全長延遲 ${o.halfSeconds<0?'−':''}${picoseconds(o.halfSeconds)}`]),`治具兩半的被動性 ${passivityShare(passive)}${q?`；反射的誤差在治具內側最多放大 ${q.growth.toPrecision(2)} 倍`:''}`];
}
/** Reasons to doubt the split. `unequal` turns to the way that does not take the halves as equal, where there is one. */
export function splitDoubts(o:Outcome,unequal?:()=>void):{say:string;fix?:{label:string;run:()=>void}}[]{
 const q=o.cut?.quality,loud=q?.loud??[],mixed=q?.conversion===undefined?-Infinity:db(q.conversion);
 const cut=o.cut,early=o.halfSeconds!==undefined&&-o.halfSeconds*o.rows[o.rows.length-1].hz>.25;
 return [...(cut&&cut.crowding>CROWDED?[{say:`頻率間隔太大，左右兩半會混在一起。間隔要小到現在的 ${Math.floor(100*CROWDED/cut.crowding)}% 以下，請重新量直通板`}]:[]),
  ...(early?[{say:'直通板的延遲算出來是負的：頻率間隔太大，看不出相位轉了幾圈，或參考面不在板子兩端'}]:[]),
  ...(loud.length?[{say:`直通板在 ${frequencyRange(loud[0],loud[loud.length-1])} 之間有 ${loud.length} 點反射比穿透大，這些頻率分不準`}]:[]),
  ...(mixed>MIXED?[{say:`直通板的差模與共模會互相轉換，最大 ${mixed.toFixed(0).replace('-','−')} dB；超過 −30 dB 時，兩個模態分開算就不可靠`}]:[]),
  ...(!q&&o.halfPassive!==undefined&&o.halfPassive<=80?[{say:`當作左右一樣時，分出來的治具會放大訊號，被動性只有 ${passivityShare(o.halfPassive)}，左右多半不一樣`,...(unequal?{fix:{label:'當作左右不一樣再算',run:unequal}}:{})}]:[])];
}
