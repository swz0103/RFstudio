import type {Plot} from '../../../packages/model/plot';
import type {TraceDisplay} from '../../../packages/model/trace-style';
import type {TracePatch} from '../../../packages/app/plot-commands';
import {el,entry} from '../dom';
import {row,symbolButton} from '../style-buttons';

type Trace=Plot['traces'][number];
const shown=(d:TraceDisplay|undefined)=>d==='both'||d==='points';
/** A long sweep with a symbol on every sample is one thick band, so symbols on a line start as twenty even ones. */
export const withPoints=(t:Trace,display:TraceDisplay,samples:number):TracePatch=>display==='both'&&!shown(t.display)&&t.pointCount===undefined&&samples>60?{pointCount:20}:{};
/** Look and number of the symbols of a curve; nothing while it has none. */
export function symbolRows(t:Trace,trace:(p:TracePatch)=>void,number:(text:string)=>number|undefined,refuse:(why:string)=>void):HTMLElement[]{
 if(!shown(t.display))return [];
 const count=entry('顯示幾個',t.pointCount===undefined?'':String(t.pointCount),v=>{if(!v.trim()){trace({pointCount:undefined});return}const n=number(v);if(n!==undefined)trace({pointCount:n})},true);count.placeholder='全部';count.title='沿曲線平均取這麼多個；留空就全部顯示，線仍用全部資料';
 return [row('符號',symbolButton('符號',{shape:t.symbol??'circle',size:t.pointSize??3,fill:t.hollow?'#ffffff':t.pointFill,edge:t.pointEdge},t.color,12,l=>trace({symbol:l.shape,pointSize:l.size,hollow:l.fill==='#ffffff'?true:undefined,pointFill:l.fill==='#ffffff'?undefined:l.fill,pointEdge:l.edge}),refuse),count,el('span','b-dash','個'))];
}
