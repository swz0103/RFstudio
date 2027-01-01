import type {Complex} from '../rf-core/complex';
import type {NetworkView} from '../model/network';
import {commaDoubt,plainSigns,typedNumber} from '../model/typed-number';
/** A network that was typed or pasted instead of measured, written as Touchstone so that every tool reads it like a file. */
const NUM='[+\\-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+\\-]?\\d+)?';
const POLAR=new RegExp(`^(${NUM})\\s*(dB)?\\s*(∠|<|@|,|\\s)\\s*(${NUM})$`,'i'),ONE=new RegExp(`^(${NUM})\\s*(dB)?$`,'i'),REAL=new RegExp(`^(${NUM})?\\s*([+\\-])\\s*(?:[ji]\\s*(${NUM})?|(${NUM})\\s*[ji])$`,'i'),IMAG=new RegExp(`^([+\\-])?(?:[ji]\\s*(${NUM})?|(${NUM})\\s*[ji])$`,'i'),CELL=new RegExp(`^${NUM}$`);
/** What was read, and the same in the way that leaves no doubt. */
function readComplex(text:string):{value:Complex;shown:string}{
 const all=plainSigns(text).trim();let t=all.replace(/\s*(?:°|deg)$/i,'');
 const done=(re:number,im:number,shown:string)=>{if(!Number.isFinite(re)||!Number.isFinite(im))throw Error(`「${all}」太大，讀不了`);return {value:{re,im},shown:shown.replace(/-/g,'−')}};
 const polar=(size:string,db:string|undefined,deg:string|undefined)=>{const m=db?10**(Number(size)/20):Number(size),a=Number(deg??0)*Math.PI/180;
  if(deg!==undefined&&m<0)throw Error(`「${all}」的大小是負的。是 dB 的話，寫成 ${size} dB ∠ ${deg}`);return done(m*Math.cos(a),m*Math.sin(a),size+(db?' dB':'')+(deg===undefined?'':` ∠ ${deg}`))};
 if(!t.includes('.')){
  const two=/^([+-]?\d+),(\d+)$/.exec(t);if(two)throw Error(`「${all}」可以讀成 ${two[1]}.${two[2]}，也可以讀成 ${two[1]} ∠ ${two[2]}。小數點請用「.」，角度前面加 ∠`);
  t=t.replace(/(\d),(?=\d)/g,'$1.');
 }else if(/^[+-]?\d{1,3}(?:,\d{3})+\.\d*$/.test(t))throw Error(`「${all}」看不出逗號是什麼。小數點請用「.」，角度前面加 ∠`);
 let m=ONE.exec(t);if(m)return polar(m[1],m[2],undefined);
 m=REAL.exec(t);if(m)return done(m[1]?Number(m[1]):0,(m[2]==='+'?1:-1)*Number(m[3]??m[4]??'1'),t);
 m=IMAG.exec(t);if(m)return done(0,(m[1]==='-'?-1:1)*Number(m[2]??m[3]??'1'),t);
 m=POLAR.exec(t);if(m)return polar(m[1],m[2],m[4]);
 throw Error(all?`看不懂「${all}」，例如 0.6 ∠ −60 或 0.3 − j0.5`:'還有參數沒有填');
}
/** "0.6 ∠ -60", "0.6 -60", "-4.4 dB -60", "0.3 - j0.5", "0.3-0.5j" or a plain number, with a point or a comma as the decimal sign. */
export const complexText=(text:string):Complex=>readComplex(text).value;
/** A text that can be read, written so that it has only one meaning; any other text as it is. */
export function clearComplex(text:string):string{try{return readComplex(text).shown}catch{return text}}
/** A value of a field, or what is wrong with it. */
function field(text:string,below:string):number{const v=typedNumber(text);if(v>0)return v;throw Error((Number.isNaN(v)?commaDoubt(text):undefined)??below)}
export interface TypedNetwork{ports:1|2;ghz:string;z0:string;cells:string[];/** Lowest noise figure in dB, its source reflection, and the noise resistance in ohms. */noise?:[string,string,string]}
/** Order of the four numbers of a two-port in a Touchstone file: S11 S21 S12 S22. `cells` are kept as S11 S12 S21 S22. */
const ORDER=[0,2,1,3];
export function typedTouchstone(n:TypedNetwork):string{
 const hz=field(n.ghz,'頻率要大於 0')*1e9,z0=field(n.z0,'參考阻抗要大於 0'),v=Array.from({length:n.ports**2},(_,k)=>complexText(n.cells[k]??''));
 const row=(n.ports===1?v:ORDER.map(k=>v[k])).flatMap(z=>[z.re,z.im]).map(x=>Number(x.toPrecision(12)));let text=`# Hz S RI R ${z0}\n${hz} ${row.join(' ')}\n`;
 if(n.ports===2&&n.noise?.some(t=>t.trim())){const [f,g,r]=n.noise,nf=field(f,'最低雜訊要大於 0 dB'),rn=field(r,'Rn 要大於 0'),q=complexText(g);text+=`${hz} ${nf} ${Math.hypot(q.re,q.im)} ${Math.atan2(q.im,q.re)*180/Math.PI} ${rn/z0}\n`}
 return text;
}
/** A network without a source of power gives back at most what goes in: the largest singular value of S is at most 1 (P. Triverio and
 * others, IEEE Trans. Adv. Packag. 30(4), 2007, 10.1109/TADVP.2007.901567, theorem V.3). Numbers typed with two digits can reach 1.01
 * by rounding alone. Where a transmission is above 1 it is an amplifier, and nothing is said. Never a reason to refuse. */
