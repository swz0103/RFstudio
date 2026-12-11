import {Network} from '../model/network';
const factors:Record<string,number>={hz:1,khz:1e3,mhz:1e6,ghz:1e9};
export function parseTouchstone(name:string,text:string,sourceId=''):Network {
 let n=Number(/\.s(\d+)p$/i.exec(name)?.[1]);
 let order='21_12';
 if(/^\s*(?:!.*\n\s*)*\[Version\]/im.test(text)){
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);let version=false,network=false,ended=false,declared=0,count=0,option='',ref:number[]|undefined;const body:string[]=[];const seen=new Set<string>();
  for(const raw of lines){const line=raw.split('!')[0].trim();if(!line)continue;if(ended)throw Error('End 後有額外資料');const m=/^\[([^\]]+)\]\s*(.*)$/.exec(line);if(m){const key=m[1].toLowerCase(),v=m[2].trim();if(seen.has(key))throw Error('重複關鍵字：'+key);seen.add(key);if(network&&key!=='end')throw Error('不支援網路資料區關鍵字：'+key);switch(key){case 'version':if(v!=='2.0')throw Error('僅支援 2.0');version=true;break;case 'number of ports':declared=Number(v);break;case 'number of frequencies':count=Number(v);break;case 'two-port data order':if(!['21_12','12_21'].includes(v))throw Error('無效二埠順序');order=v;break;case 'matrix format':if(v.toLowerCase()!=='full')throw Error('僅支援 Full 矩陣');break;case 'reference':ref=v.split(/\s+/).map(Number);break;case 'network data':network=true;break;case 'end':ended=true;break;default:throw Error('不支援關鍵字：'+key)}continue;}if(line.startsWith('#')&&!network&&!option){option=line;continue;}if(!network)throw Error('不支援標頭資料');body.push(line);}
  if(!version||!network||!ended||!Number.isInteger(declared)||declared<1||declared>16||!Number.isInteger(count)||count<1||!option)throw Error('Touchstone 2.0 標頭不完整');if(Number.isFinite(n)&&n!==declared)throw Error('副檔名與埠數不符');n=declared;if(n===2&&!seen.has('two-port data order'))throw Error('缺少二埠資料順序');if(ref){if(ref.length!==n||ref.some(x=>!Number.isFinite(x)||x<=0||x!==ref![0]))throw Error('僅支援共同實數參考阻抗');option=option.replace(/\br\s+\S+/i,'')+' R '+ref[0];}if(body.join(' ').trim().split(/\s+/).length!==count*(1+2*n*n))throw Error('頻率數與資料量不符');text=option+'\n'+body.join('\n');
 }
 if(!Number.isInteger(n)||n<1||n>16)throw Error('此切片僅支援 .s1p–.s16p（Touchstone 1.x）');
 let unit='ghz',param='s',form='ma',r=50,option=false,started=false; const values:number[]=[];
 const num=(s:string)=>{if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eEdD][+-]?\d+)?$/.test(s))throw Error('無效數字：'+s);const x=Number(s.replace(/[dD]/,'e'));if(!Number.isFinite(x))throw Error('非有限數值');return x};
 for(const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
  const line=raw.split('!')[0].trim();if(!line)continue;
  if(line.startsWith('['))throw Error('Touchstone 2.0 尚未移植');
  if(line.startsWith('#')){if(started||option)throw Error('重複或位置錯誤的選項列');option=true;const tokens=line.slice(1).trim().toLowerCase().split(/\s+/).filter(Boolean);const seen=new Set<string>();
   for(let k=0;k<tokens.length;k++){const t=tokens[k];let category:string;
    if(Object.hasOwn(factors,t)){category='unit';unit=t}else if(['s','y','z','h','g'].includes(t)){category='param';param=t}else if(['ri','ma','db'].includes(t)){category='form';form=t}else if(t==='r'){category='r';r=num(tokens[++k]??'')}else throw Error('未知選項：'+t);
    if(seen.has(category))throw Error('重複選項：'+category);seen.add(category);
   }continue;
  }
  started=true;for(const t of line.split(/\s+/))values.push(num(t));
 }
 if(param!=='s'||r<=0)throw Error('只支援 S 參數與正實數共同參考阻抗');
 const width=1+2*n*n;if(!values.length||values.length%width)throw Error('資料列不完整或含不支援的雜訊資料');
 const count=values.length/width,freqHz=new Float64Array(count),data=new Float64Array(count*n*n*2),mask=new Uint8Array(count*n*n).fill(1);
 for(let k=0;k<count;k++){const f=values[k*width]*factors[unit];if(!Number.isFinite(f)||f<0||(k&&f<=freqHz[k-1]))throw Error('頻率須非負且嚴格遞增');freqHz[k]=f;
 for(let p=0;p<n*n;p++){const a=values[k*width+1+2*p],b=values[k*width+2+2*p];let re=a,im=b;if(form!=='ri'){const mag=form==='db'?10**(a/20):a;if(mag<0)throw Error('負幅度');const ph=b*Math.PI/180;re=mag*Math.cos(ph);im=mag*Math.sin(ph)}if(!Number.isFinite(re)||!Number.isFinite(im))throw Error('複數溢位');const pos=n===2&&order==='21_12'?(p%2)*2+Math.floor(p/2):p;data[2*(k*n*n+pos)]=re;data[2*(k*n*n+pos)+1]=im;}}
 return {ports:n,freqHz,data,z0:Array.from({length:n},()=>({re:r,im:0})),waveDef:'power',mask,sourceId};
}
