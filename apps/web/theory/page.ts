import {findPads,type PadsFound} from '../cal/pads';
import type {CalPage,Study} from '../cal/page';
import {runCalibration,type Job,type Outcome} from '../../../packages/calibration/workflow';
import {frequenciesOf} from '../../../packages/calibration/worked';
import {act,el,picture,refill} from '../dom';
import type {Group} from '../frame/ribbon';
import {closePopover,openPopover} from '../popover';
import {FIGURES,plane} from './figures';
import {chapterOf,CHAPTERS,GROUPS,literature} from './index';
import {PAPERS,type Paper,type PaperId} from './papers';
import {pieces,type Block,type Chapter,type ChapterId,type Piece,type Side} from './types';
import {adapterValues,comparisonValues,hertz,methodValues,partValues,steps,type Shown} from './values';
/** Formulas as the build has set them. */
declare global{interface Window{rfFormulas?:{readonly text:Readonly<Record<string,string>>;readonly display:Readonly<Record<string,string>>}}}
const formula=(tex:string,display=false)=>{const n=el('span',''),set=window.rfFormulas?.[display?'display':'text'][tex];/* From the build, and nothing else. */if(set)n.innerHTML=set;else n.textContent=tex;return n};
/** What the numbers of a chapter come from: the files, and why there are none. */
interface Found{/** Nothing at this frequency, but others can be tried. */readonly band?:readonly [number,number]|undefined;readonly study?:Study|undefined;readonly shown?:Shown|undefined;readonly why?:string;/** Still at work. */readonly wait?:boolean;/** Where to go for what is missing. */readonly go?:readonly [string,()=>void]|undefined}
/** The methods in full: what is solved, why it can be solved, every formula with its derivation and its source, and beside it
 * the numbers of the files in the project. */
