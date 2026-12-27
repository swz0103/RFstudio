import type {Complex} from '../rf-core/complex';
/** A network that was typed or pasted instead of measured, written as Touchstone so that every tool reads it like a file. */
const NUM='[+\\-−]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+\\-]?\\d+)?',plain=(t:string)=>Number(t.replace('−','-'));
const POLAR=new RegExp(`^(${NUM})\\s*(dB)?\\s*(?:∠|<|@|,|\\s)\\s*(${NUM})\\s*°?$`,'i'),ONE=new RegExp(`^(${NUM})\\s*(dB)?$`,'i'),REAL=new RegExp(`^(${NUM})?\\s*([+\\-−])\\s*(?:[ji]\\s*(${NUM})?|(${NUM})\\s*[ji])$`,'i'),IMAG=new RegExp(`^([+\\-−])?(?:[ji]\\s*(${NUM})?|(${NUM})\\s*[ji])$`,'i');
/** "0.6 ∠ -60", "0.6 -60", "-4.4 dB -60", "0.3 - j0.5", "0.3-0.5j" or a plain number. */
export function complexText(text:string):Complex{
 const t=text.trim(),polar=(size:string,db:string|undefined,deg:string):Complex=>{const m=db?10**(plain(size)/20):plain(size),a=plain(deg)*Math.PI/180;return {re:m*Math.cos(a),im:m*Math.sin(a)}};
 let m=ONE.exec(t);if(m)return polar(m[1],m[2],'0');
 m=REAL.exec(t);if(m)return {re:m[1]?plain(m[1]):0,im:(m[2]==='+'?1:-1)*plain(m[3]??m[4]??'1')};
 m=IMAG.exec(t);if(m)return {re:0,im:(m[1]&&m[1]!=='+'?-1:1)*plain(m[2]??m[3]??'1')};
 m=POLAR.exec(t);if(m)return polar(m[1],m[2],m[3]);
 throw Error(t?`看不懂「${t}」，例如 0.6 ∠ −60 或 0.3 − j0.5`:'還有參數沒有填');
}
export interface TypedNetwork{ports:1|2;ghz:string;z0:string;cells:string[];/** Lowest noise figure in dB, its source reflection, and the noise resistance in ohms. */noise?:[string,string,string]}
/** Order of the four numbers of a two-port in a Touchstone file: S11 S21 S12 S22. `cells` are kept as S11 S12 S21 S22. */
const ORDER=[0,2,1,3];
export function typedTouchstone(n:TypedNetwork):string{
 const hz=plain(n.ghz.trim())*1e9,z0=plain(n.z0.trim());if(!(hz>0)||!Number.isFinite(hz))throw Error('頻率要大於 0');if(!(z0>0)||!Number.isFinite(z0))throw Error('參考阻抗要大於 0');
 const v=Array.from({length:n.ports**2},(_,k)=>complexText(n.cells[k]??''));if(v.some(z=>!Number.isFinite(z.re)||!Number.isFinite(z.im)))throw Error('參數要是有限的數字');
 const row=(n.ports===1?v:ORDER.map(k=>v[k])).flatMap(z=>[z.re,z.im]).map(x=>Number(x.toPrecision(12)));let text=`# Hz S RI R ${z0}\n${hz} ${row.join(' ')}\n`;
 if(n.ports===2&&n.noise?.some(t=>t.trim())){const [f,g,r]=n.noise,nf=plain(f.trim()),rn=plain(r.trim()),q=complexText(g);if(!(nf>0&&f.trim()))throw Error('最低雜訊要大於 0 dB');if(!(rn>0&&r.trim()))throw Error('Rn 要大於 0');text+=`${hz} ${nf} ${Math.hypot(q.re,q.im)} ${Math.atan2(q.im,q.re)*180/Math.PI} ${rn/z0}\n`}
 return text;
}
export interface PasteForm{unit:'GHz'|'MHz'|'Hz';form:'DB'|'MA'|'RI';z0:string}
/** Whether the text says itself which units its numbers have. */
export const saysUnits=(text:string)=>/^\s*#/m.test(text);
/** Text copied from a Touchstone file or from a sheet: frequency first, then two numbers for each parameter. */
export function pastedTouchstone(text:string,how:PasteForm):{ports:number;text:string}{
 const lines=text.replace(/\r\n?/g,'\n').split('\n'),own=saysUnits(text),numeric=(l:string)=>{const c=l.replace(/!.*/,'').trim().split(/[\s,;]+/).filter(Boolean);return c.length>0&&c.every(t=>new RegExp(`^${NUM}$`).test(t))?c.length:0};
 const data=lines.map(numeric).filter(Boolean),first=data[0]??0;if(!first)throw Error('沒有找到數字');
 // Three and more ports are written over several lines; the lines of one frequency together tell how many there are.
 let cells=first;for(let k=1;k<data.length&&data[k]%2===0;k++)cells+=data[k];const ports=Math.sqrt((cells-1)/2);
 if(!Number.isInteger(ports)||ports<1)throw Error(`每個頻率有 ${cells} 個數字，要是頻率加上每個參數兩個數字`);
 if(own)return {ports,text:lines.map(l=>/^\s*[!#[]/.test(l)||numeric(l)||!l.trim()?l:'! '+l).join('\n')+'\n'};
 const z0=plain(how.z0.trim());if(!(z0>0))throw Error('參考阻抗要大於 0');
 return {ports,text:`# ${how.unit} S ${how.form} R ${z0}\n`+lines.filter(numeric).map(l=>l.trim().split(/[\s,;]+/).join(' ').replace(/−/g,'-')).join('\n')+'\n'};
}