export function typedWarning(n:NetworkView):string|undefined{
 const s=Array.from({length:n.ports**2},(_,k)=>({re:n.data.at(2*k)!,im:n.data.at(2*k+1)!})),size=s.map(z=>Math.hypot(z.re,z.im));let most=size[0];
 if(n.ports===2){if(size[1]>1||size[2]>1)return undefined;const sum=size.reduce((a,v)=>a+v*v,0),det=(a:number,b:number)=>({re:s[a].re*s[b].re-s[a].im*s[b].im,im:s[a].re*s[b].im+s[a].im*s[b].re}),p=det(0,3),q=det(1,2);
  most=Math.sqrt((sum+Math.sqrt(Math.max(0,sum*sum-4*((p.re-q.re)**2+(p.im-q.im)**2))))/2)}
 return most>1.01?'送出的功率比進來的多，被動元件不會這樣。檢查小數點、角度，或是不是 dB':undefined;
}
export interface PasteForm{unit:'GHz'|'MHz'|'Hz';form:'DB'|'MA'|'RI';z0:string}
/** Whether the text says itself which units its numbers have. */
export const saysUnits=(text:string)=>/^\s*#/m.test(text);
/** Most public tables with a comma as the decimal sign separate their numbers with tabs or semicolons. That is taken from the whole
 * table: no data line has a point, and every one of them splits at white space and semicolons into at least three numbers. */
function decimalCommas(rows:readonly string[]):boolean{
 const number=/^[+-]?(?:\d+(?:,\d*)?|,\d+)(?:[eE][+-]?\d+)?$/,cells=rows.map(l=>l.trim().split(/[\s;]+/).filter(Boolean));
 return rows.length>0&&rows.some(l=>/\d,\d/.test(l))&&!rows.some(l=>l.includes('.'))&&cells.every(c=>c.length>=3&&c.every(x=>number.test(x)));
}
export interface PastedNetwork{ports:number;text:string;/** Lines of words that were left out. */left:number}
/** Text copied from a Touchstone file or from a sheet: frequency first, then two numbers for each parameter. */
export function pastedTouchstone(text:string,how:PasteForm):PastedNetwork{
 const own=saysUnits(text),lines=text.replace(/\r\n?/g,'\n').split('\n').map(l=>{const k=l.indexOf('!');return k<0?plainSigns(l):plainSigns(l.slice(0,k))+l.slice(k)}),bare=(l:string)=>l.replace(/!.*/,'').trim(),starts=(l:string)=>/^[+-]?[.,]?\d/.test(bare(l));
 const commas=decimalCommas(lines.filter(starts).map(bare)),split=(l:string)=>bare(commas?l.replace(/,/g,'.'):l).split(commas?/[\s;]+/:/[\s,;]+/).filter(Boolean),numeric=(l:string)=>{const c=split(l);return c.length>0&&c.every(t=>CELL.test(t))?c.length:0};
 const counts=lines.map(numeric),data=counts.filter(Boolean),top=counts.findIndex(Boolean),first=data[0]??0;if(!first)throw Error('沒有找到數字');
 // A line of data with something in it that is no number is lost if it is passed over: say which one.
 const lost=lines.findIndex((l,k)=>!counts[k]&&starts(l)&&(k>top||split(l).length===first));if(lost>=0)throw Error(`第 ${lost+1} 行有看不懂的數字：「${bare(lines[lost]).slice(0,40)}」`);
 // One and two ports have an odd number of cells in every line; three and more go over several lines, all but the first even.
 const often=[...new Set(data)].sort((a,b)=>data.filter(n=>n===b).length-data.filter(n=>n===a).length)[0],odd=own||often%2===0?-1:counts.findIndex(n=>n&&n!==often);if(odd>=0)throw Error(`第 ${odd+1} 行有 ${counts[odd]} 個數字，其他行是 ${often} 個`);
 let cells=first;for(let k=1;k<data.length&&data[k]%2===0;k++)cells+=data[k];const ports=Math.sqrt((cells-1)/2);
 if(!Number.isInteger(ports)||ports<1)throw Error(`每個頻率有 ${cells} 個數字，要是頻率加上每個參數兩個數字`);
 const left=lines.filter((l,k)=>!counts[k]&&!/^\s*(?:[!#[]|$)/.test(l)).length,row=(l:string)=>split(l).join(' ');
 if(own)return {ports,left,text:lines.map((l,k)=>/^\s*[!#[]/.test(l)||!l.trim()?l:counts[k]?row(l):'! '+l).join('\n')+'\n'};
 return {ports,left,text:`# ${how.unit} S ${how.form} R ${field(how.z0,'參考阻抗要大於 0')}\n`+lines.filter((_,k)=>counts[k]).map(row).join('\n')+'\n'};
}
