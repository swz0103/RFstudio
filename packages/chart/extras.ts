import {svgCoordinate as n} from './coordinate';
import {linearTicks} from './axes';
import type {MapColors,MapLook} from '../model/trace-extra';
import {FILL_ZERO} from '../model/trace-extra';
import type {Point} from '../model/point';
import type {Curve,MapGrid} from '../model/curve';
export interface Extent{x?:readonly number[];y?:readonly number[]}
type Project=(v:number)=>number;
export interface Frame{readonly left:number;readonly right:number;readonly top:number;readonly bottom:number;readonly reversed?:{readonly left:boolean;readonly right:boolean}}
export const MAX_ERROR_BARS=3000;
/** Rows of (x, y, z) to a grid. Every position may appear once; missing positions stay empty. */
export function mapGrid(rows:readonly (readonly [number|null,number|null,number|null])[],label:string):MapGrid{
 const at=(i:0|1)=>[...new Set(rows.flatMap(r=>r[0]!==null&&r[1]!==null?[r[i]!]:[]))].sort((a,b)=>a-b),xs=at(0),ys=at(1);
 if(xs.length<2||ys.length<2)throw Error('色圖需要排成格點的 X、Y：同一個 X 要對應多個 Y');
 if(xs.length*ys.length>250000||xs.length*ys.length>rows.length*2)throw Error('X 與 Y 沒有排成格點，畫不成色圖');
 const xi=new Map(xs.map((v,i)=>[v,i])),yi=new Map(ys.map((v,i)=>[v,i])),z:(number|null)[][]=ys.map(()=>new Array<number|null>(xs.length).fill(null)),used=new Uint8Array(xs.length*ys.length);let lo=Infinity,hi=-Infinity;
 for(const [x,y,v] of rows){if(x===null||y===null)continue;const r=yi.get(y)!,c=xi.get(x)!;if(used[r*xs.length+c]++)throw Error('同一個 X、Y 位置有兩個數值');z[r][c]=v;if(v!==null){lo=Math.min(lo,v);hi=Math.max(hi,v)}}
 if(!Number.isFinite(lo))throw Error('色圖沒有數值');return {xs,ys,z,lo,hi,label};
}
/** Borders between neighbours, half-way; the outer cells reach as far out as in. */
const edges=(v:readonly number[])=>[v[0]-(v[1]-v[0])/2,...v.slice(1).map((q,i)=>(q+v[i])/2),v[v.length-1]+(v[v.length-1]-v[v.length-2])/2];
/** Equal counts per bin width; the top edge belongs to the last bin. */
export function histogram(values:readonly (number|null)[],bins:number):{points:Point[];width:number}{
 const v=values.filter((q):q is number=>q!==null&&Number.isFinite(q));if(!v.length)throw Error('這一欄沒有數值');
 let lo=v.reduce((a,b)=>Math.min(a,b)),hi=v.reduce((a,b)=>Math.max(a,b));if(lo===hi){lo-=.5;hi+=.5}
 const width=(hi-lo)/bins,count=new Array<number>(bins).fill(0);for(const q of v)count[Math.min(bins-1,Math.floor((q-lo)/width))]++;
 return {points:count.map((y,i)=>({x:lo+(i+.5)*width,y})),width};
}
/** Freedman–Diaconis, the usual choice when nothing else is known. */
export function suggestedBins(values:readonly (number|null)[]):number{
 const v=values.filter((q):q is number=>q!==null&&Number.isFinite(q)).sort((a,b)=>a-b),k=v.length;if(k<2)return 1;
 const at=(p:number)=>{const i=(k-1)*p,a=Math.floor(i);return v[a]+(v[Math.min(k-1,a+1)]-v[a])*(i-a)},width=2*(at(.75)-at(.25))/Math.cbrt(k);
 return Math.max(1,Math.min(200,width>0?Math.ceil((v[k-1]-v[0])/width):Math.ceil(Math.log2(k)+1)));
}
const isBars=(c:Curve)=>c.display==='bars'||c.binWidth!==undefined;
/** Extra room the axes need so that nothing a curve carries is cut off. */
export function* extents(c:Curve):Generator<Extent>{
 if(c.map){const x=edges(c.map.grid.xs),y=edges(c.map.grid.ys);yield {x:[x[0],x[x.length-1]],y:[y[0],y[y.length-1]]};return}
 if(c.err)for(let i=0;i<c.points.length;i++){const e=c.err[i],y=c.points[i].y,low=c.errLow?.[i]??e;if(Number.isFinite(e)&&Number.isFinite(y))yield {y:Number.isFinite(low)?[y-low,y+e]:[y+e]}}
 if(c.fill?.to===FILL_ZERO)yield {y:[0]};
 if(isBars(c)){yield {y:[0]};let gap=Infinity,lo=Infinity,hi=-Infinity;const xs=c.points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)).map(p=>p.x).sort((a,b)=>a-b);
  xs.forEach((x,i)=>{if(i&&x>xs[i-1])gap=Math.min(gap,x-xs[i-1]);lo=Math.min(lo,x);hi=Math.max(hi,x)});const half=(c.binWidth??(Number.isFinite(gap)?gap:1))/2;if(Number.isFinite(lo))yield {x:[lo-half,hi+half]}}
}
const finite=(X:Project,Y:Project,p:Point)=>Number.isFinite(X(p.x))&&Number.isFinite(Y(p.y));
/** Where a value that the axis cannot show (zero on a logarithmic axis) is drawn: at the frame. */
const floor=(v:number,b:Frame,axis:'left'|'right'='left')=>Number.isFinite(v)?Math.max(b.top-1e4,Math.min(b.bottom+1e4,v)):b.reversed?.[axis]?b.top:b.bottom;
function polygon(upper:readonly (readonly [number,number])[],lower:readonly (readonly [number,number])[],color:string,opacity:number){
 if(upper.length<2||lower.length<2)return '';return `<path d="M${[...upper,...[...lower].reverse()].map(([x,y])=>n(x)+' '+n(y)).join('L')}Z" fill="${color}" fill-opacity="${opacity}" stroke="none"/>`;
}
/** At most `limit` columns, each keeping its highest and lowest value, so a spike never disappears. */
function envelope(top:[number,number][],low:[number,number][],limit=1200):{top:[number,number][];low:[number,number][]}{
 if(top.length<=limit)return {top,low};if(top.some((q,i)=>q[1]>low[i][1])){const r=envelope(low,top.map((q,i)=>[q[0],Math.max(q[1],low[i][1])]),limit);return {top:r.low,low:r.top}}const step=Math.ceil(top.length/limit),a:[number,number][]=[],b:[number,number][]=[];
 for(let i=0;i<top.length;i+=step){const t=top.slice(i,i+step),l=low.slice(i,i+step);a.push([t[0][0],t.reduce((m,q)=>Math.min(m,q[1]),Infinity)]);b.push([l[0][0],l.reduce((m,q)=>Math.max(m,q[1]),-Infinity)])}
 a.push(top[top.length-1]);b.push(low[low.length-1]);return {top:a,low:b};
}
function runs(points:readonly Point[],ok:(p:Point,i:number)=>boolean):number[][]{const out:number[][]=[];let now:number[]=[];points.forEach((p,i)=>{if(ok(p,i))now.push(i);else if(now.length){out.push(now);now=[]}});if(now.length)out.push(now);return out}
const between=(p:readonly Point[],x:number)=>{for(let i=1;i<p.length;i++)if(p[i-1].x<=x&&p[i].x>=x)return p[i].x===p[i-1].x?p[i].y:p[i-1].y+(p[i].y-p[i-1].y)*(x-p[i-1].x)/(p[i].x-p[i-1].x);return NaN};
/** Everything drawn under the line: shading and error bands. */
export function renderUnder(c:Curve,all:readonly Curve[],color:string,X:Project,Y:(y:number,axis?:'left'|'right')=>number,b:Frame):string{
 let out='';const y=(v:number)=>Y(v,c.axis),tint=c.fill?.color??color,pale=c.fill?.opacity??.16;
 if(c.fill&&!c.map&&!isBars(c)){
  const other=c.fill.to===FILL_ZERO?null:all.find(q=>q.id===c.fill!.to&&!q.hidden);
  for(const r of runs(c.points,p=>finite(X,y,p))){
   const a=r.map(i=>c.points[i]);
   if(c.fill.to===FILL_ZERO){const base=floor(y(0),b,c.axis);const e=envelope(a.map(p=>[X(p.x),y(p.y)]),a.map(p=>[X(p.x),y(p.y)]));out+=polygon(e.top,[[e.top[0][0],base],[e.top[e.top.length-1][0],base]],tint,pale);continue}
   if(!other||other.map)continue;
   const up=[...a].sort((p,q)=>p.x-q.x),yo=(v:number)=>Y(v,other.axis),down=other.points.filter(p=>finite(X,yo,p)).sort((p,q)=>p.x-q.x);if(up.length<2||down.length<2)continue;
   const lo=Math.max(up[0].x,down[0].x),hi=Math.min(up[up.length-1].x,down[down.length-1].x);if(!(hi>lo))continue;
   const cut=(p:Point[])=>[{x:lo,y:between(p,lo)},...p.filter(q=>q.x>lo&&q.x<hi),{x:hi,y:between(p,hi)}];
   out+=polygon(cut(up).map(p=>[X(p.x),y(p.y)]),cut(down).map(p=>[X(p.x),yo(p.y)]),tint,pale);
  }
 }
 if(c.err&&c.errorShow==='band')for(const r of runs(c.points,(p,i)=>finite(X,y,p)&&Number.isFinite(c.err![i]))){
  const e=envelope(r.map(i=>[X(c.points[i].x),floor(y(c.points[i].y+c.err![i]),b,c.axis)]),r.map(i=>[X(c.points[i].x),floor(y(c.points[i].y-(c.errLow??c.err!)[i]),b,c.axis)]));out+=polygon(e.top,e.low,c.errLook?.color??color,c.errLook?.opacity??.2)}
 return out;
}
export function renderErrorBars(c:Curve,color:string,X:Project,Y:Project,b:Frame):string{
 if(!c.err||c.errorShow!=='bars')return '';let d='',count=0;const look=c.errLook,cap=look?.cap??3;
 c.points.forEach((p,i)=>{const e=c.err![i];if(!Number.isFinite(e)||!finite(X,Y,p))return;if(++count>MAX_ERROR_BARS)throw Error('點太多，誤差棒會擠在一起；請改用誤差帶');
  const x=X(p.x),u=floor(Y(p.y+e),b,c.axis),v=floor(Y(p.y-(c.errLow?.[i]??e)),b,c.axis);d+=`M${n(x)} ${n(u)}V${n(v)}`+(cap?`M${n(x-cap)} ${n(u)}h${2*cap}M${n(x-cap)} ${n(v)}h${2*cap}`:'')});
 return `<path data-error-bars="${count}" d="${d}" stroke="${look?.color??color}" stroke-width="${look?.width??1}"${look?.opacity===undefined?'':` stroke-opacity="${look.opacity}"`} fill="none"/>`;
}
/** Bars of several curves stand side by side; the bins of a histogram touch. */
export function renderBars(c:Curve,all:readonly Curve[],color:string,X:Project,Y:Project,b:Frame):string{
 const mates=all.filter(q=>isBars(q)&&q.binWidth===undefined),slot=c.binWidth===undefined?mates.indexOf(c):0,base=floor(Y(0),b,c.axis),dots=c.points.filter(p=>finite(X,Y,p));
 if(dots.length>20000)throw Error('長條太多；請改用折線');
 const px=dots.map(p=>X(p.x)).sort((p,q)=>p-q);let gap=Infinity;px.forEach((x,i)=>{if(i&&x-px[i-1]>1e-6)gap=Math.min(gap,x-px[i-1])});if(!Number.isFinite(gap))gap=40;
 const look=c.bar??mates.find(q=>q.bar)?.bar,group=gap*(look?.width??.76),each=group/Math.max(1,mates.length),space=look?.gap;let out='';
 for(const p of dots){let l:number,r:number;if(c.binWidth!==undefined){const half=c.binWidth/2*(look?.width??1);l=X(p.x-half);r=X(p.x+half);if(!Number.isFinite(l)||!Number.isFinite(r))continue;if(l>r)[l,r]=[r,l]}else{l=X(p.x)-group/2+slot*each;r=l+each}
  const y=Y(p.y),pad=space===undefined?r-l>5?.5:0:(r-l)*space/2;out+=`<rect x="${n(l+pad)}" y="${n(Math.min(y,base))}" width="${n(Math.max(.3,r-l-2*pad))}" height="${n(Math.abs(base-y))}"/>`}
 return `<g data-bars="${dots.length}" fill="${color}" fill-opacity="${look?.opacity!==undefined?look.opacity:c.binWidth!==undefined&&all.filter(q=>q.binWidth!==undefined).length>1?.55:.85}">${out}</g>`;
}
const SCALES:Record<Exclude<MapColors,'own'>,readonly string[]>={gray:['#f7f7f7','#bdbdbd','#737373','#1a1a1a'],rainbow:['#2b2f8f','#2c7fd1','#1fb8c4','#4fbf4a','#e8e02a','#f28e1c','#c5201f'],blue:['#f3f8ff','#cde2fb','#9ec5f4','#5598e7','#2a78d6','#1c5cab','#0d366b'],viridis:['#440154','#46327e','#365c8d','#277f8e','#1fa187','#4ac16d','#a0da39','#fde725'],diverge:['#184f95','#5598e7','#b7d3f6','#f0efec','#f5b8a0','#d6453d','#8f2f0c']};
/** The colours of a map from low to high. */
export const scaleOfMap=(m:MapLook):readonly string[]=>m.colors==='own'?m.own!:SCALES[m.colors];
export function scaleColor(scale:Exclude<MapColors,'own'>|readonly string[],t:number):string{
 const s=typeof scale==='string'?SCALES[scale]:scale,v=Math.max(0,Math.min(1,t))*(s.length-1),i=Math.min(s.length-2,Math.floor(v)),f=v-i,at=(k:number,o:number)=>parseInt(s[k].slice(o,o+2),16);
 return '#'+[1,3,5].map(o=>Math.round(at(i,o)+(at(i+1,o)-at(i,o))*f).toString(16).padStart(2,'0')).join('');
}
/** The middle colour of a two-sided scale stands for zero whenever the data has both signs. */
export function mapRange(g:MapGrid,look:MapLook):[number,number]{
 if(look.min!==undefined||look.max!==undefined){const [a,b]=mapRange(g,{colors:look.colors==='diverge'?'viridis':look.colors,...(look.own?{own:look.own}:{})}),lo=look.min??a,hi=look.max??b;return lo<hi?[lo,hi]:look.min===undefined?[hi-1,hi]:[lo,lo+1]}
 if(look.colors==='diverge'&&g.lo<0&&g.hi>0){const m=Math.max(-g.lo,g.hi);return [-m,m]}return g.lo===g.hi?[g.lo-.5,g.hi+.5]:[g.lo,g.hi];
}
/** Most contours a map draws. */
export const MAX_LEVELS=200;
export function contourLevels(g:MapGrid,look?:MapLook):number[]{if(g.lo===g.hi)return [];const [a,b]=look?mapRange(g,look):[g.lo,g.hi],lo=Math.max(a,g.lo),hi=Math.min(b,g.hi);if(!(lo<hi))return [];const every=look?.step&&(hi-lo)/look.step<=MAX_LEVELS?look.step:undefined;return linearTicks(lo,hi,0,9,every).major.filter(v=>v>g.lo&&v<g.hi)}
/** Marching squares over the grid points; a square with a missing corner is left out. */
export function contourSegments(g:MapGrid,level:number):[number,number,number,number][]{
 const out:[number,number,number,number][]=[],{xs,ys,z}=g;
 for(let r=0;r+1<ys.length;r++)for(let c=0;c+1<xs.length;c++){
  const v=[z[r][c],z[r][c+1],z[r+1][c+1],z[r+1][c]];if(v.some(q=>q===null))continue;const [a,b,d,e]=v as number[],up=[a,b,d,e].map(q=>q>=level);if(up.every(q=>q)||up.every(q=>!q))continue;
  const X=[xs[c],xs[c+1],xs[c+1],xs[c]],Y=[ys[r],ys[r],ys[r+1],ys[r+1]],q=[a,b,d,e],cross=(i:number):[number,number]=>{const j=(i+1)%4,t=(level-q[i])/(q[j]-q[i]);return [X[i]+(X[j]-X[i])*t,Y[i]+(Y[j]-Y[i])*t]};
  const hit=[0,1,2,3].filter(i=>up[i]!==up[(i+1)%4]).map(cross);
  if(hit.length===2)out.push([...hit[0],...hit[1]]);
  else{// Saddle: the value in the middle decides which corners belong together.
   const joined=(a+b+d+e)/4>=level===up[0];const [p,s,t,w]=hit;if(joined)out.push([...p,...s],[...t,...w]);else out.push([...w,...p],[...s,...t])}
 }
 return out;
}
/** Beyond 60 000 cells neighbours share a block, which keeps the value farthest from the middle of the range. */
function thin(g:MapGrid):MapGrid{
 const step=Math.ceil(Math.sqrt(g.xs.length*g.ys.length/60000));if(step<2)return g;const mid=(g.lo+g.hi)/2;
 const pick=(v:readonly number[])=>v.filter((_,i)=>i%step===0),z=pick(g.ys).map((_,r)=>pick(g.xs).map((_,c)=>{let best:number|null=null;for(let i=r*step;i<Math.min(g.ys.length,(r+1)*step);i++)for(let j=c*step;j<Math.min(g.xs.length,(c+1)*step);j++){const v=g.z[i][j];if(v!==null&&(best===null||Math.abs(v-mid)>Math.abs(best-mid)))best=v}return best}));
 return {...g,xs:pick(g.xs),ys:pick(g.ys),z};
}
const LEVELS=128;
export function renderMap(c:Curve,X:Project,Y:Project,b:Frame):string{
 const m=c.map!,g=m.grid,[lo,hi]=mapRange(g,m),scale=scaleOfMap(m),paint=(v:number)=>scaleColor(scale,(v-lo)/(hi-lo));let out='';
 const edge=(v:number,f:Project,end:number)=>{const p=f(v);return Number.isFinite(p)?p:end};
 if(m.show!=='contour'){
  const t=thin(g),ex=edges(t.xs).map(v=>edge(v,X,b.left)),ey=edges(t.ys).map(v=>edge(v,Y,b.bottom)),step=(v:number)=>Math.max(0,Math.min(LEVELS-1,Math.floor((v-lo)/(hi-lo)*LEVELS)));let rects='';
  t.z.forEach((row,r)=>{const y=Math.min(ey[r],ey[r+1]),h=Math.abs(ey[r+1]-ey[r]);for(let i=0;i<row.length;){const v=row[i];if(v===null){i++;continue}const k=step(v);let j=i+1;while(j<row.length&&row[j]!==null&&step(row[j]!)===k)j++;
   rects+=`<rect x="${n(Math.min(ex[i],ex[j]))}" y="${n(y)}" width="${n(Math.abs(ex[j]-ex[i]))}" height="${n(h)}" fill="${scaleColor(scale,(k+.5)/LEVELS)}"/>`;i=j}});
  out+=`<g data-map="${t.xs.length}x${t.ys.length}" shape-rendering="crispEdges">${rects}</g>`;
 }
 if(m.show!=='heat')for(const level of contourLevels(g,m)){const d=contourSegments(g,level).flatMap(s=>{const p=[X(s[0]),Y(s[1]),X(s[2]),Y(s[3])];return p.every(Number.isFinite)?[`M${n(p[0])} ${n(p[1])}L${n(p[2])} ${n(p[3])}`]:[]}).join('');
  if(d)out+=`<path data-contour="${level}" d="${d}" fill="none" stroke-linecap="round" stroke="${m.line?.color??(m.show==='both'?'#171c21':paint(level))}" stroke-opacity="${m.show==='both'&&!m.line?.color?.55:1}" stroke-width="${m.line?.width??(m.show==='both'?.8:1.6)}"${m.line?.dash?` stroke-dasharray="${m.line.dash}"`:''}/>`}
 return out;
}
/** Key to the colours, in the space a right axis would otherwise take. */
export function renderColorBar(c:Curve,b:Frame,width:number,label:(s:string)=>string,line:string):string{
 const m=c.map!,[lo,hi]=mapRange(m.grid,m),scale=scaleOfMap(m),x=b.right+10,h=b.bottom-b.top,y=(v:number)=>b.bottom-(v-lo)/(hi-lo)*h,steps=48;let out='';
 for(let i=0;i<steps;i++)out+=`<rect x="${n(x)}" y="${n(b.bottom-(i+1)*h/steps)}" width="10" height="${n(h/steps+.4)}" fill="${scaleColor(scale,(i+.5)/steps)}"/>`;
 const t=linearTicks(lo,hi,0,Math.max(3,Math.min(7,Math.round(h/60))));
 out+=`<rect x="${n(x)}" y="${n(b.top)}" width="10" height="${n(h)}" fill="none" stroke="${line}" stroke-width=".8"/>`+t.major.map((v,i)=>`<text x="${n(x+14)}" y="${n(y(v)+4)}">${t.labels[i]}</text>`).join('');
 return `<g data-color-bar="true">${out}<text transform="translate(${n(width-7)} ${n((b.top+b.bottom)/2)}) rotate(-90)" text-anchor="middle">${label(m.grid.label)}</text></g>`;
}
