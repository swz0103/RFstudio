import type {InstrumentState} from './instrument';
import type {Network,NetworkView} from './network';
/** A column of words. Columns of the file that hold words are not numbered with the rest: their id is negative, so that
 * charts, formulas and older projects keep the numbers they know. A numbered column may hold words as well; its rows are blank then. */
export interface TextColumn{readonly id:number;readonly name:string;/** The numbered column it stands in front of. */readonly before:number;readonly values:readonly (string|null)[]}
export interface DatasetView {
 readonly texts?:readonly TextColumn[];
 readonly name?:string;
 readonly columns:readonly string[];
 readonly rows:readonly (readonly (number|null)[])[];
 readonly sourceId:string;
 /** Units and remarks the user gave columns, by number. */
 readonly units?:ReadonlyMap<number,string>;
 readonly notes?:ReadonlyMap<number,string>;
 /** Columns to list, from left to right, when the user moved some or took them away. */
 readonly shown?:readonly number[];
}
export interface Dataset extends DatasetView {units?:Map<number,string>;notes?:Map<number,string>;name?:string;shown?:number[];texts?:TextColumn[];columns:string[];rows:(number|null)[][];sourceId:string}
/** Every column from left to right, words included, when the user has not moved any. */
export const fileOrder=(t:DatasetView):number[]=>t.columns.map((_,i)=>i).concat(t.columns.length).flatMap(i=>[...(t.texts??[]).filter(x=>x.id<0&&Math.min(x.before,t.columns.length)===i).map(x=>x.id),...(i<t.columns.length?[i]:[])]);
export const listedAll=(t:DatasetView):readonly number[]=>t.shown??fileOrder(t);
/** The listed columns that hold numbers. */
export const listed=(t:DatasetView):readonly number[]=>listedAll(t).filter(i=>i>=0&&!t.texts?.some(x=>x.id===i));
export const columnName=(t:DatasetView,id:number):string=>id<0?t.texts?.find(x=>x.id===id)?.name??'':t.columns[id]??'';
/** Name with the unit behind it, as an axis is called. */
export const columnTitle=(t:DatasetView,id:number):string=>{const n=columnName(t,id),u=t.units?.get(id);return u?`${n} (${u})`:n};
export const cellOf=(t:DatasetView,row:number,id:number):number|string|null|undefined=>{const w=t.texts?.find(x=>x.id===id);return w?w.values[row]??null:t.rows[row]?.[id]};
/** Parser output owns its mutable arrays until admitted to a cache. */
/** `note` says what the parser did beyond reading, such as skipping a text column. */
export type ParsedSource =
 | {net:Network;table:undefined;sheets?:undefined;note?:string}
 | {net:undefined;table:Dataset;sheets?:Dataset[];note?:string;/** The table shows the calibration of a network analyzer. */instrument?:InstrumentState};
/** Committed parsed values are safe to share with projection, analysis and UI. */
export type ParsedView =
 | {readonly net:NetworkView;readonly table:undefined;readonly sheets?:undefined;readonly note?:string}
 | {readonly net:undefined;readonly table:DatasetView;readonly sheets?:readonly DatasetView[];readonly note?:string;readonly instrument?:InstrumentState};
