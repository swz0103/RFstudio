import type {ShapeStyle} from '../../../packages/rf-visio/drawing';
import {tiles} from '../picture-rows';
type Look=Pick<ShapeStyle,'stroke'|'fill'|'textColor'|'strokeWidth'>;
/** Line, fill and letters that go together, as in the quick styles of Visio. */
const LOOKS:readonly (readonly [string,Look])[]=[
 ['線框',{stroke:'#243247',fill:'none',textColor:'#243247',strokeWidth:2}],['藍',{stroke:'#1f5fa8',fill:'#e4edf7',textColor:'#123a68',strokeWidth:1.5}],['綠',{stroke:'#0f7d60',fill:'#e0f2ec',textColor:'#0a4f3d',strokeWidth:1.5}],
 ['黃',{stroke:'#a87a08',fill:'#fbf2d9',textColor:'#5f4504',strokeWidth:1.5}],['紅',{stroke:'#b93a33',fill:'#fbe7e5',textColor:'#7a221d',strokeWidth:1.5}],['灰',{stroke:'#6b7682',fill:'#eceff2',textColor:'#2f3841',strokeWidth:1.5}],
 ['深藍',{stroke:'#082850',fill:'#082850',textColor:'#ffffff',strokeWidth:1.5}],['黑線',{stroke:'#000000',fill:'#ffffff',textColor:'#000000',strokeWidth:1}]];
export const readyShapes=(now:ShapeStyle|undefined,set:(v:Partial<ShapeStyle>)=>void):HTMLElement=>tiles('一鍵樣式',LOOKS.map(([name,q])=>({name,on:!!now&&(Object.keys(q) as (keyof Look)[]).every(k=>now[k]===q[k]),run:()=>set(q),
 picture:`<rect x="9" y="8" width="42" height="24" rx="4" fill="${q.fill}" stroke="${q.stroke}" stroke-width="${q.strokeWidth}"/><path d="M20 20H40" stroke="${q.textColor}" stroke-width="2.500" stroke-linecap="round"/>`})));
