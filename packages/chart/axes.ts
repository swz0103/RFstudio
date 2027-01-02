/** Publication-style (Origin-like) axis maths and drawing for XY plots.
 * Pure functions: no DOM, used by the renderer, export and tests alike. */
import {axisDecoration,gridOf,markOf,minorsOf,partFont,scaleOf,type Appearance,type AxisKey,type MarkKind} from '../model/appearance';
import type {Axis,Scale,TickFormat} from '../model/plot';
import {axisMap,type AxisMap,type AxisRange} from './axis-map';

export interface Ticks {major:number[];minor:number[];labels:string[]}

/** 1-2-5 step for a span split into roughly `target` intervals. */
export function niceStep(span:number,target=6):number{
 if(!Number.isFinite(span)||span<=0||!Number.isFinite(target)||target<1)throw Error('刻度範圍錯誤');
 const raw=span/target,mag=10**Math.floor(Math.log10(raw)),n=raw/mag;
 return (n<1.5?1:n<3?2:n<7?5:10)*mag;
}
/** Digits that tell a value from the next one a step away: the decimals a step needs are max(-floor(log10 step), 0) (P. S. Heckbert,
 * "Nice numbers for graph labels", Graphics Gems, 1990, pp. 61-63), and two more for steps such as 0.125. */
const digits=(v:number,step:number,least:number)=>step>0&&v?Math.max(least,Math.min(15,Math.floor(Math.log10(Math.abs(v)))-Math.floor(Math.log10(step))+3)):least;
const clean=(v:number,step:number)=>Math.abs(v)<step*1e-9?0:Number(v.toPrecision(digits(v,step,12)));
/** Tick label without floating-point noise; very large/small values use compact E notation. `step` is the distance to the next label. */
export function formatTick(v:number,step=0):string{
 if(!Number.isFinite(v))return '';
 if(v===0||Object.is(v,-0))return '0';
 const a=Math.abs(v);
 if(a>=1e6||a<1e-4){const n=digits(v,step,6),[m,e]=Number(v.toPrecision(Math.max(10,n))).toExponential().split('e');return `${Number(Number(m).toPrecision(n))}E${Number(e)}`}
 return String(Number(v.toPrecision(digits(v,step,10))));
}
/** A number written the way the user asked for: 2.50, or 2.5×10^3 (drawn with a raised exponent). */
export function writeTick(v:number,f:TickFormat):string{
 const plain=(s:string)=>/^-0(\.0*)?$/.test(s)?s.slice(1):s;if(!Number.isFinite(v))return '';
 if(f.style==='fixed')return Math.abs(v)<1e21?plain(v.toFixed(f.digits)):formatTick(v);
 if(v===0)return '0';const [m,e]=v.toExponential(f.digits).split('e');return `${m}×10^${Number(e)}`;
}
/** Major ticks at multiples of a 1-2-5 step inside [lo,hi]; `minor` ticks evenly split each major interval.
 * `every` and `between` are distances of the user's own, counted from `from`. */
export function linearTicks(lo:number,hi:number,minorCount=1,target=6,every?:number,between?:number,from=0):Ticks{
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo)throw Error('刻度範圍錯誤');
 if(!Number.isInteger(minorCount)||minorCount<0||minorCount>9)throw Error('次刻度數錯誤');
 const step=every??niceStep(hi-lo,target),eps=step*1e-9,major:number[]=[],minor:number[]=[];
 const first=Math.ceil((lo-from-eps)/step);
 for(let k=first;from+k*step<=hi+eps&&major.length<1000;k++)major.push(clean(from+k*step,step));
 if(between!==undefined){for(let k=Math.ceil((lo-from-eps)/between);from+k*between<=hi+eps&&minor.length<10000;k++){const n=k*between/step;if(Math.abs(n-Math.round(n))>1e-6)minor.push(clean(from+k*between,between))}}
 else if(minorCount){const sub=step/(minorCount+1);for(let k=first-1;from+k*step<=hi+eps&&minor.length<10000;k++)for(let j=1;j<=minorCount;j++){const v=from+k*step+j*sub;if(v>=lo-eps&&v<=hi+eps)minor.push(clean(v,step))}}
 return {major,minor,labels:major.map(v=>formatTick(v,step))};
}
/** Numbers of every decade that can carry a label, from sparse to dense: 1, 1 3 and 1 2 5 (N. J. Cox, "Speaking Stata: Logarithmic binning
 * and labeling", The Stata Journal 18(1), 2018, pp. 262-286, 10.1177/1536867x1801800116). */
