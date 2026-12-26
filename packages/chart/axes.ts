/** Publication-style (Origin-like) axis maths and drawing for XY plots.
 * Pure functions: no DOM, used by the renderer, export and tests alike. */
import {axisDecoration,type Appearance} from '../model/appearance';
import type {Axis,Scale,TickFormat} from '../model/plot';
import {axisMap,type AxisMap,type AxisRange} from './axis-map';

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
/** A number written the way the user asked for: 2.50, or 2.5×10^3 (drawn with a raised exponent). */
export function writeTick(v:number,f:TickFormat):string{
 const plain=(s:string)=>/^-0(\.0*)?$/.test(s)?s.slice(1):s;if(!Number.isFinite(v))return '';
 if(f.style==='fixed')return Math.abs(v)<1e21?plain(v.toFixed(f.digits)):formatTick(v);
 if(v===0)return '0';const [m,e]=v.toExponential(f.digits).split('e');return `${m}×10^${Number(e)}`;
}
/** Major ticks at multiples of a 1-2-5 step inside [lo,hi]; `minor` ticks evenly split each major interval. */
export function linearTicks(lo:number,hi:number,minorCount=1,target=6,every?:number):Ticks{
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo)throw Error('刻度範圍錯誤');
 if(!Number.isInteger(minorCount)||minorCount<0||minorCount>9)throw Error('次刻度數錯誤');
 const step=every??niceStep(hi-lo,target),eps=step*1e-9,major:number[]=[],minor:number[]=[];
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
/** More numbers than this do not fit on any axis; the step then falls back to a round one. */
const MOST=100;
/** Ticks of an axis with everything the user set for it. */
export function ticksOf(range:AxisRange,axis:Axis,minorCount:number,target=6):Ticks{
 const {parts}=axisMap(range,axis);
 if(parts.length===1&&axis.step===undefined&&!axis.format)return axisTicks(range[0],range[1],axis.scale,minorCount,target);
 const total=parts.reduce((n,p)=>n+p.hi-p.lo,0),step=axis.step!==undefined&&axis.scale==='linear'&&total/axis.step<=MOST?axis.step:undefined,out:Ticks={major:[],minor:[],labels:[]};
 for(const p of parts){
  const goal=Math.max(2,Math.round(target*p.share)),t=axis.scale==='log'?logTicks(p.lo,p.hi,minorCount):linearTicks(p.lo,p.hi,minorCount,goal,step);
  out.major.push(...t.major);out.minor.push(...t.minor);
  out.labels.push(...t.major.map((v,i)=>axis.format?writeTick(axis.scale==='log'?Number((10**v).toPrecision(12)):v,axis.format):t.decades&&Math.abs(v)>=3?`10^${Math.round(v)}`:t.labels[i]));
 }
 return out;
}

export interface FrameBox {left:number;right:number;top:number;bottom:number}
export interface AxisSpec {domain:[number,number];axis:Axis}
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
/** Draws frame, major/minor tick marks, tick labels and optional major grid.
 * `wrap` lets the editor mark tick labels as clickable without changing the exported drawing.
 * `box` is in SVG pixel coordinates (left<right, top<bottom). */
