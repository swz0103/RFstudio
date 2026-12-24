import type {Point} from '../model/point';
import type {Axis} from '../model/plot';
export type {Settings,Axis,Scale} from '../model/plot';
export {defaults,validateSettings} from '../model/plot';
export function transform(v:number,a:Axis){return a.scale==='log'?(v>0?Math.log10(v):NaN):v}
export function domain(values:Iterable<number>,a:Axis):[number,number]{let lo=Infinity,hi=-Infinity;for(const v of values){const t=transform(v,a);if(Number.isFinite(t)){lo=Math.min(lo,t);hi=Math.max(hi,t)}}return domainFromExtents(lo,hi,a)}
/** Bounds already transformed into axis space, accumulated without temporary arrays. */
export function domainFromExtents(lo:number,hi:number,a:Axis):[number,number]{if(!Number.isFinite(lo)){lo=0;hi=1}if(lo===hi){lo-=.5;hi+=.5}let pad=(hi-lo)*.05;lo=a.min===undefined?lo-pad:transform(a.min,a);hi=a.max===undefined?hi+pad:transform(a.max,a);if(lo>=hi){if(a.min!==undefined&&a.max===undefined)hi=lo+1;else if(a.max!==undefined&&a.min===undefined)lo=hi-1;else throw Error('座標範圍錯誤')}if(!Number.isFinite(lo)||!Number.isFinite(hi)||!Number.isFinite(hi-lo)||hi<=lo)throw Error('座標超出可顯示範圍');return [lo,hi]}
export function targetCrossings(points:Point[],target:number):Point[]{if(!Number.isFinite(target))throw Error('目標值錯誤');const out:Point[]=[];for(let i=0;i<points.length;i++){const p=points[i];if(!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;if(p.y===target){out.push({...p});continue}const q=points[i+1];if(q&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&((p.y<target&&q.y>target)||(p.y>target&&q.y<target)))out.push({x:p.x+(q.x-p.x)*(target-p.y)/(q.y-p.y),y:target})}return out}
export function extremum(points:Point[],which:'min'|'max'){let idx=-1;for(let i=0;i<points.length;i++){const p=points[i];if(Number.isFinite(p.x)&&Number.isFinite(p.y)&&(idx<0||(which==='min'?p.y<points[idx].y:p.y>points[idx].y)))idx=i}return idx}

/** Display only: a group delay in nanoseconds must not inherit the generic +/-0.5-unit constant-axis padding. */
export function groupDelayBounds(lo:number,hi:number):[number,number]{
 if(!Number.isFinite(lo)||!Number.isFinite(hi))return [lo,hi];
 const magnitude=Math.max(Math.abs(lo),Math.abs(hi)),half=magnitude===0?5e-4:Math.max(Number.MIN_VALUE,magnitude*.025);
 if(hi-lo>=2*half)return [lo,hi];
 const middle=lo+(hi-lo)/2;
 return [Math.max(-Number.MAX_VALUE,middle-half),Math.min(Number.MAX_VALUE,middle+half)];
}

/** Auto display range floor for RF quantities: a thousandth of a dB or degree, else a thousandth of the value.
 * A constant trace is then a flat line, not the last printed digit of the file blown up to full height.
 * Data, CSV, markers and explicit bounds remain unchanged. Group delay has its own policy. */
export function engineeringDisplayBounds(lo:number,hi:number,decibelOrDegree=false):[number,number]{
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo>hi||lo===hi)return [lo,hi];
 const size=Math.max(Math.abs(lo),Math.abs(hi)),half=Math.max(5e-9*Math.max(1,size),5e-4*(decibelOrDegree?1:size));
 if(hi-lo>=2*half)return [lo,hi];
 const middle=lo+(hi-lo)/2;
 return [Math.max(-Number.MAX_VALUE,middle-half),Math.min(Number.MAX_VALUE,middle+half)];
}
