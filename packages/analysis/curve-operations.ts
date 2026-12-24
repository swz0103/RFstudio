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


/** Integrate piecewise linear finite segments over a requested closed interval.
 * Invalid endpoints break the integral; no extrapolation or gap bridging. */
export function integrateCurve(points:readonly Point[],lo:number,hi:number){validateX(points);if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo||!Number.isFinite(hi-lo))throw Error('Invalid integration range');let integral=0,covered=0,segments=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=Math.max(lo,a.x),y=Math.min(hi,b.x);if(y<=x||!Number.isFinite(a.y)||!Number.isFinite(b.y))continue;const l=linear(a.y,b.y,fraction(x,a.x,b.x)),h=linear(a.y,b.y,fraction(y,a.x,b.x)),part=trapezoidMean(l,h)*(y-x);if(!Number.isFinite(part))throw Error('Integral overflow');integral+=part;covered+=y-x;segments++;}if(!segments||!Number.isFinite(integral))throw Error('No finite integration segments');return {integral,covered,requested:hi-lo,coverage:Math.min(1,covered/(hi-lo)),segments,mean:integral/covered};}


/** Axis-weighted statistics of a piecewise linear curve over explicit bounds. */
export function intervalCurveStats(points:readonly Point[],lo:number,hi:number){validateX(points);if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo||!Number.isFinite(hi-lo))throw Error('Invalid statistics range');let covered=0,mean=0,variance=0,min=Infinity,max=-Infinity,segments=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=Math.max(lo,a.x),y=Math.min(hi,b.x);if(y<=x||!Number.isFinite(a.y)||!Number.isFinite(b.y))continue;const l=linear(a.y,b.y,fraction(x,a.x,b.x)),h=linear(a.y,b.y,fraction(y,a.x,b.x)),w=y-x,m=trapezoidMean(l,h),v=((h-l)/Math.sqrt(12))**2,next=covered+w,ratio=w/next,delta=m-mean;variance=variance*(1-ratio)+v*ratio+delta*delta*ratio*(1-ratio);mean=mean*(1-ratio)+m*ratio;covered=next;min=Math.min(min,l,h);max=Math.max(max,l,h);segments++;}const std=Math.sqrt(variance),rms=Math.hypot(mean,std);if(!segments||![mean,std,rms,min,max].every(Number.isFinite))throw Error('No finite statistics or overflow');return {min,max,mean,std,rms,covered,coverage:Math.min(1,covered/(hi-lo)),segments};}

/** Identify continuous intervals meeting a threshold under a piecewise-linear
 * model. Missing data split runs, including intervals with no valid neighbors. */
export function thresholdIntervals(points:readonly Point[],lo:number,hi:number,level:number,direction:'above'|'below',strict=false){
 validateX(points);if(![lo,hi,level,hi-lo].every(Number.isFinite)||hi<=lo||!['above','below'].includes(direction))throw Error('Invalid threshold interval');const result:{start:number;end:number;width:number}[]=[];let covered=0,matched=0;const meets=(y:number)=>direction==='above'?(strict?y>level:y>=level):(strict?y<level:y<=level);
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=Math.max(lo,a.x),y=Math.min(hi,b.x);if(y<=x||!Number.isFinite(a.y)||!Number.isFinite(b.y))continue;covered+=y-x;const l=linear(a.y,b.y,fraction(x,a.x,b.x)),h=linear(a.y,b.y,fraction(y,a.x,b.x)),p=meets(l),q=meets(h);if(!p&&!q)continue;let start=x,end=y;if(p!==q){const scale=Math.max(Math.abs(l),Math.abs(h),Math.abs(level),Number.MIN_VALUE),t=(level/scale-l/scale)/(h/scale-l/scale),cross=coordinate(x,y,Math.max(0,Math.min(1,t)));if(p)end=cross;else start=cross;}if(end<=start)continue;matched+=end-start;const last=result[result.length-1];if(last&&last.end===start){last.end=end;last.width=end-last.start;}else result.push({start,end,width:end-start});}
 if(!covered)throw Error('No finite threshold intervals');return {intervals:result,covered,matched,coverage:Math.min(1,covered/(hi-lo)),fraction:Math.min(1,matched/covered)};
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

export type EnsembleGrid='exact'|'linear';




/** Multi-band filter compliance on a dB transmission curve.
 * Report observed extrema and violating widths, not extrapolated performance.
 * An incompletely observed band can never pass. A visible failure remains
 * a failure even when part of the band is unobserved. */
export interface FilterBand{start:number;end:number}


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



