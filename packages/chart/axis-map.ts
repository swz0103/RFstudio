/** Where a value stands along an axis. Drawing, cursor, zoom and legend placement all use this one mapping, so an
 * axis that runs backwards or leaves out a part behaves the same everywhere. Values are in axis space (log10 on a
 * logarithmic axis); positions run from 0 (left or bottom) to 1. */
import type {Axis} from '../model/plot';
import {linearCoordinate} from './coordinate';
import {transform} from './settings';
export type AxisRange=readonly [number,number];
export interface AxisMap{
 at(value:number):number;from(position:number):number;
 /** The parts that are drawn, in rising order of value; `share` is the part of the axis each one takes. */
 readonly parts:readonly {readonly lo:number;readonly hi:number;readonly share:number}[];
 /** Positions between which nothing is drawn. */readonly gap?:AxisRange;
}
/** Part of the axis the blank of a break takes. */
export const BREAK_GAP=.02;
/** The break in axis space when it lies inside the range; one outside of it changes nothing. */
export function breakIn([lo,hi]:AxisRange,axis:Axis):AxisRange|undefined{
 if(!axis.break)return undefined;const a=transform(axis.break.from,axis),b=transform(axis.break.to,axis),least=(hi-lo)*1e-6;
 return a-lo>least&&hi-b>least&&b>a?[a,b]:undefined;
}
export function axisMap(range:AxisRange,axis:Axis):AxisMap{
 const [lo,hi]=range,cut=breakIn(range,axis),turn=(t:number)=>axis.reversed?1-t:t;
 if(!cut)return {at:v=>turn(linearCoordinate(v,lo,hi,0,1)),from:t=>lo+turn(t)*(hi-lo),parts:[{lo,hi,share:1}]};
 // Both parts stay readable however different their lengths are.
 // What is left out runs along the middle of the blank, so a curve leaves the frame of a part squarely.
 const inner=(q:number)=>.35+.3*q,outer=(q:number)=>Math.max(0,Math.min(1,(q-.35)/.3)),[a,b]=cut,left=Math.max(.2,Math.min(.8,(a-lo)/(a-lo+hi-b)))*(1-BREAK_GAP),end=left+BREAK_GAP;
 return {
  at:v=>turn(v<=a?(v-lo)/(a-lo)*left:v>=b?end+(v-b)/(hi-b)*(1-end):left+inner((v-a)/(b-a))*BREAK_GAP),
  from:p=>{const t=turn(p);return t<=left?lo+t/left*(a-lo):t>=end?b+(t-end)/(1-end)*(hi-b):a+outer((t-left)/BREAK_GAP)*(b-a)},
  parts:[{lo,hi:a,share:left},{lo:b,hi,share:1-end}],gap:axis.reversed?[1-end,1-left]:[left,end]
 };
}
