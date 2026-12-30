import type {NetworkView} from '../model/network';
import {DOUBTFUL,index,WEAK} from '../model/network';
import {LIMITS} from '../model/source-policy';

/** Which frequencies the calibration does not vouch for, a few stretches per line. */
function qualityLines(n:NetworkView):string{
 const runs=(q:number)=>{const out:[number,number][]=[];let open=false,k=0;for(const f of n.freqHz){const on=n.quality?.at(k++)===q;if(on&&open)out[out.length-1][1]=f;else if(on)out.push([f,f]);open=on}return out};
 const write=(name:string,list:readonly (readonly [number,number])[])=>{let s='';for(let i=0;i<list.length;i+=6)s+=`! RF-Studio ${name} Hz: ${list.slice(i,i+6).map(b=>b.join('..')).join(' ')}\n`;return s};
 return write('unreliable',runs(DOUBTFUL))+write('weak',runs(WEAK))+write('unsolved',n.gaps??[]);
}
/** Strict Touchstone 1.x S RI Hz, common positive real Z0.
 * A masked sample cannot be represented faithfully: reject rather than fill. `by` names the program in the first lines. */
export function writeTouchstone(n:NetworkView,by=''):string{
 const p=n.ports,z=n.z0[0]?.re,count=n.freqHz.length;
 if(!Number.isSafeInteger(p)||p<1||p>16||!count||n.waveDef!=='power'||!Number.isFinite(z)||z<=0||n.z0.length!==p||n.z0.some(v=>v.re!==z||v.im!==0))throw Error('不支援的 Touchstone 輸出網路');
 if(n.data.length!==2*count*p*p||n.mask.length!==count*p*p)throw Error('網路尺寸錯誤');
 const chunks=['! RF Studio S RI export; not original measurement bytes\n'+(by?'! '+by+'\n':'')+qualityLines(n)+'# Hz S RI R '+z+'\n'];
 let size=chunks[0].length,prev=-Infinity;
 const number=(x:number)=>Object.is(x,-0)?'-0':String(x);
 for(let k=0;k<count;k++){
  const f=n.freqHz.at(k)!;
  if(!Number.isFinite(f)||f<0||f<=prev)throw Error('頻率網格錯誤');prev=f;
  const fields=[number(f)];
  for(let a=0;a<p;a++)for(let b=0;b<p;b++){
   // Touchstone 1.x two-port is column-major; >=3 ports row-major.
   const i=p===2?b:a,j=p===2?a:b,o=index(n,k,i,j),re=n.data.at(o)!,im=n.data.at(o+1)!;
   if(!n.mask.at(o/2)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('Touchstone 不允許無效樣本；請使用診斷 CSV');
   fields.push(number(re),number(im));
  }
  const line=fields.join(' ')+'\n';size+=line.length;if(size>LIMITS.sourceBytes)throw Error('Touchstone 輸出超過容量限制');chunks.push(line);
 }
 return chunks.join('');
}
