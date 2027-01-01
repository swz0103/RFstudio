import {act,choice,el} from '../dom';
import {colorField} from '../colors';
import {icon} from './icons';
import {openContextMenu,type MenuItem} from '../menu';
/** One button of the ribbon. `off` says why it cannot be used now; pressing it then shows that reason. */
export interface Tool{readonly icon:string;readonly text:string;run(from:HTMLElement):void;readonly on?:boolean|undefined;readonly off?:string|false|undefined;readonly main?:boolean;/** Used less often: stands in two rows, with its words beside the picture. */readonly small?:boolean;/** Hardly ever used: always stands behind 「更多」. */readonly rare?:boolean;/** The way to many settings: stays in the row when others have to go. */readonly keep?:boolean;/** Keys, shown when the pointer rests on it. */readonly key?:string}
/** Small fields that stand in two rows. */
export type Field=
 |{readonly kind:'pick';readonly label:string;readonly options:readonly (readonly [string,string])[];readonly value:string;run(v:string):void;readonly wide?:number;readonly off?:string|false|undefined}
 |{readonly kind:'number';readonly label:string;readonly value:string;run(v:string):void;readonly off?:string|false|undefined}
 |{readonly kind:'color';readonly label:string;readonly icon:string;readonly value:string;run(v:string):void;readonly off?:string|false|undefined}
 |{readonly kind:'flag';readonly label:string;readonly face:string;readonly on?:boolean|undefined;run(from:HTMLElement):void;readonly off?:string|false|undefined};
