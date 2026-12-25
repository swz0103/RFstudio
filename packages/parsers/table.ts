import type {Dataset} from '../model/dataset';
export type {Dataset} from '../model/dataset';
export function parseNumericCell(v:string):number {const text=v.trim();return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)?Number(text):NaN;}
export const generatedColumn=(i:number)=>'欄 '+(i+1);
/** True when the file had no header row, so every column name was made up. */
export const hasGeneratedColumns=(columns:readonly string[])=>columns.length>0&&columns.every((v,i)=>v===generatedColumn(i));
/** A first row made only of unquoted numbers is data, not a header: keep it. */
export function parseTable(text:string):Dataset {
 if(text.length>40_000_000)throw Error('文字資料過大');
 text=text.replace(/^\uFEFF/,''); const lineEnd=text.search(/[\r\n]/); const first=lineEnd<0?text:text.slice(0,lineEnd); const bare=first.replace(/"(?:[^"]|"")*"/g,''); const sep=bare.includes('\t')?'\t':bare.includes(';')&&!bare.includes(',')?';':',';
 const rows:string[][]=[]; let row:string[]=[], field='', quoted=false, closed=false;
 const cellLimit=2_000_000;let tokens=0;
 function pushField(){if(++tokens>cellLimit)throw Error('表格資料過大');row.push(field);}
 function pushRow(){if((rows.length+1)*(rows[0]?.length??row.length)>cellLimit)throw Error('表格資料過大');rows.push(row);}
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else {quoted=false;closed=true}}else field+=c;continue}if(c===sep||c==='\n'||c==='\r'){pushField();field='';closed=false;if(c!==sep){if(c==='\r'&&text[i+1]==='\n')i++;if(rows.length||row.length>1||row.some(v=>v.trim()))pushRow();row=[]}continue}if(closed)throw Error('引號後有無效字元');if(c==='"'){if(field)throw Error('引號位置錯誤');quoted=true}else field+=c}
 if(quoted)throw Error('引號未結束');pushField();if(row.length>1||row.some(v=>v.trim()))pushRow();while(rows.length>1&&rows.at(-1)!.length===1&&!rows.at(-1)![0].trim())rows.pop();const headless=bare===first&&!!rows[0]&&rows[0].every(v=>Number.isFinite(parseNumericCell(v)));if(rows.length<(headless?1:2))throw Error('需有標題及數據');if(rows.length*rows[0].length>2_000_000)throw Error('表格資料過大');const columns=headless?rows[0].map((_,i)=>generatedColumn(i)):rows.shift()!.map(v=>v.trim());if(columns.some(v=>!v)||new Set(columns).size!==columns.length)throw Error('欄名空白或重複');return {columns,sourceId:'',rows:rows.map((r,i)=>{if(r.length===1&&!r[0].trim())return columns.map(()=>null);if(r.length!==columns.length)throw Error(`第 ${i+(headless?1:2)} 列欄數不符`);return r.map(v=>{if(!v.trim())return null;const n=parseNumericCell(v);if(!Number.isFinite(n))throw Error(`第 ${i+(headless?1:2)} 列非數字`);return n})})};
}
