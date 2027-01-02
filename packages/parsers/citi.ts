import type {Dataset} from '../model/dataset';
import type {Network} from '../model/network';
import {parseNumericCell} from './table';
import {checkedNetworkCount,ordered} from './touchstone';
/** CITI, the text form in which network analyzers exchange data: one list of frequencies, then one block of numbers for each quantity. */
export const isCiti=(text:string):boolean=>/^\uFEFF?\s*CITIFILE\b/i.test(text);
type Form='ri'|'ma'|'db'|'one';
const FORMS:Readonly<Record<string,Form>>={RI:'ri',MAGANGLE:'ma',MAGPHASE:'ma',DBANGLE:'db',DBPHASE:'db',MAG:'one',DB:'one',REAL:'one',ANGLE:'one',PHASE:'one'};
interface Block{readonly name:string;readonly form:Form;readonly kind:string;a:Float64Array;b:Float64Array}
const CELLS=2_000_000;
/** All S-parameters of a number of ports become a network. Anything else in the file is shown as the table it is. */
export function parseCiti(text:string):{net?:Network;table?:Dataset;note:string}{
 if(text.length>40_000_000)throw Error('文字資料過大');
 const lines=text.split(/\r\n|\n|\r/),notes:string[]=[],blocks:Block[]=[],lists:number[][]=[],vars:{name:string;count:number}[]=[];let packages=0,at=0,filled=0,arrays=0;
 const wrong=(why:string):never=>{throw Error(`CITI 檔第 ${at} 列：${why}`)},number=(t:string)=>{const v=parseNumericCell(t);return Number.isFinite(v)?v:wrong(`「${t.trim().slice(0,20)}」不是數字`)};
 const count=(t:string|undefined)=>{const n=Number(t);return Number.isSafeInteger(n)&&n>0&&n<=CELLS?n:wrong('點數不正確')};
 const next=()=>{while(at<lines.length){const s=lines[at++].trim();if(s&&!/^[!#]/.test(s)&&!/^COMMENT\b/i.test(s))return s}return undefined};
 const until=(end:RegExp,take:(s:string)=>void)=>{for(;;){const s=next();if(s===undefined)return wrong('資料沒有結束');if(end.test(s))return;take(s)}};
 for(let s=next();s!==undefined;s=next()){
  const [word,...rest]=s.split(/\s+/),key=word.toUpperCase();
  if(key==='CITIFILE'){if(++packages>1)throw Error('檔案裡有多份 CITI 資料；請分成不同檔案')}
  else if(key==='VAR')vars.push({name:rest[0]??'',count:count(rest.at(-1))});
  else if(key==='DATA'){const kind=(rest[1]??'').toUpperCase(),form=FORMS[kind];if(!rest[0])wrong('數據沒有名稱');if(!form)wrong(`看不懂的數值格式「${kind||'空白'}」`);const n=vars[0]?.count??0;if(!n)wrong('還沒寫頻率點數');if((arrays+=n)>CELLS)wrong('資料過大');blocks.push({name:rest[0],form,kind,a:new Float64Array(n),b:new Float64Array(n)})}
  else if(key==='VAR_LIST_BEGIN'){const list:number[]=[];until(/^VAR_LIST_END$/i,t=>{if(list.length>=CELLS)wrong('資料過大');list.push(number(t))});lists.push(list)}
  else if(key==='SEG_LIST_BEGIN'){
   const list:number[]=[];until(/^SEG_LIST_END$/i,t=>{const [seg,a,b,n]=t.split(/\s+/);if(!/^SEG$/i.test(seg))wrong('看不懂的頻率段');const from=number(a??''),to=number(b??''),many=count(n);if(list.length+many>CELLS)wrong('資料過大');for(let i=0;i<many;i++)list.push(many===1?from:i===many-1?to:from+(to-from)*i/(many-1))});lists.push(list)}
  else if(key==='BEGIN'){
   const q=blocks[filled++];if(!q)wrong('多出一段沒有名稱的數據');let k=0;
   until(/^END$/i,t=>{const v=t.split(/\s*,\s*|\s+/),pair=q.form!=='one';if(k>=q.a.length||v.length<(pair?2:1)||v.length>2)wrong('數據和宣告的格式或點數不符');q.a[k]=number(v[0]);if(pair)q.b[k]=number(v[1]);k++});
   if(k!==q.a.length)wrong(`「${q.name}」有 ${k} 點，應該是 ${q.a.length} 點`);
  }
 }
 const extra=vars.find((_,i)=>i>0);if(!vars.length)throw Error('CITI 檔沒有頻率');if(extra)throw Error(`CITI 檔除了 ${vars[0].name} 還掃描了 ${extra.name}；請每個條件存成一個檔案`);
 const x=lists[0];if(!x||x.length!==vars[0].count)throw Error('CITI 檔的頻率點數不符');if(filled!==blocks.length||!blocks.length)throw Error('CITI 檔的數據不完整');
 const frequency=/^freq/i.test(vars[0].name),complex=(q:Block,k:number)=>{if(q.form==='ri')return {re:q.a[k],im:q.b[k]};const m=q.form==='db'?10**(q.a[k]/20):q.a[k],p=q.b[k]*Math.PI/180;if(m<0)throw Error('負幅度');return {re:m*Math.cos(p),im:m*Math.sin(p)}};
 const s=new Map<string,Block>();for(const q of blocks){const m=/^S\[?(\d+),(\d+)\]?$/i.exec(q.name)??/^S(\d)(\d)$/i.exec(q.name);if(m&&q.form!=='one'){const id=`${+m[1]-1},${+m[2]-1}`;if(s.has(id))throw Error(`CITI 檔有兩段 ${q.name}`);s.set(id,q)}}
 const ports=Math.sqrt(s.size);
 if(frequency&&s.size&&Number.isInteger(ports)&&Array.from({length:s.size},(_,p)=>`${Math.floor(p/ports)},${p%ports}`).every(k=>s.has(k))){
  const n=checkedNetworkCount(ports,x.length*(1+2*s.size)),freqHz=Float64Array.from(x),data=new Float64Array(n*s.size*2);let turned=false;
  for(let k=0;k<n;k++){if(freqHz[k]<0)throw Error('頻率須為非負數');if(k&&freqHz[k]<=freqHz[k-1])turned=true;for(let p=0;p<s.size;p++){const v=complex(s.get(`${Math.floor(p/ports)},${p%ports}`)!,k);if(!Number.isFinite(v.re)||!Number.isFinite(v.im))throw Error('複數溢位');data[2*(k*s.size+p)]=v.re;data[2*(k*s.size+p)+1]=v.im}}
  // The reference stands beside the data when the file says it at all.
  const z=Array.from({length:ports},(_,i)=>blocks.find(q=>new RegExp(`^PORTZ\\[?${i+1}\\]?$`,'i').test(q.name)&&q.form==='ri')),known=z.every(q=>q&&q.a.every(v=>v===q.a[0]&&v>0)&&q.b.every(v=>v===0)),same=known&&z.every(q=>q!.a[0]===z[0]!.a[0]);
  if(z.some(Boolean)&&!same)throw Error('CITI 檔各埠或各頻率的參考阻抗不同，尚未支援');
  const net:Network=turned?ordered(ports,freqHz,data,notes):{ports,freqHz,data,z0:[],waveDef:'power',mask:new Uint8Array(n*s.size).fill(1),sourceId:''};
  if(!known)notes.push('檔案沒寫參考阻抗，當作 50 Ω');const unsure=blocks.filter(q=>/^U\[?\d+,\d+\]?$/i.test(q.name)),rest=blocks.length-s.size-(known?ports:0)-unsure.length;if(rest)notes.push(`另有 ${rest} 組不是 S 參數的數據沒有使用`);
  // Files of calibration standards carry how well each value is known beside the values (Agilent AN 1287-11, 5989-4840EN, 2011, Appendix D). It is not one of them.
  if(unsure.length){const most=Math.max(...unsure.flatMap(q=>q.form==='one'&&q.kind==='MAG'?Array.from(q.a):[]));notes.push(`檔案附的不確定度${Number.isFinite(most)?`（最大 ${Number(most.toPrecision(3))}）`:''}沒有使用`)}
  return {net:{...net,z0:Array.from({length:ports},()=>({re:known?z[0]!.a[0]:50,im:0}))},note:notes.join('、')};
 }
 const columns=[frequency?'頻率 (Hz)':vars[0].name],data:Float64Array[]=[Float64Array.from(x)],own=(n:string)=>{let name=n,k=2;while(columns.includes(name))name=`${n} (${k++})`;return name};
 for(const q of blocks){const [a,b]=q.form==='ri'?[' 實部',' 虛部']:q.form==='db'?[' (dB)',' 相位 (deg)']:q.form==='ma'?[' 大小',' 相位 (deg)']:[q.kind==='DB'?' (dB)':/ANGLE|PHASE/.test(q.kind)?' (deg)':'',''];columns.push(own(q.name+a));data.push(q.a);if(q.form!=='one'){columns.push(own(q.name+b));data.push(q.b)}}
 if(x.length*columns.length>CELLS)throw Error('表格資料過大');if(s.size)notes.push('S 參數不齊，當成一般表格');
 return {table:{sourceId:'',columns,rows:Array.from({length:x.length},(_,k)=>data.map(c=>c[k]))},note:notes.join('、')};
}
