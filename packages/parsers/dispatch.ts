import {parseTouchstone} from './touchstone';import {parseTable} from './table';import {parseLooseTable} from './loose-table';import {decodeText} from './text';import {isCiti,parseCiti} from './citi';import {isInstrumentState,parseInstrumentState} from './instrument-state';
import type {ParsedSource} from '../model/dataset';
const ENCODING={'utf-8':'','utf-16':'','big5':'文字以 Big5 讀取','latin-1':'文字以西歐編碼讀取'};
export function parseSource(name:string,bytes:ArrayBuffer):ParsedSource{
 const head=new Uint8Array(bytes,0,Math.min(16,bytes.byteLength));if([0xd0,0xcf,0x11,0xe0].every((v,i)=>head[i]===v))throw Error('這是舊版 Excel 檔（.xls）；請另存成 .xlsx 再匯入');
 if(isInstrumentState(head)){const s=parseInstrumentState(bytes);return {net:undefined,...s,note:'儀器的狀態檔，只讀出校正的誤差項'}}
 const {text,encoding}=decodeText(bytes),join=(...a:(string|undefined)[])=>{const note=a.filter(Boolean).join('、');return note?{note}:{}};
 // What the file says it is comes before what it is called.
 if(isCiti(text)){const c=parseCiti(text);return {net:c.net,table:c.table,...join(ENCODING[encoding],c.note)} as ParsedSource}
 if(/\.(s\d+p|ts)$/i.test(name)){const notes:string[]=[],net=parseTouchstone(name,text,'',notes);return {net,table:undefined,...join(ENCODING[encoding],...notes)}}
 // A plain table is read exactly as before; only what that refuses is looked at more freely.
 let table;try{table=parseTable(text)}catch{const loose=parseLooseTable(text);return {net:undefined,table:loose.table,...join(ENCODING[encoding],loose.note)}}
 return {net:undefined,table,...join(ENCODING[encoding])};
}