export interface Group{readonly name:string;readonly tools?:readonly Tool[];/** Two rows of small fields. */readonly rows?:readonly [readonly Field[],readonly Field[]];/** Many tools: narrower buttons. */readonly many?:boolean;/** These fields are also in a panel, which this opens. They give way first when the row is full. */readonly panel?:Omit<Tool,'small'|'rare'|'main'>}
const sign=(g:readonly Group[])=>JSON.stringify(g);
/** Rows of tools above the page. A page says what it offers; the row is only built again when that differs. */
export class Ribbon{
 readonly root=el('div','w-rib');private groups:readonly Group[]=[];private signature='';private readonly bubble=el('div','w-note');private timer=0;
 private buttons:{b:HTMLElement;i:number;j:number}[]=[];private boxes:HTMLElement[]=[];private readonly rest=act('',()=>this.others(),'','更多功能');
 constructor(){this.rest.append(icon('rest'),el('span','','更多'));this.rest.title='更多功能';this.rest.setAttribute('aria-haspopup','menu');new ResizeObserver(()=>this.fit()).observe(this.root);this.root.setAttribute('role','toolbar');this.root.setAttribute('aria-label','工具列');this.bubble.setAttribute('role','status');document.body.append(this.bubble)}
 render(groups:readonly Group[]){
  const now=sign(groups);this.groups=groups;if(now===this.signature)return;const focus=document.activeElement instanceof HTMLElement&&this.root.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null,left=this.root.scrollLeft;
  this.signature=now;this.buttons=[];this.boxes=groups.map((g,i)=>this.group(g,i));this.root.replaceChildren(...this.boxes);this.fit();this.root.scrollLeft=left;if(focus)this.root.querySelector<HTMLElement>(`[aria-label="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
 }
 /** What has no room stands behind 「更多」 with its full name, instead of being cut off at the edge. The last group,
  * with the main button, always stays. On a phone the row is pushed sideways with the finger. */
 private fit(){
  const root=this.root,end=this.groups.at(-1)?.tools?.some(t=>t.main)?this.groups.length-1:this.groups.length,show=(n:HTMLElement,on:boolean)=>{n.style.display=on?'':'none'},full=()=>root.scrollWidth>root.clientWidth,of=(q:{i:number;j:number})=>this.groups[q.i]!.tools![q.j]!;
  // A column of small tools goes with its last one, and a group with its last tool.
  const tidy=()=>{for(const g of this.boxes)for(const n of [...Array.from(g.querySelectorAll<HTMLElement>('.w-small')),g])show(n,!!n.querySelector('.w-mini')||Array.from(n.querySelectorAll('button')).some(b=>b.style.display!=='none'&&(n!==g||(b.parentElement as HTMLElement).style.display!=='none')))};
  this.rest.remove();root.querySelector('.w-rest')?.remove();for(const g of this.boxes)show(g,true);for(const q of this.buttons)show(q.b,!of(q).rare);tidy();
  const more=()=>{if(!this.rest.isConnected)root.insertBefore(el('div','w-g w-rest',this.rest),this.boxes[end]??null)};if(this.buttons.some(q=>of(q).rare))more();
  if(innerWidth<=900||!root.clientWidth||!full())return;
  more();for(const [i,g] of this.groups.entries())if(g.panel)show(this.boxes[i]!,false);if(!full())return;
  const give=this.buttons.filter(q=>q.i<end&&!of(q).rare).reverse();for(const q of [...give.filter(q=>!of(q).keep),...give.filter(q=>of(q).keep)]){show(q.b,false);tidy();for(const [i,g] of this.groups.entries())if(g.panel)show(this.boxes[i]!,false);if(!full())break}
 }
 private others(){
  const list:MenuItem[]=[],item=(t:Omit<Tool,'small'|'rare'|'main'>,now:()=>Omit<Tool,'small'|'rare'|'main'>|undefined):MenuItem=>({label:t.text,icon:icon(t.icon),...(t.key?{shortcut:t.key}:{}),...(t.on?{checked:true}:{}),run:()=>{const n=now();if(!n)return;if(n.off)this.tell(this.rest,n.off);else n.run(this.rest)}});
  for(const [i,g] of this.groups.entries()){
   const own=this.buttons.filter(q=>q.i===i&&q.b.style.display==='none').map(q=>item(g.tools![q.j]!,()=>this.groups[i]?.tools?.[q.j]));if(g.panel&&this.boxes[i]!.style.display==='none')own.push(item(g.panel,()=>this.groups[i]?.panel));
   if(own.length)list.push(...(list.length?['-' as const]:[]),...own)}
  const r=this.rest.getBoundingClientRect();openContextMenu(list,r.left,r.bottom+4,'更多功能');
 }
 private group(g:Group,i:number):HTMLElement{
  const box=el('div','w-g'+(g.many?' many':''));let pair:HTMLElement|undefined;box.setAttribute('role','group');box.setAttribute('aria-label',g.name);
  g.tools?.forEach((t,j)=>{
   const b=act('',()=>{const q=this.groups[i]!.tools![j]!;if(q.off){this.tell(b,q.off);return}b.classList.remove('hot');void b.offsetWidth;b.classList.add('hot');q.run(b)},[t.on?'on':'',t.off?'off':'',t.main?'pri':''].filter(Boolean).join(' '));
   this.buttons.push({b,i,j});b.append(icon(t.icon),el('span','',t.text));b.setAttribute('aria-label',t.text);b.title=t.text+(t.key?`  (${t.key})`:'');if(t.on!==undefined)b.setAttribute('aria-pressed',String(t.on));if(t.off)b.setAttribute('aria-disabled','true');b.addEventListener('animationend',()=>b.classList.remove('hot'));if(!t.small){pair=undefined;box.append(b);return}if(!pair)box.append(pair=el('div','w-small'));pair.append(b)});
  if(g.rows){const mini=el('div','w-mini',...g.rows.map((r,k)=>el('div','w-row',...r.map((f,j)=>this.field(f,()=>this.groups[i]!.rows![k as 0|1]![j]!)))));box.append(mini)}
  const name=el('i','w-cap',g.name);name.setAttribute('aria-hidden','true');box.append(name);return box;
 }
 private field(f:Field,now:()=>Field):HTMLElement{
  let n:HTMLElement;
  if(f.kind==='pick'){const s=choice(f.label,f.options,f.value,v=>{const q=now();if(q.kind==='pick')q.run(v)});s.classList.add('w-sel');s.style.width=(f.wide??86)+'px';if(f.off)s.disabled=true;n=s}
  else if(f.kind==='number'){const i=el('input','b-input w-num');i.value=f.value;i.defaultValue=f.value;i.inputMode='decimal';i.setAttribute('aria-label',f.label);if(f.off)i.disabled=true;
   const send=()=>{if(i.value===i.defaultValue)return;i.defaultValue=i.value;const q=now();if(q.kind==='number')q.run(i.value)};i.onblur=send;i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();send();i.select()}else if(e.key==='Escape'){i.value=i.defaultValue;i.blur()}};n=i}
  else if(f.kind==='color'){const c=colorField(f.label,f.value,v=>{const q=now();if(q.kind==='color')q.run(v)},'');c.disabled=!!f.off;const bar=el('i');bar.style.background=f.value;n=el('label','w-col'+(f.off?' off':''),icon(f.icon),bar,c)}
  else{const b=act('',()=>{const q=now();if(q.off)this.tell(b,q.off);else if(q.kind==='flag')q.run(b)},'w-flag'+(f.on?' on':'')+(f.off?' off':''));if(f.face.length>2&&!/[\u4e00-\u9fff]/.test(f.face))b.append(icon(f.face));else{const t=el('span','',f.face);t.setAttribute('aria-hidden','true');b.append(t)}if(f.on!==undefined)b.setAttribute('aria-pressed',String(f.on));/* A text being written keeps the caret. */b.onpointerdown=e=>e.preventDefault();if(f.off)b.setAttribute('aria-disabled','true');b.setAttribute('aria-label',f.label);n=b}
  n.title=f.off?f.off:f.kind==='pick'?`${f.label}：${f.options.find(([k])=>k===f.value)?.[1]??''}`:f.label;return n;
 }
 /** Says beside a button why it does nothing now. */
 tell(at:HTMLElement,text:string){const r=at.getBoundingClientRect(),b=this.bubble;b.textContent=text;b.classList.add('on');b.style.left=Math.max(8,Math.min(innerWidth-b.offsetWidth-8,r.left+r.width/2-b.offsetWidth/2))+'px';b.style.top=r.bottom+8+'px';clearTimeout(this.timer);this.timer=window.setTimeout(()=>b.classList.remove('on'),2200)}
}