export class TheoryPage{
 readonly root=el('section','b-page theory');private readonly toc=el('nav','');private readonly article=el('article','');
 private chapter:Chapter=CHAPTERS[0];private hz=1e9;private asides:{box:HTMLElement;list:readonly (Side|'files')[]}[]=[];private planes:HTMLElement[]=[];private turn=0;private drawn='';/** The side panels have said which frequency was measured. */private told=false;
 /** What takes longer is worked out once for the same files. */
 private readonly kept=new Map<string,Promise<unknown>>();
 constructor(private readonly cal:CalPage,private readonly toCal:(view:'setup'|'compare',family?:ChapterId)=>void,private readonly changed:()=>void){
  this.toc.setAttribute('aria-label','這一章的段落');this.root.setAttribute('aria-label','原理');this.root.tabIndex=-1;this.root.append(this.toc,this.article);this.root.addEventListener('scroll',()=>this.follow(),{passive:true});
 }
 get current(){return this.chapter.id}
 ribbon():Group[]{return GROUPS.map(g=>({name:g.name,tools:g.chapters.map(c=>({icon:c.icon,text:c.name,on:c===this.chapter,run:()=>this.open(c.id)}))}))}
 /** Without a chapter the page stays as it was left. */
 open(id?:ChapterId){if(id&&id!==this.chapter.id||!this.drawn){if(id)this.chapter=chapterOf(id);this.draw();this.root.scrollTop=0}else if(id)this.root.scrollTop=0;this.update();this.changed()}
 /** The files have changed: only the numbers are written anew, so that the text stays where it is. */
 update(){void this.fill()}
 // ---- text ----
 private cite(id:PaperId):HTMLElement{const n=this.chapter.papers.indexOf(id)+1,b=act(`[${n}]`,()=>{const at=this.article.querySelector<HTMLElement>(`[data-paper="${id}"]`);at?.scrollIntoView({block:'center'});at?.classList.remove('hot');void at?.offsetWidth;at?.classList.add('hot')},'cite',`文獻 ${n}：${PAPERS[id].title}`);return b}
 /** A mark never begins a line: it goes into the end of the formula, or stays with the link, before it. */
 private words(text:string|readonly Piece[]):(Node|string)[]{
  const out:(Node|string)[]=[],whole=(t:string)=>t.replace(/(\d) (?=Ω|%|[kMG]?Hz|[mnµ]m\b|fF|[pn]H|dB|ps\b)/g,'$1\u00a0');
  for(const q of typeof text==='string'?pieces(text):text){
   if('paper' in q&&out.at(-1) instanceof HTMLElement&&(out.at(-1) as HTMLElement).classList.contains('cite')){out.push(el('span','keep',out.pop()!,this.cite(q.paper)));continue}
   if(!('text' in q)){out.push('tex' in q?formula(q.tex):'strong' in q?el('b','',...this.words(q.strong)):'paper' in q?this.cite(q.paper):this.link(q.chapter));continue}
   const last=out.at(-1),mark=last instanceof HTMLElement?/^[，。：；、）？]+/.exec(q.text)?.[0]:undefined;if(!mark||!(last instanceof HTMLElement)){out.push(whole(q.text));continue}
   const end=last.querySelector('.katex-html>.base:last-child');if(end)end.append(el('span','mark',mark));else out[out.length-1]=el('span','keep',last,mark);out.push(whole(q.text.slice(mark.length)));
  }
  return out;
 }
 private link(id:ChapterId,text=chapterOf(id).name){return act(text,()=>this.open(id),'b-link b-accent')}
 private block(b:Block):HTMLElement{
  if('p' in b)return el('p','',...this.words(b.p));if('tex' in b)return el('div','eq',formula(b.tex,true),el('span','',`(${b.n})`));if('why' in b)return el('div','why',el('b','',b.why),...b.body.map(q=>this.block(q)));
  if('next' in b){const n=this.link(b.next,`接著看：${chapterOf(b.next).name}`);n.className='b-link next';return n}
  if('figure' in b){const n=el('div','fig');if(b.figure==='plane'){n.hidden=true;this.planes.push(n)}else picture(n,...FIGURES[b.figure]);return n}
  const cell=(tag:'th'|'td',t:string,scope?:'row'|'col')=>{const n=el(tag,'',...this.words(t));if(scope&&n instanceof HTMLTableCellElement)n.scope=scope;return n};
  const say=b.rows.some(r=>r.slice(1).some(t=>/[\u4e00-\u9fff]{3}/.test(t)));return el('div','tab',el('table',say?'say':'',el('thead','',el('tr','',...b.head.map(t=>cell('th',t,'col')))),el('tbody','',...b.rows.map((r,i)=>el('tr',b.sum&&i===b.rows.length-1?'sum':'',...r.map((t,k)=>cell(k?'td':'th',t,k?undefined:'row')))))),b.note?el('p','tnote',...this.words(b.note)):null);
 }
 private paper(q:Paper,n?:number,id?:string,chapters:readonly Chapter[]=[]):HTMLElement{
  const doi=q.doi?el('a','','doi:'+q.doi):null;if(doi){doi.href='https://doi.org/'+q.doi;doi.target='_blank';doi.rel='noopener noreferrer'}
  const item=el('li',n?'':'plain',n?el('b','',`[${n}]`):null,el('div','',q.who+'，',el('em','',q.title),`，${q.where}${doi?'　':''}`,doi,...(chapters.length?[el('div','used','用在　',...chapters.flatMap((c,i)=>[...(i?['、']:[]),this.link(c.id)]))]:[])));if(id)item.dataset.paper=id;return item;
 }
 private draw(){
  closePopover();const c=this.chapter;this.drawn=c.id;this.asides=[];this.planes=[];const parts:HTMLElement[]=[],names:string[]=[];
  const add=(title:string,main:HTMLElement[],step?:number,side:readonly (Side|'files')[]=[])=>{const aside=el('div','aside'),h=el('h2','',step?el('i','',String(step)):null,title);h.tabIndex=-1;names.push(title);this.asides.push({box:aside,list:side});parts.push(el('section','',el('div','main',h,...main),aside))};
  for(const s of c.sections)add(s.title,s.body.map(b=>this.block(b)),s.step,s.side);
  if(c.papers.length)add('文獻',[el('ul','papers',...c.papers.map((id,i)=>this.paper(PAPERS[id],i+1,id)))]);
  if(c.id==='papers')for(const g of literature())add(g.about,[el('ul','papers',...g.papers.map(q=>this.paper(q.paper,undefined,undefined,q.chapters)))]);
  refill(this.article,el('header','',el('h1','',c.name),el('p','lead',...this.words(c.lead))),...parts);
  refill(this.toc,el('ul','',...names.map((t,i)=>el('li','',act(t,()=>{const h=parts[i].querySelector('h2')!;this.root.scrollTop+=parts[i].getBoundingClientRect().top-this.root.getBoundingClientRect().top-24;h.focus({preventScroll:true});this.mark(i)},'b-link')))));this.mark(0);
 }
 private mark(now:number){this.toc.querySelectorAll('button').forEach((b,i)=>{if(i===now)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')})}
 /** The name of the part that is being read stands out on the left. */
 private follow(){const top=this.root.getBoundingClientRect().top,all=Array.from(this.article.querySelectorAll('section')),end=this.root.scrollTop+this.root.clientHeight>=this.root.scrollHeight-4&&this.root.scrollTop>0;let at=0;all.forEach((s,i)=>{if(s.getBoundingClientRect().top-top<this.root.clientHeight*.3)at=i});this.mark(end?all.length-1:at)}
 // ---- numbers ----
 private once<T>(key:string,work:()=>Promise<T>):Promise<T>{let old=this.kept.get(key) as Promise<T>|undefined;if(!old){if(this.kept.size>7)this.kept.delete(this.kept.keys().next().value!);old=work();this.kept.set(key,old);old.catch(()=>this.kept.delete(key))}return old}
 private async fill(){
  const turn=++this.turn,c=this.chapter,now=this.look(c.id);this.show(now instanceof Promise?{wait:true}:now);if(!(now instanceof Promise))return;
  let found:Found;try{found=await now}catch(e){found={why:(e as Error).message}}if(turn===this.turn)this.show(found);
 }
 private look(id:ChapterId):Found|Promise<Found>{
  const cal=this.cal,setup=(family?:ChapterId):readonly [string,()=>void]=>['到「校正」放檔案',()=>this.toCal('setup',family)];
  if(id==='papers')return {};
  if(id==='adapter'){const q=cal.analyzer;if(!q)return {why:'匯入網路分析儀存的 .csa 檔，這裡就會有數字。',go:['到「校正」放檔案',()=>this.toCal('setup')]};return {study:{name:'',files:[['校正檔',q.name]]},shown:adapterValues(q.check.state,q,this.hz)}}
  if(id==='compare'){const q=cal.judgement,study=cal.study('mtrl'),lines=study.files.filter(([k])=>k==='傳輸線');if(!q)return {study:{...study,files:lines},why:'比較過之後，這裡會有每個方法的數字。',go:['到「校正」比較',()=>this.toCal('compare')]};return {study:{...study,files:lines},shown:comparisonValues(q.list,q.data,q.top)}}
  if(id==='part'||id==='pads'){
   const study=cal.current(),{job}=study;if(!job||job.method==='sol')return {study,why:job?'要有二埠的待測件才看得出來。':this.lack(study),go:setup()};
   return this.device(job,study.outcome).then(async outcome=>{let pads:PadsFound|undefined;if(id==='pads'){const work=cal.padWork({outcome,job});pads=await this.once('pads '+sign(work),()=>findPads(work))}return {study,shown:partValues(outcome,this.hz,pads)}});
  }
  const study=id==='model'?cal.current():id==='deembed'?this.fixtures():cal.study(id);if(!study.job)return {study,why:this.lack(study),go:setup(id==='model'?undefined:id)};
  try{return {study,shown:methodValues(id,study.job,this.hz)}}catch(e){return this.fails(id,study,e)}
 }
 /** One frequency that cannot be solved is no reason to hide the others: the closest one that can be is offered. */
 private fails(id:ChapterId,study:Study,e:unknown):Found{
  const t=(e as Error).message,job=study.job!;if(/[\u4e00-\u9fff]/.test(t))return {study,why:t};const hz=frequenciesOf(job),band=[hz[0],hz[hz.length-1]] as const;
  const near=steps(band).sort((a,b)=>Math.abs(Math.log(a/this.hz))-Math.abs(Math.log(b/this.hz))).find(f=>{try{return methodValues(id,job,f)}catch{return false}});
  return {study,band,why:near?'這個頻率解不出來。':'這些檔案每個頻率都解不出來。'+('lines' in job?'先檢查每條線的長度，直通的長度也要填。':''),go:near?[`換成 ${hertz(near)}`,()=>{this.hz=near;this.update()}]:['到「校正」檢查',()=>this.toCal('setup',id)]};
 }
 private lack(s:Study){return s.files.length?s.why+'，放進來就會有這裡的數字。':'匯入量測檔之後，這裡會出現你自己檔案的數字。'}
 /** Two files of fixtures, or one thru board: whichever is there. */
 private fixtures():Study{const own=this.cal.study('deembed');if(own.job)return own;const both=[false,true].map(split=>this.cal.study('deembed',split));return both.find(s=>s.job)??own}
 private device(job:Job,done?:Outcome):Promise<Outcome>{return done?Promise.resolve(done):this.once('device '+sign(job),()=>runCalibration(job,()=>new Promise<void>(r=>setTimeout(r))))}
 private show(q:Found){
  const {study,shown}=q;let said=false,count=0;this.told=false;
  for(const {box,list} of this.asides){
   const out:HTMLElement[]=[],first=!said;
   for(const s of list){
    if(s==='files'){if(study?.files.length)out.push(el('div','side',el('b','',shown||!q.why?'用到的檔案':'已經有的檔案'),el('dl','',...study.files.flatMap(([k,v])=>[el('dt','',k),el('dd','',v)]))));continue}
    if(s.plain){out.push(this.side(s,s.rows,undefined,0));continue}
    if(!shown)continue;const text:Readonly<Record<string,string|undefined>>={...shown.text,by:study?.name},rows=s.rows.flatMap(([label,key]):(readonly [string,string])[]=>{const t=text[key];return label===''?[...shown.rows[key]??[]]:t===undefined?[]:[[label,t]]});if(rows.some(r=>r[1]!==text.by))out.push(this.side(s,rows,shown,++count));
   }
   if(first&&this.chapter.id!=='papers'&&(q.why||q.wait)){said=true;out.push(el('p','lack',...(q.band?[this.at(q.band,0),'　']:[]),q.wait?'計算中…':q.why!,...(q.go?[el('br'),act(q.go[0],q.go[1],'b-link b-accent')]:[])))}
   refill(box,...out);
  }
  for(const n of this.planes){const d=shown?.plane;n.hidden=!d;if(d)picture(n,plane(d),'讀值和算出來的理想短路、理想開路在平面上的位置')}
 }
 private side(s:Side,rows:readonly (readonly [string,string])[],shown:Shown|undefined,n:number):HTMLElement{
  const head=el('b',''),[before,after]=s.title.split('@');head.append(...this.words(before));if(after!==undefined)head.append(shown?.band?this.at(shown.band,n):hertz(this.hz),...this.words(after));
  const far=!this.told&&after!==undefined&&shown?.hz!==undefined&&Math.abs(shown.hz/this.hz-1)>5e-4?`最近的量測點是 ${hertz(shown.hz)}。`:'',foot=far+(s.foot??'');if(far)this.told=true;
  return el('div','side',head,el('dl','',...rows.flatMap(([k,v])=>[el('dt','',...this.words(k)),el('dd','',...(s.plain?this.words(v):[v]))])),foot?el('small','',...this.words(foot)):null);
 }
 /** One frequency for the whole page; every title that names it can change it. */
 private at(band:readonly [number,number],n:number):HTMLElement{
  const list=steps(band),b=act(hertz(this.hz),()=>{
   const box=el('div','b-picker at-list');box.setAttribute('role','listbox');box.setAttribute('aria-label','頻率');
   for(const f of list){const o=act(hertz(f),()=>{closePopover(true);this.hz=f;this.update()},'b-pick'+(f===this.hz?' on':''));o.setAttribute('role','option');o.setAttribute('aria-selected',String(f===this.hz));box.append(o)}
   openPopover(b,box,'.b-pick',()=>box.querySelector<HTMLElement>('.on')??box.querySelector('button'));
  },'at','頻率 '+hertz(this.hz)+'，點一下可以換');b.dataset.place='theory-hz-'+n;b.setAttribute('aria-haspopup','listbox');b.setAttribute('aria-expanded','false');return b;
 }
}
/** Files stand for their numbers, so that the same work is known again. */
const sign=(q:unknown)=>JSON.stringify(q,(k,v:unknown)=>k==='network'?(v as {sourceId:string}).sourceId:k==='outcome'?(v as Outcome).rows.length+' '+((v as Outcome).rows[0]?JSON.stringify((v as Outcome).rows[0]):''):v);
