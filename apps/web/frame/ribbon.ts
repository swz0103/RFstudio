import {act,choice,el} from '../dom';
import {icon} from './icons';
/** One button of the ribbon. `off` says why it cannot be used now; pressing it then shows that reason. */
export interface Tool{readonly icon:string;readonly text:string;run(from:HTMLElement):void;readonly on?:boolean|undefined;readonly off?:string|false|undefined;readonly main?:boolean;/** Keys, shown when the pointer rests on it. */readonly key?:string}
/** Small fields that stand in two rows. */
export type Field=
 |{readonly kind:'pick';readonly label:string;readonly options:readonly (readonly [string,string])[];readonly value:string;run(v:string):void;readonly wide?:number;readonly off?:string|false|undefined}
 |{readonly kind:'number';readonly label:string;readonly value:string;run(v:string):void;readonly off?:string|false|undefined}
 |{readonly kind:'color';readonly label:string;readonly icon:string;readonly value:string;run(v:string):void;readonly off?:string|false|undefined}
 |{readonly kind:'flag';readonly label:string;readonly face:string;readonly on?:boolean|undefined;run(from:HTMLElement):void;readonly off?:string|false|undefined};
export interface Group{readonly name:string;readonly tools?:readonly Tool[];/** Two rows of small fields. */readonly rows?:readonly [readonly Field[],readonly Field[]];/** Many tools: narrower buttons. */readonly many?:boolean}
const sign=(g:readonly Group[])=>JSON.stringify(g);
/** Rows of tools above the page. A page says what it offers; the row is only built again when that differs. */
export class Ribbon{
 readonly root=el('div','w-rib');private groups:readonly Group[]=[];private signature='';private readonly bubble=el('div','w-note');private timer=0;
 constructor(){this.root.setAttribute('role','toolbar');this.root.setAttribute('aria-label','工具列');this.bubble.setAttribute('role','status');document.body.append(this.bubble)}
 render(groups:readonly Group[]){
  const now=sign(groups);this.groups=groups;if(now===this.signature)return;const focus=document.activeElement instanceof HTMLElement&&this.root.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null,left=this.root.scrollLeft;
  this.signature=now;this.root.replaceChildren(...groups.map((g,i)=>this.group(g,i)));this.root.scrollLeft=left;if(focus)this.root.querySelector<HTMLElement>(`[aria-label="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
 }
 private group(g:Group,i:number):HTMLElement{
  const box=el('div','w-g'+(g.many?' many':''));box.setAttribute('role','group');box.setAttribute('aria-label',g.name);
  g.tools?.forEach((t,j)=>{
   const b=act('',()=>{const q=this.groups[i]!.tools![j]!;if(q.off){this.tell(b,q.off);return}b.classList.remove('hot');void b.offsetWidth;b.classList.add('hot');q.run(b)},[t.on?'on':'',t.off?'off':'',t.main?'pri':''].filter(Boolean).join(' '));
   b.append(icon(t.icon),el('span','',t.text));b.setAttribute('aria-label',t.text);b.title=t.text+(t.key?`  (${t.key})`:'');if(t.on!==undefined)b.setAttribute('aria-pressed',String(t.on));if(t.off)b.setAttribute('aria-disabled','true');b.addEventListener('animationend',()=>b.classList.remove('hot'));box.append(b)});
  if(g.rows){const mini=el('div','w-mini',...g.rows.map((r,k)=>el('div','w-row',...r.map((f,j)=>this.field(f,()=>this.groups[i]!.rows![k as 0|1]![j]!)))));box.append(mini)}
  return box;
 }
 private field(f:Field,now:()=>Field):HTMLElement{
  let n:HTMLElement;
  if(f.kind==='pick'){const s=choice(f.label,f.options,f.value,v=>{const q=now();if(q.kind==='pick')q.run(v)});s.classList.add('w-sel');s.style.width=(f.wide??86)+'px';if(f.off)s.disabled=true;n=s}
  else if(f.kind==='number'){const i=el('input','b-input w-num');i.value=f.value;i.defaultValue=f.value;i.inputMode='decimal';i.setAttribute('aria-label',f.label);if(f.off)i.disabled=true;
   const send=()=>{if(i.value===i.defaultValue)return;i.defaultValue=i.value;const q=now();if(q.kind==='number')q.run(i.value)};i.onblur=send;i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();send();i.select()}else if(e.key==='Escape'){i.value=i.defaultValue;i.blur()}};n=i}
  else if(f.kind==='color'){const c=el('input');c.type='color';c.value=/^#[0-9a-f]{6}$/i.test(f.value)?f.value:'#ffffff';c.setAttribute('aria-label',f.label);c.disabled=!!f.off;c.onchange=()=>{const q=now();if(q.kind==='color')q.run(c.value)};const bar=el('i');bar.style.background=f.value;n=el('label','w-col'+(f.off?' off':''),icon(f.icon),bar,c)}
  else{const b=act('',()=>{const q=now();if(q.off)this.tell(b,q.off);else if(q.kind==='flag')q.run(b)},'w-flag'+(f.on?' on':'')+(f.off?' off':''));if(f.face.length>2)b.append(icon(f.face));else b.append(el('span','',f.face));if(f.on!==undefined)b.setAttribute('aria-pressed',String(f.on));/* A text being written keeps the caret. */b.onpointerdown=e=>e.preventDefault();if(f.off)b.setAttribute('aria-disabled','true');b.setAttribute('aria-label',f.label);n=b}
  n.title=f.off?f.off:f.label;return n;
 }
 /** Says beside a button why it does nothing now. */
 tell(at:HTMLElement,text:string){const r=at.getBoundingClientRect(),b=this.bubble;b.textContent=text;b.classList.add('on');b.style.left=Math.max(8,Math.min(innerWidth-b.offsetWidth-8,r.left+r.width/2-b.offsetWidth/2))+'px';b.style.top=r.bottom+8+'px';clearTimeout(this.timer);this.timer=window.setTimeout(()=>b.classList.remove('on'),2200)}
}
