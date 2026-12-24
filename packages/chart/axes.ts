/** Publication-style (Origin-like) axis maths and drawing for XY plots.
 * Pure functions: no DOM, used by the renderer, export and tests alike. */
import {axisDecoration,type Appearance} from '../model/appearance';
import type {Scale} from '../model/plot';

export interface Ticks {major:number[];minor:number[];labels:string[];decades?:boolean}

/** 1-2-5 step for a span split into roughly `target` intervals. */
export function niceStep(span:number,target=6):number{
 if(!Number.isFinite(span)||span<=0||!Number.isFinite(target)||target<1)throw Error('刻度範圍錯誤');
 const raw=span/target,mag=10**Math.floor(Math.log10(raw)),n=raw/mag;
 return (n<1.5?1:n<3?2:n<7?5:10)*mag;
}
const clean=(v:number,step:number)=>Math.abs(v)<step*1e-9?0:Number(v.toPrecision(12));
/** Tick label without floating-point noise; very large/small values use compact E notation. */
export function formatTick(v:number):string{
 if(!Number.isFinite(v))return '';
 if(v===0||Object.is(v,-0))return '0';
 const a=Math.abs(v);
 if(a>=1e6||a<1e-4){const [m,e]=Number(v.toPrecision(10)).toExponential().split('e');return `${Number(Number(m).toPrecision(6))}E${Number(e)}`}
 return String(Number(v.toPrecision(10)));
}
/** Major ticks at multiples of a 1-2-5 step inside [lo,hi]; `minor` ticks evenly split each major interval. */
export function linearTicks(lo:number,hi:number,minorCount=1,target=6):Ticks{
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo)throw Error('刻度範圍錯誤');
 if(!Number.isInteger(minorCount)||minorCount<0||minorCount>9)throw Error('次刻度數錯誤');
 const step=niceStep(hi-lo,target),eps=step*1e-9,major:number[]=[],minor:number[]=[];
 const first=Math.ceil((lo-eps)/step);
 for(let k=first;k*step<=hi+eps&&major.length<1000;k++)major.push(clean(k*step,step));
 if(minorCount){const sub=step/(minorCount+1);for(let k=first-1;(k*step)<=hi+eps&&minor.length<10000;k++)for(let j=1;j<=minorCount;j++){const v=k*step+j*sub;if(v>=lo-eps&&v<=hi+eps)minor.push(clean(v,step))}}
 return {major,minor,labels:major.map(formatTick)};
}
/** Log axis ticks in transformed (log10) space. Whole decades are majors with 2…9 minors when the range
 * spans at least one decade; narrower ranges use 1-2-5 ticks of the underlying values. */
export function logTicks(lo:number,hi:number,minorCount=1):Ticks{
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo)throw Error('刻度範圍錯誤');
 const eps=1e-9;
 if(hi-lo>=1-eps&&Math.floor(hi+eps)-Math.ceil(lo-eps)>=1){
  const span=hi-lo,step=span<=8?1:Math.ceil(niceStep(span,8));
  const major:number[]=[],minor:number[]=[];
  for(let d=Math.ceil((lo-eps)/step)*step;d<=hi+eps&&major.length<400;d+=step)major.push(d+0);
  if(minorCount>0){
   if(step===1){for(let d=Math.floor(lo);d<=Math.ceil(hi);d++)for(let k=2;k<=9;k++){const v=d+Math.log10(k);if(v>=lo-eps&&v<=hi+eps)minor.push(v)}}
   else for(let d=Math.floor(lo);d<=Math.ceil(hi);d++)if(d%step!==0&&d>=lo-eps&&d<=hi+eps)minor.push(d);
  }
  return {major,minor,labels:major.map(d=>formatTick(10**d)),decades:true};
 }
 const a=10**lo,b=10**hi,t=linearTicks(a,b,minorCount,5);
 const keep=(v:number)=>v>0;
 const major=t.major.filter(keep),minor=t.minor.filter(keep);
 return {major:major.map(Math.log10),minor:minor.map(Math.log10),labels:major.map(formatTick)};
}
export function axisTicks(lo:number,hi:number,scale:Scale,minorCount:number,target=6):Ticks{return scale==='log'?logTicks(lo,hi,minorCount):linearTicks(lo,hi,minorCount,target)}

export interface FrameBox {left:number;right:number;top:number;bottom:number}
export interface AxisSpec {domain:[number,number];scale:Scale}
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
/** Draws frame, major/minor tick marks, tick labels and optional major grid.
 * `wrap` lets the editor mark tick labels as clickable without changing the exported drawing.
 * `box` is in SVG pixel coordinates (left<right, top<bottom). */