const LOG_SETS=[[1],[1,3],[1,2,5]] as const;
/** 3 and 7 are 3×10^7, written with a raised exponent from a thousand up and from a thousandth down. */
const logLabel=(v:number)=>{const d=Math.floor(v+1e-9),m=Math.round(10**(v-d));return Math.abs(d)>=3?`${m===1?'':m+'×'}10^${d}`:formatTick(m*10**d)};
/** Log axis ticks in transformed (log10) space. A range of a decade or more takes the numbers of every decade that come nearest to `target`
 * labels, with the others of 2…9 as minors; narrower ranges use 1-2-5 ticks of the underlying values. */
export function logTicks(lo:number,hi:number,minorCount=1,target=6):Ticks{
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo)throw Error('刻度範圍錯誤');
 const eps=1e-9;
 if(hi-lo>=1-eps){
  const span=hi-lo,step=span<=8?1:Math.ceil(niceStep(span,8));
  const major:number[]=[],minor:number[]=[],at=(numbers:readonly number[])=>{const out:number[]=[];for(let d=Math.floor(lo);d<=Math.ceil(hi);d++)for(const k of numbers){const v=d+Math.log10(k);if(v>=lo-eps&&v<=hi+eps)out.push(v)}return out};
  if(step===1){
   const all=LOG_SETS.map(s=>at(s)),best=all.reduce((n,t,i)=>Math.abs(t.length-target)<Math.abs(all[n].length-target)?i:n,0),own:readonly number[]=LOG_SETS[best];
   major.push(...all[best]);if(minorCount>0)minor.push(...at([2,3,4,5,6,7,8,9].filter(k=>!own.includes(k))));return {major,minor,labels:major.map(logLabel)};
  }
  for(let d=Math.ceil((lo-eps)/step)*step;d<=hi+eps&&major.length<400;d+=step)major.push(d+0);
  if(minorCount>0){
   for(let d=Math.floor(lo);d<=Math.ceil(hi);d++)if(d%step!==0&&d>=lo-eps&&d<=hi+eps)minor.push(d);
  }
  return {major,minor,labels:major.map(logLabel)};
 }
 const a=10**lo,b=10**hi,t=linearTicks(a,b,minorCount,5);
 const keep=(v:number)=>v>0;
 const major=t.major.filter(keep),minor=t.minor.filter(keep);
 return {major:major.map(Math.log10),minor:minor.map(Math.log10),labels:major.map(v=>formatTick(v,t.major.length>1?t.major[1]-t.major[0]:0))};
}
export function axisTicks(lo:number,hi:number,scale:Scale,minorCount:number,target=6):Ticks{return scale==='log'?logTicks(lo,hi,minorCount,target):linearTicks(lo,hi,minorCount,target)}
/** More numbers or marks than this do not fit on any axis; the distance then falls back to a round one. */
export const MOST=100,MOST_MINOR=1000;
/** Ticks of an axis with everything the user set for it. */
export function ticksOf(range:AxisRange,axis:Axis,minorCount:number,target=6):Ticks{
 const {parts}=axisMap(range,axis);
 if(parts.length===1&&axis.step===undefined&&axis.minorStep===undefined&&axis.from===undefined&&!axis.format)return axisTicks(range[0],range[1],axis.scale,minorCount,target);
 const total=parts.reduce((n,p)=>n+p.hi-p.lo,0),step=axis.step!==undefined&&axis.scale==='linear'&&total/axis.step<=MOST?axis.step:undefined,between=axis.minorStep!==undefined&&axis.scale==='linear'&&total/axis.minorStep<=MOST_MINOR?axis.minorStep:undefined,out:Ticks={major:[],minor:[],labels:[]};
 for(const p of parts){
  const goal=Math.max(2,Math.round(target*p.share)),t=axis.scale==='log'?logTicks(p.lo,p.hi,minorCount,goal):linearTicks(p.lo,p.hi,minorCount,goal,step,between,axis.from);
  out.major.push(...t.major);out.minor.push(...t.minor);
  out.labels.push(...t.major.map((v,i)=>axis.format?writeTick(axis.scale==='log'?Number((10**v).toPrecision(12)):v,axis.format):t.labels[i]));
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
 const o=axisDecoration(a),fs=a.fontSize*scaleOf(a,'ticks'),drop=(scaleOf(a,'ticks')-1)*a.fontSize,font=partFont(a,'ticks'),{left:l,right:r,top:t,bottom:b}=box,MAJ=6,MIN=3.5;
 const mx=axisMap(x.domain,x.axis),ml=axisMap(left.domain,left.axis),mr=right?axisMap(right.domain,right.axis):null;
 const px=(v:number)=>l+mx.at(v)*(r-l),py=(v:number,m:AxisMap)=>b-m.at(v)*(b-t);
 const tx=ticksOf(x.domain,x.axis,minorsOf(a,'x'),target),ty=ticksOf(left.domain,left.axis,minorsOf(a,'left'),target),tr=right?ticksOf(right.domain,right.axis,minorsOf(a,'right'),target):null;
 // A step or a break of the user's own can bring numbers so close that they touch; the later one is left out.
 const own=(s:AxisSpec)=>s.axis.step!==undefined||s.axis.from!==undefined||!!s.axis.break||!!s.axis.format,taken:Record<string,number[][]>={x:[],left:[],right:[]};
 const fits=(k:'x'|'left'|'right',s:AxisSpec,at:number,label:string)=>{if(!own(s))return true;const half=k==='x'?labelWidth(label,fs)/2+2:fs*.55;if(taken[k].some(([p,q])=>at-half<q&&at+half>p))return false;taken[k].push([at-half,at+half]);return true};
 // Marks point into the plot, away from it, or both ways; numbers make room for those outside.
 const span=(kind:MarkKind,len:number)=>kind==='in'?[-len,0]:kind==='out'?[0,len]:[-len,len],long=o.open?5:MAJ;
 const room=(k:AxisKey)=>o.open?0:['out','both'].includes(markOf(a,k,'major'))?MAJ:['out','both'].includes(markOf(a,k,'minor'))?MIN:0;
 let ticks='',labels='';const lines={major:'',minor:''},fmt=(n:number)=>Number(n.toFixed(2)),inside=(v:number,lo:number,hi:number)=>v>=lo-.01&&v<=hi+.01;
 /** One axis: `at` is its place, `far` the opposite side when that is drawn too, `way` the direction away from the plot. */
 const draw=(k:AxisKey,s:AxisSpec,list:Ticks,m:AxisMap,at:number,far:number|undefined,way:1|-1)=>{
  const flat=k==='x',place=(v:number)=>flat?px(v):py(v,m),lo=flat?l:t,hi=flat?r:b;
  for(const level of ['minor','major'] as const){
   const kind=markOf(a,k,level),g=gridOf(a,k,level),len=level==='major'?long:MIN;let across='';
   for(const v of list[level]){
    const p=place(v);if(!inside(p,lo,hi))continue;
    if(g.on)across+=flat?`M${fmt(p)} ${t}V${b}`:`M${l} ${fmt(p)}H${r}`;
    if(kind!=='none')for(const [side,w] of [[at,way],[far,-way]] as const){if(side===undefined)continue;const [a0,a1]=span(kind,len);ticks+=flat?`M${fmt(p)} ${fmt(side+w*a0)}V${fmt(side+w*a1)}`:`M${fmt(side+w*a0)} ${fmt(p)}H${fmt(side+w*a1)}`}
   }
   if(across)lines[level]+=`<path data-grid="${k}-${level}" d="${across}" stroke="${g.color}" stroke-width="${g.width}"${g.dash?` stroke-dasharray="${g.dash}"`:''} fill="none"/>`;
  }
  const out=room(k);for(const [i,v] of list.major.entries()){const p=place(v);if(!inside(p,lo,hi)||!fits(k,s,p,list.labels[i]))continue;
   labels+=wrap(k,k==='x'?tickLabel(p,b+out+(o.open?21:15)+drop*.8,list.labels[i],'middle',font):k==='left'?tickLabel(l-out-(o.open?12:6),p+4.5-(o.open?0:.5)+drop*.35,list.labels[i],'end',font):tickLabel(r+out+(o.open?12:6),p+4+drop*.35,list.labels[i],'start',font))}
 };
 draw('x',x,tx,mx,b,o.frame?t:undefined,1);draw('left',left,ty,ml,l,o.frame&&!tr?r:undefined,-1);if(tr&&right)draw('right',right,tr,mr!,r,undefined,1);
 const grid=lines.minor+lines.major,thick=a.axisWidth??(o.open?1:1.3),fine=a.axisWidth===undefined?1:Number((a.axisWidth*.8).toFixed(2));
 const frame=o.open?`<path d="M${l} ${t}V${b}H${r}${right?`V${t}`:''}" fill="none" stroke="${a.axisColor}" stroke-width="${thick}"/>`:o.frame?`<rect x="${l}" y="${t}" width="${r-l}" height="${b-t}" fill="none" stroke="${a.axisColor}" stroke-width="${thick}"/>`:`<path d="M${l} ${t}V${b}H${r}${right?`V${t}`:''}" fill="none" stroke="${a.axisColor}" stroke-width="${thick}"/>`;
 // Where a part is left out the frame is open, with two short slanted strokes.
 let blank='',cuts='';const slash=(cx:number,cy:number)=>`M${fmt(cx-3)} ${fmt(cy+5)}L${fmt(cx+3)} ${fmt(cy-5)}`;
 if(mx.gap){const p=l+mx.gap[0]*(r-l),q=l+mx.gap[1]*(r-l);blank+=`M${fmt(p)} ${t-1}H${fmt(q)}V${b+1}H${fmt(p)}Z`;for(const y of o.frame?[t,b]:[b])cuts+=slash(p,y)+slash(q,y)}
 for(const [m,at] of [[ml,o.frame&&!mr?[l,r]:[l]],[mr,[r]]] as const)if(m?.gap){const p=b-m.gap[0]*(b-t),q=b-m.gap[1]*(b-t);for(const z of at){blank+=`M${z-1} ${fmt(p)}H${z+1}V${fmt(q)}H${z-1}Z`;cuts+=slashY(z,p)+slashY(z,q)}if(m===ml)blank+=`M${l+1} ${fmt(p)}H${r-1}V${fmt(q)}H${l+1}Z`}
 return `<g data-axes="scientific">${grid}${frame}<path d="${ticks}" stroke="${a.axisColor}" stroke-width="${fine}" fill="none"/>${blank?`<path d="${blank}" fill="${a.background}"/><path data-axis-break="true" d="${cuts}" stroke="${a.axisColor}" stroke-width="1.2" fill="none"/>`:''}${labels}</g>`;
}
const slashY=(cx:number,cy:number)=>`M${Number((cx-5).toFixed(2))} ${Number((cy+3).toFixed(2))}L${Number((cx+5).toFixed(2))} ${Number((cy-3).toFixed(2))}`;
/** Room a number takes, good enough to keep two of them apart. */
export const labelWidth=(text:string,size:number)=>[...text].reduce((w,c)=>w+(c==='.'?.32:c==='-'?.5:c==='E'?.7:c==='^'?0:.64),0)*size;
/** A power of ten is written with a raised exponent, like in publication plots. */
function tickLabel(x:number,y:number,label:string,anchor:string,font=''):string{
 const raised=/^(.*10)\^(-?\d+)$/.exec(label);if(raised)return `<text x="${Number(x.toFixed(2))}" y="${Number(y.toFixed(2))}" text-anchor="${anchor}"${font}>${raised[1]}<tspan dy="-6" font-size="75%">${raised[2]}</tspan></text>`;
 return `<text x="${Number(x.toFixed(2))}" y="${Number(y.toFixed(2))}" text-anchor="${anchor}"${font}>${esc(label)}</text>`;
}
