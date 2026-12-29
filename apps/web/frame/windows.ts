import {act,el,onResize} from '../dom';
import {icon} from './icons';
import {drag,keep,recall} from './panes';
export const LAYOUTS=[['one','只看一個'],['cols','左右並排'],['rows','上下並排'],['grid','四格']] as const;
export type Layout=typeof LAYOUTS[number][0];
/** What stands in a window. The caller owns the content; the window only gives it a place. */
export interface Pane{readonly root:HTMLElement;title():string;readonly icon:string;/** A button for the title row. */readonly extra?:HTMLElement;/** Its place or size changed. */fit():void}
export interface WindowEvents{pane(key:string):Pane|undefined;/** The user pressed another window. */active(key:string):void;changed():void}
const KEY='rf-windows',CAP:Record<Layout,number>={one:1,cols:2,rows:2,grid:4},NARROW=700;
interface Kept{layout:Layout;x:number;y:number;gx:number}
const known=(v:unknown):v is Kept=>{const q=v as Partial<Kept>|null,n=(k:unknown)=>typeof k==='number'&&k>=.15&&k<=.85;return !!q&&LAYOUTS.some(([k])=>k===q.layout)&&n(q.x)&&n(q.y)&&n(q.gx)};
/** Which windows are seen, given those before and the one wanted. A table keeps to the left of its chart, and the
 * wanted one takes the place of its own kind first, so that numbers and picture stay side by side. */
