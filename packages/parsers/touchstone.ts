import {DOUBTFUL,WEAK,type Network} from '../model/network';
import {LIMITS} from '../model/source-policy';
import {matrixToScattering,renormalizeRealReferences} from '../rf-core/network-matrix';
import {div,scale,sub,type Complex} from '../rf-core/complex';

const factors:Record<string,number>={hz:1,khz:1e3,mhz:1e6,ghz:1e9};
type Option={unit:string;param:string;form:string;r:number};
type Section={ports:number;order:string;option:Option;start:number;end:number;tokens:number;references?:number[];/** Where the noise rows are, and the resistance their reflections refer to. */noise?:{readonly from:number;readonly to:number;readonly r:number}|undefined};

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
 if(!['s','y','z'].includes(option.param))throw Error(`不支援 ${option.param.toUpperCase()} 參數；請改用 S、Y 或 Z`);
 if(option.r<=0)throw Error('參考阻抗須為正數');
 return option;
}
/** One- and two-port files under the name of the other. Read by the name, the numbers would run together: three rows of a
 * one-port file have as many of them as one row of a two-port file. The columns tell, when the first one is the frequency all the way down. */
function columns(text:string,ports:number):number{
 if(ports>2)return ports;let width=0,rows=0,last=NaN,up=true,down=true,packed=false;
 for(const {line} of lines(text)){
  if(line.startsWith('#'))continue;const n=tokenCount(line),f=parseFloat(line);if(width?n!==width:n!==(ports===1?9:3))return ports;
  if(!width&&n===9){const t=line.split(/\s+/).map(Number);packed=t[3]>t[0]&&t[6]>t[3]}
  width=n;rows++;if(f<last)up=false;if(f>last)down=false;last=f;
 }
 // One row does not show which column is the frequency, and three rows of three may be one two-port point, wrapped.
 return rows<2||rows===3&&width===3||!up&&!down?ports:width===3?1:packed?ports:2;
}
function scan1(text:string,ports:number):Section{
 if(!Number.isInteger(ports)||ports<1||ports>16)throw Error('此切片僅支援 .s1p–.s16p（Touchstone 1.x）');
 let option:string|undefined,start=text.length,tokens=0,last=-1;
 for(const row of lines(text)){
  const {line}=row;
  // A two-port file may end with noise rows (f, Fmin, |Γopt|, angle, Rn): five columns, and the frequency starts again.
  if(ports===2&&tokens%9===0&&!line.startsWith('#')){
   const f=parseFloat(line);
   if(tokens&&f<=last&&line.length<=FAST_LINE_LIMIT&&line.split(/\s+/).length===5)return {ports,order:'21_12',option:parseOption(option),start,end:row.start,tokens};
   last=f;
  }
  if(line.startsWith('['))throw Error('有 Touchstone 2 的關鍵字，但缺少 [Version]');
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
 let version=false,network=false,ended=false,ports=0,count=0,option='',ref:number[]|undefined,reading=false,info=false,noise:number|undefined,stop=text.length,order='21_12',start=text.length,end=text.length,tokens=0;
 const seen=new Set<string>();
 for(const row of lines(text)){
  const {line}=row;if(ended)throw Error('End 後有額外資料');
  const m=/^\[([^\]]+)\]\s*(.*)$/.exec(line);
  if(info){info=m?.[1].toLowerCase()!=='end information';continue;}
  if(m){
   const key=m[1].toLowerCase(),v=m[2].trim();reading=false;
   if(key==='begin information'){info=true;continue;}
   if(seen.has(key))throw Error('重複關鍵字：'+key);seen.add(key);
   if(network&&key!=='end'&&key!=='noise data')throw Error('不支援網路資料區關鍵字：'+key);
   switch(key){
    case 'version':if(v!=='2.0'&&v!=='2.1')throw Error('僅支援 Touchstone 2.0 與 2.1');version=true;break;
    case 'number of ports':ports=Number(v);break;
    case 'number of frequencies':count=Number(v);break;
    case 'two-port data order':if(!['21_12','12_21'].includes(v))throw Error('無效二埠順序');order=v;break;
    case 'matrix format':if(v.toLowerCase()!=='full')throw Error('僅支援 Full 矩陣');break;
    case 'reference':ref=v?v.split(/\s+/).map(Number):[];reading=true;break;
    case 'number of noise frequencies':break;
    case 'noise data':if(!network)throw Error('雜訊資料位置錯誤');noise=row.next;end=row.start;break;
    case 'network data':network=true;start=row.next;break;
    case 'end':ended=true;stop=row.start;if(noise===undefined)end=row.start;break;
    default:throw Error('不支援關鍵字：'+key);
   }
   continue;
  }
  if(line.startsWith('#')&&!network&&!option){option=line;continue;}
  if(reading&&!network){ref!.push(...line.split(/\s+/).map(Number));continue;}
  if(noise!==undefined)continue;
  if(!network)throw Error('不支援標頭資料');
  if(line.startsWith('#')||line.startsWith('['))throw Error('重複或位置錯誤的選項列');
  tokens+=tokenCount(line);
 }
 if(!version||!network||!ended||!Number.isInteger(ports)||ports<1||ports>16||!Number.isSafeInteger(count)||count<1||!option)throw Error('Touchstone 2.0 標頭不完整');
 if(Number.isFinite(extensionPorts)&&extensionPorts!==ports)throw Error('副檔名與埠數不符');
 if(ports===2&&!seen.has('two-port data order'))throw Error('缺少二埠資料順序');
 const own=parseOption(option).r;
 if(ref){
  if(ref.length!==ports||ref.some(x=>!Number.isFinite(x)||x<=0))throw Error('每一埠的參考阻抗須為正實數');
  option=option.replace(/\br\s+\S+/i,'')+' R '+ref[0];
 }
 if(tokens!==count*(1+2*ports*ports))throw Error('頻率數與資料量不符');
 return {ports,order,option:parseOption(option),start,end,tokens,...(ref?{references:ref}:{}),noise:noise===undefined?undefined:{from:noise,to:stop,r:own}};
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
/** Noise parameters of a two-port file, for the reference impedance that `parseTouchstone` gives the network; `rn` is a multiple of it.
 * Empty when there are none. Version 1 writes rn that way; version 2 writes ohms, and the reflections refer to the resistance of the
 * option line even where [Reference] gives the network another one (Touchstone 2.1, "Noise Parameter Data"). */
export function readNoise(name:string,text:string):NoiseRow[]{
 const second=/^[^\S\r\n]*\[Version\]/im.test(text);if(!second&&(!/\.s2p$/i.test(name)||columns(text,2)!==2))return [];
 const section=second?scan2(text,NaN):scan1(text,2),{option,noise}=section,out:NoiseRow[]=[];if(second&&(!noise||section.ports!==2))return [];
 const from=noise?.r??option.r,to=section.references?.[0]??from,shift=(to-from)/(to+from);
 for(const {line} of lines(text,noise?.from??section.end,noise?.to)){
  const t=line.split(/\s+/).map(num);if(t.length!==5)throw Error('雜訊資料每列要有 5 個數字');
  const [f,fminDb,m,a,rn]=t,freqHz=f*factors[option.unit],p=a*Math.PI/180;
  if(freqHz<0||out.length&&freqHz<=out[out.length-1].freqHz)throw Error('雜訊資料的頻率須遞增');if(fminDb<0||m<0||m>=1||rn<0)throw Error('雜訊資料超出合理範圍');
  const gopt={re:m*Math.cos(p),im:m*Math.sin(p)};out.push({freqHz,fminDb,gopt:shift?div(sub(gopt,{re:shift,im:0}),sub({re:1,im:0},scale(gopt,shift))):gopt,rn:second?rn/to:rn});
 }
 return out;
}
/** What a calibration in this program wrote about its own result, in comment lines that other programs skip. */
function readQuality(text:string,freqHz:Float64Array,notes:string[]):Pick<Network,'quality'|'gaps'>{
 const found=[...text.matchAll(/^! RF-Studio (weak|unreliable|unsolved) Hz: *(.*)$/gm)];if(!found.length)return {};
 const quality=new Uint8Array(freqHz.length),gaps:[number,number][]=[];let doubtful=0,odd=false;
 const mark=(from:number,to:number,q:number)=>{for(let k=0;k<freqHz.length;k++)if(freqHz[k]>=from*(1-1e-9)&&freqHz[k]<=to*(1+1e-9))quality[k]=Math.max(quality[k],q)};
 for(const [,kind,list] of found)for(const t of list.trim().split(/\s+/).filter(Boolean)){
  const [a,b,...rest]=t.split('..').map(Number);if(rest.length||!(a>=0&&b>=a&&b<Infinity)){odd=true;continue}
  if(kind==='unsolved')gaps.push([a,b]);else mark(a,b,kind==='weak'?WEAK:DOUBTFUL);
 }
 for(const q of quality)if(q===DOUBTFUL)doubtful++;
 if(doubtful)notes.push(`${doubtful} 個頻率點在校正時不可信，圖上用淡色虛線`);if(odd)notes.push('有一部分的校正品質註記讀不懂');
 return {quality,...(gaps.length?{gaps}:{})};
}
/** Frequencies that go down, or the same point twice: put in order when that loses nothing. */
export function ordered(ports:number,freqHz:Float64Array,data:Float64Array,notes:string[]):Network{
 const size=2*ports*ports,count=freqHz.length;let down=true,up=true;
 for(let k=1;k<count;k++){if(freqHz[k]>freqHz[k-1])down=false;if(freqHz[k]<freqHz[k-1])up=false}
 if(!down&&!up)throw Error('頻率忽大忽小，可能有多段掃描；請分成不同檔案');
 const pick:number[]=[];
 for(let q=0;q<count;q++){const k=up?q:count-1-q,last=pick.at(-1);
  if(last!==undefined&&freqHz[last]===freqHz[k]){
   for(let i=0;i<size;i++)if(data[last*size+i]!==data[k*size+i])throw Error(`${freqHz[k]/1e9} GHz 有兩筆不同的數據；請先刪掉一筆`);
   continue;
  }
  pick.push(k);
 }
 if(!up)notes.push('頻率由高到低，已反過來');if(pick.length<count)notes.push(`${count-pick.length} 個重複的頻率點已合併`);
 const out=new Float64Array(pick.length*size);pick.forEach((k,i)=>out.set(data.subarray(k*size,(k+1)*size),i*size));
 return {ports,freqHz:Float64Array.from(pick,k=>freqHz[k]),data:out,z0:[],waveDef:'power',mask:new Uint8Array(pick.length*ports*ports).fill(1),sourceId:''};
}
/** Y, Z and per-port references become S at one impedance, which is returned. Version 1 writes Y and Z normalized to R; version 2
 * writes them in siemens and ohms, so the references of the ports do not enter. */
function toScattering(net:Network,option:Option,second:boolean,references:readonly number[],notes:string[]):number{
 const common=references[0]??option.r,mixed=references.some(r=>r!==common),kind=option.param;
 if(kind==='s'&&!mixed)return common;
 const n=net.ports,size=2*n*n;
 for(let k=0;k<net.freqHz.length;k++){
  const m:Complex[][]=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>{const o=k*size+2*(i*n+j);return {re:net.data[o],im:net.data[o+1]}}));
  const s=kind==='s'?renormalizeRealReferences(m,references,common).value:matrixToScattering(m,kind as 'y'|'z',second?common:1).value;
  s.forEach((row,i)=>row.forEach((v,j)=>{const o=k*size+2*(i*n+j);net.data[o]=v.re;net.data[o+1]=v.im}));
 }
 notes.push(kind==='s'?`各埠參考阻抗不同，已換算成 ${common} Ω`:`${kind.toUpperCase()} 參數已換成 S 參數（${common} Ω）`);
 return common;
}
/** Simulators write the impedances that the numbers belong to in a comment after every frequency, and R 50 in the option line all the
 * same. What is meant cannot be told from the file, so nothing is converted, but it is said. */
