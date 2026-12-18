import type {Point} from '../model/point';
import {wrapDegrees,interpolatePrincipalDegrees} from '../rf-core/phase';
/** Missing values split segments. Strictly increasing, finite X is required for interpolation. */
function validateX(points:readonly Point[]){let last=-Infinity;for(const p of points){if(!Number.isFinite(p.x)||p.x<=last)throw Error('插值需要嚴格遞增且有限的 X 座標');last=p.x;}}
type Interpolate = (a:number,b:number,t:number)=>number;
const linear:Interpolate=(a,b,t)=>(1-t)*a+t*b;
// Avoid losing subnormal ordinates when averaging equal-sign endpoints.
function trapezoidMean(a:number,b:number):number{const sum=a+b;return Number.isFinite(sum)?sum/2:a/2+b/2;}
// Preserve ordinary arithmetic exactly; only scale when intermediate differences overflow.
function fraction(x:number,a:number,b:number):number{const span=b-a;return Number.isFinite(span)?(x-a)/span:(x/2-a/2)/(b/2-a/2);}
function coordinate(a:number,b:number,t:number):number{const span=b-a;return Number.isFinite(span)?a+span*t:linear(a,b,t);}
function crossingFraction(a:number,b:number):number{const span=a-b;if(Number.isFinite(span))return a/span;const s=Math.max(Math.abs(a),Math.abs(b));return (a/s)/(a/s-b/s);}
/** Cursors point just past the current knot. No binary search or extrapolation. */
function valueAt(points:readonly Point[],x:number,next:number,interpolate:Interpolate):number{
 const a=points[next-1],b=points[next];
 if(a?.x===x)return a.y;
 if(!a||!b||!Number.isFinite(a.y)||!Number.isFinite(b.y))return NaN;
 const y=interpolate(a.y,b.y,fraction(x,a.x,b.x));
 return Number.isFinite(y)?y:NaN;
}
/** Merge sorted grids once, yielding only the common domain. Missing samples split runs. */
function* aligned(a:readonly Point[],b:readonly Point[],interpolate:Interpolate=linear){
 validateX(a);validateX(b);if(!a.length||!b.length)return;
 const lo=Math.max(a[0].x,b[0].x),hi=Math.min(a[a.length-1].x,b[b.length-1].x);
 if(lo>hi)return;
 let i=0,j=0;
 while(i<a.length||j<b.length){
  const x=Math.min(a[i]?.x??Infinity,b[j]?.x??Infinity);
  if(x>hi)break;
  if(a[i]?.x===x)i++;
  if(b[j]?.x===x)j++;
  if(x>=lo)yield {x,a:valueAt(a,x,i,interpolate),b:valueAt(b,x,j,interpolate)};
 }
}
export interface IntersectionResult{points:Point[];coincident:[number,number][]}
export function intersections(a:readonly Point[],b:readonly Point[]):IntersectionResult{
  const points:Point[]=[],coincident:[number,number][]=[];
  type Knot={x:number;a:number;b:number};
  function segment(p:Knot,q?:Knot){
    if(!Number.isFinite(p.a)||!Number.isFinite(p.b))return;
    const d=p.a-p.b;if(d===0)points.push({x:p.x,y:p.a});
    if(!q||!Number.isFinite(q.a)||!Number.isFinite(q.b))return;
    const e=q.a-q.b;
    if(d===0&&e===0){const last=coincident[coincident.length-1];if(last&&last[1]===p.x)last[1]=q.x;else coincident.push([p.x,q.x]);}
    else if((d<0&&e>0)||(d>0&&e<0)){
     let t:number;if(Number.isFinite(d)&&Number.isFinite(e))t=crossingFraction(d,e);else{const s=Math.max(Math.abs(p.a),Math.abs(p.b),Math.abs(q.a),Math.abs(q.b));t=crossingFraction(p.a/s-p.b/s,q.a/s-q.b/s);}
     const x=coordinate(p.x,q.x,t),y=coordinate(p.a,q.a,t);if(Number.isFinite(x)&&Number.isFinite(y))points.push({x,y});
    }
  }
  let previous:Knot|undefined;
  for(const next of aligned(a,b)){if(previous)segment(previous,next);previous=next;}
  if(previous)segment(previous);
  let k=0;return {points:points.filter(p=>{while(k<coincident.length&&coincident[k][1]<p.x)k++;return k===coincident.length||p.x<coincident[k][0]}),coincident};
}
export type MathOp='add'|'sub'|'mul'|'div';
export function curveMath(a:readonly Point[],b:readonly Point[],op:MathOp):Point[]{
  if(!['add','sub','mul','div'].includes(op))throw Error('不支援的運算');
  const out:Point[]=[];let q:{x:number;a:number;b:number}|undefined;
  for(const p of aligned(a,b)){
    if(op==='div'&&q&&Number.isFinite(q.b)&&Number.isFinite(p.b)&&((q.b<0&&p.b>0)||(q.b>0&&p.b<0))){
      const span=p.x-q.x,den=p.b-q.b,numerator=span*(-q.b);
      const x=Number.isFinite(span)&&Number.isFinite(den)&&Number.isFinite(numerator)?q.x+numerator/den:coordinate(q.x,p.x,crossingFraction(q.b,p.b));if(x>q.x&&x<p.x)out.push({x,y:NaN});
    }
    const y=!Number.isFinite(p.a)||!Number.isFinite(p.b)?NaN:op==='add'?p.a+p.b:op==='sub'?p.a-p.b:op==='mul'?p.a*p.b:p.b===0?NaN:p.a/p.b;
    out.push({x:p.x,y:Number.isFinite(y)?y:NaN});q=p;
  }
  return out;
}
/** Align principal phases along the shortest arc. A half-turn keeps the observed step's sign. */
export function phaseCurveMath(a:readonly Point[],b:readonly Point[],op:MathOp):Point[]{
  if(op!=='add'&&op!=='sub')throw Error('相位數值不支援乘除');
  const out:Point[]=[];
  for(const {x,a:av,b:bv} of aligned(a,b,interpolatePrincipalDegrees)){
    out.push({x,y:wrapDegrees(op==='add'?av+bv:av-bv)});
  }
  return out;
}
export function delta(a:Point,b:Point):Point{if(![a.x,a.y,b.x,b.y].every(Number.isFinite))throw Error('標記座標無效');return {x:b.x-a.x,y:b.y-a.y};}

