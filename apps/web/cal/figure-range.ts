import {typedNumber} from '../../../packages/model/typed-number';
import type {Curve} from '../../../packages/model/curve';
import type {Settings} from '../../../packages/model/plot';
import {act,el} from '../dom';
import {closePopover} from '../popover';
import {rangeFields} from '../range';
import {row,styleButton} from '../style-buttons';
import type {Plane} from './reach';
export interface Limits{readonly min?:number|undefined;readonly max?:number|undefined}
export type Side='x'|'left';
export type Ranges=Partial<Record<Side,Limits>>;
const NAMES:Readonly<Record<Side,string>>={x:'X 軸',left:'Y 軸'};
/** Whether some curve runs through the ranges, so that the picture is not empty. */
export function runsThrough(curves:readonly Curve[],{x,left}:Ranges):boolean{
 const meets=(a:Limits|undefined,p:number,q:number)=>!a||Math.max(p,q)>=(a.min??-Infinity)&&Math.min(p,q)<=(a.max??Infinity);
 return curves.some(c=>c.points.some((p,i)=>{const q=c.points[i-1]??p;return meets(x,p.x,q.x)&&meets(left,p.y,q.y)}));
}
/** Limits a picture starts with, under those that were typed. One that would turn the axis over is left out. */
export function limitsOver(start:readonly [number|undefined,number|undefined],own:Limits={}):Limits{
 const [lo,hi]=start,min=own.min??(lo!==undefined&&!(own.max!==undefined&&own.max<=lo)?lo:undefined),max=own.max??(hi!==undefined&&!(own.min!==undefined&&own.min>=hi)?hi:undefined);
 return {...(min===undefined?{}:{min}),...(max===undefined?{}:{max})};
}
/** With one end chosen the other stays where it is by itself. */
export function limitsWithin(own:Limits|undefined,[lo,hi]:readonly [number,number]):Limits{
 if(!own||own.min!==undefined&&own.max!==undefined)return own??{};
 return own.min!==undefined?{min:own.min,...(hi>own.min?{max:hi}:{})}:own.max!==undefined?{max:own.max,...(lo<own.max?{min:lo}:{})}:{};
}
/** The same ranges for a chart of the project. */
export function applyRanges(s:Settings,r:Ranges):Settings{return {...s,x:{...s.x,...r.x},left:{...s.left,...r.left}} as Settings}
export interface RangeOf{
 /** Tells one picture from every other. */readonly key:string;
 /** What an axis stands for. */label(side:Side):string;/** Limits that were chosen. */now(side:Side):Limits;/** Ends on screen, shown where nothing was chosen. */seen(side:Side):readonly [number,number];
 /** False when it was refused. */set(side:Side,lo:number|undefined,hi:number|undefined):boolean;clear():void;say(text:string):void;
}
/** Both ranges of a picture behind one button. */
export function rangeButton(w:RangeOf):HTMLButtonElement{
 const number=(t:string)=>{const v=typedNumber(t);if(Number.isFinite(v))return v;w.say('請輸入數字');return undefined},short=(v:number)=>String(Number(v.toPrecision(4)));
 const b=styleButton('圖的範圍',()=>[document.createTextNode('範圍')],now=>{
  // The field that comes next has the caret before the fields are made anew.
  const again=()=>{setTimeout(now)},chosen=(s:Side)=>w.now(s).min!==undefined||w.now(s).max!==undefined;
  const line=(s:Side)=>{const {min,max}=w.now(s),[lo,hi]=w.seen(s);return row(w.label(s)||NAMES[s],...rangeFields({key:w.key+s+w.label(s),names:[NAMES[s]+'下限',NAMES[s]+'上限'],now:[min,max],auto:[short(lo),short(hi)],digits:5,number:t=>{const v=number(t);if(v===undefined)again();return v},set:(a,z)=>{const done=w.set(s,a,z);if(done)again();return done},say:t=>w.say(t),again}))};
  return [line('x'),line('left'),el('div','b-actions',el('span','b-note','空白就是自動'),chosen('x')||chosen('left')?act('全部自動',()=>{w.clear();closePopover(true)},'b-link b-accent'):null)];
 });
 b.classList.add('b-range');return b;
}
/** A press on the numbers of an axis asks for its range; a pull there still moves the axis. */
export function attachAxes(box:HTMLElement,plane:Plane,open:(side:Side)=>void){
 const svg=box.querySelector('svg')!,usual=svg.style.cursor;let from:{x:number;y:number}|undefined;
 const at=(e:MouseEvent):Side|undefined=>{if((e.target as Element).closest('[data-legend]'))return undefined;const r=box.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;return y>plane.bottom&&x>=plane.left&&x<=plane.right?'x':x<plane.left&&y>=plane.top&&y<=plane.bottom?'left':undefined};
 svg.addEventListener('pointermove',e=>{if(e.buttons)return;const s=at(e);svg.style.cursor=s?'pointer':usual;box.title=s?'按一下改範圍，拖曳可以移動':''});svg.addEventListener('pointerleave',()=>{box.title=''});
 svg.addEventListener('pointerdown',e=>{from=e.button?undefined:{x:e.clientX,y:e.clientY}});
 svg.addEventListener('click',e=>{const s=from&&Math.hypot(e.clientX-from.x,e.clientY-from.y)<5?at(e):undefined;from=undefined;if(s)open(s)});
}
/** The first field of an axis in the box that has just opened. */
export function focusRange(side:Side){const i=document.querySelector<HTMLInputElement>(`#bench .b-look [aria-label="${NAMES[side]}下限"]`);i?.focus();i?.select()}
