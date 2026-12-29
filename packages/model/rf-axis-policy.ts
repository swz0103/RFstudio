import type {Plot} from './plot';
import {isRestrictedRfMode,isStabilityMode,isGainMode} from './projection-version';
type Trace=Plot['traces'][number];
type Axis='left'|'right';
function compatible(a:string,b:string){return !isRestrictedRfMode(a)&&!isRestrictedRfMode(b)||a===b||isStabilityMode(a)&&isStabilityMode(b)||isGainMode(a)&&isGainMode(b);}
/** Curves that read on one scale: the same quantity, or the plain numbers |S|, real and imaginary part.
 * A table column can hold anything, so it is never a reason to leave an axis. */
const plain=(m:string)=>m==='mag'||m==='re'||m==='im';
const together=(a:string,b:string)=>compatible(a,b)&&(a===b||a.startsWith('table:')||b.startsWith('table:')||isRestrictedRfMode(a)||plain(a)&&plain(b));
/** Advanced RF quantities must not share an axis with unrelated quantities.
 * Basic quantities that a user puts on one axis by hand stay there. Hidden curves count as well. */
export function validateAdvancedAxes(traces:readonly Trace[]){
 for(const axis of ['left','right'] as const){
  const modes=traces.filter(t=>(t.axis??'left')===axis).map(t=>t.mode);
  const advanced=modes.find(isRestrictedRfMode);
  if(advanced!==undefined&&modes.some(m=>!compatible(m,advanced)))throw Error('單位不同的曲線不能共用這個 Y 軸；請放到另一個 Y 軸或別張圖');
 }
}
/** The axis for a curve of this quantity: beside curves like it first, then an axis that is free. */
export function axisForNewTrace(traces:readonly Trace[],mode:string,now:Axis='left'):Axis{
 const order:Axis[]=now==='left'?['left','right']:['right','left'],on=(axis:Axis)=>traces.filter(t=>(t.axis??'left')===axis);
 const axis=order.find(a=>on(a).length>0&&on(a).every(t=>together(t.mode,mode)))??order.find(a=>!on(a).length);
 if(!axis)throw Error('左右兩個 Y 軸都有別的單位了；請把這條曲線放到別張圖');
 return axis;
}
/** The axis for a column of a table: with its own unit where one is known, on the other axis beside a different one. */
export function axisForUnit(units:readonly (readonly [Axis,string])[],unit:string):Axis{
 const on=(axis:Axis)=>units.filter(u=>u[0]===axis).map(u=>u[1]),left=on('left'),right=on('right');
 return unit&&left.length>0&&left.every(u=>u&&u!==unit)&&right.every(u=>u===unit)?'right':'left';
}
/** Give a curve another quantity. It moves to the axis where that quantity belongs, and the left axis is never left empty. */
export function changeQuantity(p:Plot,t:Trace,mode:string){
 const was=t.axis??'left',axis=axisForNewTrace(p.traces.filter(q=>q!==t),mode,was),s=p.settings;t.mode=mode;
 if(axis==='right')t.axis=axis;else delete t.axis;
 // What was typed for the old quantity - limits, lines, a name - says nothing about the new one.
 if(s&&!p.traces.some(q=>q!==t&&(q.axis??'left')===axis)){
  s[axis]={scale:'linear'};s.references=s.references.filter(r=>r.axis!==axis);if(s.axisTitles)delete s.axisTitles[axis];
  for(const i of [...(p.insets??[]),...(p.inset?[p.inset]:[])])delete i[axis];
 }
 fillLeft(p);
}
/** With curves only at the right, they and their axis go to the left. */
export function fillLeft(p:Plot){
 const s=p.settings;if(!p.traces.length||p.traces.some(q=>(q.axis??'left')==='left'))return;
 for(const q of p.traces)delete q.axis;if(!s)return;
 s.left=s.right;s.right={scale:'linear'};s.references=s.references.filter(r=>r.axis!=='left').map(r=>r.axis==='right'?{...r,axis:'left' as const}:r);
 if(s.axisTitles){const {x,right}=s.axisTitles;s.axisTitles={...(x?{x}:{}),...(right?{left:right}:{})}}
}
