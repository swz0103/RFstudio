import {act,byId,el,press,refill} from './dom';
import {sayNear} from './near';
import {CalPage} from './cal/page';
import {ChartPage} from './chart-page';
import type {BenchHost,SaveKind} from './host';
import {DiagramPage} from './diagram/page';
import {HomePage,type Start} from './frame/home';
import {icon} from './frame/icons';
import {keep,recall} from './frame/panes';
import {Ribbon} from './frame/ribbon';
import {openAbout} from './frame/about';
import {openHelp} from './frame/help';
import {KEYS} from './frame/shortcuts';
import {FigureOutput} from './output';
import type {CurveOp} from '../../packages/app/curve-tool';
import type {AnalysisPart} from './analysis';
import type {ChainResult} from './diagram/chain';
import {openSearch,type Command} from './search';
import type {Tab} from './props';
import {CHAPTERS} from './theory/index';
import {TheoryPage} from './theory/page';
import {plotFile,plotTogether} from './files';
import {LastPage} from './landing';

export type Page='desk'|'cal'|'chart'|'analysis'|'diagram'|'theory';
const ALL:readonly (readonly [Page,string])[]=[['desk','首頁'],['diagram','方塊圖'],['chart','曲線圖'],['analysis','計算'],['cal','校正'],['theory','原理']];
const SAVED:Record<SaveKind,string>={empty:'',dirty:'未存檔',saved:'已存檔',local:'已存在這台電腦的瀏覽器',failed:'存檔失敗'};
export interface Bench {
 /** The application changed: sources, charts, history or saved state. */
 changed(own?:boolean):void;remembered():void;
 /** Another project was opened: show it where it was left. */
 opened():void;
 /** Called after new files were accepted. */
 imported(ids:readonly string[]):void;
 /** Drawings, such as Visio files, go to the diagram page. */
 drawings(files:readonly File[]):Promise<void>;
 /** Draw the charts again. */
 draw():void;go(page:Page):void;
}
const FOLD='rf-ribbon-folded';
/** Workbench shell: names of the pages on top, what the page offers below them, the page, and one line that says what goes on.
 * It owns no engineering state. */
