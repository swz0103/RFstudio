import type {Plot} from './plot';
import {isRestrictedRfMode,isStabilityMode,isGainMode} from './projection-version';
type Trace=Plot['traces'][number];
type Axis='left'|'right';
function compatible(a:string,b:string){return !isRestrictedRfMode(a)&&!isRestrictedRfMode(b)||a===b||isStabilityMode(a)&&isStabilityMode(b)||isGainMode(a)&&isGainMode(b);}
/** Advanced RF quantities must not share an axis with unrelated quantities.
 * Legacy mixed axes are deliberately unchanged. Hidden curves count as well. */
export function validateAdvancedAxes(traces:readonly Trace[]){
 for(const axis of ['left','right'] as const){
  const modes=traces.filter(t=>(t.axis??'left')===axis).map(t=>t.mode);
  const advanced=modes.find(isRestrictedRfMode);
  if(advanced!==undefined&&modes.some(m=>!compatible(m,advanced)))throw Error('不同工程量需要獨立 Y 軸；請使用另一軸或另建圖表');
 }
}
export function axisForNewTrace(traces:readonly Trace[],mode:string):Axis{
 for(const axis of ['left','right'] as const)if(traces.filter(t=>(t.axis??'left')===axis).every(t=>compatible(t.mode,mode)))return axis;
 throw Error('沒有相容 Y 軸；請另建圖表');
}