/** Immutable, explicit numeric table of common-domain aligned curves. */
export function alignedCurveTable(a:readonly Point[],b:readonly Point[],xLabel:string,yLabel:string,policy:'linear'|'exact'='linear'){
 if(!xLabel.trim()||!yLabel.trim())throw Error('Missing curve labels');if(a.length+b.length>400000)throw Error('Curve table exceeds capacity');if(!['linear','exact'].includes(policy))throw Error('Invalid alignment policy');validateX(a);validateX(b);const exact=function*(){let i=0,j=0;while(i<a.length&&j<b.length){if(a[i].x<b[j].x)i++;else if(a[i].x>b[j].x)j++;else{yield {x:a[i].x,a:a[i++].y,b:b[j++].y};}}};const rows=Array.from(policy==='exact'?exact():aligned(a,b),q=>[q.x,Number.isFinite(q.a)?q.a:null,Number.isFinite(q.b)?q.b:null]);if(!rows.length)throw Error('No common domain');return {columns:[xLabel,'A ['+yLabel+']','B ['+yLabel+']'],rows,missing:rows.filter(r=>r[1]===null||r[2]===null).length};
}

/** Integrate piecewise linear finite segments over a requested closed interval.
 * Invalid endpoints break the integral; no extrapolation or gap bridging. */
export function integrateCurve(points:readonly Point[],lo:number,hi:number){validateX(points);if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo||!Number.isFinite(hi-lo))throw Error('Invalid integration range');let integral=0,covered=0,segments=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=Math.max(lo,a.x),y=Math.min(hi,b.x);if(y<=x||!Number.isFinite(a.y)||!Number.isFinite(b.y))continue;const l=linear(a.y,b.y,fraction(x,a.x,b.x)),h=linear(a.y,b.y,fraction(y,a.x,b.x)),part=trapezoidMean(l,h)*(y-x);if(!Number.isFinite(part))throw Error('Integral overflow');integral+=part;covered+=y-x;segments++;}if(!segments||!Number.isFinite(integral))throw Error('No finite integration segments');return {integral,covered,requested:hi-lo,coverage:Math.min(1,covered/(hi-lo)),segments,mean:integral/covered};}

/** Cumulative integral with explicit per-segment bounds and missing coverage.
 * Undefined intervals retain null output and cannot contribute to totals. */
export function cumulativeIntegralTable(points:readonly Point[],lo:number,hi:number,xLabel:string,yLabel:string){
 validateX(points);if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo||!Number.isFinite(hi-lo)||points.length>200000)throw Error('Invalid integration range or capacity');
 const rows:(number|null)[][]=[];let total=0,covered=0,missing=0,valid=0;let previous=lo;
 const gap=(a:number,b:number)=>{if(b>a){rows.push([a,b,null,null,covered,covered/(b-lo)]);missing++;}};
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=Math.max(lo,a.x),y=Math.min(hi,b.x);if(y<=x)continue;if(x>previous)gap(previous,x);previous=y;if(!Number.isFinite(a.y)||!Number.isFinite(b.y)){gap(x,y);continue;}const l=linear(a.y,b.y,fraction(x,a.x,b.x)),h=linear(a.y,b.y,fraction(y,a.x,b.x)),part=trapezoidMean(l,h)*(y-x);if(!Number.isFinite(part)||!Number.isFinite(total+part))throw Error('Integral overflow');total+=part;covered+=y-x;valid++;rows.push([x,y,part,total,covered,Math.min(1,covered/(y-lo))]);}
 if(previous<hi)gap(previous,hi);if(!valid)throw Error('No finite integration segments');return {columns:[xLabel+' start',xLabel+' end','Segment integral ['+yLabel+' × '+xLabel+']','Cumulative integral ['+yLabel+' × '+xLabel+']','Covered '+xLabel,'Coverage fraction'],rows,missing,integral:total,covered,coverage:Math.min(1,covered/(hi-lo))};
}

/** Axis-weighted statistics of a piecewise linear curve over explicit bounds. */
export function intervalCurveStats(points:readonly Point[],lo:number,hi:number){validateX(points);if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo||!Number.isFinite(hi-lo))throw Error('Invalid statistics range');let covered=0,mean=0,variance=0,min=Infinity,max=-Infinity,segments=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=Math.max(lo,a.x),y=Math.min(hi,b.x);if(y<=x||!Number.isFinite(a.y)||!Number.isFinite(b.y))continue;const l=linear(a.y,b.y,fraction(x,a.x,b.x)),h=linear(a.y,b.y,fraction(y,a.x,b.x)),w=y-x,m=trapezoidMean(l,h),v=((h-l)/Math.sqrt(12))**2,next=covered+w,ratio=w/next,delta=m-mean;variance=variance*(1-ratio)+v*ratio+delta*delta*ratio*(1-ratio);mean=mean*(1-ratio)+m*ratio;covered=next;min=Math.min(min,l,h);max=Math.max(max,l,h);segments++;}const std=Math.sqrt(variance),rms=Math.hypot(mean,std);if(!segments||![mean,std,rms,min,max].every(Number.isFinite))throw Error('No finite statistics or overflow');return {min,max,mean,std,rms,covered,coverage:Math.min(1,covered/(hi-lo)),segments};}

