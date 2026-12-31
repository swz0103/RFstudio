import {el,entry} from './dom';
type Pair=readonly [number|undefined,number|undefined];
/** What stands in the two fields, and the range in use when it was typed. */
const typed=new Map<string,{pair:Pair;now:Pair}>();
const same=(a:Pair,b:Pair)=>a[0]===b[0]&&a[1]===b[1];
export const sorted=(p:Pair):Pair=>p[0]!==undefined&&p[1]!==undefined&&p[0]>p[1]?[p[1],p[0]]:p;
/** Two ends typed in any order, the smaller one first. */
export const order=(a:number,b:number):[number,number]=>a>b?[b,a]:[a,b];
export interface RangeWork{
 /** Tells one range from every other. */readonly key:string;readonly names:readonly [string,string];readonly now:Pair;
 number(text:string):number|undefined;/** False when it was refused. */set(lo:number|undefined,hi:number|undefined):boolean|void;say(text:string):void;again():void;
 /** Shown in empty fields; without it a field cannot be empty. */readonly auto?:readonly [string,string];readonly digits?:number;
}
/** Two fields for a range. Either number can be typed first, in any size: the smaller one is the start. While a pair is
 * still half changed the fields keep what was typed. */
export function rangeFields(w:RangeWork):[HTMLInputElement,HTMLElement,HTMLInputElement]{
 // The second end can be typed before the fields are made anew, so both go by what was typed last.
 const known=typed.get(w.key);let shown=known&&same(known.now,w.now)?known.pair:w.now,used=w.now;
 const field=(side:0|1)=>{const v=shown[side],i=entry(w.names[side],v===undefined?'':String(Number(v.toPrecision(w.digits??7))),t=>{
  let next:number|undefined;if(t.trim()){next=w.number(t);if(next===undefined)return}else if(!w.auto){w.again();return}
  const pair:Pair=side?[shown[0],next]:[next,shown[1]],to=sorted(pair);
  if(pair[0]!==undefined&&pair[0]===pair[1]){typed.set(w.key,{pair,now:used});shown=pair;w.say('兩個數字一樣；再填另一個就會套用');w.again();return}
  typed.set(w.key,{pair,now:to});if(w.set(to[0],to[1])===false){typed.delete(w.key);shown=used;w.again();return}shown=pair;used=to});/* Not the number pad: on a phone it has no minus. */if(w.auto)i.placeholder=w.auto[side];return i};
 return [field(0),el('span','b-dash','–'),field(1)];
}