function notedImpedance(text:string,ohms:number,notes:string[]):void{
 const found=/^[^\S\r\n]*![^\S\r\n]*Port Impedance[^\S\r\n:]*:?[^\S\r\n]+([-+.\deE \t]+)/im.exec(text);if(!found)return;
 const v=found[1].trim().split(/\s+/).map(Number),ports=Array.from({length:v.length>>1},(_,k)=>({re:v[2*k],im:v[2*k+1]}));
 if(!ports.length||!v.every(Number.isFinite)||ports.every(z=>Math.hypot(z.re-ohms,z.im)<=1e-3*ohms))return;
 const say=(x:number)=>String(Number(x.toPrecision(4)));
 notes.push(`檔案的註解寫著各埠阻抗是 ${[...new Set(ports.map(z=>Math.abs(z.im)<=1e-3*Math.abs(z.re)?say(z.re):`${say(z.re)}${z.im<0?'−':'+'}j${say(Math.abs(z.im))}`))].join('、')} Ω，和檔案設定的 ${say(ohms)} Ω 不同。這裡照 ${say(ohms)} Ω 讀；匯出時沒有換算成 ${say(ohms)} Ω 的話，請重新匯出`);
}
/** Two passes: count/validate headers, then decode directly into the final
 * typed arrays. A physical line need not coincide with a frequency record. */
