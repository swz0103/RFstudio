import {sourceLabel} from '../../../packages/model/source';
import {el} from './dom';
import type {BenchHost} from './host';
export interface Command {name:string;where:string;words?:string;run:()=>void}
/** Best first: whole word at the start, then anywhere in the name, then in the extra words. */
export function rank(commands:readonly Command[],query:string,limit=8):Command[]{
 const q=query.trim().toLowerCase().split(/\s+/).filter(Boolean);if(!q.length)return commands.slice(0,limit);
 return commands.map((c,i)=>{const n=c.name.toLowerCase(),w=(c.words??'').toLowerCase()+' '+c.where.toLowerCase();let s=0;for(const t of q){if(n===t)s+=8;else if(n.startsWith(t))s+=5;else if(n.includes(t))s+=3;else if(w.includes(t))s+=1;else return {c,s:-1,i}}return {c,s,i}})
  .filter(v=>v.s>0).sort((a,b)=>b.s-a.s||a.i-b.i).slice(0,limit).map(v=>v.c);
}
/** Buttons of an existing panel become searchable, so no function is hidden by the simpler screen. */
export function panelCommands(root:ParentNode,where:string,before:()=>void):Command[]{
 const seen=new Set<string>(),out:Command[]=[];
 for(const b of Array.from(root.querySelectorAll<HTMLButtonElement>('button'))){const name=(b.textContent??'').trim();if(name.length<2||name.length>18||seen.has(name))continue;seen.add(name);out.push({name,where,run:()=>{before();if(!b.disabled)b.click()}})}
 return out;
}
export function openSearch(host:BenchHost,commands:readonly Command[],openFile:(id:string)=>void){
 const all=[...commands,...host.plots().map(p=>({name:p.title||'未命名圖表',where:'圖表',run:()=>host.openPlot(p.id)})),...host.sources().map(s=>({name:sourceLabel(s),where:'資料',run:()=>openFile(s.id)}))];
 const d=el('dialog','b-search'),input=el('input'),list=el('div','b-search-list');input.type='search';input.placeholder='找功能、檔案或圖表';input.setAttribute('aria-label','搜尋');d.setAttribute('aria-label','搜尋');
 let hits:Command[]=[],at=0;
 const choose=(c:Command|undefined)=>{if(!c)return;d.close();c.run()};
 const mark=()=>Array.from(list.children).forEach((n,i)=>n.setAttribute('aria-selected',String(i===at)));
 const draw=()=>{hits=rank(all,input.value);at=0;list.replaceChildren(...hits.map((c,i)=>{const b=el('button','',el('span','',c.name),el('span','',c.where));b.type='button';b.tabIndex=-1;b.onclick=()=>choose(c);b.onpointermove=()=>{if(at!==i){at=i;mark()}};return b}));if(!hits.length)list.append(el('p','','找不到「'+input.value+'」'));else mark()};
 input.oninput=draw;
 d.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();at=(at+(e.key==='ArrowDown'?1:-1)+hits.length)%Math.max(1,hits.length);mark()}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();d.close()}else if(e.key==='Enter'){e.preventDefault();choose(hits[at])}};
 d.onclick=e=>{if(e.target===d)d.close()};d.onclose=()=>d.remove();
 d.append(input,list);document.getElementById('bench')!.append(d);draw();d.showModal();input.focus();
}
