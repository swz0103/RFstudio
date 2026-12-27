import {act,el} from './dom';
import {icon} from './frame/icons';
/** Something to do: a small picture with its words beside it. */
export function deed(face:string,text:string,run:(e:MouseEvent)=>void,off=false):HTMLButtonElement{const b=act('',run,'b-deed');b.append(icon(face),el('span','',text));b.disabled=off;return b}
/** Only the picture, where the row already says what it is about. */
export function sign(face:string,label:string,run:(e:MouseEvent)=>void):HTMLButtonElement{const b=act('',run,'b-icon',label);b.append(icon(face));return b}
export const deeds=(...list:(HTMLElement|null|undefined|false)[])=>el('div','b-deeds',...list);
const drawn=(inside:string,w:number,h:number)=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox',`0 0 ${w} ${h}`);s.setAttribute('width',String(w));s.setAttribute('height',String(h));s.setAttribute('aria-hidden','true');s.innerHTML=inside;return s};
/** One of a few, each shown as a picture of 26 by 18, so that nothing has to be opened or read. */
export function pictures<T extends string>(label:string,options:readonly (readonly [T,string,string])[],value:T|'',set:(v:T)=>void):HTMLElement{
 const box=el('div','b-pics',...options.map(([k,name,inside])=>{const b=act('',()=>{if(k!==value)set(k)},'b-pic-one',label+'：'+name);b.title=name;b.dataset.v=k;b.setAttribute('aria-pressed',String(k===value));b.append(drawn(inside,26,18));return b}));
 box.setAttribute('role','group');box.setAttribute('aria-label',label);return box;
}
export interface Tile{readonly name:string;/** 60 by 40. */readonly picture:string;readonly on:boolean;run(e:MouseEvent):void}
/** Ready looks: one press gives the whole look. */
export function tiles(label:string,list:readonly Tile[]):HTMLElement{
 const box=el('div','b-tiles',...list.map(t=>{const b=act('',t.run,'b-tile');b.append(drawn(t.picture,60,40),el('span','',t.name));b.setAttribute('aria-pressed',String(t.on));return b}));box.setAttribute('role','group');box.setAttribute('aria-label',label);return box;
}
const open=new Set<string>();
/** Settings that are seldom used, behind one line; once opened it stays open. */
export function more(key:string,...rows:(Node|null)[]):HTMLElement|null{
 const list=rows.filter((r):r is Node=>!!r);if(!list.length)return null;const d=el('details','b-more',el('summary','','更多'),...list);d.open=open.has(key);d.ontoggle=()=>{if(d.open)open.add(key);else open.delete(key)};return d;
}
/** Makes a setting ready for use, also when it stands behind 更多 or is a row of pictures. */
export function reveal(n:HTMLElement|null){if(!n)return;const d=n.closest('details');if(d)d.open=true;(n.matches('.b-pics')?n.querySelector<HTMLElement>('[aria-pressed=true],button'):n)?.focus()}
