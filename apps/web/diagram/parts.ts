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
/** The part itself as its own icon, so the list never shows something else than what is placed. */
export function partIcon(kind:SymbolKind):SVGSVGElement{
 const c=spec(kind),s=document.createElementNS('http://www.w3.org/2000/svg','svg'),k=Math.max(c.width/44,c.height/34),w=44*k,h=34*k;
 let m=pictures.get(kind);if(!m)pictures.set(kind,m=drawingMarkup(addShape(emptyDrawing(),{...newShape('i',kind,{x:0,y:0},{...styleFor(kind),strokeWidth:1.5*k}),label:kind==='annotation'?'文字':'',x:-c.width/2,y:-c.height/2})));
 s.setAttribute('viewBox',`${-w/2-2} ${-h/2-2} ${w+4} ${h+4}`);s.setAttribute('aria-hidden','true');s.classList.add('bd-icon');s.innerHTML=m.replace(/data-shape="i" /,'');return s;
}
export function cableButton(kind:CableKind,run:()=>void,name=true):HTMLButtonElement{
 const b=el('button','bd-part'),face=el('span','bd-icon');b.type='button';b.dataset.cable=kind;b.title=CABLE_NAMES[kind];b.setAttribute('aria-label',CABLE_NAMES[kind]);
 face.innerHTML=`<svg viewBox="0 0 88 68" aria-hidden="true"><g stroke="${CABLE_STYLE[kind].stroke}" stroke-width="${CABLE_STYLE[kind].strokeWidth}">${cableMarkup(kind,CABLE_STYLE[kind],'M4 54C50 54 38 14 84 14',[[{x:4,y:54},{x:50,y:54}],[{x:84,y:14},{x:38,y:14}]])}</g></svg>`;b.append(face);if(name)b.append(el('span','',CABLE_NAMES[kind]));b.onclick=run;return b;
}
export function partButton(kind:SymbolKind,run:()=>void,name=true):HTMLButtonElement{
 const b=el('button','bd-part');b.type='button';b.dataset.kind=kind;b.title=spec(kind).name;b.setAttribute('aria-label',spec(kind).name);b.append(partIcon(kind));if(name)b.append(el('span','',spec(kind).name));b.onclick=run;return b;
}
