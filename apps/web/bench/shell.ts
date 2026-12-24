import type {Curve,Plot} from '../../../packages/chart/multi';
import type {DisplaySize} from '../../../packages/model/plot-geometry';
import type {PlotView} from '../../../packages/model/plot-view';
import {setTheme} from '../theme';
import {act,byId,el,press} from './dom';
import {CalPage} from './cal/page';
import {ChartPage} from './chart-page';
import {DataPage} from './data-page';
import {DeskPage} from './desk';
import type {BenchHost,SaveKind} from './host';
import {chainRows} from './diagram/chain';
import {DiagramPage} from './diagram/page';
import {FigureOutput} from './output';
import {loadBudget} from './rf/budget';
import {CURVE_OPS,type CurveOp} from '../../../packages/app/curve-tool';
import {startCurve} from './data/curve-tool';
import {openSearch,type Command} from './search';
import {ANALYSES,ADVANCED,ToolsPage,type Tool} from './tools-page';
import {plotFile} from './files';

export type Page='desk'|'cal'|'chart'|'data'|'analysis'|'diagram';
const PAGES:readonly (readonly [Page,string])[]=[['desk','桌面'],['cal','校正板'],['chart','圖表'],['data','資料表'],['analysis','分析'],['diagram','方塊圖']];
const SAVED:Record<SaveKind,string>={empty:'',dirty:'未存檔',saved:'已存檔',local:'已存在這台電腦的瀏覽器',failed:'存檔失敗'};
const HASH:Partial<Record<Page,string>>={chart:'#plotWorkspace',cal:'#rfAnalysisPanel',analysis:'#rfAnalysisPanel'};
export interface Bench {
 /** The application changed: sources, charts, history or saved state. */
 changed():void;remembered():void;
 /** Called after new files were accepted. */
 imported(ids:readonly string[]):void;
 view():PlotView;display():DisplaySize|undefined;overview():DocumentFragment;
 attach(chart:HTMLElement,plot:Plot,curves:Curve[],display:DisplaySize|undefined):void;
}
/** Workbench shell: a quiet title line, one sheet, six page names. It owns no engineering state. */
export function initBench(host:BenchHost):Bench{
 const root=el('div','bench');root.id='bench';
 let old=false,page:Page='desk',queued=false;
 const log:{depth:number;text:string;at:string}[]=[];
 const chart=new ChartPage(host,new FigureOutput(host)),data=new DataPage(host,()=>go('chart'),id=>curve(undefined,id)),tools=new ToolsPage(host,()=>go('chart')),cal=new CalPage(host,()=>advanced(),()=>go('chart')),desk=new DeskPage(host,go);
 const diagram=new DiagramPage(host,{chart(id){host.openPlot(id);go('chart')},budget(r){loadBudget(chainRows(r.chain));go('analysis');tools.open('analysis',ANALYSES.find(t=>t.name==='串接預算')!)}});
 const sheet=el('main','b-sheet',chart.root,data.root,cal.root,tools.root,diagram.root);
 const logo=el('img','b-logo');logo.alt='RF Studio';logo.src=document.querySelector<HTMLImageElement>('.titlebar img')?.src??'';
 const name=act('',()=>fileMenu(name.getAttribute('aria-expanded')!=='true'),'b-name','專案');name.setAttribute('aria-haspopup','true');name.setAttribute('aria-expanded','false');
 const saved=el('span','b-saved');saved.setAttribute('role','status');
 const nav=el('nav','b-nav'),links=new Map(PAGES.map(([k,t])=>{const b=act(t,()=>go(k),'b-page-link');nav.append(b);return [k,b] as const}));nav.setAttribute('aria-label','頁面');
 const toast=el('div','b-toast');toast.setAttribute('role','status');toast.hidden=true;
 const menu=el('div','b-menu');menu.hidden=true;
 const searchButton=act('搜尋',()=>search(),'b-top','搜尋 (Ctrl+K)');
 root.append(el('header','b-header',logo,name,saved,el('div','b-spacer'),searchButton,act('匯入',()=>press('file'),'b-top'),act('輸出',()=>write(),'b-top')),desk.root,sheet,el('footer','b-footer',toast,nav),menu);
 byId('workspace').append(root);
 // The classic title line is a page landmark too; only one may be exposed.
 document.querySelector<HTMLElement>('.titlebar')?.setAttribute('hidden','');setTheme('light',false);

 function curve(op?:CurveOp,file?:string){startCurve(op,file);go('analysis');tools.open('analysis',ANALYSES.find(t=>t.name==='曲線運算')!)}
 /** Older calibration panels that have no place on the new page yet. */
 function advanced(tool?:Tool){go('cal');old=true;cal.root.hidden=true;tools.root.hidden=false;tools.open('cal',tool)}
 function go(next:Page){
  page=next;old=false;root.dataset.page=next;
  desk.root.hidden=next!=='desk';sheet.hidden=next==='desk';chart.root.hidden=next!=='chart';data.root.hidden=next!=='data';cal.root.hidden=next!=='cal';tools.root.hidden=next!=='analysis';diagram.root.hidden=next!=='diagram';
  for(const [k,b] of links)if(k===next)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  const hash=HASH[next]??'#dataTools';document.querySelector<HTMLAnchorElement>(`.work-nav a[href="${hash}"]`)?.click();
  if(next==='cal')cal.open();if(next==='analysis')tools.open(next);
  if(next==='chart')host.redraw();if(next==='desk')void desk.refresh();
  paint();
 }
 /** Everything about the file is set where the figure is made, so this only writes it. */
 function write(){
  if(page==='diagram'){void diagram.output();return}
  if(page!=='chart')go('chart');chart.export();
 }
 function commands():Command[]{
  const toPage=(p:Page)=>()=>go(p),list:Command[]=[
   {name:'儲存',where:'專案',words:'save ctrl s',run:()=>press('saveFile')},{name:'另存新檔',where:'專案',run:()=>press('saveFileAs')},{name:'開啟專案',where:'專案',words:'open',run:()=>press('openFile')},
   {name:'匯入量測檔',where:'資料',words:'import s2p csv',run:()=>press('file')},{name:'新增直角座標圖',where:'圖表',words:'新圖表 plot',run:()=>{go('chart');chart.add('xy')}},{name:'新增史密斯圖',where:'圖表',words:'smith 阻抗',run:()=>{go('chart');chart.add('smith')}},{name:'新增極座標圖',where:'圖表',words:'polar',run:()=>{go('chart');chart.add('polar')}},
   ...PAGES.map(([p,t])=>({name:t,where:'頁面',run:toPage(p)})),
   ...([['SOLT','solt','短路 開路 匹配 直通 二埠'],['四埠 SOLT','sol4','四埠 S4P'],['單線 TRL','trl','直通 反射 傳輸線'],['多線 TRL','mtrl','multiline 傳輸線'],['SOL','sol','單埠 一埠'],['扣除治具','deembed','去嵌入 fixture deembed 夾具'],['2×Thru 對半分','split','2xthru 直通板 去嵌入']] as const).map(([name,key,words])=>({name,where:'校正板',words,run:()=>{go('cal');cal.open('setup',key)}})),
   {name:'TRL 線長設計',where:'校正板',words:'線長 design',run:()=>{go('cal');cal.open('design')}},{name:'校正件參數萃取',where:'校正板',words:'cal kit C0 L0 延遲',run:()=>{go('cal');cal.open('extract')}},
   ...ADVANCED.map(t=>({name:t.name,where:'進階校正',words:t.words,run:()=>advanced(t)})),...ANALYSES.map(t=>({name:t.name,where:'分析',words:t.words,run:()=>{go('analysis');tools.open('analysis',t)}})),
   {name:'複製圖片',where:page==='diagram'?'方塊圖':'圖表',words:'copy',run:()=>void(page==='diagram'?diagram.copyPicture():chart.copy())},{name:'輸出',where:'圖表',words:'png svg pdf csv 列印 export',run:write},
   {name:'示範資料',where:'資料',words:'demo',run:()=>press('demo')},{name:'還原瀏覽器裡的存檔',where:'專案',words:'繼續上次 restore',run:()=>press('restoreWorkspace')},{name:'遷移舊工作區',where:'專案',run:()=>press('legacy')},{name:'從檔案載入專案',where:'專案',run:()=>press('project')}];
  const setting=(name:string,tab:'look'|'marks'|'file',words:string):Command=>({name,where:'圖表設定',words,run:()=>{go('chart');if(!chart.style(tab))host.report('請先打開一張圖')}});
  return [...list,...CURVE_OPS.map(([op,name])=>({name,where:'曲線運算',words:'資料運算 curve',run:()=>curve(op)})),setting('標記','marks','marker 最高 最低 目標值 差值'),setting('局部放大','look','inset zoom'),setting('對數座標','look','log 刻度 軸'),setting('我的樣式','look','style 樣式庫'),setting('多圖合成一張','file','組圖 figure panel 排版')];
 }
 function search(){if(!document.querySelector('dialog[open]'))openSearch(host,commands(),id=>{go('data');data.open(id)})}
 function fileMenu(on:boolean){
  menu.hidden=!on;name.setAttribute('aria-expanded',String(on));if(!on)return;
  const item=(text:string,run:()=>void,key='')=>{const b=act('',()=>{fileMenu(false);run()},'b-menu-item');b.append(el('span','',text),el('span','b-key',key));return b},h=host.history();
  const back=log.filter(e=>e.depth<h.past).slice(-4).reverse().map(e=>{const b=item(e.at+'　'+e.text,()=>{for(let n=host.history().past;n>e.depth;n--)host.undo()},'回到這裡');return b});
  menu.replaceChildren(item('儲存',()=>press('saveFile'),'Ctrl S'),item('另存新檔',()=>press('saveFileAs')),item('開啟專案',()=>press('openFile'),'Ctrl O'),el('hr'),
   item('存一份在瀏覽器',()=>press('saveWorkspace')),item('還原瀏覽器裡的那份',()=>press('restoreWorkspace')),item('還原更早的一份',()=>press('recoverWorkspace')),...(back.length?[el('hr'),...back]:[]));
  const r=name.getBoundingClientRect();menu.style.left=r.left+'px';menu.style.top=r.bottom+6+'px';menu.querySelector<HTMLElement>('button')?.focus();
 }
 document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target as Node)&&!name.contains(e.target as Node))fileMenu(false)});
 menu.onkeydown=e=>{const items=Array.from(menu.querySelectorAll<HTMLElement>('button')),i=items.indexOf(document.activeElement as HTMLElement);if(e.key==='Escape'){fileMenu(false);name.focus()}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()}};
 addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='k'){e.preventDefault();search()}});
 // Existing tools ask for a page through its anchor.
 addEventListener('hashchange',()=>{const h=location.hash;if(h==='#plotWorkspace'&&page!=='chart')go('chart');else if(h==='#rfAnalysisPanel'&&page!=='cal'&&page!=='analysis')go('analysis')});

 // Messages: quiet ones fade, problems stay until the next message.
 let fade=0;const status=byId('status');
 const announce=()=>{const text=(status.textContent??'').replace(/^(Error|TypeError): /,'').replace(/：(Error|TypeError): /,'：').trim();clearTimeout(fade);toast.hidden=!text;toast.textContent=text;toast.title=text;const bad=/失敗|錯誤|無法|不能|請先|Error|超過|不足/.test(text);toast.classList.toggle('bad',bad);if(!bad)fade=window.setTimeout(()=>{toast.hidden=true},6000)};
 new MutationObserver(announce).observe(status,{childList:true,characterData:true,subtree:true});

 function paint(){
  const s=host.save();name.textContent=(s.name??'新專案').replace(/\.rfproject$/i,'');saved.textContent=SAVED[s.kind];saved.dataset.kind=s.kind;
  const h=host.history();while(log.length&&log.at(-1)!.depth>h.past)log.pop();
  if(h.past>(log.at(-1)?.depth??0))log.push({depth:h.past,text:h.last,at:new Date().toLocaleTimeString('zh-Hant',{hour:'2-digit',minute:'2-digit',hour12:false})});
  if(page==='desk')desk.update();else if(page==='chart')chart.update();else if(page==='data')data.update();else if(page==='cal'&&!old)cal.update();else if(page==='analysis')tools.update();else if(page==='diagram')diagram.update();
 }
 go('desk');
 return {
  changed(){if(queued)return;queued=true;queueMicrotask(()=>{queued=false;paint()})},
  imported(ids){
   const files=host.sources().filter(s=>ids.includes(s.id));if(!files.length||page==='cal'||page==='analysis'||page==='diagram')return;
   if(files.some(s=>!host.parsed(s.id)?.net)){go('data');data.open(files.find(s=>!host.parsed(s.id)?.net)!.id);return}
   // The first files are drawn at once; later ones wait for the user to choose.
   if(!host.plots().length)plotFile(host,files.at(-1)!);
   if(page!=='data')go('chart');if(innerWidth>900&&(files.length>1||host.plots().length>1))chart.toggle('data',true);
  },
  remembered:()=>void desk.refresh(),view:()=>chart.view,display:()=>chart.display,overview:()=>chart.overview(),attach:chart.attach,
 };
}