/** Identify continuous intervals meeting a threshold under a piecewise-linear
 * model. Missing data split runs, including intervals with no valid neighbors. */
export function thresholdIntervals(points:readonly Point[],lo:number,hi:number,level:number,direction:'above'|'below',strict=false){
 validateX(points);if(![lo,hi,level,hi-lo].every(Number.isFinite)||hi<=lo||!['above','below'].includes(direction))throw Error('Invalid threshold interval');const result:{start:number;end:number;width:number}[]=[];let covered=0,matched=0;const meets=(y:number)=>direction==='above'?(strict?y>level:y>=level):(strict?y<level:y<=level);
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=Math.max(lo,a.x),y=Math.min(hi,b.x);if(y<=x||!Number.isFinite(a.y)||!Number.isFinite(b.y))continue;covered+=y-x;const l=linear(a.y,b.y,fraction(x,a.x,b.x)),h=linear(a.y,b.y,fraction(y,a.x,b.x)),p=meets(l),q=meets(h);if(!p&&!q)continue;let start=x,end=y;if(p!==q){const scale=Math.max(Math.abs(l),Math.abs(h),Math.abs(level),Number.MIN_VALUE),t=(level/scale-l/scale)/(h/scale-l/scale),cross=coordinate(x,y,Math.max(0,Math.min(1,t)));if(p)end=cross;else start=cross;}if(end<=start)continue;matched+=end-start;const last=result[result.length-1];if(last&&last.end===start){last.end=end;last.width=end-last.start;}else result.push({start,end,width:end-start});}
 if(!covered)throw Error('No finite threshold intervals');return {intervals:result,covered,matched,coverage:Math.min(1,covered/(hi-lo)),fraction:Math.min(1,matched/covered)};
}

/** Simultaneous threshold bandwidth of two independently sampled curves.
 * Each curve uses its own linear segments, with no interpolation over gaps. */
export function simultaneousThresholdIntervals(a:readonly Point[],b:readonly Point[],lo:number,hi:number,first:{level:number;direction:'above'|'below'},second:{level:number;direction:'above'|'below'}){
 const qa=thresholdIntervals(a,lo,hi,first.level,first.direction),qb=thresholdIntervals(b,lo,hi,second.level,second.direction),out:{start:number;end:number;width:number}[]=[];
 const intersect=(x:readonly {start:number;end:number}[],y:readonly {start:number;end:number}[])=>{const result:{start:number;end:number;width:number}[]=[];let i=0,j=0;while(i<x.length&&j<y.length){const start=Math.max(x[i].start,y[j].start),end=Math.min(x[i].end,y[j].end);if(end>start){const last=result[result.length-1];if(last&&last.end===start){last.end=end;last.width=end-last.start;}else result.push({start,end,width:end-start});}if(x[i].end<=y[j].end)i++;else j++;}return result;};
 const valid=(p:readonly Point[])=>{const r:{start:number;end:number}[]=[];for(let i=1;i<p.length;i++){if(!Number.isFinite(p[i-1].y)||!Number.isFinite(p[i].y))continue;const start=Math.max(lo,p[i-1].x),end=Math.min(hi,p[i].x);if(end<=start)continue;const last=r[r.length-1];if(last&&last.end===start)last.end=end;else r.push({start,end});}return r;};
 const coverage=intersect(valid(a),valid(b)).reduce((sum,v)=>sum+v.width,0);if(!coverage)throw Error('No common finite interval');out.push(...intersect(qa.intervals,qb.intervals));const matched=out.reduce((sum,v)=>sum+v.width,0);return {intervals:out,covered:coverage,matched,coverage:Math.min(1,coverage/(hi-lo)),fraction:Math.min(1,matched/coverage)};
}

/** Compare two linear engineering curves on their common domain, retaining invalid knots.
 * RMS is weighted by continuous X interval, not number of sampled points. */
export function curveResidualAnalysis(a:readonly Point[],b:readonly Point[],lo:number,hi:number,tolerance:number){if(![lo,hi,tolerance].every(Number.isFinite)||hi<=lo||tolerance<0)throw Error('Invalid comparison bounds or tolerance');if(a.length+b.length>400000)throw Error('Comparison exceeds capacity');const all=curveMath(a,b,'sub'),stats=intervalCurveStats(all,lo,hi),at=(x:number)=>{let i=0,j=all.length;while(i<j){const m=(i+j)>>>1;if(all[m].x<=x)i=m+1;else j=m;}return {x,y:valueAt(all,x,i,linear)};},residual=[at(lo),...all.filter(v=>v.x>lo&&v.x<hi),at(hi)],maxError=Math.max(Math.abs(stats.min),Math.abs(stats.max)),above=thresholdIntervals(residual,lo,hi,tolerance,'above',true),below=thresholdIntervals(residual,lo,hi,-tolerance,'below',true),violatedWidth=Math.min(stats.covered,above.matched+below.matched),compliantWidth=Math.max(0,stats.covered-violatedWidth),worst=residual.filter(p=>Number.isFinite(p.y)).reduce((a,b)=>Math.abs(b.y)>Math.abs(a.y)?b:a),fullCoverage=residual.every(p=>Number.isFinite(p.y));return {residual,stats,maxError,worst,accepted:fullCoverage&&maxError<=tolerance,violatedWidth,compliantWidth,compliantFraction:compliantWidth/stats.covered,positiveLimitIntervals:above.intervals,negativeLimitIntervals:below.intervals};}

