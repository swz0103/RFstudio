import type {NetworkView} from '../../../packages/model/network';
import type {Source} from '../../../packages/model/source';
/** A file of numbers that a tool can read: imported, typed or pasted. */
export interface NetFile{readonly source:Source;readonly net:NetworkView}
/** Inputs of a tool, kept in this browser. */
export function remembered<T extends object>(key:string,start:T):{value:T;save():void}{
 const name='rf-tool-'+key;let value=start;try{const raw=JSON.parse(localStorage.getItem(name)??'null') as unknown;if(raw&&typeof raw==='object'&&Array.isArray(raw)===Array.isArray(start))value=(Array.isArray(start)?raw:{...start,...raw}) as T}catch{/* A damaged entry is the same as none. */}
 const box={value,save(){try{localStorage.setItem(name,JSON.stringify(box.value))}catch{/* Private windows may refuse; the inputs then last for this visit. */}}};return box;
}
