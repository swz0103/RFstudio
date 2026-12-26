import type {Network,NetworkView} from './network';
export interface DatasetView {
 readonly name?:string;
 readonly columns:readonly string[];
 readonly rows:readonly (readonly (number|null)[])[];
 readonly sourceId:string;
 /** Columns to list, from left to right, when the user moved some or took them away. */
 readonly shown?:readonly number[];
}
export interface Dataset extends DatasetView {name?:string;shown?:number[];columns:string[];rows:(number|null)[][];sourceId:string}
/** Numbers of the columns to list. */
export const listed=(t:DatasetView):readonly number[]=>t.shown??t.columns.map((_,i)=>i);
/** Parser output owns its mutable arrays until admitted to a cache. */
/** `note` says what the parser did beyond reading, such as skipping a text column. */
export type ParsedSource =
 | {net:Network;table:undefined;sheets?:undefined;note?:string}
 | {net:undefined;table:Dataset;sheets?:Dataset[];note?:string};
/** Committed parsed values are safe to share with projection, analysis and UI. */
export type ParsedView =
 | {readonly net:NetworkView;readonly table:undefined;readonly sheets?:undefined;readonly note?:string}
 | {readonly net:undefined;readonly table:DatasetView;readonly sheets?:readonly DatasetView[];readonly note?:string};
