import {parseTouchstone} from './touchstone';import {parseTable} from './table';
import type {ParsedSource} from '../model/dataset';
export function parseSource(name:string,bytes:ArrayBuffer):ParsedSource{const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);return /\.(s\d+p|ts)$/i.test(name)?{net:parseTouchstone(name,text),table:undefined}:{net:undefined,table:parseTable(text)}}
