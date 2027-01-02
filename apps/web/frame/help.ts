import {act,byId,el,refill} from '../dom';
import {HELP,type HelpGroup,type Topic} from './help-text';
import {icon} from './icons';
import {KEYS,shortcutTables} from './shortcuts';
const part=(name:string,list:readonly string[]|undefined,kind:'ol'|'ul'='ul')=>list?.length?[el('h4','',name),el(kind,'',...list.map(t=>el('li','',t)))]:[];
const page=(t:Topic)=>el('article','',el('h3','',t.name),el('p','',t.what),...(t.needs?[el('h4','','需要'),el('p','',t.needs)]:[]),...part('怎麼做',t.steps,'ol'),...part('怎麼算出來的',t.how,'ol'),...part('要知道的',t.notes),...part('文獻',t.papers));
const text=(t:Topic)=>[t.name,t.what,t.needs??'',...t.steps,...(t.how??[]),...(t.notes??[]),...(t.papers??[])].join(' ').toLowerCase();
/** The help, at the part the person is working on. `where` is the page in use, whose keys come first; `more` a group that
 * is only there when the program has that page. */
export function openHelp(first:string,where:string,more?:HelpGroup){
 if(document.querySelector('dialog[open]'))return;const all=more?[...HELP,more]:HELP,topicOf=(name:string)=>all.flatMap(([,l])=>l).find(t=>t.name===name);let now=first===KEYS||topicOf(first)?first:HELP[0][1][0].name;
 const d=el('dialog','w-keys w-help'),shut=act('',()=>d.close(),'b-icon','關閉說明'),nav=el('nav',''),body=el('div','w-help-body'),find=el('input','b-input');shut.append(icon('x'));d.setAttribute('aria-label','使用說明');nav.setAttribute('aria-label','說明的主題');
 find.type='search';find.placeholder='找說明';find.setAttribute('aria-label','找說明');find.spellcheck=false;body.tabIndex=0;body.setAttribute('role','region');body.setAttribute('aria-label','說明的內容');
 const show=(name:string)=>{now=name;refill(body,name===KEYS?el('article','',el('h3','',KEYS),el('div','w-keys-body',...shortcutTables(where))):page(topicOf(name)!));body.scrollTop=0;for(const b of Array.from(nav.querySelectorAll('button')))b.setAttribute('aria-current',String(b.textContent===name))};
 const list=()=>{
  const words=find.value.trim().toLowerCase().split(/\s+/).filter(Boolean),fits=(t:string)=>words.every(w=>t.includes(w)),groups=[...all.map(([g,l])=>[g,l.filter(t=>fits(text(t))).map(t=>t.name)] as const),['按鍵',!words.length||fits(KEYS)?[KEYS]:[]] as const].filter(([,l])=>l.length);
  refill(nav,...groups.flatMap(([g,l])=>[el('h4','',g),...l.map(n=>act(n,()=>show(n),'b-link'))]),groups.length?'':el('p','b-note','沒有找到'));const names=groups.flatMap(([,l])=>l);if(names.length)show(names.includes(now)?now:names[0]);
 };
 find.oninput=list;d.append(el('header','',el('h2','','使用說明'),shut),el('div','w-help-main',el('div','w-help-side',find,nav),body));list();
 d.onclick=e=>{if(e.target===d)d.close()};d.onclose=()=>d.remove();byId('bench').append(d);d.showModal();nav.querySelector<HTMLElement>('[aria-current=true]')?.scrollIntoView({block:'nearest'});body.focus();
}
