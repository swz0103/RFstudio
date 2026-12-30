import type {Dataset,TextColumn} from '../model/dataset';
import {generatedColumn,parseNumericCell} from './table';

type Cell={text:string;quoted:boolean};
type Row={line:number;cells:Cell[];marker?:boolean};
type Block={header:Row[];rows:Row[]};
const CELLS=2_000_000;
const MISSING=/^(?:|nan|n\/a|#n\/a|null|-{1,3})$/i;
/** What instruments print where a reading left their range: no number, and said so. */
const OVERRANGE=/^[<>]?\s*(?:over(?:flow|range|load)?|ovr|ovld|ovfl|under(?:flow|range)?|unlock(?:ed)?)$/i;
const GROUPED=/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
const COMMA=/^[+-]?\d*,\d+(?:[eE][+-]?\d+)?$/;
const UNIT=/^[([]?(?:|-|%|°|[fpnuµμmkMGT]?(?:Hz|V|A|W|F|H|s|S|Ω|ohms?|m)|dB(?:m|c|i|V|µV)?|deg(?:rees?)?|rad|mm|cm|mil|U|K|°C|°F|re|im|real|imag|mag|lin|x)[)\]]?$/i;
/** Something that was meant to be a number: refused, never turned into a blank. */
const NUMBERLIKE=/^[+-]?(?:[.\d]|inf)/i;

/** A day, a time or both: words, not numbers. */
export const MOMENT=/^(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})(?:[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$|^\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?: ?[AP]M)?$/i;
const number=(t:string)=>NUMBERLIKE.test(t)&&!MOMENT.test(t);
function split(line:string,sep:string,at:number):Cell[]{
 if(sep===' ')return line.trim().split(/\s+/).map(text=>({text,quoted:false}));
 const out:Cell[]=[];let text='',quoted=false,open=false;
 for(let i=0;i<line.length;i++){const c=line[i];
  if(open){if(c==='"'){if(line[i+1]==='"'){text+='"';i++}else open=false}else text+=c}
  else if(c===sep){out.push({text:text.trim(),quoted});text='';quoted=false}
  else if(c==='"'&&!text.trim()){open=quoted=true;text=''}
  else text+=c;
 }
 if(open)throw Error(`第 ${at} 列的引號沒有結束`);out.push({text:text.trim(),quoted});return out;
}
/** Numbers written the way this file writes them. */
function reader(rows:readonly Row[],sep:string):(c:Cell)=>number{
 let comma=false,point=false,grouped=false,example='';
 for(const r of rows)for(const {text} of r.cells){
  if(/^[+-]?\d*\.\d/.test(text))point=true;
  if(GROUPED.test(text)){grouped=true;example||=text}else if(COMMA.test(text))comma=true;
 }
 if(comma&&point)throw Error('小數有的用點、有的用逗號，無法判斷');
 const unsure=sep!==','&&sep!==';'&&grouped&&!comma&&!point;
 return c=>{let t=c.text;if(t.includes(',')){
   if(unsure)throw Error(`「${example}」看不出是小數還是千分位；請把小數改用點`);
   t=comma||sep===';'&&!point?t.replace(',','.'):GROUPED.test(t)?t.replace(/,/g,''):t}
  return parseNumericCell(t)};
}
const numeric=(c:Cell)=>Number.isFinite(parseNumericCell(c.text))||GROUPED.test(c.text)||COMMA.test(c.text);
function isData(r:Row):boolean{
 const filled=r.cells.filter(c=>!MISSING.test(c.text)&&!MOMENT.test(c.text)),n=filled.filter(numeric).length;
 return n>0&&2*n>=filled.length;
}
function blocks(rows:readonly Row[]):Block[]{
 const out:Block[]=[];let now:Block|undefined,header:Row[]=[];
 for(const r of rows){
  if(r.marker){now=undefined;header=[];continue}
  const same=now&&r.cells.length===now.rows[0].cells.length;
  // Inside a block a row without a first number still belongs to it when its width fits.
  if(isData(r)&&(!now||same)){if(!now){now={header,rows:[]};out.push(now);header=[]}now.rows.push(r);continue}
  if(now&&isData(r))throw Error(`第 ${r.line} 列有 ${r.cells.length} 欄，前面是 ${now.rows[0].cells.length} 欄`);
  if(now&&same&&r.cells.every(c=>MISSING.test(c.text))){now.rows.push(r);continue}
  if(now&&same&&r.cells.some(c=>number(c.text)))throw Error(`第 ${r.line} 列非數字`);
  now=undefined;header.push(r);
 }
 return out;
}
function named(b:Block):{names:string[];unit:boolean}{
 const width=b.rows[0].cells.length,fits=b.header.filter(r=>r.cells.length===width&&!r.cells.every(c=>!c.text)),last=fits.at(-1),before=fits.at(-2);
 if(!last)return {names:b.rows[0].cells.map(()=>''),unit:false};
 const unit=!!before&&last.cells.every(c=>UNIT.test(c.text)),strip=(t:string)=>t.replace(/^[([]|[)\]]$/g,'').replace(/^-$/,'');
 return {names:last.cells.map((c,i)=>unit?before!.cells[i].text+(strip(c.text)?` (${strip(c.text)})`:''):c.text),unit};
}
/** A table that is not a plain CSV: notes in front, units under the names, columns of words, blocks of an instrument,
 * other separators and decimal commas. Words are kept beside the numbers. Nothing that looks like a number is dropped, and `note` says what was. */
export function parseLooseTable(text:string):{table:Dataset;note:string}{
 if(text.length>40_000_000)throw Error('文字資料過大');
 const lines=text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/),kept:{line:number;text:string;marker?:boolean}[]=[];let remarks=0;
 lines.forEach((t,i)=>{const s=t.trim();if(!s)return;if(/^"?(?:BEGIN|END)\b[^,;\t]*"?$/i.test(s))kept.push({line:i+1,text:s,marker:true});else if(/^["']?[!#%]/.test(s))remarks++;else kept.push({line:i+1,text:t})});
 let best:{sep:string;blocks:Block[];score:number}|undefined,why:unknown;
 for(const sep of ['\t',';',',',' ']){
  if(!kept.some(l=>!l.marker&&(sep===' '?/\S\s+\S/.test(l.text):l.text.includes(sep))))continue;
  try{
   let cells=0;const rows=kept.map(l=>{const c=l.marker?[]:split(l.text,sep,l.line);if((cells+=c.length)>CELLS)throw Error('表格資料過大');return {line:l.line,cells:c,...(l.marker?{marker:true}:{})}});
   // "1,5 2,5" is two numbers with decimal commas, not three cells.
   if(rows.some(r=>r.cells.some(c=>!c.quoted&&/^[+-]?[\d.]+\s+[+-]?[\d.]+$/.test(c.text))))continue;
   const found=blocks(rows).filter(b=>b.rows[0].cells.length>1),score=found.reduce((n,b)=>n+b.rows.length*b.rows[0].cells.length,0);
   // A comma can part cells or be the decimal sign: the wider reading wins only when its cells are plain numbers.
   if(found.length&&(!best||sep!==' '&&score>best.score&&best.sep===' '))best={sep,blocks:found,score};
   if(best&&sep!==' ')break;
  }catch(e){why??=e}
 }
 if(!best)throw why instanceof Error?why:Error('找不到數據：需要至少兩欄數字');
 const value=reader(best.blocks.flatMap(b=>b.rows),best.sep),notes:string[]=[];let beyond=0;
 const parts=best.blocks.map(b=>{
  const {names,unit}=named(b),width=b.rows[0].cells.length,keep:number[]=[],texts:{c:number;before:number}[]=[];
  for(let c=0;c<width;c++){const filled=b.rows.filter(r=>!MISSING.test(r.cells[c].text));
   if(filled.length&&filled.every(r=>!number(r.cells[c].text))){texts.push({c,before:keep.length});continue}
   if(filled.length||names[c])keep.push(c)}
  if(keep.length<2&&(best!.sep===' '||!keep.length||!texts.length))throw Error('找不到數據：需要至少兩欄數字');
  const rows=b.rows.map(r=>keep.map(c=>{const cell=r.cells[c];if(MISSING.test(cell.text))return null;if(OVERRANGE.test(cell.text)){beyond++;return null}const v=value(cell);if(!Number.isFinite(v))throw Error(`第 ${r.line} 列非數字：${cell.text.slice(0,20)}`);return v}));
  return {columns:keep.map(c=>names[c]),rows,unit,texts:texts.map(({c,before})=>({name:names[c],before,values:b.rows.map(r=>MISSING.test(r.cells[c].text)?null:r.cells[c].text.replace(/[\u0000-\u001f\u007f]+/g,' ').slice(0,500))}))};
 });
 const [first,...rest]=parts;let columns=first.columns,rows=first.rows;const words=[...first.texts];
 for(const p of rest){
  if(p.rows.length!==rows.length||p.rows.some((r,i)=>r[0]!==rows[i][0]))throw Error(`檔案裡有 ${parts.length} 段數據，第一欄不同；請分成不同檔案`);
  words.push(...p.texts.map(x=>({...x,before:x.before?columns.length+x.before-1:columns.length})));columns=[...columns,...p.columns.slice(1)];rows=rows.map((r,i)=>[...r,...p.rows[i].slice(1)]);
 }
 const used=new Set<string>();let repeated=false;
 const own=(base:string)=>{let name=base,k=2;while(used.has(name)){name=`${base} (${k++})`;repeated=true}used.add(name);return name};
 columns=columns.map((n,i)=>own(n||generatedColumn(i)));const texts:TextColumn[]=words.map((x,i)=>({...x,id:-1-i,name:own(x.name||'文字'+(words.length>1?' '+(i+1):''))}));
 const skipped=remarks+kept.filter(l=>!l.marker).length-best.blocks.reduce((n,b,i)=>n+b.rows.length+(named(b).names.some(Boolean)?1:0)+(parts[i].unit?1:0),0);
 if(skipped)notes.push(`略過 ${skipped} 列說明`);if(rest.length)notes.push(`${parts.length} 段數據併成一張表`);if(repeated)notes.push('重複的欄名加上編號');if(beyond)notes.push(`${beyond} 格超出儀器範圍，留空`);
 return {table:{columns,rows,sourceId:'',...(texts.length?{texts}:{})},note:notes.join('、')};
}
