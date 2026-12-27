import type {Appearance} from '../model/appearance';
import type {Curve} from '../model/curve';
import {defaults,type Plot} from '../model/plot';
import type {DisplaySize} from '../model/plot-geometry';
import {axisDecoration,marksOutside,scaleOf,sideName} from '../model/appearance';
import {labelWidth,linearTicks,ticksOf} from './axes';
import {mapRange} from './extras';
import {viewport} from './viewport';
/** Intervals to aim for on the axes of a figure that is laid out for a page. */
export const tightTarget=(height:number)=>Math.max(5,Math.min(8,Math.round(height/90)));
/** Width of a number in the chart fonts; a shade more than the widest of them needs. */
export const numberWidth=labelWidth;
/** Room beside the plot for the longest number of each Y axis and the axis name next to it. */
export function axisGutter(p:Plot,curves:readonly Curve[],size:DisplaySize,a:Appearance):{left:number;right:number}{
 const cfg=p.settings??defaults(),v=viewport(p,[...curves],size),{height:h,top:t,bottom:b}=v.layout,o=axisDecoration(a),out=(k:'left'|'right')=>marksOutside(a,k)?6:0;
 // An open chart has its axis names above the plot instead of beside the numbers.
 const need=(labels:readonly string[],k:'left'|'right'='right')=>(o.open?16:out(k)+sideName(a)+16+Math.ceil(a.fontSize*scaleOf(a,'names')*.25))+Math.max(0,...labels.map(s=>numberWidth(s,a.fontSize*scaleOf(a,'ticks'))));
 const of=(k:'left'|'right')=>{const x=ticksOf(v[k],cfg[k],0,tightTarget(h-t-b));return need(x.labels.map((s,i)=>x.decades&&Math.abs(x.major[i])>=3?'1000':s),k)};
 const map=curves.find(c=>c.map&&!c.hidden)?.map;
 // The colour key: ten pixels away, ten wide, and its numbers.
 const right=map?need(linearTicks(...mapRange(map.grid,map),0,Math.max(3,Math.min(7,Math.round((h-t-b)/60)))).labels)+(o.open?30:12):v.dual?of('right'):10+Math.ceil(Math.max(0,...ticksOf(v.x,cfg.x,0,tightTarget(h-t-b)).labels.slice(-1).map(s=>numberWidth(s,a.fontSize*scaleOf(a,'ticks'))))/2);
 return {left:of('left'),right};
}
