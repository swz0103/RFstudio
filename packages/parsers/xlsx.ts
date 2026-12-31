import {readZip} from '../format/zip-read';
import {Dataset,parseNumericCell} from './table';
import {MOMENT,parseLooseTable} from './loose-table';
const CELLS=2_000_000;
type Cells=readonly (string|null|undefined)[];
const number=(v:string)=>/^[+-]?[.\d]/.test(v.trim())&&!MOMENT.test(v.trim());
/** One row of names and numbers below it, exactly as it stands. */
function strictTable(all:readonly Cells[]):Dataset{
 if(all.length<2)throw Error('工作表需有標題與數值');
 const [head,...rows]=all,columns=Array.from({length:head.length},(_,i)=>(head[i]??'').trim());
 if(columns.some(c=>!c)||new Set(columns).size!==columns.length)throw Error('工作表欄名空白或重複');
 if(rows.length*columns.length>CELLS)throw Error('工作表資料過大');
 const words=columns.map((_,i)=>rows.some(r=>r[i]?.trim())&&rows.every(r=>!r[i]?.trim()||!number(r[i]!))),keep=columns.flatMap((_,i)=>words[i]?[]:[i]);
 if(!keep.length)throw Error('工作表包含非數值資料');
 const texts=columns.flatMap((name,i)=>words[i]?[{name,before:keep.filter(k=>k<i).length,values:rows.map(r=>r[i]?.trim()?r[i]!.trim().replace(/[\u0000-\u001f\u007f]+/g,' ').slice(0,500):null)}]:[]).map((x,i)=>({...x,id:-1-i}));
 return {sourceId:'',columns:keep.map(i=>columns[i]),...(texts.length?{texts}:{}),rows:rows.map(r=>{
  if(r.length>columns.length)throw Error('工作表欄數不符');
  return keep.map(i=>{const v=r[i];if(v==null||!v.trim())return null;const n=parseNumericCell(v);if(!Number.isFinite(n))throw Error('工作表包含非數值資料');return n});
 })};
}
/** Titles in front, units under the names and empty columns are looked at as in a text file. `first` is the row of the sheet the cells start at. */
export function sheetTable(rows:readonly Cells[],first=1):{table:Dataset;note:string}{
 try{return {table:strictTable(rows),note:''}}catch(e){
  if(rows.length<2||(e as Error).message==='工作表資料過大')throw e;
  const width=rows.reduce((n,r)=>Math.max(n,r.length),0);if(width*rows.length>CELLS)throw Error('工作表資料過大');
  const cell=(v:string|null|undefined)=>{const t=(v??'').replace(/[\u0000-\u001f\u007f]+/g,' ');return /["\t]/.test(t)?`"${t.replaceAll('"','""')}"`:t};
  return parseLooseTable('\n'.repeat(first-1)+rows.map(r=>Array.from({length:width},(_,i)=>cell(r[i])).join('\t')).join('\n'));
 }
}
/** Numbers and whole columns of words. Formulas, macros and links are never worked out: a formula stands for the result that Excel stored beside it. */
export async function parseXlsx(buf:ArrayBuffer,notes:string[]=[]):Promise<Dataset[]>{
 const dec=new TextDecoder('utf-8',{fatal:true}),files=new Map([...await readZip(buf,n=>/\.(xml|rels)$/.test(n))].map(([n,b])=>[n,dec.decode(b)]));
 const xml=(name:string)=>{const s=files.get(name);if(!s||/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('Excel XML 缺失或不支援');const d=new DOMParser().parseFromString(s,'application/xml');if(d.querySelector('parsererror'))throw Error('Excel XML 解析失敗');return d};
 const all=(d:Document|Element,n:string)=>Array.from(d.getElementsByTagNameNS('*',n));
 const strings=files.has('xl/sharedStrings.xml')?all(xml('xl/sharedStrings.xml'),'si').map(e=>all(e,'t').map(t=>t.textContent??'').join('')):[];
 const wb=xml('xl/workbook.xml'),rels=xml('xl/_rels/workbook.xml.rels'),map=new Map(all(rels,'Relationship').filter(e=>e.getAttribute('TargetMode')!=='External').map(e=>[e.getAttribute('Id'),e.getAttribute('Target')]));
 const result:Dataset[]=[],empty:string[]=[];let formulas=0,faults=0,why:unknown;
 for(const sheet of all(wb,'sheet')){
  const name=sheet.getAttribute('name')??'工作表',id=sheet.getAttribute('r:id')??sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id'),target=map.get(id);
  if(!target||target.includes('..')||target.includes('://'))throw Error('不支援的工作表路徑');
  const path=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'');if(/chartsheets?\//i.test(path))continue;
  const rows:(string|null)[][]=[];let lastRow=0,first=1;
  for(const row of all(xml(path),'row')){
   const rowNumber=Number(row.getAttribute('r'));
   if(!Number.isSafeInteger(rowNumber)||rowNumber<=lastRow||rowNumber>1048576)throw Error('工作表列序錯誤');
   if(lastRow&&rows.length+(rowNumber-lastRow)>Math.floor(CELLS/Math.max(1,rows[0]?.length??1)))throw Error('工作表資料過大');
   if(lastRow)for(let k=lastRow+1;k<rowNumber;k++)rows.push([]);
   lastRow=rowNumber;const vals:(string|null)[]=[],occupied=new Set<number>();
   for(const cell of all(row,'c')){
    const addr=cell.getAttribute('r')??'',m=/^([A-Z]+)([1-9]\d*)$/.exec(addr);if(!m||Number(m[2])!==rowNumber)throw Error('儲存格位置錯誤');
    let idx=0;for(const ch of m[1])idx=idx*26+ch.charCodeAt(0)-64;if(idx>16384||occupied.has(idx))throw Error('欄數過多或重複儲存格');occupied.add(idx);
    const kind=cell.getAttribute('t'),value=all(cell,'v')[0]?.textContent??null;let val=value;
    if(all(cell,'f').length){if(value===null&&kind!=='str')throw Error(`「${name}」的 ${addr} 是公式，但檔案裡沒有存下結果；請用 Excel 開啟後再存一次`);formulas++}
    if(kind==='e'){val=null;faults++}
    else if(kind==='b')val=value==='1'?'TRUE':'FALSE';
    else if(kind==='s'){if(value===null||!/^\d+$/.test(value)||strings[+value]===undefined)throw Error('共用字串索引錯誤');val=strings[+value]}
    else if(kind==='inlineStr')val=all(cell,'t').map(x=>x.textContent??'').join('');
    vals[idx-1]=val;
   }
   if(rows.length||vals.some(x=>x!==null&&x!==undefined&&x!=='')){if(!rows.length)first=rowNumber;rows.push(vals)}
  }
  // A cover page or an empty sheet has nothing to draw; a sheet with numbers is taken whole or refused.
  if(!rows.some(r=>r.some(v=>v&&number(v)))){empty.push(name);why??=Error(rows.length<2?'工作表需有標題與數值':'工作表包含非數值資料');continue}
  const {table,note}=sheetTable(rows,first);if(note)notes.push(note);result.push({...table,name});
 }
 if(!result.length)throw why??Error('找不到工作表');
 if(formulas)notes.push(`${formulas} 個公式用 Excel 存下的結果`);if(faults)notes.push(`${faults} 個錯誤值留空`);if(empty.length)notes.push(`略過沒有數字的工作表「${empty.slice(0,3).join('」「')}」${empty.length>3?'等':''}`);
 return result;
}
