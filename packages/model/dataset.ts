import type {Network} from './network';
export interface Dataset {name?:string;columns:string[];rows:(number|null)[][];sourceId:string}
/** Parsed measurement data, independent of file parsers and the user interface. */
export type ParsedSource =
 | {net:Network;table:undefined;sheets?:undefined}
 | {net:undefined;table:Dataset;sheets?:Dataset[]};
