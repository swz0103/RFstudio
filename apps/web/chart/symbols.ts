import type {Plot} from '../../../packages/model/plot';
import type {TraceDisplay} from '../../../packages/model/trace-style';
import type {TracePatch} from '../../../packages/app/plot-commands';
import {choice,entry} from '../dom';
import {flag,row} from './axes';

type Trace=Plot['traces'][number];
const SHAPES=[['circle','● 圓'],['square','■ 方'],['diamond','◆ 菱形'],['triangle','▲ 三角'],['down','▼ 倒三角'],['cross','✕ 叉'],['plus','＋ 十字']] as const;
const shown=(d:TraceDisplay|undefined)=>d==='both'||d==='points';
/** A long sweep with a symbol on every sample is one thick band, so symbols on a line start as twenty even ones. */
export const withPoints=(t:Trace,display:TraceDisplay,samples:number):TracePatch=>display==='both'&&!shown(t.display)&&t.pointCount===undefined&&samples>60?{pointCount:20}:{};
/** Shape, size and number of the symbols of a curve; nothing while it has none. */
export function symbolRows(t:Trace,trace:(p:TracePatch)=>void,number:(text:string)=>number|undefined):HTMLElement[]{
 if(!shown(t.display))return [];
 const shape=t.symbol??'circle',strokes=shape==='cross'||shape==='plus';
 const size=entry('符號大小',String(t.pointSize??3),v=>{const n=number(v);if(n!==undefined)trace({pointSize:n})},true);size.dataset.narrow='';size.title='1 到 8';
 const count=entry('顯示幾個',t.pointCount===undefined?'':String(t.pointCount),v=>{if(!v.trim()){trace({pointCount:undefined});return}const n=number(v);if(n!==undefined)trace({pointCount:n})},true);count.placeholder='全部';count.title='沿曲線平均取這麼多個；線仍用全部資料';
 return [row('符號',choice('符號',SHAPES,shape,symbol=>trace({symbol})),size),
  row('顯示幾個',count,flag('全部',t.pointCount===undefined,()=>trace({pointCount:undefined})),strokes?null:flag('空心',!!t.hollow,()=>trace({hollow:!t.hollow})))];
}