/** Relative-to-peak bandwidth on the displayed dB ordinate. No bridging gaps,
 * no extrapolation; an edge at the requested/valid support is censored. */
export function peakRelativeBandwidth(points:readonly Point[],lo:number,hi:number,dropDb:number){
 validateX(points);if(![lo,hi,hi-lo,dropDb].every(Number.isFinite)||hi<=lo||dropDb<=0||points.length>400000)throw Error('Invalid relative bandwidth bounds or drop');
 const runs:{start:number;end:number}[]=[];let peak:Point|undefined,covered=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=Math.max(lo,a.x),y=Math.min(hi,b.x);if(y<=x||!Number.isFinite(a.y)||!Number.isFinite(b.y))continue;const l=linear(a.y,b.y,fraction(x,a.x,b.x)),h=linear(a.y,b.y,fraction(y,a.x,b.x));if(!peak||l>peak.y)peak={x,y:l};if(h>peak.y)peak={x:y,y:h};const last=runs[runs.length-1];if(last&&last.end===x)last.end=y;else runs.push({start:x,end:y});covered+=y-x;}
 if(!peak||!covered)throw Error('No finite bandwidth intervals');const level=peak.y-dropDb;if(!Number.isFinite(level)||level===peak.y)throw Error('Unrepresentable relative threshold');const threshold=thresholdIntervals(points,lo,hi,level,'above');let run=0;const bands=threshold.intervals.map(b=>{while(run+1<runs.length&&runs[run].end<=b.start)run++;const valid=runs[run],leftBounded=b.start>valid.start,rightBounded=b.end<valid.end,center=trapezoidMean(b.start,b.end),complete=leftBounded&&rightBounded;return {...b,center,leftBounded,rightBounded,complete,containsPeak:b.start<=peak!.x&&peak!.x<=b.end,q:complete&&b.start>0?center/b.width:null};});return {peak,level,dropDb,bands,totalWidth:threshold.matched,coverage:Math.min(1,covered/(hi-lo)),completeCoverage:runs.length===1&&runs[0].start===lo&&runs[0].end===hi};
}

/** Piecewise-linear upper/lower masks on unequal increasing grids. A result
 * can pass only when the entire requested interval is observed and in bounds.
 * A gap in any of the three curves is not counted as a passing interval. */
export type MaskState='pass'|'below'|'above'|'unobserved';
export function curveLimitMask(signal:readonly Point[],lower:readonly Point[],upper:readonly Point[],lo:number,hi:number){
 if(signal.length+lower.length+upper.length>400000)throw Error('Mask exceeds capacity');
 if(![lo,hi,hi-lo].every(Number.isFinite)||hi<=lo)throw Error('Invalid mask range');
 const curves=[signal,lower,upper];curves.forEach(validateX);
 // Build a single knot grid including both analysis endpoints. A knot from
 // ANY curve subdivides the piecewise-linear interval; gaps are never bridged.
 const grid=[...new Set([lo,hi,...curves.flatMap(p=>p.filter(v=>v.x>lo&&v.x<hi).map(v=>v.x))])].sort((a,b)=>a-b);
 const next=[0,0,0];
 const rows=grid.map(x=>{
  const y=curves.map((p,i)=>{while(next[i]<p.length&&p[next[i]].x<=x)next[i]++;return valueAt(p,x,next[i],linear);});
  const [signal,lower,upper]=y;
  if(Number.isFinite(lower)&&Number.isFinite(upper)&&upper<lower)throw Error('Upper mask crosses below lower mask');
  const finite=y.every(Number.isFinite),down=finite?signal-lower:NaN,up=finite?upper-signal:NaN;
  if(finite&&![down,up].every(Number.isFinite))throw Error('Mask margin exceeds numerical range');
  return {x,signal,lower,upper,down,up,margin:finite?Math.min(down,up):NaN};
 });
 const spans:{start:number;end:number;width:number;state:MaskState}[]=[];
 const add=(start:number,end:number,state:MaskState)=>{if(end<=start)return;const last=spans[spans.length-1];if(last&&last.end===start&&last.state===state){last.end=end;last.width=end-last.start;}else spans.push({start,end,width:end-start,state});};
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i];if(!Number.isFinite(a.margin)||!Number.isFinite(b.margin)){add(a.x,b.x,'unobserved');continue;}
  const cuts=[0,1];for(const [p,q] of [[a.down,b.down],[a.up,b.up]])if((p<0)!==(q<0)&&p!==q)cuts.push(Math.max(0,Math.min(1,crossingFraction(p,q))));
  cuts.sort((x,y)=>x-y);
  for(let j=1;j<cuts.length;j++){const t=(cuts[j-1]+cuts[j])/2,state:MaskState=linear(a.down,b.down,t)<0?'below':linear(a.up,b.up,t)<0?'above':'pass';add(cuts[j-1]===0?a.x:coordinate(a.x,b.x,cuts[j-1]),cuts[j]===1?b.x:coordinate(a.x,b.x,cuts[j]),state);}
 }
 const widths:Record<MaskState,number>={pass:0,below:0,above:0,unobserved:0};for(const s of spans)widths[s.state]+=s.width;
 const covered=widths.pass+widths.below+widths.above,matched=widths.pass;
 const intervals=spans.filter(v=>v.state==='pass').map(({start,end,width})=>({start,end,width}));
 const worst=rows.reduce<typeof rows[number]|null>((a,b)=>Number.isFinite(b.margin)&&(!a||b.margin<a.margin)?b:a,null);
 const accepted=spans.length===1&&spans[0].state==='pass'&&rows.every(r=>r.margin>=0);
 return {intervals,spans,rows,covered,matched,coverage:Math.min(1,covered/(hi-lo)),fraction:covered?Math.min(1,matched/covered):0,accepted,unobservedWidth:widths.unobserved,violatedWidth:widths.below+widths.above,belowWidth:widths.below,aboveWidth:widths.above,worst};
}