export function renderScientificAxes(box:FrameBox,x:AxisSpec,left:AxisSpec,right:AxisSpec|null,a:Appearance,wrap:(axis:'x'|'left'|'right',markup:string)=>string=(_,markup)=>markup,target=6):string{
 const o=axisDecoration(a),{left:l,right:r,top:t,bottom:b}=box,MAJ=6,MIN=3.5;
 const px=(v:number)=>l+(v-x.domain[0])/(x.domain[1]-x.domain[0])*(r-l);
 const py=(v:number,s:AxisSpec)=>b-(v-s.domain[0])/(s.domain[1]-s.domain[0])*(b-t);
 const tx=axisTicks(x.domain[0],x.domain[1],x.scale,o.minorTicks,target),ty=axisTicks(left.domain[0],left.domain[1],left.scale,o.minorTicks,target),tr=right?axisTicks(right.domain[0],right.domain[1],right.scale,o.minorTicks,target):null;
 // inward = into the plot area; `dir` is +1 for an outward normal pointing down/right.
 const span=(len:number)=>o.tickDirection==='in'?[-len,0]:o.tickDirection==='out'?[0,len]:[-len,len];
 const out=o.tickDirection==='in'?0:MAJ;
 let grid='',ticks='',labels='';
 const fmt=(n:number)=>Number(n.toFixed(2));
 const hTick=(xp:number,y:number,len:number,down:boolean)=>{const [a0,a1]=span(len);const s=down?1:-1;return `M${fmt(xp)} ${fmt(y+s*a0)}V${fmt(y+s*a1)}`};
 const vTick=(yp:number,xx:number,len:number,rightward:boolean)=>{const [a0,a1]=span(len);const s=rightward?1:-1;return `M${fmt(xx+s*a0)} ${fmt(yp)}H${fmt(xx+s*a1)}`};
 const inside=(v:number,lo:number,hi:number)=>v>=lo-.01&&v<=hi+.01;
 for(const [i,v] of tx.major.entries()){const xp=px(v);if(!inside(xp,l,r))continue;if(a.grid&&!o.open)grid+=`M${fmt(xp)} ${t}V${b}`;if(!o.open)ticks+=hTick(xp,b,MAJ,true);if(o.frame)ticks+=hTick(xp,t,MAJ,false);if(o.open)ticks+=`M${fmt(xp)} ${b}V${b+5}`;labels+=wrap('x',tickLabel(xp,b+out+(o.open?21:15),tx.labels[i],'middle',tx.decades?Math.round(v):undefined))}
 for(const v of tx.minor){const xp=px(v);if(!inside(xp,l,r))continue;ticks+=hTick(xp,b,MIN,true);if(o.frame)ticks+=hTick(xp,t,MIN,false)}
 for(const [i,v] of ty.major.entries()){const yp=py(v,left);if(!inside(yp,t,b))continue;if(a.grid)grid+=`M${l} ${fmt(yp)}H${r}`;if(!o.open)ticks+=vTick(yp,l,MAJ,false);if(o.frame&&!tr)ticks+=vTick(yp,r,MAJ,true);if(o.open)ticks+=`M${l} ${fmt(yp)}H${l-5}`;labels+=wrap('left',tickLabel(l-out-(o.open?12:6),yp+4.5-(o.open?0:.5),ty.labels[i],'end',ty.decades?Math.round(v):undefined))}
 for(const v of ty.minor){const yp=py(v,left);if(!inside(yp,t,b))continue;ticks+=vTick(yp,l,MIN,false);if(o.frame&&!tr)ticks+=vTick(yp,r,MIN,true)}
 if(tr&&right){for(const [i,v] of tr.major.entries()){const yp=py(v,right);if(!inside(yp,t,b))continue;if(!o.open)ticks+=vTick(yp,r,MAJ,true);if(o.open)ticks+=`M${r} ${fmt(yp)}H${r+5}`;labels+=wrap('right',tickLabel(r+out+(o.open?12:6),yp+4,tr.labels[i],'start',tr.decades?Math.round(v):undefined))}for(const v of tr.minor){const yp=py(v,right);if(inside(yp,t,b))ticks+=vTick(yp,r,MIN,true)}}
 const frame=o.open?`<path d="M${l} ${t}V${b}H${r}${right?`V${t}`:''}" fill="none" stroke="${a.axisColor}" stroke-width="1"/>`:o.frame?`<rect x="${l}" y="${t}" width="${r-l}" height="${b-t}" fill="none" stroke="${a.axisColor}" stroke-width="1.3"/>`:`<path d="M${l} ${t}V${b}H${r}${right?`V${t}`:''}" fill="none" stroke="${a.axisColor}" stroke-width="1.3"/>`;
 return `<g data-axes="scientific">${grid?`<path d="${grid}" stroke="${a.gridColor}" stroke-width=".7" fill="none"/>`:''}${frame}<path d="${ticks}" stroke="${a.axisColor}" stroke-width="1" fill="none"/>${labels}</g>`;
}
/** Decade labels beyond ±2 use 10ⁿ with a superscript exponent, like publication plots. */
function tickLabel(x:number,y:number,label:string,anchor:string,decade?:number):string{
 if(decade!==undefined&&Math.abs(decade)>=3)return `<text x="${Number(x.toFixed(2))}" y="${Number(y.toFixed(2))}" text-anchor="${anchor}">10<tspan dy="-6" font-size="75%">${decade}</tspan></text>`;
 return `<text x="${Number(x.toFixed(2))}" y="${Number(y.toFixed(2))}" text-anchor="${anchor}">${esc(label)}</text>`;
}