export function parseTouchstone(name:string,text:string,sourceId='',notes:string[]=[]):Network{
 const extensionPorts=Number(/\.s(\d+)p$/i.exec(name)?.[1]);
 const second=/^[^\S\r\n]*\[Version\]/im.test(text),section=second?scan2(text,extensionPorts):scan1(text,columns(text,extensionPorts));
 if(!second&&section.ports!==extensionPorts)notes.push(`檔名是 .s${extensionPorts}p，內容是${section.ports===1?'一':'二'}埠，照內容讀`);
 const {ports:n,order,option,start,end,tokens}=section,{unit,form}=option;
 const count=checkedNetworkCount(n,tokens),width=1+2*n*n,pairs=n*n;
 const freqHz=new Float64Array(count),data=new Float64Array(count*pairs*2),mask=new Uint8Array(count*pairs).fill(1);
 const offsets=Array.from({length:pairs},(_,p)=>2*(n===2&&order==='21_12'?(p%2)*2+Math.floor(p/2):p));
 let k=0,field=0,a=0,disordered=false;
 function consume(token:string){
  const value=num(token);
  if(field===0){
   const f=value*factors[unit];
   if(!Number.isFinite(f)||f<0)throw Error('頻率須為非負數');
   if(k&&f<=freqHz[k-1])disordered=true;
   freqHz[k]=f;
  }else if(field%2===1)a=value;
  else{
   let re=a,im=value;
   if(form!=='ri'){
    const mag=form==='db'?10**(a/20):a;if(mag<0)throw Error('幅度是負的；這些數值是 dB 嗎？');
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
 if(!second&&end<text.length)readNoise(name,text);
 if(section.noise)try{readNoise(name,text)}catch(e){notes.push('檔案裡的雜訊資料沒有使用：'+(e as Error).message)}
 if(k!==count||field!==0)throw Error('資料列不完整或含不支援的雜訊資料');
 const net:Network=disordered?ordered(n,freqHz,data,notes):{ports:n,freqHz,data,z0:[],waveDef:'power',mask,sourceId};
 const references=section.references??[],common=toScattering(net,option,second,references,notes);if(!second)notedImpedance(text,option.r,notes);
 return {...net,...readQuality(text,net.freqHz,notes),sourceId,z0:Array.from({length:n},()=>({re:common,im:0}))};
}