export type EnsembleGrid='exact'|'linear';
/** Pointwise statistics of independent runs in the displayed engineering
 * ordinate, never on wrapped phase or extrapolated samples. The union grid
 * keeps incomplete observations visible; minCount controls which rows can
 * produce statistics, and contributor count always remains explicit. */
export function ensembleCurveStats(curves:readonly (readonly Point[])[],lo:number,hi:number,policy:EnsembleGrid,minCount=curves.length){
 if(curves.length<2||curves.length>32||!Number.isInteger(minCount)||minCount<2||minCount>curves.length||!['exact','linear'].includes(policy)||![lo,hi,hi-lo].every(Number.isFinite)||hi<=lo)throw Error('Invalid ensemble range, grid or contributor count');
 if(curves.reduce((n,p)=>n+p.length,0)>400000)throw Error('Ensemble exceeds input capacity');
 curves.forEach(validateX);
 const set=new Set<number>();for(const p of curves)for(const v of p)if(v.x>=lo&&v.x<=hi)set.add(v.x);
 if(policy==='linear'){set.add(lo);set.add(hi);}
 if(set.size*curves.length>4_000_000)throw Error('Ensemble grid exceeds comparison capacity');
 const grid=[...set].sort((a,b)=>a-b),next=curves.map(()=>0);
 if(!grid.length)throw Error('No frequency knots within requested range');
 const rows=grid.map(x=>{
  const values:number[]=[];
  for(let i=0;i<curves.length;i++){const p=curves[i];while(next[i]<p.length&&p[next[i]].x<=x)next[i]++;
   const y=policy==='exact'?(p[next[i]-1]?.x===x?p[next[i]-1].y:NaN):valueAt(p,x,next[i],linear);
   if(Number.isFinite(y))values.push(y);
  }
  const count=values.length;if(count<minCount)return {x,count,min:null,max:null,mean:null,std:null};
  const min=Math.min(...values),max=Math.max(...values),scale=Math.max(Math.abs(min),Math.abs(max));
  let avg=0,m2=0,k=0;for(const y of values){const v=scale?y/scale:0;k++;const delta=v-avg;avg+=delta/k;m2+=delta*(v-avg);}
  const mean=avg*scale,std=Math.sqrt(Math.max(0,m2/(count-1)))*scale;
  if(!Number.isFinite(mean)||!Number.isFinite(std))throw Error('Ensemble statistics exceed numerical range');
  return {x,count,min,max,mean,std};
 });
 return {rows,curves:curves.length,minCount,policy,completeRows:rows.filter(v=>v.count===curves.length).length,computedRows:rows.filter(v=>v.mean!==null).length,scope:'Pointwise sample standard deviation (n-1) in displayed units; no extrapolation or continuous bandwidth guarantee'};
}

/** Repeatability on the requested exact/linear grid. An incomplete row
 * can report the available spread but never establish all-run compliance.
 * This is pointwise, not a continuous-band or uncertainty claim. */
export function ensembleRepeatability(curves:readonly (readonly Point[])[],lo:number,hi:number,policy:EnsembleGrid,tolerance:number){
 if(!Number.isFinite(tolerance)||tolerance<0)throw Error('Invalid peak-to-peak tolerance');
 const ensemble=ensembleCurveStats(curves,lo,hi,policy,2);
 const rows=ensemble.rows.map(r=>{
  const spread=r.min===null||r.max===null?null:r.max-r.min;
  if(spread!==null&&!Number.isFinite(spread))throw Error('Repeatability spread exceeds numerical range');
  const state=r.count!==curves.length?'unobserved':spread!<=tolerance?'pass':'fail';
  return {...r,spread,state};
 });
 const pass=rows.filter(r=>r.state==='pass').length,fail=rows.filter(r=>r.state==='fail').length,unobserved=rows.length-pass-fail;
 const worst=rows.reduce<typeof rows[number]|null>((a,b)=>b.state!=='unobserved'&&(!a||b.spread!>a.spread!)?b:a,null);
 return {rows,pass,fail,unobserved,worst,accepted:pass>0&&fail===0&&unobserved===0,tolerance,scope:'pointwise peak-to-peak spread only; no continuous coverage or uncertainty claim'};
}

/** Exact compliance intervals of the piecewise-linear curves (not an
 * uncertainty claim). On each union-grid segment, max-min<=tolerance iff
 * every directed pairwise linear difference is <= tolerance. Intersect
 * inequalities analytically without oversampling or bridging missing data. */
