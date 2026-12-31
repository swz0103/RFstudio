import {chartGeometry,type ChartDisplay} from '../model/plot-geometry';
import type {Curve} from '../model/curve';
import type {Point} from '../model/point';
import type {Plot} from '../model/plot';
import {extents} from './extras';
import {niceStep} from './axes';
import {axisMap} from './axis-map';
import {Axis,Settings,defaults,domainFromExtents,transform,validateSettings,groupDelayBounds,engineeringDisplayBounds} from './settings';
export type Range=[number,number];
/** Without limits of its own the axis stops at 10: outside a passband the ratio runs into the thousands. */
const standingWaveBounds=(hi:number):readonly [number,number]=>Number.isFinite(hi)?[1,Math.max(1.1,Math.min(10,hi))]:[Infinity,-Infinity];
/** How far points reach on two axes, kept per list: a list of points is never changed, and one picture asks for this several times. */
const known=new WeakMap<readonly Point[],Map<string,readonly [number,number,number,number]>>();
function reachOf(points:readonly Point[],x:Axis,y:Axis):readonly [number,number,number,number]{
 const key=`${x.scale} ${y.scale}`,had=known.get(points),hit=had?.get(key);if(hit)return hit;
 let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
 // A point must be drawable on BOTH axes.
 for(const q of points){const a=transform(q.x,x),b=transform(q.y,y);if(!Number.isFinite(a)||!Number.isFinite(b))continue;if(a<x0)x0=a;if(a>x1)x1=a;if(b<y0)y0=b;if(b>y1)y1=b}
 const out=[x0,x1,y0,y1] as const;if(had)had.set(key,out);else known.set(points,new Map([[key,out]]));return out;
}
/** Viewport can also be used with a geometry/settings-only descriptor. */
export function viewport(plot:Pick<Plot,'settings'|'aspectRatio'>&Partial<Pick<Plot,'traces'>>,curves:Curve[],display:ChartDisplay=false){
  const cfg=plot.settings??defaults(), visible=curves.filter(c=>!c.hidden);
  const dual=visible.some(c=>c.axis==='right');
  const bounds={x:[Infinity,-Infinity],left:[Infinity,-Infinity],right:[Infinity,-Infinity]};
  const add=(key:'x'|'left'|'right',v:number)=>{const a=bounds[key];if(v<a[0])a[0]=v;if(v>a[1])a[1]=v;};
  for(const c of visible){const axis=c.axis??'left',reach=reachOf(c.points,cfg.x,cfg[axis]);if(reach[0]<=reach[1]){for(const v of [reach[0],reach[1]])add('x',v);for(const v of [reach[2],reach[3]])add(axis,v)}
   for(const e of extents(c)){for(const v of e.x??[]){const x=transform(v,cfg.x);if(Number.isFinite(x))add('x',x)}for(const v of e.y??[]){const y=transform(v,cfg[axis]);if(Number.isFinite(y))add(axis,y)}}}
  // A line drawn at a value is part of the picture, as long as its axis has curves.
  for(const r of cfg.references)if(Number.isFinite(bounds[r.axis][0])){const v=transform(r.value,cfg[r.axis]);if(Number.isFinite(v))add(r.axis,v)}
  const modes=new Map((plot.traces??[]).map(t=>[t.id,t.mode]));
  const strict=new Set((plot.traces??[]).filter(t=>t.projectionVersion===2).map(t=>t.id));
  const range=(key:'x'|'left'|'right')=>{
   const onAxis=visible.filter(c=>(c.axis??'left')===key);
   const raw=bounds[key];
   const autoY=key!=='x'&&cfg[key].scale==='linear'&&onAxis.length>0;
   const [lo,hi]=autoY&&onAxis.every(c=>modes.get(c.id)==='vswr')?standingWaveBounds(raw[1]):autoY&&onAxis.every(c=>modes.get(c.id)==='group-delay')?groupDelayBounds(raw[0],raw[1]):autoY&&cfg[key].min===undefined&&cfg[key].max===undefined&&onAxis.every(c=>strict.has(c.id))?engineeringDisplayBounds(raw[0],raw[1],onAxis.every(c=>/\((dB|°)\)$/.test(c.yLabel??''))):raw;
   const a=cfg[key];
   // A colour map fills its frame, and bars stand on the axis.
   if(a.min===undefined&&a.max===undefined&&hi>lo){if(key!=='right'&&visible.some(c=>c.map))return [lo,hi] as Range;
    if(key!=='x'&&a.scale==='linear'&&onAxis.some(c=>c.display==='bars'||c.binWidth!==undefined)&&(lo===0||hi===0)){const pad=(hi-lo)*.05;return [lo===0?0:lo-pad,hi===0?0:hi+pad] as Range}}
   if(key==='x'&&cfg.tidy&&a.scale==='linear'&&a.min===undefined&&a.max===undefined&&hi>lo&&Number.isFinite(hi-lo)){
    const step=niceStep(hi-lo,5),near=(v:number,round:number)=>Math.abs(v-round)<=(hi-lo)*.04?round:v;
    return [Number(near(lo,Math.floor(lo/step+1e-9)*step).toPrecision(12)),Number(near(hi,Math.ceil(hi/step-1e-9)*step).toPrecision(12))] as Range;
   }
   return domainFromExtents(lo,hi,a);
  };
  return {layout:chartGeometry(plot,visible.length,dual,display).layout,dual,x:range('x'),left:range('left'),right:range('right')};
}
function fromRange(axis:Axis,range:Range):Axis{
  const [a,b]=range.map(v=>axis.scale==='log'?10**v:v);
  if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b||(axis.scale==='log'&&a<=0))throw Error('超出可顯示座標範圍');
  return {...axis,min:a,max:b,typed:axis.typed??{...(axis.min===undefined?{}:{min:axis.min}),...(axis.max===undefined?{}:{max:axis.max})}};
}
function clamp(v:number){return Math.max(0,Math.min(1,v));}
export function zoomRange(range:Range,anchor:number,factor:number):Range{
  if(!Number.isFinite(factor)||factor<=0||!Number.isFinite(anchor))throw Error('縮放參數錯誤');
  const [a,b]=range,t=a+(b-a)*clamp(anchor);return [t+(a-t)*factor,t+(b-t)*factor];
}
export function selectRange(range:Range,a:number,b:number):Range{
  if(!Number.isFinite(a)||!Number.isFinite(b))throw Error('框選參數錯誤');
  const lo=clamp(Math.min(a,b)),hi=clamp(Math.max(a,b));
  if(hi-lo<.005)throw Error('框選範圍過小');return [range[0]+lo*(range[1]-range[0]),range[0]+hi*(range[1]-range[0])];
}
/** An axis keeps what it has when `operation` gives back the range it got. `along` turns a position on the screen (0 left or bottom, 1 right or top) into the part of the range it stands for. */
export function changeView(plot:Plot,curves:Curve[],operation:(range:Range,key:'x'|'left'|'right',along:(position:number)=>number)=>Range):Settings{
  if(plot.kind!=='xy')throw Error('僅支援直角座標圖');
  const cfg=structuredClone(plot.settings??defaults()),v=viewport(plot,curves);
  for(const key of ['x','left','right'] as const){if(key==='right'&&!v.dual)continue;const r=v[key],m=axisMap(r,cfg[key]);const next=operation(r,key,t=>(m.from(t)-r[0])/(r[1]-r[0]));if(next!==r)cfg[key]=fromRange(cfg[key],next);}
  validateSettings(cfg);return cfg;
}
