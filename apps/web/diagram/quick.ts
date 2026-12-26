import {act,el} from '../dom';
import {icon} from '../frame/icons';
import {drag,keep,recall} from '../frame/panes';
const KEY='rf-quick',EDGE=70;
interface Kept{/** Nothing chosen yet: it stands in for the parts pane while that is folded. */on:boolean|null;x:number|null;y:number|null;upright:boolean}
const known=(v:unknown):v is Kept=>{const q=v as Partial<Kept>|null,n=(k:unknown)=>k===null||typeof k==='number'&&Number.isFinite(k);return !!q&&(q.on===null||typeof q.on==='boolean')&&n(q.x)&&n(q.y)&&typeof q.upright==='boolean'};
/** The parts used most, in a strip that lies wherever it is wanted: along the bottom, or upright near a side. */
export class QuickStrip{
 readonly root=el('div','bd-palette');private kept:Kept=recall<Kept>(KEY,known,{on:null,x:null,y:null,upright:false});
 constructor(parts:readonly HTMLElement[],private readonly folded:()=>boolean,changed:()=>void){
  const grab=el('span','w-qh',...Array.from({length:6},()=>el('i'))),off=act('',()=>{this.on=false;changed()},'w-qx','關掉快速區');off.append(icon('x'));grab.title='拖曳移動，靠近左右兩邊會變直排；連按兩下回到原位';
  grab.onpointerdown=e=>{if(e.button)return;e.stopPropagation();const r=this.root.getBoundingClientRect(),dx=Math.min(24,e.clientX-r.left),dy=Math.min(24,e.clientY-r.top);
   drag(e,m=>{const p=(this.root.offsetParent as HTMLElement).getBoundingClientRect();this.kept={...this.kept,upright:m.clientX-p.left<EDGE||p.right-m.clientX<EDGE,x:(m.clientX-dx-p.left)/p.width,y:(m.clientY-dy-p.top)/p.height};this.place()},()=>keep(KEY,this.kept))};
  grab.ondblclick=()=>{this.kept={...this.kept,x:null,y:null,upright:false};keep(KEY,this.kept);this.place()};
  this.root.setAttribute('role','toolbar');this.root.setAttribute('aria-label','快速區');this.root.append(grab,...parts,off);
 }
 get on(){return this.kept.on??this.folded()}
 set on(v:boolean){this.kept={...this.kept,on:v};keep(KEY,this.kept);this.place()}
 place(){
  const b=this.root,{x,y,upright}=this.kept;b.hidden=!this.on;b.classList.toggle('vert',upright);b.classList.toggle('moved',x!==null);const p=b.offsetParent;if(b.hidden||!p)return;
  if(x===null||y===null){b.style.left=b.style.top='';return}
  b.style.left=Math.max(6,Math.min(p.clientWidth-b.offsetWidth-6,x*p.clientWidth))+'px';b.style.top=Math.max(6,Math.min(p.clientHeight-b.offsetHeight-6,y*p.clientHeight))+'px';
 }
}
