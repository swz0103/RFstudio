import type {Network} from '../model/network';
import {LIMITS} from '../model/source-policy';

const factors:Record<string,number>={hz:1,khz:1e3,mhz:1e6,ghz:1e9};
type Option={unit:string;param:string;form:string;r:number};
type Section={ports:number;order:string;option:Option;start:number;end:number;tokens:number};

/** Read one uncommented line at a time; no full-file split, join or token array. */
function* lines(text:string,start=0,end=text.length){
 for(let pos=start;pos<end;){
  const at=text.indexOf('\n',pos),stop=at<0||at>=end?end:at;
  const raw=text.slice(pos,stop),comment=raw.indexOf('!');
  const line=(comment<0?raw:raw.slice(0,comment)).trim();
  const next=stop===end?end:stop+1;
  if(line)yield {line,start:pos,end:stop,next};
  pos=next;
 }
}
// ECMAScript whitespace, including BOM and Unicode separators; ASCII fast path.
function space(c:number):boolean{
 return c===32||(c>=9&&c<=13)||c===160||c===0x1680||(c>=0x2000&&c<=0x200a)||c===0x2028||c===0x2029||c===0x202f||c===0x205f||c===0x3000||c===0xfeff;
}
// Bounded fast path: native splitting is efficient for normal physical rows;
// exceptionally long rows keep the allocation-free scalar scanner.
const FAST_LINE_LIMIT=16384;
function tokenCount(line:string){
 if(line.length<=FAST_LINE_LIMIT)return line.split(/\s+/).length;
 let count=0,inToken=false;
 for(let i=0;i<line.length;i++){
  if(space(line.charCodeAt(i)))inToken=false;
  else if(!inToken){count++;inToken=true;}
 }
 return count;
}
function num(s:string){
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eEdD][+-]?\d+)?$/.test(s))throw Error('無效數字：'+s.slice(0,120));
 const x=Number(s.includes('d')||s.includes('D')?s.replace(/[dD]/,'e'):s);if(!Number.isFinite(x))throw Error('非有限數值');return x;
}
function parseOption(line?:string):Option{
 const option:Option={unit:'ghz',param:'s',form:'ma',r:50};
 if(line!==undefined){
  const tokens=line.slice(1).trim().toLowerCase().split(/\s+/).filter(Boolean),seen=new Set<string>();
  for(let k=0;k<tokens.length;k++){
   const t=tokens[k];let category:string;
   if(Object.hasOwn(factors,t)){category='unit';option.unit=t;}
   else if(['s','y','z','h','g'].includes(t)){category='param';option.param=t;}
   else if(['ri','ma','db'].includes(t)){category='form';option.form=t;}
   else if(t==='r'){category='r';option.r=num(tokens[++k]??'');}
   else throw Error('未知選項：'+t);
   if(seen.has(category))throw Error('重複選項：'+category);seen.add(category);
  }
 }
 if(option.param!=='s'||option.r<=0)throw Error('只支援 S 參數與正實數共同參考阻抗');
 return option;
}
function scan1(text:string,ports:number):Section{
 if(!Number.isInteger(ports)||ports<1||ports>16)throw Error('此切片僅支援 .s1p–.s16p（Touchstone 1.x）');
 let option:string|undefined,start=text.length,tokens=0,last=-1;
 for(const row of lines(text)){
  const {line}=row;
  // A two-port file may end with noise rows (f, Fmin, |Γopt|, angle, Rn): five columns, and the frequency starts again.
  if(ports===2&&tokens&&tokens%9===0&&line.length<=FAST_LINE_LIMIT){
   const t=line.split(/\s+/),f=Number(t[0]);
   if(t.length===5&&f<=last)return {ports,order:'21_12',option:parseOption(option),start,end:row.start,tokens};
   last=f;
  }
  if(line.startsWith('['))throw Error('Touchstone 2.0 尚未移植');
  if(line.startsWith('#')){
   if(tokens||option!==undefined)throw Error('重複或位置錯誤的選項列');
   option=line;continue;
  }
  if(!tokens)start=row.start;
  tokens+=tokenCount(line);
 }
 return {ports,order:'21_12',option:parseOption(option),start,end:text.length,tokens};
}
function scan2(text:string,extensionPorts:number):Section{
 let version=false,network=false,ended=false,ports=0,count=0,option='',ref:number[]|undefined,order='21_12',start=text.length,end=text.length,tokens=0;
 const seen=new Set<string>();
 for(const row of lines(text)){
  const {line}=row;if(ended)throw Error('End 後有額外資料');
  const m=/^\[([^\]]+)\]\s*(.*)$/.exec(line);
  if(m){
   const key=m[1].toLowerCase(),v=m[2].trim();
   if(seen.has(key))throw Error('重複關鍵字：'+key);seen.add(key);
   if(network&&key!=='end')throw Error('不支援網路資料區關鍵字：'+key);
   switch(key){
    case 'version':if(v!=='2.0')throw Error('僅支援 2.0');version=true;break;
    case 'number of ports':ports=Number(v);break;
    case 'number of frequencies':count=Number(v);break;
    case 'two-port data order':if(!['21_12','12_21'].includes(v))throw Error('無效二埠順序');order=v;break;
    case 'matrix format':if(v.toLowerCase()!=='full')throw Error('僅支援 Full 矩陣');break;
    case 'reference':ref=v.split(/\s+/).map(Number);break;
    case 'network data':network=true;start=row.next;break;
    case 'end':ended=true;end=row.start;break;
    default:throw Error('不支援關鍵字：'+key);
   }
   continue;
  }
  if(line.startsWith('#')&&!network&&!option){option=line;continue;}
  if(!network)throw Error('不支援標頭資料');
  if(line.startsWith('#')||line.startsWith('['))throw Error('重複或位置錯誤的選項列');
  tokens+=tokenCount(line);
 }
 if(!version||!network||!ended||!Number.isInteger(ports)||ports<1||ports>16||!Number.isSafeInteger(count)||count<1||!option)throw Error('Touchstone 2.0 標頭不完整');
 if(Number.isFinite(extensionPorts)&&extensionPorts!==ports)throw Error('副檔名與埠數不符');
 if(ports===2&&!seen.has('two-port data order'))throw Error('缺少二埠資料順序');
 if(ref){
  if(ref.length!==ports||ref.some(x=>!Number.isFinite(x)||x<=0||x!==ref![0]))throw Error('僅支援共同實數參考阻抗');
  option=option.replace(/\br\s+\S+/i,'')+' R '+ref[0];
 }
 if(tokens!==count*(1+2*ports*ports))throw Error('頻率數與資料量不符');
 return {ports,order,option:parseOption(option),start,end,tokens};
}
/** Preflight the exact output allocation before creating any matrix. The bound
 * matches the default cache admission estimate, not the process heap peak. */