export function initBench(host:BenchHost,analysis?:AnalysisPart):Bench{
 const PAGES=ALL.filter(([p])=>p!=='analysis'||analysis),root=el('div','bench');root.id='bench';
 let page:Page='desk',queued=false,only=false,due=false;
 const log:{depth:number;text:string;at:string}[]=[],ribbon=new Ribbon();
 const chart:ChartPage=new ChartPage(host,new FigureOutput(host),{changed:()=>refresh(),...(analysis?{curve:(id:string)=>curve(undefined,id)}:{})}),tools=analysis?.page(host,()=>go('chart'),()=>refresh()),cal=new CalPage(host,()=>go('chart'),tools&&((tool,ids)=>{go('analysis');tools.take(tool,ids)}),()=>refresh(),chapter=>{go('theory');theory.open(chapter)}),last=new LastPage(host);
 const theory:TheoryPage=new TheoryPage(cal,(view,family)=>{go('cal');if(view==='compare')cal.weigh();else cal.open('setup',family)},()=>refresh());
 const desk=new HomePage(host,()=>go(last.page),start,()=>about(),tools&&{groups:analysis!.groups,open:name=>{go('analysis');tools.open(name)}});
 const diagram=new DiagramPage(host,{chart(id){host.openPlot(id);go('chart')},...(tools?{budget(r:ChainResult){go('analysis');analysis!.budget(tools,r)}}:{}),changed:()=>refresh()});
 const sheet=el('main','b-sheet',chart.root,cal.root,...(tools?[tools.root]:[]),diagram.root,theory.root);
 const logo=el('img','b-logo');logo.alt='RF Studio';logo.src=byId<HTMLImageElement>('logo').src;
 const pic=(name:string,label:string,run:()=>void,cls='w-qb')=>{const b=act('',run,cls,label);b.append(icon(name));return b};
 const undo=pic('undo','復原',()=>{if(page==='diagram')diagram.undo();else host.undo()}),redo=pic('redo','重做',()=>{if(page==='diagram')diagram.redo();else host.redo()});undo.title='復原 (Ctrl+Z)';redo.title='重做 (Ctrl+Y)';
 const name=act('',()=>fileMenu(name.getAttribute('aria-expanded')!=='true'),'b-name','專案');name.setAttribute('aria-haspopup','true');name.setAttribute('aria-expanded','false');
 const saved=el('span','b-saved');saved.setAttribute('role','status');
 const nav=el('nav','b-nav'),links=new Map(PAGES.map(([k,t])=>{const b=act(t,()=>go(k),'b-page-link');nav.append(b);return [k,b] as const}));nav.setAttribute('aria-label','頁面');
 const toast=el('div','b-toast');toast.setAttribute('role','status');toast.hidden=true;
 const menu=el('div','b-menu');menu.hidden=true;
 const searchButton=act('',()=>search(),'w-find','搜尋 (Ctrl+K)');searchButton.append(icon('search'),el('span','','搜尋'));
 const foldButton=pic('down','收起工具列 (Ctrl+F1)',()=>fold(!root.classList.contains('fold')),'w-qb fd');
 root.append(el('header','w-tabs',logo,el('div','w-q',pic('save','儲存 (Ctrl+S)',()=>void host.project.write()),undo,redo),nav,el('div','w-doc',name,saved),searchButton,pic('help','使用說明 (F1)',()=>help()),foldButton),ribbon.root,desk.root,sheet,el('footer','w-stat',chart.status,diagram.status,toast),menu);
 byId('workspace').append(root);

 function fold(on:boolean){root.classList.toggle('fold',on);keep(FOLD,on);const t=on?'打開工具列 (Ctrl+F1)':'收起工具列 (Ctrl+F1)';foldButton.title=t;foldButton.setAttribute('aria-label',t);foldButton.setAttribute('aria-expanded',String(!on))}
 /** What the page offers now; asked for once after everything that happened together. */
 function refresh(){if(due)return;due=true;queueMicrotask(()=>{due=false;show()})}
 function show(){
  const p=page==='chart'?chart:page==='cal'?cal:page==='analysis'?tools:page==='diagram'?diagram:page==='theory'?theory:undefined;if(p)ribbon.render(p.ribbon());
  const h=page==='diagram'?diagram.past:{undo:host.history().past>0,redo:host.history().future>0};undo.disabled=!h.undo;redo.disabled=!h.redo;
 }
 function start(what:Start){if(what==='demo'){void host.project.demo();return}if(what==='cal'||what==='diagram'){go(what);return}go('chart');if(what==='table')void chart.fresh();else chart.add(what)}
 function curve(op?:CurveOp,file?:string){if(tools){go('analysis');analysis!.curve(tools,op,file)}}
 function go(next:Page){
  /* A project may have been left on a page that this file does not have. */if(next==='analysis'&&!tools)next='chart';page=next;root.dataset.page=next;
  desk.root.hidden=next!=='desk';sheet.hidden=next==='desk';chart.root.hidden=next!=='chart';cal.root.hidden=next!=='cal';if(tools)tools.root.hidden=next!=='analysis';diagram.root.hidden=next!=='diagram';theory.root.hidden=next!=='theory';chart.status.hidden=next!=='chart';diagram.status.hidden=next!=='diagram';
  for(const [k,b] of links)if(k===next)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  if(next==='cal')cal.open();if(next==='analysis')tools?.open();if(next==='theory')theory.open();if(next==='desk')void desk.refresh();
  paint();if(next==='chart')chart.draw();refresh();
 }
 /** Everything about the file is set where the figure is made, so this only writes it. */
 function write(){
  if(page==='diagram'){void diagram.output();return}
  if(page!=='chart')go('chart');chart.export();
 }
 function commands():Command[]{
  const toPage=(p:Page)=>()=>go(p),list:Command[]=[
   {name:'儲存',where:'專案',words:'save ctrl s',run:()=>void host.project.write()},{name:'另存新檔',where:'專案',run:()=>void host.project.write(true)},{name:'開啟專案',where:'專案',words:'open 從檔案載入',run:()=>void host.project.open()},
   {name:'匯入量測檔',where:'資料',words:'import s2p csv',run:()=>press('file')},{name:'新增直角座標圖',where:'曲線圖',words:'新曲線圖 plot',run:()=>{go('chart');chart.add('xy')}},{name:'新增史密斯圖',where:'曲線圖',words:'smith 阻抗',run:()=>{go('chart');chart.add('smith')}},{name:'新增極座標圖',where:'曲線圖',words:'polar',run:()=>{go('chart');chart.add('polar')}},
   {name:'新增空白表格',where:'曲線圖',words:'資料表 table excel 工作表',run:()=>{go('chart');void chart.fresh()}},{name:'資料表',where:'曲線圖',words:'table 看數值 excel',run:()=>{const s=host.sources().at(-1);go('chart');if(s)chart.table(s.id);else void chart.fresh()}},
   ...PAGES.map(([p,t])=>({name:t,where:'頁面',run:toPage(p)})),
   ...([['SOLT','solt','短路 開路 匹配 直通 二埠'],['四埠 SOLT','sol4','四埠 S4P'],['單線 TRL','trl','直通 反射 傳輸線'],['多線 TRL','mtrl','multiline 傳輸線'],['SOL','sol','單埠 一埠'],['去嵌入','deembed','扣除治具 fixture deembed 夾具 左右治具'],['去嵌入：用直通板','split','2xthru 2×thru 對半分 扣除治具 夾具']] as const).map(([name,key,words])=>({name,where:'校正',words,run:()=>{go('cal');cal.open('setup',key)}})),
   {name:'TRL 線長設計',where:'校正',words:'線長 design',run:()=>{go('cal');cal.open('design')}},{name:'校正件參數萃取',where:'校正',words:'cal kit C0 L0 延遲',run:()=>{go('cal');cal.open('extract')}},
   ...CHAPTERS.map(c=>({name:c.name+(c.id==='papers'?'':'的原理'),where:'原理',words:c.words+' 公式 推導',run:()=>{go('theory');theory.open(c.id)}})),
   ...(tools?analysis!.tools.map(t=>({name:t.name,where:'計算',words:t.words,run:()=>{go('analysis');tools.open(t.name)}})):[]),
   {name:'複製圖片',where:page==='diagram'?'方塊圖':'曲線圖',words:'copy',run:()=>void(page==='diagram'?diagram.copyPicture():chart.copy())},{name:'輸出',where:'曲線圖',words:'png svg pdf csv 列印 export',run:write},{name:'預覽輸出',where:page==='diagram'?'方塊圖':'曲線圖',words:'preview 預覽視窗',run:()=>{if(page==='diagram')diagram.preview();else{if(page!=='chart')go('chart');chart.preview()}}},
   {name:'示範資料',where:'資料',words:'demo',run:()=>void host.project.demo()},{name:'存一份在瀏覽器',where:'專案',words:'備份 keep',run:()=>void host.project.keep()},{name:'還原瀏覽器裡的那份',where:'專案',words:'存檔 繼續上次 restore',run:()=>void host.project.restore()},{name:'還原更早的一份',where:'專案',words:'備份 復原 recover',run:()=>void host.project.recover()},{name:'使用說明',where:'說明',words:'help manual 手冊 教學 F1',run:()=>help()},{name:'快捷鍵',where:'說明',words:'keyboard shortcut 鍵盤',run:()=>help(KEYS)},{name:'關於 RF Studio',where:'說明',words:'about version 版本 授權 license 診斷 錯誤 回報',run:about},{name:'遷移舊工作區',where:'專案',run:()=>press('legacy')}];
  const setting=(name:string,tab:Tab,words:string,label?:string):Command=>({name,where:'曲線圖設定',words,run:()=>{go('chart');if(!chart.style(tab,label))host.report('請先打開一張圖')}});
  return [...list,...(analysis?.curves??[]).map(([op,name])=>({name,where:'曲線處理',words:'資料運算 curve',run:()=>curve(op)})),setting('標記','marks','marker 最高 最低 目標值 差值'),setting('局部放大','look','inset zoom','局部放大'),setting('對數座標','look','log 刻度 軸','X 軸下限'),setting('刻度間距','look','主刻度 次刻度 小刻度 刻度線 tick unit','X 軸主刻度間距'),setting('格線','look','grid 主格線 次格線 顏色 粗細 虛線','X 軸主格線'),setting('軸名稱與範圍','look','座標軸 標題 單位 上限 下限 刻度','X 軸名稱'),setting('參考線','look','水平線 垂直線 限制線 reference line','參考線 1 的位置'),setting('圖例','look','legend 外框 底色 欄數 位置','圖例'),setting('字體與字級','look','font 文字 大小 名稱','字體'),setting('配色','look','顏色 黑白 color','配色'),
   setting('群延遲','curves','格式 group delay ns','格式'),setting('駐波比','curves','VSWR SWR 格式 反射','格式'),setting('相位','curves','格式 展開相位 phase unwrap','格式'),setting('幅度、實部與虛部','curves','格式 dB magnitude real imaginary','格式'),setting('資料點符號','curves','symbol marker 圓 方 三角 空心','資料點'),setting('誤差棒','curves','error bar 誤差帶','誤差'),setting('線型與線寬','curves','虛線 點線 顏色 粗細','線條樣式'),setting('左右 Y 軸','curves','雙 Y 軸 右軸 第二軸','Y 軸'),setting('我的樣式','look','style 樣式庫'),setting('多圖合成一張','file','組圖 figure panel 排版')];
 }
 /** Help on what is being used now. */
 const help=(topic=page==='analysis'&&tools?tools.name:page==='cal'?cal.topic:page==='chart'?chart.topic:page==='diagram'?'方塊圖':page==='theory'?'原理':'匯入量測檔')=>openHelp(topic,PAGES.find(([k])=>k===page)![1],analysis?.help);
 const about=()=>openAbout(host,PAGES.find(([k])=>k===page)![1]);
 function search(){if(!document.querySelector('dialog[open]'))openSearch(host,commands(),id=>{go('chart');chart.table(id)})}
 function fileMenu(on:boolean){
  menu.hidden=!on;name.setAttribute('aria-expanded',String(on));if(!on)return;
  const item=(text:string,run:()=>void,key='')=>{const b=act('',()=>{fileMenu(false);run()},'b-menu-item');b.append(el('span','',text),el('span','b-key',key));return b},h=host.history();
  const back=log.filter(e=>e.depth<h.past).slice(-4).reverse().map(e=>{const b=item(e.at+'　'+e.text,()=>{for(let n=host.history().past;n>e.depth;n--)host.undo()},'回到這裡');return b});
  refill(menu,item('儲存',()=>void host.project.write(),'Ctrl S'),item('另存新檔',()=>void host.project.write(true)),item('開啟專案',()=>void host.project.open(),'Ctrl O'),el('hr'),
   item('存一份在瀏覽器',()=>void host.project.keep()),item('還原瀏覽器裡的那份',()=>void host.project.restore()),item('還原更早的一份',()=>void host.project.recover()),...(back.length?[el('hr'),...back]:[]),el('hr'),item('使用說明',()=>help(),'F1'),item('關於 RF Studio',about));
  const r=name.getBoundingClientRect();menu.style.left=r.left+'px';menu.style.top=r.bottom+6+'px';menu.querySelector<HTMLElement>('button')?.focus();
 }
 document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target as Node)&&!name.contains(e.target as Node))fileMenu(false)});
 menu.onkeydown=e=>{const items=Array.from(menu.querySelectorAll<HTMLElement>('button')),i=items.indexOf(document.activeElement as HTMLElement);if(e.key==='Escape'){fileMenu(false);name.focus()}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()}};
 const typing=(t:EventTarget|null)=>t instanceof Element&&!!t.closest('input:not([type=checkbox]):not([type=radio]):not([type=color]),textarea,select,[contenteditable=true],.context-menu,.b-picker,.b-menu');
 addEventListener('keydown',e=>{
  if(e.isComposing||e.defaultPrevented)return;const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase(),done=()=>e.preventDefault();
  if(mod&&!e.altKey&&!e.shiftKey&&k==='k'){done();search();return}if(document.querySelector('dialog[open]'))return;
  if(e.key==='F1'){done();if(mod)fold(!root.classList.contains('fold'));else if(!e.altKey){help();return}else if(page==='chart')chart.key(e);return}
  if(mod&&!e.altKey&&!e.shiftKey&&k==='p'){done();write();return}
  const to=e.altKey&&!mod&&!e.shiftKey?PAGES[Number(/^Digit([1-6])$/.exec(e.code)?.[1])-1]:undefined;if(to){done();go(to[0]);return}
  if(page==='chart'&&!typing(e.target)&&chart.key(e))done();
 });
 // Numbers copied elsewhere become a table of their own when no table is being worked on.
 document.addEventListener('paste',e=>{if(e.defaultPrevented||page!=='chart'&&page!=='analysis'||typing(e.target)||document.querySelector('dialog[open]'))return;const t=e.clipboardData?.getData('text/plain')??'';if(/\d/.test(t)&&/[\t\n,; ]/.test(t.trim())){e.preventDefault();if(page==='analysis')tools?.paste(t);else void chart.fresh(t)}});

 // Messages: quiet ones fade, problems stay until the next message.
 let fade=0;const status=byId('status');
 const announce=()=>{const text=(status.textContent??'').replace(/^(Error|TypeError): /,'').replace(/：(Error|TypeError): /,'：').trim();clearTimeout(fade);toast.hidden=!text;toast.textContent=text;toast.title=text;const bad=/失敗|錯誤|無法|不能|請先|Error|超過|不足/.test(text);toast.classList.toggle('bad',bad);if(bad||status.dataset.plain!=='1')sayNear(text,bad);if(!bad)fade=window.setTimeout(()=>{toast.hidden=true},6000)};
 new MutationObserver(announce).observe(status,{childList:true,characterData:true,subtree:true});

 /** `own`: an analysis tool stored what it already shows, so it is not drawn again under the hands of the user. */
 function paint(own=false){
  last.note(page);
  const s=host.save();name.textContent=(s.name??'新專案').replace(/\.rfproject$/i,'');name.setAttribute('aria-label','專案 '+name.textContent);saved.textContent=SAVED[s.kind];saved.dataset.kind=s.kind;saved.title=SAVED[s.kind];
  const h=host.history();while(log.length&&log.at(-1)!.depth>h.past)log.pop();
  if(h.past>(log.at(-1)?.depth??0))log.push({depth:h.past,text:h.last,at:new Date().toLocaleTimeString('zh-Hant',{hour:'2-digit',minute:'2-digit',hour12:false})});
  refresh();
  if(page==='desk')desk.update();else if(page==='chart')chart.update();else if(page==='cal')cal.update();else if(page==='analysis'){if(!own)tools?.update()}else if(page==='diagram')diagram.update();else if(page==='theory')theory.update();
 }
 fold(recall(FOLD,(v):v is boolean=>typeof v==='boolean',false));go('desk');
 return {
  changed(own=false){only=queued?only&&own:own;if(queued)return;queued=true;queueMicrotask(()=>{queued=false;paint(only)})},
  imported(ids){
   if(page==='analysis')tools?.receive(ids);else if(page==='cal')cal.arrived(ids);
   const files=host.sources().filter(s=>ids.includes(s.id));if(!files.length||page==='cal'||page==='analysis'||page==='diagram')return;
   if(page==='chart'&&chart.arrived(files)){go('chart');return}
   const measured=files.filter(s=>host.parsed(s.id)?.net),table=files.find(s=>!measured.includes(s));
   // Columns have to be looked at first; next to a measurement they wait in the list.
   if(table&&(!measured.length||host.plots().length)){go('chart');chart.table(table.id);return}
   // The first files are drawn at once; later ones wait for the user to choose.
   if(!host.plots().length){if(measured.length>1)plotTogether(host,measured);else plotFile(host,measured[0])}
   go('chart');if(innerWidth>900&&(files.length>1||host.plots().length>1))chart.toggle('data',true);
  },
  async drawings(files){go('diagram');await diagram.receive(files)},
  remembered:()=>void desk.refresh(),opened:()=>go(last.page),draw(){chart.draw();paint()},go,
 };
}