export function seat(shown:readonly string[],want:string,cap:number,recent:readonly string[]):string[]{
 if(shown.includes(want)){const at=shown.indexOf(want);return at<cap?shown.slice(0,cap):[...shown.slice(0,cap-1),want]}
 const list=shown.slice(0,cap),kind=want[0];if(list.length<cap)return kind==='t'&&list.every(k=>k[0]!=='t')?[want,...list]:[...list,want];
 const age=(k:string)=>{const i=recent.indexOf(k);return i<0?1e9:i},same=list.filter(k=>k[0]===kind),out=(same.length?same:list).reduce((a,b)=>age(b)>=age(a)?b:a);return list.map(k=>k===out?want:k);
}
/** Windows side by side, always filling the page: nothing is hidden behind another one. */
export class Windows{
 readonly root=el('div','w-mdi');private kept:Kept=recall<Kept>(KEY,known,{layout:'cols',x:.42,y:.5,gx:.5});private shown:string[]=[];private recent:string[]=[];private now='';private whole=false;private readonly frames=new Map<string,HTMLElement>();private readonly splits=[el('div','w-split x'),el('div','w-split y')] as const;
 constructor(private readonly on:WindowEvents){
  const [x,y]=this.splits;x.onpointerdown=e=>this.pull(e,'x');y.onpointerdown=e=>this.pull(e,'y');for(const s of this.splits){s.setAttribute('role','separator');s.setAttribute('aria-label','調整視窗大小');s.title='拖曳調整大小，連按兩下平分';s.ondblclick=()=>{this.kept=s===x?this.layout==='grid'?{...this.kept,gx:.5}:{...this.kept,x:.5}:{...this.kept,y:.5};keep(KEY,this.kept);this.place()}}
  this.root.append(...this.splits);onResize(this.root,()=>this.place());
 }
 get layout():Layout{return this.kept.layout}get active(){return this.now}get visible():readonly string[]{return this.seen}
 private get cap(){const w=this.root.clientWidth;return this.whole||w&&w<NARROW?1:CAP[this.layout]}
 private get seen(){return this.cap===1&&this.now&&this.shown.includes(this.now)?[this.now]:this.shown.slice(0,this.cap)}
 arrange(layout:Layout,all:readonly string[]){this.kept={...this.kept,layout};this.whole=false;keep(KEY,this.kept);for(const k of [...this.recent,...all])if(this.shown.length<CAP[layout]&&all.includes(k)&&!this.shown.includes(k))this.shown=seat(this.shown,k,CAP[layout],this.recent);if(this.now)this.shown=seat(this.shown,this.now,CAP[layout],this.recent);this.sync(all)}
 /** Show one window and make it the active one. */
 open(key:string,active=true){this.shown=seat(this.shown,key,Math.max(1,CAP[this.layout]),this.recent);if(active||!this.now){this.now=key;this.recent=[key,...this.recent.filter(k=>k!==key)].slice(0,40)}this.place()}
 close(key:string){this.shown=this.shown.filter(k=>k!==key);this.whole=false;if(this.now===key){this.now=this.shown[0]??'';if(this.now)this.on.active(this.now)}this.place();this.on.changed()}
 /** Things came or went. */
 sync(all:readonly string[]){this.recent=this.recent.filter(k=>all.includes(k));this.shown=this.shown.filter(k=>all.includes(k));if(!all.includes(this.now))this.now=this.shown[0]??'';this.place()}
 clear(){for(const f of this.frames.values())f.remove();this.frames.clear();this.shown=[];this.recent=[];this.now='';this.whole=false}
 next(step=1){const list=this.seen;if(list.length<2)return;this.press(list[(list.indexOf(this.now)+step+list.length)%list.length]!)}
 private press(key:string){if(this.now===key)return;this.now=key;this.recent=[key,...this.recent.filter(k=>k!==key)];this.mark();this.on.active(key)}
 private pull(e:PointerEvent,k:'x'|'y'){if(e.button)return;const r=this.root.getBoundingClientRect(),limit=(v:number)=>Math.max(.2,Math.min(.8,v)),f=k==='x'?this.layout==='grid'?'gx':'x':'y';drag(e,m=>{this.kept={...this.kept,[f]:limit(k==='x'?(m.clientX-r.left)/r.width:(m.clientY-r.top)/r.height)};this.place()},()=>keep(KEY,this.kept))}
 private frame(key:string,p:Pane):HTMLElement{
  let f=this.frames.get(key);if(f)return f;f=el('section','w-win');const n=f,head=el('header','',icon(p.icon),el('b'),el('span','sp')),big=act('',()=>this.zoom(key),'','放大視窗'),shut=act('',()=>this.close(key),'cl','收起視窗');big.append(icon('box2'));shut.append(icon('x'));if(p.extra)head.append(p.extra);head.append(big,shut);
  head.ondblclick=e=>{if(!(e.target as Element).closest('button'))this.zoom(key)};
  head.onpointerdown=e=>{if(e.button||(e.target as Element).closest('button'))return;this.press(key);if(this.seen.length>1)this.move(e,key,n)};
  n.addEventListener('pointerdown',()=>this.press(key),true);n.addEventListener('focusin',()=>this.press(key));n.append(head,p.root);this.frames.set(key,n);this.root.append(n);return n;
 }
 private zoom(key:string){if(CAP[this.layout]===1&&this.shown.length<2)return;this.now=key;this.whole=!this.whole;this.place();this.on.changed()}
 /** Pull a window by its title onto another one and the two change places. */
 private move(e:PointerEvent,key:string,f:HTMLElement){
  const x=e.clientX,y=e.clientY;let over='';
  drag(e,m=>{const dx=m.clientX-x,dy=m.clientY-y;if(!f.classList.contains('drag')&&Math.hypot(dx,dy)<6)return;f.classList.add('drag');f.style.translate=`${dx}px ${dy}px`;over='';for(const k of this.seen){const o=this.frames.get(k)!,r=o.getBoundingClientRect(),hit=k!==key&&m.clientX>r.left&&m.clientX<r.right&&m.clientY>r.top&&m.clientY<r.bottom;o.classList.toggle('drop',hit);if(hit)over=k}},
   ()=>{f.classList.remove('drag');f.style.translate='';for(const o of this.frames.values())o.classList.remove('drop');if(over){const a=this.shown.indexOf(key),b=this.shown.indexOf(over);[this.shown[a],this.shown[b]]=[this.shown[b]!,this.shown[a]!];this.place()}});
 }
 private mark(){for(const [k,f] of this.frames)f.classList.toggle('on',k===this.now)}
 place(){
  const list=this.seen,n=list.length,L=this.cap===1?'one':this.layout,{x,y,gx}=this.kept,pct=(v:number)=>(v*100).toFixed(3)+'%',box:[number,number,number,number][]=n<2||L==='one'?[[0,0,1,1]]:L==='cols'?[[0,0,x,1],[x,0,1-x,1]]:L==='rows'?[[0,0,1,y],[0,y,1,1-y]]:n===2?[[0,0,gx,1],[gx,0,1-gx,1]]:[[0,0,gx,y],[gx,0,1-gx,y],...(n===3?[[0,y,1,1-y]] as [number,number,number,number][]:[[0,y,gx,1-y],[gx,y,1-gx,1-y]] as [number,number,number,number][])];
  for(const [k,f] of this.frames)if(!list.includes(k)){f.remove();this.frames.delete(k)}
  list.forEach((k,i)=>{const p=this.on.pane(k);if(!p)return;const f=this.frame(k,p),[a,b,w,h]=box[i]!,title=p.title(),t=f.querySelector('header b')!;if(t.textContent!==title)t.textContent=title;f.setAttribute('aria-label',title);Object.assign(f.style,{left:pct(a),top:pct(b),width:pct(w),height:pct(h)});f.classList.toggle('solo',n<2);f.classList.toggle('whole',this.whole);p.fit()});
  const [sx,sy]=this.splits,vx=L==='grid'?gx:x;sx.hidden=n<2||L==='rows'||L==='one';sy.hidden=n<2||L==='cols'||L==='one'||L==='grid'&&n<3;sx.style.left=pct(vx);sx.style.height=L==='grid'&&n===3?pct(y):'100%';sy.style.top=pct(y);this.mark();
 }
}
