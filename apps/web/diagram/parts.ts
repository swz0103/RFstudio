import {spec,type SymbolKind} from '../../../packages/rf-visio/symbols';
import {type CableKind,addShape,emptyDrawing} from '../../../packages/rf-visio/drawing';
import {CABLE_NAMES,CABLE_STYLE,cableMarkup} from '../../../packages/rf-visio/cable';
import {newShape} from '../../../packages/rf-visio/join';
import {drawingMarkup} from '../../../packages/rf-visio/svg';
import {el} from '../dom';
import {styleFor} from './store';
/** Parts most block diagrams are made of; what was used last comes first. */
export const COMMON:readonly SymbolKind[]=['lna','bandpass','mixer','pa','attenuator','splitter','switch','antenna','source','load'];
const KEEP='rf-diagram-used';
let used:SymbolKind[]=[];try{used=(JSON.parse(localStorage.getItem(KEEP)??'[]') as SymbolKind[]).filter(k=>{try{return !!spec(k).name}catch{return false}})}catch{/* preference only */}
export function remember(kind:SymbolKind){if(!spec(kind).ports.length)return;used=[kind,...used.filter(k=>k!==kind)].slice(0,8);try{localStorage.setItem(KEEP,JSON.stringify(used))}catch{/* preference only */}}
export const nextParts=(n:number):SymbolKind[]=>[...new Set([...used.slice(0,4),...COMMON])].slice(0,n);
const pictures=new Map<SymbolKind,string>();
/** Room for the picture of a part in the library, in pixels. */
const FACE={w:50,h:38};
/** Keys, screws and feet that would only be specks at this size; the part on the page keeps them. */
const tiny=(s:SVGSVGElement,k:number)=>Array.from(s.querySelectorAll('rect,ellipse')).filter(e=>{const v=(n:string)=>Number(e.getAttribute(n)??0),w=e.tagName==='rect'?v('width'):2*v('rx'),h=e.tagName==='rect'?v('height'):2*v('ry');return e.hasAttribute('stroke-width')&&Math.max(w,h)<4*k});
/** Words a longer name may be broken before, so that no word is cut in two. */
const WORDS=/(放大器|混頻器|產生器|供應器|感測器|耦合器|功分器|扼流圈|穩壓器|波長線|調諧網路|驅動器|二極體|模組|開關|組態|時序控制|電壓源|訊號源|合對|銲墊)$/;
/** A name in the library: whole, in lines that end where a word ends. What stands in brackets has a line of its own. */
const nameTag=(name:string)=>{
 const [a,b]=name.replace('）','').split('（');if(b)return el('span','',a+'\n'+b);const wide=[...a].reduce((n,c)=>n+(c>'\u2e80'?1:.56),0);if(wide<=5.1)return el('span','',a);
 const at=a.indexOf(' ');if(at>0&&a!=='差動 GSSG 探針')return el('span','',a.slice(0,at)+'\n'+a.slice(at+1));return el('span','',a.replace(WORDS,'\n$1'));
};
/** The part itself as its own icon, so the list never shows something else than what is placed. */
export function partIcon(kind:SymbolKind):SVGSVGElement{
 const c=spec(kind),s=document.createElementNS('http://www.w3.org/2000/svg','svg'),k=Math.max(c.width/FACE.w,c.height/FACE.h),w=FACE.w*k,h=FACE.h*k;
 let m=pictures.get(kind);if(!m)pictures.set(kind,m=drawingMarkup(addShape(emptyDrawing(),{...newShape('i',kind,{x:0,y:0},{...styleFor(kind),strokeWidth:1.4*k}),label:kind==='annotation'?'文字':'',x:-c.width/2,y:-c.height/2})));
 s.setAttribute('viewBox',`${-w/2-2} ${-h/2-2} ${w+4} ${h+4}`);s.setAttribute('aria-hidden','true');s.classList.add('bd-icon');s.innerHTML=m.replace(/data-shape="i" /,'');if(c.group==='儀器'&&kind!=='extender')for(const e of tiny(s,k))e.remove();return s;
}
export function cableButton(kind:CableKind,run:()=>void,name=true):HTMLButtonElement{
 const b=el('button','bd-part'),face=el('span','bd-icon');b.type='button';b.dataset.cable=kind;b.title=CABLE_NAMES[kind];b.setAttribute('aria-label',CABLE_NAMES[kind]);
 face.innerHTML=`<svg viewBox="0 0 88 68" aria-hidden="true"><g stroke="${CABLE_STYLE[kind].stroke}" stroke-width="${CABLE_STYLE[kind].strokeWidth}">${cableMarkup(kind,CABLE_STYLE[kind],'M4 54C50 54 38 14 84 14',[[{x:4,y:54},{x:50,y:54}],[{x:84,y:14},{x:38,y:14}]])}</g></svg>`;b.append(face);if(name)b.append(el('span','',CABLE_NAMES[kind]));b.onclick=run;return b;
}
export function partButton(kind:SymbolKind,run:()=>void,name=true):HTMLButtonElement{
 const b=el('button','bd-part');b.type='button';b.dataset.kind=kind;b.title=spec(kind).name;b.setAttribute('aria-label',spec(kind).name);b.append(partIcon(kind));if(name){const t=nameTag(spec(kind).name);/* Broken over lines for the eye; the button has the whole name. */t.setAttribute('aria-hidden','true');b.append(t)}b.onclick=run;return b;
}