export function checkedNetworkCount(ports:number,tokens:number):number{
 if(!Number.isSafeInteger(ports)||ports<1||ports>16)throw Error('埠數錯誤');
 const width=1+2*ports*ports;
 if(!Number.isSafeInteger(tokens)||tokens<=0||tokens%width)throw Error('資料列不完整或含不支援的雜訊資料');
 const count=tokens/width;
 if(count*(8+17*ports*ports)+48*ports+256>LIMITS.parsedBytes)throw Error('解析資料超過工作區快取容量；請使用較小的專案');
 return count;
}
export interface NoiseRow{readonly freqHz:number;readonly fminDb:number;readonly gopt:{readonly re:number;readonly im:number};readonly rn:number}
/** Noise parameters at the end of a two-port file; `rn` is normalized to the reference impedance. Empty when there are none. */
export function readNoise(name:string,text:string):NoiseRow[]{
 if(!/\.s2p$/i.test(name)||/^[^\S\r\n]*\[Version\]/im.test(text))return [];
 const {end,option}=scan1(text,2),out:NoiseRow[]=[];
 for(const {line} of lines(text,end)){
  const t=line.split(/\s+/).map(num);if(t.length!==5)throw Error('雜訊資料每列要有 5 個數字');
  const [f,fminDb,m,a,rn]=t,freqHz=f*factors[option.unit],p=a*Math.PI/180;
  if(freqHz<0||out.length&&freqHz<=out[out.length-1].freqHz)throw Error('雜訊資料的頻率須遞增');if(fminDb<0||m<0||m>=1||rn<0)throw Error('雜訊資料超出合理範圍');
  out.push({freqHz,fminDb,gopt:{re:m*Math.cos(p),im:m*Math.sin(p)},rn});
 }
 return out;
}
/** Two passes: count/validate headers, then decode directly into the final
 * typed arrays. A physical line need not coincide with a frequency record. */
export function parseTouchstone(name:string,text:string,sourceId=''):Network{
 const extensionPorts=Number(/\.s(\d+)p$/i.exec(name)?.[1]);
 const section=/^[^\S\r\n]*\[Version\]/im.test(text)?scan2(text,extensionPorts):scan1(text,extensionPorts);
 const {ports:n,order,option:{unit,form,r},start,end,tokens}=section;
 const count=checkedNetworkCount(n,tokens),width=1+2*n*n,pairs=n*n;
 const freqHz=new Float64Array(count),data=new Float64Array(count*pairs*2),mask=new Uint8Array(count*pairs).fill(1);
 const offsets=Array.from({length:pairs},(_,p)=>2*(n===2&&order==='21_12'?(p%2)*2+Math.floor(p/2):p));
 let k=0,field=0,a=0;
 function consume(token:string){
  const value=num(token);
  if(field===0){
   const f=value*factors[unit];
   if(!Number.isFinite(f)||f<0||(k&&f<=freqHz[k-1]))throw Error('頻率須非負且嚴格遞增');
   freqHz[k]=f;
  }else if(field%2===1)a=value;
  else{
   let re=a,im=value;
   if(form!=='ri'){
    const mag=form==='db'?10**(a/20):a;if(mag<0)throw Error('負幅度');
    const ph=value*Math.PI/180;re=mag*Math.cos(ph);im=mag*Math.sin(ph);
   }
   if(!Number.isFinite(re)||!Number.isFinite(im))throw Error('複數溢位');
   const offset=k*pairs*2+offsets[field/2-1];data[offset]=re;data[offset+1]=im;
  }
  if(++field===width){field=0;k++;}
 }
 for(const {line} of lines(text,start,end)){
  if(line.length<=FAST_LINE_LIMIT){for(const token of line.split(/\s+/))consume(token);continue;}
  for(let i=0;i<line.length;){
   while(i<line.length&&space(line.charCodeAt(i)))i++;
   if(i===line.length)break;
   const begin=i;
   while(i<line.length&&!space(line.charCodeAt(i)))i++;
   consume(line.slice(begin,i));
  }
 }
 if(end<text.length&&!/^[^\S\r\n]*\[Version\]/im.test(text))readNoise(name,text);
 if(k!==count||field!==0)throw Error('資料列不完整或含不支援的雜訊資料');
 return {ports:n,freqHz,data,z0:Array.from({length:n},()=>({re:r,im:0})),waveDef:'power',mask,sourceId};
}