export function renderScientificAxes(box:FrameBox,x:AxisSpec,left:AxisSpec,right:AxisSpec|null,a:Appearance,wrap:(axis:'x'|'left'|'right',markup:string)=>string=(_,markup)=>markup,target=6):string{
 const o=axisDecoration(a),{left:l,right:r,top:t,bottom:b}=box,MAJ=6,MIN=3.5;
 const mx=axisMap(x.domain,x.axis),ml=axisMap(left.domain,left.axis),mr=right?axisMap(right.domain,right.axis):null;
 const px=(v:number)=>l+mx.at(v)*(r-l),py=(v:number,m:AxisMap)=>b-m.at(v)*(b-t);
 const tx=ticksOf(x.domain,x.axis,o.minorTicks,target),ty=ticksOf(left.domain,left.axis,o.minorTicks,target),tr=right?ticksOf(right.domain,right.axis,o.minorTicks,target):null;
 // A step or a break of the user's own can bring numbers so close that they touch; the later one is left out.
 const own=(s:AxisSpec)=>s.axis.step!==undefined||!!s.axis.break||!!s.axis.format,taken:Record<string,number[][]>={x:[],left:[],right:[]};
 const fits=(k:'x'|'left'|'right',s:AxisSpec,at:number,label:string)=>{if(!own(s))return true;const half=k==='x'?labelWidth(label,a.fontSize)/2+2:a.fontSize*.55;if(taken[k].some(([p,q])=>at-half<q&&at+half>p))return false;taken[k].push([at-half,at+half]);return true};
 // inward = into the plot area; `dir` is +1 for an outward normal pointing down/right.
 const span=(len:number)=>o.tickDirection==='in'?[-len,0]:o.tickDirection==='out'?[0,len]:[-len,len];
 const out=o.tickDirection==='in'?0:MAJ;
 let grid='',ticks='',labels='';
 const fmt=(n:number)=>Number(n.toFixed(2));
 const hTick=(xp:number,y:number,len:number,down:boolean)=>{const [a0,a1]=span(len);const s=down?1:-1;return `M${fmt(xp)} ${fmt(y+s*a0)}V${fmt(y+s*a1)}`};
 const vTick=(yp:number,xx:number,len:number,rightward:boolean)=>{const [a0,a1]=span(len);const s=rightward?1:-1;return `M${fmt(xx+s*a0)} ${fmt(yp)}H${fmt(xx+s*a1)}`};
 const inside=(v:number,lo:number,hi:number)=>v>=lo-.01&&v<=hi+.01;
 for(const [i,v] of tx.major.entries()){const xp=px(v);if(!inside(xp,l,r))continue;if(a.grid&&!o.open)grid+=`M${fmt(xp)} ${t}V${b}`;if(!o.open)ticks+=hTick(xp,b,MAJ,true);if(o.frame)ticks+=hTick(xp,t,MAJ,false);if(o.open)ticks+=`M${fmt(xp)} ${b}V${b+5}`;if(fits('x',x,xp,tx.labels[i]))labels+=wrap('x',tickLabel(xp,b+out+(o.open?21:15),tx.labels[i],'middle',tx.decades?Math.round(v):undefined))}
 for(const v of tx.minor){const xp=px(v);if(!inside(xp,l,r))continue;ticks+=hTick(xp,b,MIN,true);if(o.frame)ticks+=hTick(xp,t,MIN,false)}
 for(const [i,v] of ty.major.entries()){const yp=py(v,ml);if(!inside(yp,t,b))continue;if(a.grid)grid+=`M${l} ${fmt(yp)}H${r}`;if(!o.open)ticks+=vTick(yp,l,MAJ,false);if(o.frame&&!tr)ticks+=vTick(yp,r,MAJ,true);if(o.open)ticks+=`M${l} ${fmt(yp)}H${l-5}`;if(fits('left',left,yp,ty.labels[i]))labels+=wrap('left',tickLabel(l-out-(o.open?12:6),yp+4.5-(o.open?0:.5),ty.labels[i],'end',ty.decades?Math.round(v):undefined))}
 for(const v of ty.minor){const yp=py(v,ml);if(!inside(yp,t,b))continue;ticks+=vTick(yp,l,MIN,false);if(o.frame&&!tr)ticks+=vTick(yp,r,MIN,true)}
 if(tr&&right){for(const [i,v] of tr.major.entries()){const yp=py(v,mr!);if(!inside(yp,t,b))continue;if(!o.open)ticks+=vTick(yp,r,MAJ,true);if(o.open)ticks+=`M${r} ${fmt(yp)}H${r+5}`;if(fits('right',right,yp,tr.labels[i]))labels+=wrap('right',tickLabel(r+out+(o.open?12:6),yp+4,tr.labels[i],'start',tr.decades?Math.round(v):undefined))}for(const v of tr.minor){const yp=py(v,mr!);if(inside(yp,t,b))ticks+=vTick(yp,r,MIN,true)}}
 const frame=o.open?`<path d="M${l} ${t}V${b}H${r}${right?`V${t}`:''}" fill="none" stroke="${a.axisColor}" stroke-width="1"/>`:o.frame?`<rect x="${l}" y="${t}" width="${r-l}" height="${b-t}" fill="none" stroke="${a.axisColor}" stroke-width="1.3"/>`:`<path d="M${l} ${t}V${b}H${r}${right?`V${t}`:''}" fill="none" stroke="${a.axisColor}" stroke-width="1.3"/>`;
 // Where a part is left out the frame is open, with two short slanted strokes.
 let blank='',cuts='';const slash=(cx:number,cy:number)=>`M${fmt(cx-3)} ${fmt(cy+5)}L${fmt(cx+3)} ${fmt(cy-5)}`;
 if(mx.gap){const p=l+mx.gap[0]*(r-l),q=l+mx.gap[1]*(r-l);blank+=`M${fmt(p)} ${t-1}H${fmt(q)}V${b+1}H${fmt(p)}Z`;for(const y of o.frame?[t,b]:[b])cuts+=slash(p,y)+slash(q,y)}
 for(const [m,at] of [[ml,o.frame&&!mr?[l,r]:[l]],[mr,[r]]] as const)if(m?.gap){const p=b-m.gap[0]*(b-t),q=b-m.gap[1]*(b-t);for(const z of at){blank+=`M${z-1} ${fmt(p)}H${z+1}V${fmt(q)}H${z-1}Z`;cuts+=slashY(z,p)+slashY(z,q)}if(m===ml)blank+=`M${l+1} ${fmt(p)}H${r-1}V${fmt(q)}H${l+1}Z`}
 return `<g data-axes="scientific">${grid?`<path d="${grid}" stroke="${a.gridColor}" stroke-width=".7" fill="none"/>`:''}${frame}<path d="${ticks}" stroke="${a.axisColor}" stroke-width="1" fill="none"/>${blank?`<path d="${blank}" fill="${a.background}"/><path data-axis-break="true" d="${cuts}" stroke="${a.axisColor}" stroke-width="1.2" fill="none"/>`:''}${labels}</g>`;
}
const slashY=(cx:number,cy:number)=>`M${Number((cx-5).toFixed(2))} ${Number((cy+3).toFixed(2))}L${Number((cx+5).toFixed(2))} ${Number((cy-3).toFixed(2))}`;
/** Room a number takes, good enough to keep two of them apart. */
export const labelWidth=(text:string,size:number)=>[...text].reduce((w,c)=>w+(c==='.'?.32:c==='-'?.5:c==='E'?.7:c==='^'?0:.64),0)*size;
/** Decade labels beyond ±2 use 10ⁿ with a superscript exponent, like publication plots. */
function tickLabel(x:number,y:number,label:string,anchor:string,decade?:number):string{
 if(decade!==undefined&&Math.abs(decade)>=3)return `<text x="${Number(x.toFixed(2))}" y="${Number(y.toFixed(2))}" text-anchor="${anchor}">10<tspan dy="-6" font-size="75%">${decade}</tspan></text>`;
 const raised=/^(.*10)\^(-?\d+)$/.exec(label);if(raised)return `<text x="${Number(x.toFixed(2))}" y="${Number(y.toFixed(2))}" text-anchor="${anchor}">${raised[1]}<tspan dy="-6" font-size="75%">${raised[2]}</tspan></text>`;
 return `<text x="${Number(x.toFixed(2))}" y="${Number(y.toFixed(2))}" text-anchor="${anchor}">${esc(label)}</text>`;
}