export function ensembleRepeatabilityBandwidth(curves:readonly (readonly Point[])[],lo:number,hi:number,tolerance:number){
 if(curves.length<2||curves.length>32||![lo,hi,hi-lo,tolerance].every(Number.isFinite)||hi<=lo||tolerance<0)throw Error('Invalid repeatability range or tolerance');
 if(curves.reduce((n,p)=>n+p.length,0)>400000)throw Error('Repeatability input exceeds capacity');
 curves.forEach(validateX);
 const grid=[...new Set([lo,hi,...curves.flatMap(p=>p.filter(v=>v.x>lo&&v.x<hi).map(v=>v.x))])].sort((a,b)=>a-b);
 if(grid.length*curves.length*(curves.length-1)>20_000_000)throw Error('Repeatability bandwidth exceeds comparison capacity');
 const next=curves.map(()=>0);type State='pass'|'fail'|'unobserved';const spans:{start:number;end:number;width:number;state:State}[]=[];
 const add=(start:number,end:number,state:State)=>{if(end<=start)return;const last=spans.at(-1);if(last&&last.end===start&&last.state===state){last.end=end;last.width=end-last.start;}else spans.push({start,end,width:end-start,state});};
 const at=(x:number)=>curves.map((p,i)=>{while(next[i]<p.length&&p[next[i]].x<=x)next[i]++;return valueAt(p,x,next[i],linear);});
 let previous=at(grid[0]),worst:{x:number;spread:number}|null=null;
 const observe=(x:number,y:number[])=>{if(y.every(Number.isFinite)){const spread=Math.max(...y)-Math.min(...y);if(!Number.isFinite(spread))throw Error('Repeatability spread exceeds numerical range');if(!worst||spread>worst.spread)worst={x,spread};}};
 observe(grid[0],previous);
 for(let i=1;i<grid.length;i++){
  const x=grid[i-1],y=grid[i],current=at(y);observe(y,current);
  if(!previous.every(Number.isFinite)||!current.every(Number.isFinite)){add(x,y,'unobserved');previous=current;continue;}
  let start=0,end=1;
  const constrain=(a:number,b:number)=>{if(a>tolerance&&b>tolerance){start=1;end=0;}
   else if(a>tolerance)start=Math.max(start,Math.max(0,Math.min(1,fraction(tolerance,a,b))));
   else if(b>tolerance)end=Math.min(end,Math.max(0,Math.min(1,fraction(tolerance,a,b))));};
  for(let j=0;j<curves.length&&start<=end;j++)for(let k=j+1;k<curves.length&&start<=end;k++){
   const a=previous[j]-previous[k],b=current[j]-current[k];if(!Number.isFinite(a)||!Number.isFinite(b))throw Error('Repeatability difference exceeds numerical range');
   constrain(a,b);constrain(-a,-b);
  }
  if(start>=end)add(x,y,'fail');
  else{const l=start===0?x:coordinate(x,y,start),h=end===1?y:coordinate(x,y,end);add(x,l,'fail');add(l,h,'pass');add(h,y,'fail');}
  previous=current;
 }
 const widths:Record<State,number>={pass:0,fail:0,unobserved:0};for(const s of spans)widths[s.state]+=s.width;
 return {spans,passWidth:widths.pass,failWidth:widths.fail,unobservedWidth:widths.unobserved,coverage:Math.min(1,(widths.pass+widths.fail)/(hi-lo)),worst:worst as {x:number;spread:number}|null,accepted:spans.length===1&&spans[0].state==='pass',scope:'all selected piecewise-linear displayed curves, no extrapolation or missing-gap bridge'};
}


/** Multi-band filter compliance on a dB transmission curve.
 * Report observed extrema and violating widths, not extrapolated performance.
 * An incompletely observed band can never pass. A visible failure remains
 * a failure even when part of the band is unobserved. */
export interface FilterBand{start:number;end:number}
export function filterBandCompliance(points:readonly Point[],passband:FilterBand,stopbands:readonly FilterBand[],limits:{minimumPassDb:number;maximumRippleDb:number;maximumStopDb:number}){
 validateX(points);
 const bands=[passband,...stopbands],{minimumPassDb,maximumRippleDb,maximumStopDb}=limits;
 if(points.length>400000||stopbands.length<1||stopbands.length>2||bands.some(b=>![b.start,b.end,b.end-b.start].every(Number.isFinite)||b.start>=b.end)||![minimumPassDb,maximumRippleDb,maximumStopDb].every(Number.isFinite)||maximumRippleDb<0||maximumStopDb>=minimumPassDb)throw Error('Invalid filter band or limit');
 const sorted=[...bands].sort((a,b)=>a.start-b.start);
 if(sorted.some((b,i)=>i>0&&b.start<sorted[i-1].end))throw Error('Filter bands overlap');
 const evaluate=(band:FilterBand,role:'pass'|'stop')=>{
  const width=band.end-band.start,threshold=role==='pass'?minimumPassDb:maximumStopDb,runs:FilterBand[]=[];
  let min=Infinity,max=-Infinity,covered=0;
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=Math.max(a.x,band.start),y=Math.min(b.x,band.end);if(y<=x||!Number.isFinite(a.y)||!Number.isFinite(b.y))continue;
   const l=linear(a.y,b.y,fraction(x,a.x,b.x)),h=linear(a.y,b.y,fraction(y,a.x,b.x));
   min=Math.min(min,l,h);max=Math.max(max,l,h);covered+=y-x;const last=runs.at(-1);if(last&&last.end===x)last.end=y;else runs.push({start:x,end:y});
  }
  const complete=runs.length===1&&runs[0].start===band.start&&runs[0].end===band.end;
  const observed=covered>0,ripple=observed?max-min:null;
  if(ripple!==null&&!Number.isFinite(ripple))throw Error('Filter extrema overflow');
  const violations=observed?thresholdIntervals(points,band.start,band.end,threshold,role==='pass'?'below':'above',true):null;
  const failed=observed&&(role==='pass'?(min<minimumPassDb||ripple!>maximumRippleDb):max>maximumStopDb);
  return {...band,role,minDb:observed?min:null,maxDb:observed?max:null,rippleDb:role==='pass'?ripple:null,thresholdDb:threshold,coverage:Math.min(1,covered/width),unobservedWidth:complete?0:Math.max(0,width-covered),violatedWidth:violations?.matched??0,violationIntervals:violations?.intervals??[],complete,verdict:failed?'FAIL' as const:complete?'PASS' as const:'INCOMPLETE' as const};
 };
 const rows=[evaluate(passband,'pass'),...stopbands.map(b=>evaluate(b,'stop'))];
 return {bands:rows,limits:{...limits},verdict:rows.some(b=>b.verdict==='FAIL')?'FAIL' as const:rows.every(b=>b.verdict==='PASS')?'PASS' as const:'INCOMPLETE' as const};
}


