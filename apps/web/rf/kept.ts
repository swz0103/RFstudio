import {parseTools,type ToolSettings} from '../../../packages/model/tool-settings';
import type {BenchHost} from '../host';
let host:BenchHost|undefined;
/** Settings of the tools live in the project; this is where they are read and changed. */
export const keepIn=(h:BenchHost)=>{host=h};
export interface Kept<T>{
 /** The settings to show and to change. A new object after another project was opened or a step was taken back. */
 readonly value:T;
 /** A change of the user: one step of the history. */
 save():void;
 /** Only what is looked at, such as the file on the picture. */
 look():void;
 /** What was used last in this browser, when the tool does not start with it by itself. */
 last():T|undefined;
}
/** Settings of one tool. A new project starts with the ones used last in this browser; with `ask` they are only offered,
 * because numbers of other work would otherwise judge this one. A project that was opened never takes any from the browser. */
export function kept<K extends keyof ToolSettings>(key:K,tool:string,start:NonNullable<ToolSettings[K]>,ask=false):Kept<NonNullable<ToolSettings[K]>>{
 type T=NonNullable<ToolSettings[K]>;const name='rf-tool-'+key;let seen:ToolSettings|undefined,value:T|undefined;
 const used=():T|undefined=>{
  // Before the settings belonged to the project a specification was kept as a bare list.
  try{const raw=JSON.parse(localStorage.getItem(name)??'null') as unknown;return raw?parseTools({[key]:Array.isArray(raw)?{...start,rows:raw}:{...start,...raw}})[key] as T:undefined}catch{return undefined}
 };
 const write=(how:'look'|'fill'|{step:string})=>{if(host!.setTools({...host!.tools(),[key]:structuredClone(value)},how)){seen=host!.tools();return true}value=undefined;return false};
 return {
  get value(){
   const now=host!.tools();if(value&&now===seen)return value;
   seen=now;const own=now?.[key] as T|undefined;value=structuredClone(own??start);if(own||ask||host!.opened())return value;
   // What is on the screen has to be in the project, or another computer would show something else.
   const before=used();if(before&&JSON.stringify(before)!==JSON.stringify(start)){value=before;if(!write('fill'))value=before}
   return value;
  },
  save(){if(write({step:tool}))try{localStorage.setItem(name,JSON.stringify(value))}catch{/* Private windows may refuse; the settings are in the project all the same. */}},
  look(){write('look')},
  last:used,
 };
}
