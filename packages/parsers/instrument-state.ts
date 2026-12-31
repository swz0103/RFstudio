import type {Dataset} from '../model/dataset';
import {ERROR_TERMS,type InstrumentState} from '../model/instrument';
/* State files of Agilent and Keysight PNA analyzers (.csa). The layout is not published. What is used here was found in
 * files of the instrument: words are written as FF FE FF, a length and UTF-16; each error term is a block of complex
 * numbers in single precision behind its name, with its size written three times in front of it. A block whose sizes do
 * not agree is refused, so that another layout is never read as numbers. */
const HEAD=40;
/** The file starts with a word in plain letters. A text in UTF-16 can begin with the same three bytes, as 仿真 does, but not go on like that. */
export const isInstrumentState=(b:Uint8Array):boolean=>b.length>=12&&b[0]===0xff&&b[1]===0xfe&&b[2]===0xff&&b[3]>3&&[4,6,8,10].every(i=>b[i]>=0x20&&b[i]<0x7f&&!b[i+1]);
/** Every word, with the place behind it. */
function words(b:Uint8Array):Map<string,number[]>{
 const out=new Map<string,number[]>();
 for(let i=0;i+4<=b.length;i++){
  if(b[i]!==0xff||b[i+1]!==0xfe||b[i+2]!==0xff)continue;let n=b[i+3],at=i+4;if(n===0xff){n=b[at]|b[at+1]<<8;at+=2}
  if(!n||n>64||at+2*n>b.length)continue;let t='';for(let k=0;k<n;k++)t+=String.fromCharCode(b[at+2*k]|b[at+2*k+1]<<8);
  out.set(t,[...out.get(t)??[],at+2*n]);
 }
 return out;
}
const NAMES={directivity:'方向性',sourceMatch:'源匹配',reflectionTracking:'反射追蹤',loadMatch:'負載匹配',transmissionTracking:'傳輸追蹤',isolation:'隔離'} as const;
export function parseInstrumentState(bytes:ArrayBuffer):{table:Dataset;instrument:InstrumentState}{
 const b=new Uint8Array(bytes),view=new DataView(bytes),found=words(b),u32=(at:number)=>at+4<=b.length?view.getUint32(at,true):NaN;
 const ports=[...found.keys()].flatMap(t=>{const m=/^Directivity\((\d+),\1\)$/.exec(t);return m?[Number(m[1])]:[]}).sort((x,y)=>x-y);
 if(!ports.length)throw Error('這個儀器檔裡沒有校正資料；在儀器上存檔時，類型要選含校正資料的 .csa');
 if(ports.length!==2)throw Error(`這份校正有 ${ports.length} 埠，目前只讀二埠的校正`);
 const block=(name:string,need=true):Float64Array|undefined=>{
  const at=found.get(name);if(!at){if(need)throw Error(`這份校正少了 ${name}，不是完整的二埠校正`);return undefined}
  if(at.length>1)throw Error('檔案裡有兩組以上的校正；請在儀器上只留一組再存檔');
  const n=u32(at[0]+36);if(!(n>1&&n<=1e6)||u32(at[0]+2)!==8*n+40||u32(at[0]+16)!==8*n+20||at[0]+HEAD+8*n>b.length)throw Error(`${name} 的格式和已知的不同，還不能讀這種儀器檔`);
  const v=new Float64Array(2*n);for(let k=0;k<2*n;k++){v[k]=view.getFloat32(at[0]+HEAD+4*k,true);if(!Number.isFinite(v[k]))throw Error(`${name} 裡有不是數字的值`)}return v;
 };
 const [p,q]=ports,both=[[p,q],[q,p]].map(([own,far])=>[`Directivity(${own},${own})`,`SourceMatch(${own},${own})`,`ReflectionTracking(${own},${own})`,`LoadMatch(${far},${own})`,`TransmissionTracking(${far},${own})`,`CrossTalk(${far},${own})`]).flat().map(n=>block(n)!);
 const raw=[[p,p],[p,q],[q,p],[q,q]].map(([i,j])=>block(`Thru(${i},${j})`,false)),count=both[0].length/2;if([...both,...raw].some(v=>v&&v.length!==2*count))throw Error('各誤差項的點數不同');
 const range=found.get('PrimaryRangeFrequencies'),at=range?.[0]??NaN,from=at+32<=b.length?view.getFloat64(at+16,true):NaN,to=at+32<=b.length?view.getFloat64(at+24,true):NaN;
 if(range?.length!==1||u32(at)!==1||u32(at+4)!==count||u32(at+32)!==count||!(from>0&&to>from&&to<1e13))throw Error('讀不出頻率範圍；目前只讀一段、等間隔的掃描');
 const mix=(list:readonly Float64Array[])=>{const m=list.length,v=new Float64Array(2*m*count);list.forEach((x,i)=>{for(let k=0;k<count;k++){v[2*(k*m+i)]=x[2*k];v[2*(k*m+i)+1]=x[2*k+1]}});return v};
 const freqHz=Float64Array.from({length:count},(_,k)=>from+k*(to-from)/(count-1)),db=(x:Float64Array,k:number)=>{const m=Math.hypot(x[2*k],x[2*k+1]);return m>0?20*Math.log10(m):null};
 return {table:{sourceId:'',columns:['頻率 (GHz)',...['正向','反向'].flatMap(way=>ERROR_TERMS.map(t=>`${way}${NAMES[t]} (dB)`))],rows:Array.from(freqHz,(f,k)=>[f/1e9,...both.map(x=>db(x,k))])},
  instrument:{freqHz,terms:mix(both),...(raw.every(Boolean)?{thru:mix(raw as Float64Array[])}:{})}};
}