/** Best-fit electrical delay of an ALREADY unwrapped phase trace in degrees
 * versus GHz. Fits a continuous piecewise-linear trace with equal frequency
 * weighting (not equal sample weighting). Refuses every missing segment,
 * because separate unwrap runs have no reliable common 360° phase origin.
 * Delay is an affine phase slope, not the frequency-resolved group delay. */
export function fitLinearPhaseDelay(points:readonly Point[],loGHz:number,hiGHz:number){
 validateX(points);const width=hiGHz-loGHz;
 if(points.length>400000||![loGHz,hiGHz,width].every(Number.isFinite)||loGHz<0||width<=0)throw Error('Invalid electrical delay band');
 const knots:Point[]=[];let cursor=loGHz;
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],start=Math.max(a.x,loGHz),end=Math.min(b.x,hiGHz);
  if(end<=start)continue;
  if(!Number.isFinite(a.y)||!Number.isFinite(b.y)||start!==cursor)throw Error('Phase fit requires one continuous valid unwrap run');
  const left=linear(a.y,b.y,fraction(start,a.x,b.x)),right=linear(a.y,b.y,fraction(end,a.x,b.x));
  if(!Number.isFinite(left)||!Number.isFinite(right))throw Error('Invalid phase sample');
  if(!knots.length)knots.push({x:start,y:left});knots.push({x:end,y:right});cursor=end;
 }
 if(cursor!==hiGHz||knots.length<3)throw Error('Phase fit requires complete coverage and at least three knots');
 const phaseRef=knots[0].y,t=(x:number)=>(x-loGHz)/width-.5;
 let average=0,covariance=0;
 for(let i=1;i<knots.length;i++){
  const a=knots[i-1],b=knots[i],u=t(a.x),v=t(b.x),l=a.y-phaseRef,r=b.y-phaseRef,w=(b.x-a.x)/width;
  average+=w*(l+r)/2;
  // Exact integral of the product of two linear functions on the segment.
  covariance+=w*(2*u*l+u*r+v*l+2*v*r)/6;
 }
 const slopeNormalized=12*covariance,slopeDegPerGHz=slopeNormalized/width,delayPs=-slopeDegPerGHz*1000/360,centerPhaseDeg=phaseRef+average;
 const rows=knots.map(p=>{const model=average+slopeNormalized*t(p.x);return {x:p.x,observedDeg:p.y,fittedDeg:phaseRef+model,residualDeg:(p.y-phaseRef)-model};});
 let maxResidualDeg=0,minResidual=Infinity,maxResidual=-Infinity,ss=0;
 for(let i=0;i<rows.length;i++){const r=rows[i].residualDeg;maxResidualDeg=Math.max(maxResidualDeg,Math.abs(r));minResidual=Math.min(minResidual,r);maxResidual=Math.max(maxResidual,r);if(i){const a=rows[i-1],w=(rows[i].x-a.x)/width,l=a.residualDeg;ss+=w*(l*l+l*r+r*r)/3;}}
 const rmsResidualDeg=Math.sqrt(Math.max(0,ss)),peakToPeakDeg=maxResidual-minResidual;
 if(![delayPs,centerPhaseDeg,slopeDegPerGHz,maxResidualDeg,rmsResidualDeg,peakToPeakDeg].every(Number.isFinite)||rows.some(r=>!Number.isFinite(r.fittedDeg)||!Number.isFinite(r.residualDeg)))throw Error('Phase fit overflow');
 return {delayPs,centerGHz:loGHz+width/2,centerPhaseDeg,slopeDegPerGHz,maxResidualDeg,rmsResidualDeg,peakToPeakDeg,rows};
}


/** Compare unwrapped phase traces using circular separation in [0,180]
 * on the continuous common band. Insert all 180° turning points of the
 * absolute circular distance before solving the tolerance crossings.
 * Missing runs and out-of-domain intervals never count as passing. */
