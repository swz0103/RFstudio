import type {Appearance} from '../model/appearance';
import type {Curve} from '../model/curve';
import {defaults,type Plot} from '../model/plot';
import type {DisplaySize} from '../model/plot-geometry';
import {axisDecoration} from '../model/appearance';
import {linearTicks,axisTicks} from './axes';
import {mapRange} from './extras';
import {viewport} from './viewport';
/** Intervals to aim for on the axes of a figure that is laid out for a page. */
export const tightTarget=(height:number)=>Math.max(5,Math.min(8,Math.round(height/90)));
/** Width of a number in the chart fonts; a shade more than the widest of them needs. */
export const numberWidth=(text:string,size:number)=>[...text].reduce((w,c)=>w+(c==='.'?.32:c==='-'?.5:c==='E'?.7:.64),0)*size;
/** Room beside the plot for the longest number of each Y axis and the axis name next to it. */
export function axisGutter(p:Plot,curves:readonly Curve[],size:DisplaySize,a:Appearance):{left:number;right:number}{
 const cfg=p.settings??defaults(),v=viewport(p,[...curves],size),{height:h,top:t,bottom:b}=v.layout,o=axisDecoration(a),out=o.tickDirection==='in'?0:6;
 // An open chart has its axis names above the plot instead of beside the numbers.
 const need=(labels:readonly string[])=>(o.open?16:out+38)+Math.max(0,...labels.map(s=>numberWidth(s,a.fontSize)));
 const of=(k:'left'|'right')=>{const x=axisTicks(v[k][0],v[k][1],cfg[k].scale,0,tightTarget(h-t-b));return need(x.labels.map((s,i)=>x.decades&&Math.abs(x.major[i])>=3?'1000':s))};
 const map=curves.find(c=>c.map&&!c.hidden)?.map;
 // The colour key: ten pixels away, ten wide, and its numbers.
 const right=map?need(linearTicks(...mapRange(map.grid,map.colors),0,Math.max(3,Math.min(7,Math.round((h-t-b)/60)))).labels)+(o.open?30:12):v.dual?of('right'):0;
 return {left:of('left'),right};
}
