import {parseTouchstone} from '../parsers/touchstone';
import type {Network} from '../model/network';
/** V0.49 rfData stores five derived columns per Sij, plus Hz and a common real Z0.
 * Rebuild the complete matrix, never infer missing elements or convert dB/phase back to RI. */
export function reconstructLegacyRF(sheet:{rf?:unknown;z0?:unknown;cols:string[];rows:(number|null)[][]}):{text:string;ports:number;network:Network;parameters:Map<string,{i:number;j:number;x:number;y:number}>}{
 const {cols,rows,z0}=sheet;const n=Math.sqrt((cols.length-1)/5);
 if(sheet.rf!==true||typeof z0!=='number'||!Number.isFinite(z0)||z0<=0||cols[0]!=='Frequency (Hz)'||!Number.isInteger(n)||n<1||n>16||!rows.length)throw Error('舊 RF 工作表缺少完整矩陣或有效 Z0');
 const parameters=new Map<string,{i:number;j:number;x:number;y:number}>();const order=n===2?[[0,0],[1,0],[0,1],[1,1]]:Array.from({length:n*n},(_,k)=>[Math.floor(k/n),k%n]);
 for(const [k,[i,j]] of order.entries()){
  const key=n<10?`S${i+1}${j+1}`:`S${i+1},${j+1}`;const start=1+k*5;
  if(!['dB','Phase °','Magnitude','Real','Imag'].every((suffix,l)=>cols[start+l]===`${key} (${suffix})`))throw Error('舊 RF 矩陣欄位順序或名稱不符');
  parameters.set(key,{i,j,x:start+3,y:start+4});
 }
 const pairs=[...parameters.values()];let previous=-1;const lines=[`! Reconstructed from V0.49 parsed data; NOT original measurement bytes.`,`# Hz S RI R ${z0}`];
 for(const row of rows){const f=row[0];if(typeof f!=='number'||!Number.isFinite(f)||f<0||f<=previous)throw Error('舊 RF 頻率須非負且嚴格遞增');previous=f;const values=[f];for(const {x,y} of pairs){const re=row[x],im=row[y];if(typeof re!=='number'||typeof im!=='number'||!Number.isFinite(re)||!Number.isFinite(im))throw Error('舊 RF 複數缺值，無法無損重建 Touchstone');values.push(re,im)}lines.push(values.join(' '));}
 const text=lines.join('\n')+'\n';return {text,ports:n,network:parseTouchstone(`reconstructed.s${n}p`,text),parameters};
}
