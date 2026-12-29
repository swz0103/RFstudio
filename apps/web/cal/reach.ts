import {el} from '../dom';
import {drag} from '../frame/panes';
/** The stretch of X an analysis uses, chosen on the picture: pull across it, pull an edge, two presses take all. */
export interface Reach{/** Ends in use; NaN is open. */get():readonly [number,number];set(from:number,to:number):void}
export interface Plane{/** Ends of the axis. */readonly x:readonly [number,number];/** Where the plot stands in the box, as parts of it. */readonly left:number;readonly right:number;readonly top:number;readonly bottom:number}
export function attachReach(box:HTMLElement,plane:Plane,reach:Reach){
 const [x0,x1]=plane.x,span=x1-x0,step=10**Math.floor(Math.log10(Math.abs(span)/200)),round=(v:number)=>Number((Math.round(v/step)*step).toPrecision(10)),part=(v:number)=>Math.max(0,Math.min(1,(v-x0)/span));
 const layer=el('div','b-reach'),before=el('i'),after=el('i'),ends=[el('b'),el('b')] as const,tip=el('span','b-reach-tip','按住拖曳，選要用的範圍');Object.assign(layer.style,{left:plane.left*100+'%',right:(1-plane.right)*100+'%',top:plane.top*100+'%',bottom:(1-plane.bottom)*100+'%'});layer.append(before,after,...ends,tip);
 const paint=(a:number,b:number)=>{const lo=Math.min(a,b),hi=Math.max(a,b),p=Number.isFinite(lo)?part(lo):0,q=Number.isFinite(hi)?part(hi):1,some=p>0||q<1;before.style.width=p*100+'%';after.style.width=(1-q)*100+'%';ends[0].style.left=p*100+'%';ends[1].style.left=q*100+'%';ends.forEach(n=>n.hidden=!some);tip.textContent=some?`${Number.isFinite(lo)?lo:round(x0)} – ${Number.isFinite(hi)?hi:round(x1)}，連按兩下用全部`:'按住拖曳，選要用的範圍'};
 let [from,to]=reach.get();if(from>to)[from,to]=[to,from];paint(from,to);const at=(e:PointerEvent)=>{const r=layer.getBoundingClientRect();return round(x0+span*Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)))};
 const pull=(e:PointerEvent,other:number|undefined)=>{if(e.button)return;e.stopPropagation();const start=other??at(e),x=e.clientX;let now:number|undefined;layer.classList.add('on');drag(e,m=>{if(now===undefined&&Math.abs(m.clientX-x)<4)return;now=at(m);paint(start,now)},m=>{layer.classList.remove('on');if(now===undefined||m.type!=='pointerup'||now===start){paint(from,to);return}reach.set(Math.min(start,now),Math.max(start,now))})};
 ends[0].onpointerdown=e=>pull(e,Number.isFinite(to)?to:x1);ends[1].onpointerdown=e=>pull(e,Number.isFinite(from)?from:x0);for(const n of ends)n.title='拖曳改範圍';
 const svg=box.querySelector('svg')!;svg.classList.add('b-reaching');svg.addEventListener('pointerdown',e=>{const r=layer.getBoundingClientRect();if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom)pull(e,undefined)});svg.addEventListener('dblclick',()=>{if(Number.isFinite(from)||Number.isFinite(to))reach.set(NaN,NaN)});box.append(layer);
}