export function phaseMatchCompliance(a:readonly Point[],b:readonly Point[],lo:number,hi:number,toleranceDeg:number){
 if(![lo,hi,hi-lo,toleranceDeg].every(Number.isFinite)||hi<=lo||lo<0||toleranceDeg<0||toleranceDeg>180||a.length+b.length>400000)throw Error('Invalid phase matching band or tolerance');
 const error:Point[]=[],violations:{start:number;end:number;width:number}[]=[],runs:{start:number;end:number}[]=[];let previous:{x:number;a:number;b:number}|undefined,covered=0,violated=0,sum=0,max=0;
 const push=(x:number,y:number)=>{const last=error.at(-1);if(last?.x===x){if(last.y!==y&&Number.isFinite(last.y)&&Number.isFinite(y)&&Math.abs(last.y-y)>1e-7)throw Error('Inconsistent phase segment');return;}if(error.length>=400000)throw Error('Phase match capacity exceeded');error.push({x,y});};
 const segment=(x:number,y:number,l:number,r:number)=>{
  const w=y-x;covered+=w;sum+=w*(l*l+l*r+r*r)/3;max=Math.max(max,l,r);
  const left=l>toleranceDeg,right=r>toleranceDeg;
  if(left||right){let start=x,end=y;if(left!==right){const cross=coordinate(x,y,(toleranceDeg-l)/(r-l));if(left)end=cross;else start=cross;}
   if(end>start){violated+=end-start;const last=violations.at(-1);if(last&&last.end===start){last.end=end;last.width=end-last.start;}else violations.push({start,end,width:end-start});}
  }
 };
 for(const p of aligned(a,b)){
  const q=previous;previous=p;if(!q||![q.a,q.b,p.a,p.b].every(Number.isFinite))continue;
  const start=Math.max(lo,q.x),end=Math.min(hi,p.x);if(!(end>start))continue;
  const left=q.a-q.b,right=p.a-p.b;if(![left,right].every(Number.isFinite)||Math.max(Math.abs(left),Math.abs(right))>1e12)throw Error('Unrepresentable phase difference');
  const d0=linear(left,right,fraction(start,q.x,p.x)),d1=linear(left,right,fraction(end,q.x,p.x));
  const last=runs.at(-1);if(last&&last.end===start)last.end=end;else{if(last)push((last.end+start)/2,NaN);runs.push({start,end});}
  const knots=[{x:start,y:Math.abs(wrapDegrees(d0))}];
  const lower=Math.min(d0,d1),upper=Math.max(d0,d1),first=Math.floor(lower/180)+1,lastTurn=Math.ceil(upper/180)-1;
  if(lastTurn-first>400000-error.length)throw Error('Phase match capacity exceeded');
  for(let k=first;k<=lastTurn;k++){const x=coordinate(start,end,(k*180-d0)/(d1-d0));if(x>start&&x<end)knots.push({x,y:Math.abs(wrapDegrees(k*180))});}
  knots.sort((a,b)=>a.x-b.x);knots.push({x:end,y:Math.abs(wrapDegrees(d1))});
  push(knots[0].x,knots[0].y);for(let i=1;i<knots.length;i++){const a=knots[i-1],b=knots[i];if(b.x<=a.x)continue;segment(a.x,b.x,a.y,b.y);push(b.x,b.y);}
 }
 if(!covered||!Number.isFinite(sum))throw Error('No continuous valid phase matching intervals');
 const complete=runs.length===1&&runs[0].start===lo&&runs[0].end===hi;
 return {error,violations,toleranceDeg,maxErrorDeg:max,rmsErrorDeg:Math.sqrt(sum/covered),covered,coverage:Math.min(1,covered/(hi-lo)),violatedWidth:violated,complete,verdict:max>toleranceDeg?'FAIL' as const:complete?'PASS' as const:'INCOMPLETE' as const};
}

/** Frequency-weighted mean of linear power ratio, not arithmetic dB.
 * Assumes piecewise-linear dB interpolation only over valid observed segments.
 * Integration is analytic, with endpoint scaling to avoid exponential overflow. */
export function bandPowerAverage(points:readonly Point[],lo:number,hi:number){
 validateX(points);if(!Number.isFinite(lo)||!Number.isFinite(hi)||!(hi>lo)||!Number.isFinite(hi-lo))throw Error('Invalid power-average range');
 const runs:{start:number;end:number;aDb:number;bDb:number}[]=[];let peak=-Infinity,covered=0,min=Infinity;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],start=Math.max(lo,a.x),end=Math.min(hi,b.x);if(end<=start||!Number.isFinite(a.y)||!Number.isFinite(b.y))continue;
  const aDb=linear(a.y,b.y,fraction(start,a.x,b.x)),bDb=linear(a.y,b.y,fraction(end,a.x,b.x));
  if(!Number.isFinite(aDb)||!Number.isFinite(bDb))throw Error('Invalid dB segment');peak=Math.max(peak,aDb,bDb);min=Math.min(min,aDb,bDb);covered+=end-start;runs.push({start,end,aDb,bDb});
 }
 if(!runs.length||!(covered>0))throw Error('No finite power intervals');
 const scale=Math.LN10/10;let weighted=0;
 const rows=runs.map(r=>{const d=Math.abs(r.bDb-r.aDb)*scale,meanRelative=Math.exp((Math.max(r.aDb,r.bDb)-peak)*scale)*(d===0?1:-Math.expm1(-d)/d);weighted+=meanRelative*((r.end-r.start)/covered);return {start:r.start,end:r.end,meanDb:Math.max(r.aDb,r.bDb)+10*Math.log10(d===0?1:-Math.expm1(-d)/d)};});
 if(!(weighted>0)||!Number.isFinite(weighted))throw Error('Power average outside numeric range');
 const averageDb=peak+10*Math.log10(weighted),ratio=10**(averageDb/10);
 if(!Number.isFinite(averageDb))throw Error('Power average outside numeric range');
 const coverage=Math.min(1,covered/(hi-lo)),complete=runs[0].start===lo&&runs.at(-1)!.end===hi&&runs.every((r,i)=>i===0||r.start===runs[i-1].end);
 return {averageDb,linearPowerRatio:Number.isFinite(ratio)&&ratio>0?ratio:null,minDb:min,maxDb:peak,covered,coverage,complete,rows};
}
