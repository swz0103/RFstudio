import {parseTouchstone} from './touchstone';import {parseTable} from './table';import {parseLooseTable} from './loose-table';import {decodeText} from './text';
import type {ParsedSource} from '../model/dataset';
const ENCODING={'utf-8':'','utf-16':'','big5':'文字以 Big5 讀取','latin-1':'文字以西歐編碼讀取'};
export function parseSource(name:string,bytes:ArrayBuffer):ParsedSource{
 const {text,encoding}=decodeText(bytes),join=(...a:(string|undefined)[])=>{const note=a.filter(Boolean).join('、');return note?{note}:{}};
 if(/\.(s\d+p|ts)$/i.test(name)){const notes:string[]=[],net=parseTouchstone(name,text,'',notes);return {net,table:undefined,...join(ENCODING[encoding],...notes)}}
 // A plain table is read exactly as before; only what that refuses is looked at more freely.
 let table;try{table=parseTable(text)}catch{const loose=parseLooseTable(text);return {net:undefined,table:loose.table,...join(ENCODING[encoding],loose.note)}}
 return {net:undefined,table,...join(ENCODING[encoding])};
}
