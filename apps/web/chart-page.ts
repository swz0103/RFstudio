import {typedNumber} from '../../packages/model/typed-number';
import type {Source} from '../../packages/model/source';
import type {TracePatch} from '../../packages/app/plot-commands';
import {defaults,type Plot,type Settings} from '../../packages/model/plot';
import {appearancePreset,gridOf,type Appearance,type ChartFont} from '../../packages/model/appearance';
import {plainText} from '../../packages/format/rich-text';
import {fontOptions} from '../../packages/format/fonts';
import {TIDY_LINE} from '../../packages/chart/multi';
import {DASH,addInset,addLine} from './chart/axes';
import {Chosen} from './chart/chosen';
import {ChartView,DRAWN,placeOf,seeAll,type ChartOwner,type Pen} from './chart/chart-view';
import type {FormatTarget} from './chart/pick';
import {withPoints} from './chart/symbols';
import {freshTable,TableView,type TableOwner,type TablePlace} from './data/table-view';
import {act,el,entry,iconAct,press,refill} from './dom';
import {DPI,LIMITS,type Page} from './figure';
import {FileList,joining,type NewTrace,columnTrace,networkTrace,newPlot,parameterGrid,shortName} from './files';
import {drag,floating,grip} from './frame/panes';
import type {Field,Group,Tool} from './frame/ribbon';
import {icon} from './frame/icons';
import {LAYOUTS,Windows,type Layout,type Pane} from './frame/windows';
import type {BenchHost} from './host';
import {openContextMenu,type MenuItem} from './menu';
import {FIGURE_FILES,type FigureOutput} from './output';
import {openAddCurve} from './chart/add-curve';
import {previewChart} from './chart/figure-rows';
import {inkList,LEGEND,inkNow,setInk,setLegend,type Ink} from './chart/inks';
import {PropsPanel,type Tab} from './props';

const KEEP='rf-studio-bench-drawers',called=(list:readonly Source[])=>list.length>1?list.length+' 個檔案':shortName(list[0]);
type Side='data'|'style';
const KINDS=[['xy','chart','直角座標'],['smith','smith','史密斯圖'],['polar','polar','極座標']] as const;
/** Charts and tables on one page. Each stands in a window of its own and works there; the windows fill the page side by side. */
export class ChartPage {
 readonly root=el('section','b-page b-chart');readonly status=el('div','w-for');
 private readonly left=el('aside','b-drawer left');private readonly right=el('aside','b-drawer right');private readonly tabs=el('div','b-tabs');private readonly facts=el('div','w-facts-box');private readonly arranged=el('div','w-arr');private readonly nothing=el('div','b-none');
 private readonly files:FileList;private readonly props:PropsPanel;private readonly windows:Windows;private readonly charts=new Map<string,ChartView>();private readonly tables=new Map<string,TableView>();
 private open=new Set<Side>(innerWidth>900?['data']:[]);private boxing=false;private paper=false;private view:string|undefined;private project='';private quiet=false;private readonly chosen=new Chosen();private drawing:Pen|undefined;
 constructor(private readonly host:BenchHost,private readonly out:FigureOutput,private readonly on:{/** What the ribbon and the status row say may have changed. */changed():void;/** Opens the tool for curves, when the program has it. */curve?(file:string):void}){
  const chart:ChartOwner={boxing:()=>this.boxing,box:v=>this.box(v),chosen:this.chosen,drawing:()=>this.drawing,draw:k=>this.pen(k),paper:()=>this.paper,details:(tab,label,trace)=>{this.toggle('style',true);if(trace&&!this.chosen.has(trace))this.chosen.pick(trace);if(trace)this.props.select();else this.props.open(tab,label)},
   wait:()=>clearTimeout(this.later),follow:t=>{
    if(t.kind==='curve')on.changed();clearTimeout(this.later);if(t.kind==='note')return;if(this.open.has('style')){this.turn(t);return}if(t.kind==='plane')return;
    // The chart makes room for its settings, so that waits until it is sure that no second press comes.
    this.later=window.setTimeout(()=>{this.toggle('style',true);this.turn(t);this.right.style.pointerEvents='none';setTimeout(()=>{this.right.style.pointerEvents=''},350)},260)},table:(id,at)=>this.reveal(id,at),values:v=>this.props.showValues(v)};
  const table:TableOwner={changed:()=>on.changed(),open:id=>this.table(id),plotted:()=>{/* the new chart opens by itself */},...(on.curve?{curve:on.curve}:{}),mark:(id,at)=>this.locate(id,at),lift:(e,label,make,own)=>this.lift(e,label,make,own)};
  this.windows=new Windows({pane:k=>this.pane(k,chart,table),active:k=>this.activate(k),changed:()=>this.sync()});
  this.files=new FileList(host,id=>{if(this.windows.visible.some(k=>k[0]==='t')&&this.windows.active!=='t:'+id)this.windows.open('t:'+id,this.windows.active[0]==='t')},list=>parameterGrid(host,list,()=>this.current(),(e,label,build)=>this.lift(e,label+'　'+called(list),build)),id=>this.table(id),(e,list)=>this.lift(e,called(list),p=>{const q=structuredClone(p);return list.flatMap(s=>{const add=joining(host,q,s);q.traces.push(...add);return add})}));
  // Files dropped from the desktop on a chart belong to that chart.
  this.root.addEventListener('pointerdown',()=>{this.aim=undefined},true);
  this.root.addEventListener('drop',e=>{this.aim=this.chartAt(e.clientX,e.clientY)?.id},true);
  this.props=new PropsPanel(host,()=>this.current(),()=>this.toggle('style',false),out,{chosen:this.chosen,picked:()=>{this.chartNow?.show();on.changed()},draw:k=>this.pen(k)});
  this.left.setAttribute('aria-label','檔案');this.right.setAttribute('aria-label','曲線圖細節');this.left.append(this.files.root);this.right.append(this.props.root);
  grip(this.left,'right','rf-w-left',196,150,440);grip(this.right,'left','rf-w-props',290,250,520);this.props.pin=floating(this.right,'.b-props-head','rf-dock-props');
  this.root.append(this.left,el('div','b-center',this.windows.root,this.nothing),this.right);this.status.append(this.tabs,this.facts,this.arranged);
  for(const [k,name] of LAYOUTS){const b=act('',()=>{this.windows.arrange(k,this.wanted(k));this.sync()},'b-icon',name);b.dataset.k=k;b.append(icon(k));this.arranged.append(b)}
  try{const v=JSON.parse(localStorage.getItem(KEEP)??'null') as unknown;if(Array.isArray(v)&&innerWidth>900)this.open=new Set(v.filter((s):s is Side=>s==='data'||s==='style'&&this.right.classList.contains('w-docked')))}catch{/* preference only */}
  this.sides();
 }
 private aim:string|undefined;
 private chartAt(x:number,y:number){const at=document.elementFromPoint(x,y);return at?[...this.charts.values()].find(v=>(v.root.closest('.w-win')??v.root).contains(at)):undefined}
 /** New files. True when they were dropped on a chart and are drawn there. */
 arrived(files:readonly Source[]):boolean{const p=this.host.plots().find(q=>q.id===this.aim);this.aim=undefined;return !!p&&this.join(p,q=>files.flatMap(s=>{const add=joining(this.host,q,s);q.traces.push(...add);return add}))}
 private join(p:Plot,make:(p:Plot)=>NewTrace[]):boolean{
  const h=this.host;try{const n=structuredClone(p),had=n.traces.length,add=make(n);if(!add.length){h.report('這些曲線已經在圖上');return true}n.traces.splice(had);n.traces.push(...add);delete n.xLink;return h.dispatch({type:'replace',plots:h.plots().map(q=>q.id===p.id?n:q)})}catch(e){h.report((e as Error).message);return false}
 }
 /** Pull a file or one of its curves onto a chart, or beside the charts for a new one. */
 private lift(e:PointerEvent,label:string,make:(p:Plot)=>NewTrace[],own?:HTMLElement){
  if(e.button||e.pointerType==='touch'||innerWidth<=900)return;const x=e.clientX,y=e.clientY,center=this.windows.root.parentElement!;let ghost:HTMLElement|undefined,over:HTMLElement|undefined,onto:ChartView|undefined,inside=false;
  const mark=(n?:HTMLElement)=>{if(n===over)return;over?.classList.remove('drop');over=n;over?.classList.add('drop')};
  drag(e,m=>{const home=own?.getBoundingClientRect();if(home&&m.clientX>home.left&&m.clientX<home.right&&m.clientY>home.top&&m.clientY<home.bottom){ghost?.remove();ghost=undefined;mark();return}if(!ghost){if(Math.hypot(m.clientX-x,m.clientY-y)<6)return;ghost=el('div','b-carry',el('b','',label),el('span'));this.root.append(ghost)}
   const r=center.getBoundingClientRect();inside=m.clientX>r.left&&m.clientX<r.right&&m.clientY>r.top&&m.clientY<r.bottom;onto=inside?this.chartAt(m.clientX,m.clientY):undefined;mark(onto?onto.root.closest<HTMLElement>('.w-win')??undefined:inside?center:undefined);
   ghost.style.translate=`${m.clientX+14}px ${m.clientY+12}px`;ghost.lastElementChild!.textContent=onto?'加到這張圖':inside?'畫成新圖':'拖到圖上';ghost.classList.toggle('ok',inside)},
   m=>{mark();if(!ghost)return;ghost.remove();addEventListener('click',q=>{q.stopPropagation();q.preventDefault()},{capture:true,once:true});setTimeout(()=>dispatchEvent(new Event('click')),0);if(m.type!=='pointerup'||!inside)return;
    const p=onto?.plot;if(p){if(this.join(p,make)){this.windows.open('p:'+p.id);this.activate('p:'+p.id)}return}
    const n=newPlot(this.host,'xy',label.split('　').at(-1));try{n.traces.push(...make(n));this.host.dispatch({type:'add',plot:n},n.id)}catch(q){this.host.report((q as Error).message)}});
 }
 private later=0;
 /** The settings of what was pressed. */
 private turn(t:FormatTarget){if(t.kind==='curve')this.props.select();else if(t.kind==='marker')this.props.open('marks');else this.props.turn(t.kind==='axis'?t.axis:t.kind==='title'||t.kind==='plane'?'chart':t.kind==='reference'?'refs':t.kind,'at' in t?t.at:undefined)}
 private pane(k:string,chart:ChartOwner,table:TableOwner):Pane|undefined{
  const id=k.slice(2);if(k[0]==='p'){if(!this.host.plots().some(p=>p.id===id))return undefined;let v=this.charts.get(id);if(!v)this.charts.set(id,v=new ChartView(this.host,id,this.out,chart));return v}
  if(!this.host.sources().some(s=>s.id===id))return undefined;let v=this.tables.get(id);if(!v)this.tables.set(id,v=new TableView(this.host,id,table));return v;
 }
 private get all(){return [...this.host.sources().map(s=>'t:'+s.id),...this.host.plots().map(p=>'p:'+p.id)]}
 /** What more windows should show first: the numbers behind the chart, then the other charts. */
 private wanted(k:Layout):string[]{const p=this.current(),t=p?.traces.find(t=>!t.derivation)?.sourceId??this.host.sources().at(-1)?.id,plots=this.host.plots().map(q=>'p:'+q.id),own=p?['p:'+p.id]:[];return [...new Set([...this.windows.visible,...own,...(t?['t:'+t]:[]),...plots,...(k==='grid'?this.host.sources().map(s=>'t:'+s.id):[])])]}
 get active():'chart'|'table'|''{const k=this.windows.active[0];return k==='p'?'chart':k==='t'?'table':''}
 get topic(){return this.tableNow?'表格':'畫圖'}
 private get tableNow(){return this.active==='table'?this.tables.get(this.windows.active.slice(2)):undefined}
 private get chartNow(){const p=this.current();return p&&this.charts.get(p.id)}
 /** The chart the settings belong to: it stays the same while a table is worked on. */
 current():Plot|undefined{const plots=this.host.plots(),id=this.host.plotView();return plots.find(p=>p.id===id)??plots.find(p=>this.windows.visible.includes('p:'+p.id))??plots[0]}
 private activate(k:string){
  if(k[0]==='p'){const id=k.slice(2);this.view=id;if(this.host.plotView()!==id){this.quiet=true;try{this.host.openPlot(id)}finally{this.quiet=false}}this.panels()}else this.files.select(k.slice(2));
  this.sync();
 }
 private sides(){for(const [s,n] of [['data',this.left],['style',this.right]] as const)n.hidden=!this.open.has(s)||s==='style'&&!this.current()}
 toggle(side:Side,on=!this.open.has(side)){if(this.open.has(side)===on)return;if(on)this.open.add(side);else this.open.delete(side);if(on&&innerWidth<=900)this.open=new Set([side]);this.sides();this.panels();this.on.changed();try{localStorage.setItem(KEEP,JSON.stringify([...this.open]))}catch{/* preference only */}}
 /** Open the details at one of their tabs. False when there is no chart to style. */
 style(tab:Tab,label?:string):boolean{const p=this.current();if(!p)return false;this.windows.open('p:'+p.id);this.activate('p:'+p.id);this.toggle('style',true);this.props.open(tab,label);return true}
 /** The next pull on a chart draws a figure; the next press writes a text. */
 private pen(k:Pen|undefined){const was=this.drawing;this.drawing=k;if(k){this.boxing=false;this.host.report(k==='mark'?'點曲線上要標記的位置，Esc 取消':k==='text'?'點圖上要放文字的地方，Esc 取消':'在圖上按住拖曳來畫，按著 Shift 會畫正，Esc 取消')}else if(this.drawing===undefined&&was)this.host.report('');this.redraw();this.on.changed()}
 private box(on:boolean){if(this.drawing)this.host.report('');this.boxing=on;this.drawing=undefined;this.redraw();this.on.changed()}
 add(kind:Plot['kind']='xy'){const p=newPlot(this.host,kind);if(this.host.dispatch({type:'add',plot:p},p.id)&&innerWidth>900)this.toggle('data',true)}
 /** Open a table and go on working in it. */
 table(id:string):TableView{this.view??=this.host.plotView();this.windows.open('t:'+id);this.files.select(id);this.sync();const v=this.tables.get(id)!;v.focus();return v}
 reveal(id:string,at:TablePlace){this.table(id).reveal(at)}
 async fresh(text?:string){const id=await freshTable(this.host,text);if(id)this.table(id)}
 /** Mark one value of a table in the chart that shows it; without such a chart a new one is made. */
 locate(id:string,at:TablePlace){
  const h=this.host,s=h.sources().find(q=>q.id===id),net=!!h.parsed(id)?.net,view=this.current()?.id;if(!s)return;
  const own=(p:Plot,exact:boolean)=>p.traces.find(t=>{const q=!t.hidden&&t.sourceId===id&&placeOf(h,p,{traceId:t.id,index:at.row})?.at;return !!q&&(net||q.sheet===at.sheet)&&(!exact||q.param===at.param&&(net||q.x===at.x))}),plots=[...h.plots()].sort((a,b)=>Number(b.id===view)-Number(a.id===view));
  let p=plots.find(q=>own(q,true))??(net?plots.find(q=>own(q,false)):undefined),t=p&&(own(p,true)??own(p,false));
  if(!p||!t){p=newPlot(h,'xy',shortName(s));const [i,j]=at.param.split(',').map(Number);p.traces.push(t=net?networkTrace(h,p,s,i,j):columnTrace(h,p,s,at.sheet,at.x,Number(at.param),h.parsed(id)?.sheets?.[at.sheet]?.columns[Number(at.param)]??h.parsed(id)?.table?.columns[Number(at.param)]??'數值'));if(!h.dispatch({type:'add',plot:p},p.id))return}
  this.windows.open('p:'+p.id);this.activate('p:'+p.id);if(this.charts.get(p.id)?.mark({traceId:t.id,index:at.row})===false)h.report('這一點不在圖的範圍內，請按「看全部」');
 }
 async copy(p=this.current()){if(p)await this.out.copy(p)}
 /** The file as it will be, before it is written. */
 preview(){const p=this.current();if(p?.traces.length)previewChart(this.host,this.out,p.id);else this.host.report('還沒有曲線圖可以輸出；請先匯入量測檔')}
 /** One press writes the file. */
 export(){const p=this.current();if(p)return void this.out.image(p);this.host.report('還沒有曲線圖可以輸出；請先匯入量測檔')}
 /** Draw the charts on screen again. */
 draw(){if(!this.quiet)this.redraw()}
 private redraw(){for(const k of this.windows.visible)if(k[0]==='p')this.charts.get(k.slice(2))?.draw()}
 /** Another project: its own chart, with the numbers behind it. */
 fresh0(){this.project=this.host.recent.current();for(const t of this.tables.values())t.dispose();this.tables.clear();this.charts.clear();this.windows.clear();this.boxing=false;this.drawing=undefined;this.chosen.clear();this.view=undefined}
 update(){
  const h=this.host,all=this.all;if(this.project!==h.recent.current())this.fresh0();
  for(const [id,t] of this.tables)if(!all.includes('t:'+id)){t.dispose();this.tables.delete(id)}for(const id of this.charts.keys())if(!all.includes('p:'+id))this.charts.delete(id);
  this.windows.sync(all);const view=h.plotView();
  if(!this.windows.visible.length){const p=this.current(),t=p?.traces.find(t=>!t.derivation)?.sourceId;if(this.view===undefined){if(t)this.windows.open('t:'+t);if(p)this.windows.open('p:'+p.id)}}
  else if(view&&view!==this.view&&all.includes('p:'+view))this.windows.open('p:'+view);
  this.view=view??this.current()?.id;
  if(this.current()?.kind!=='xy')this.boxing=false,this.drawing=undefined;
  this.sync();this.panels();
 }
 private panels(){this.sides();if(this.open.has('data'))this.files.render();if(this.open.has('style'))this.props.render()}
 private sync(){
  for(const k of this.windows.visible)if(k[0]==='t')this.tables.get(k.slice(2))?.update();
  const plots=this.host.plots(),sources=this.host.sources(),seen=this.windows.visible,has=this.windows.visible.length>0,list=[...sources.filter(s=>this.tables.has(s.id)).map(s=>this.tab('t:'+s.id,shortName(s),seen)),...plots.map(p=>this.tab('p:'+p.id,p.title||'未命名',seen))];
  const add=iconAct('plus','新增曲線圖或表格',e=>{const b=e.currentTarget as HTMLElement,r=b.getBoundingClientRect(),p=this.current();openContextMenu([...(p&&this.active!=='table'?[{label:'加曲線到這張圖…',run:()=>openAddCurve(this.host,p.id,this.tabs.querySelector<HTMLElement>('.b-icon')??b)},'-' as const]:[]),...KINDS.map(([k,,name])=>({label:'新增'+name+(k==='smith'?'':'圖'),run:()=>this.add(k)})),'-',{label:'新增空白表格',run:()=>void this.fresh()}],r.left,r.top-(p?165:130),'新增')});refill(this.tabs,...list,add);
  for(const b of Array.from(this.arranged.children) as HTMLElement[])b.setAttribute('aria-pressed',String(b.dataset.k===this.windows.layout));this.arranged.hidden=!has;
  const t=this.tableNow;if(t){if(this.facts.firstChild!==t.facts)this.facts.replaceChildren(t.facts)}else this.facts.replaceChildren();
  this.nothing.hidden=has;if(!has)this.empty();this.on.changed();
 }
 private tab(k:string,text:string,seen:readonly string[]){
  const id=k.slice(2),chart=k[0]==='p',b=act('',()=>{this.windows.open(k);this.activate(k)},'b-tab'+(seen.includes(k)?' vis':''));b.append(icon(chart?'chart':'data'),el('span','',chart?plainText(text):text));b.setAttribute('aria-pressed',String(k===this.windows.active));b.title=chart?text+'\n連按兩下改名':text;b.dataset.k=k;
  const rename=()=>{const i=entry('曲線圖名稱',text,title=>{if(title.trim())this.host.dispatch({type:'plot-edit',plotId:id,patch:{title:title.trim()}})}),now=this.tabs.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`);if(!now)return;i.classList.add('b-tab-name');i.addEventListener('blur',()=>queueMicrotask(()=>this.sync()));now.replaceWith(i);i.focus();i.select()};if(chart)b.ondblclick=rename;
  b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();const h=this.host,items:MenuItem[]=chart?[{label:'改名',run:()=>rename()},{label:'複製這張圖',run:()=>{const n=h.newId();h.dispatch({type:'duplicate',id,newId:n},n)}},{label:'往前移',run:()=>{h.dispatch({type:'move',id,direction:-1})}},{label:'往後移',run:()=>{h.dispatch({type:'move',id,direction:1})}},'-',{label:'刪除',run:()=>{h.dispatch({type:'remove',id})}}]:[{label:'收起表格',run:()=>{this.windows.close(k);this.tables.get(id)?.dispose();this.tables.delete(id);this.sync()}}];openContextMenu(items,e.clientX,e.clientY-120,chart?'曲線圖分頁':'表格分頁')};return b;
 }
 private empty(){
  const has=this.host.sources().length>0;
  refill(this.nothing,el('div','b-empty',el('h2','',has?'選一個參數來畫':'把量測檔拖到這裡'),el('p','',has?'點左邊檔案下面的 S21 或任何一欄；連按兩下檔案看數值':'S1P 到 S16P、CSV、TXT、XLSX，也可以直接貼上 Excel 的數字'),
   el('div','b-actions',has?null:act('匯入量測檔',()=>press('file'),'b-primary'),has?null:act('示範資料',()=>void this.host.project.demo()),act('新增空白表格',()=>void this.fresh()))));
 }
 // ---- ribbon
 private settings(p:Plot,f:(s:Settings)=>void){const s=structuredClone(p.settings??defaults());f(s);this.host.dispatch({type:'plot-edit',plotId:p.id,patch:{settings:s}})}
 /** Which lines cross the plot; how they look is set in the details. */
 private grids(p:Plot,from:HTMLElement){
  const r=from.getBoundingClientRect(),a:Appearance=p.settings?.appearance??appearancePreset('standard'),one=(label:string,k:'x'|'left',level:'major'|'minor'):MenuItem=>{const g=gridOf(a,k,level);return {label,checked:g.on,run:()=>this.settings(p,s=>{s.appearance={...a,frame:a.frame??!a.open,axes:{...a.axes,[k]:{...a.axes?.[k],[level==='major'?'grid':'minorGrid']:{...g,on:!g.on}}}}})}};
  openContextMenu([one('主要水平格線','left','major'),one('主要垂直格線','x','major'),one('次要水平格線','left','minor'),one('次要垂直格線','x','minor'),'-',{label:'顏色、粗細與線型…',run:()=>{this.style('look','X 軸主格線')}}],r.left,r.bottom+4,'格線');
 }
 private number(text:string):number|undefined{const v=typedNumber(text);if(Number.isFinite(v))return v;this.host.report('請輸入數字');return undefined}
 ribbon():Group[]{
  const h=this.host,p=this.current(),none=!p?.traces.length&&'先畫一條曲線',data:Tool={icon:'list',text:'檔案清單',small:true,on:this.open.has('data'),run:()=>this.toggle('data')},files:Tool={icon:'imp',text:'匯入',run:()=>press('file')},t=this.tableNow;
  if(t)return [{name:'檔案',tools:[files,data]},...t.tools()];
  const kind=(k:Plot['kind']):Pick<Tool,'on'|'run'>=>({on:p?.kind===k,run:()=>{const q=this.current();if(!q){this.add(k);return}if(q.kind===k)return;if(q.traces.every(t=>!t.derivation&&!!h.parsed(t.sourceId)?.net))h.dispatch({type:'plot-edit',plotId:q.id,patch:{kind:k}});else this.add(k)}});
  const some=p?this.chosen.on(p):[],c=some.at(-1),cfg=p?.settings??defaults(),key=p?.kind==='xy'||!p?'appearance':'rfAppearance',a:Appearance=cfg[key]??appearancePreset('standard'),edit=(patch:TracePatch)=>{const q=this.current();if(q&&c)h.dispatch({type:'trace-edit',plotId:q.id,traceId:c.id,also:some.map(t=>t.id).filter(id=>id!==c.id),patch})};
  const look:readonly [readonly Field[],readonly Field[]]=[[
   {kind:'pick',label:'圖的字體',options:[...fontOptions,...(fontOptions.some(([k])=>k===a.font)?[]:[[a.font,'預設'] as const])],value:a.font,wide:112,off:!p&&'先新增曲線圖',run:v=>{if(p)this.settings(p,s=>{s[key]={...a,font:v as ChartFont}})}},
   {kind:'number',label:'圖的字級 (pt)',value:String(this.out.page.pt),off:!p&&'先新增曲線圖',run:v=>{const n=this.number(v),[lo,hi]=LIMITS.pt;if(n===undefined)return;if(n<lo||n>hi){h.report(`字級要在 ${lo} 到 ${hi} 之間`);return}this.out.set({pt:n});h.redraw()}}],[
   {kind:'pick',label:'曲線配色',options:[...(p&&!inkNow(p)?[['','自訂'] as const]:[]),...inkList()],value:p?inkNow(p):'bench',wide:76,off:none,run:v=>{if(p&&v)setInk(h,p,v as Ink)}},
   {kind:'pick',label:'圖例位置',options:[...LEGEND,...(cfg.legend==='bottom'&&!cfg.legendAuto?[['bottom','下方'] as const]:[])],value:cfg.legendAuto?'auto':cfg.legend,wide:78,off:none,run:v=>{if(p)this.settings(p,s=>setLegend(s,v))}}]];
  const line:readonly [readonly Field[],readonly Field[]]=[[
   {kind:'pick',label:'要改的曲線',options:p?.traces.map(t=>[t.id,plainText(t.name)] as const)??[],value:c?.id??'',wide:118,off:none,run:v=>{this.chosen.pick(v);if(this.open.has('style'))this.props.select();this.chartNow?.show();this.on.changed()}},{kind:'color',label:'曲線顏色',icon:'pen',value:c?.color??'#ffffff',off:none,run:v=>edit({color:v})}],[
   {kind:'pick',label:'曲線線型',options:[...DASH,...(DASH.some(([k])=>k===(c?.dash??''))?[]:[[c!.dash!,'自訂'] as const])],value:c?.dash??'',wide:68,off:none,run:v=>edit({dash:v})},{kind:'number',label:'曲線線寬',value:c?String(c.width??(cfg.tidy?TIDY_LINE:1.8)):'',off:none,run:v=>{const n=this.number(v);if(n!==undefined)edit({width:n})}},
   {kind:'pick',label:'曲線資料點',options:[['line','只畫線'],['both','線與點'],['points','只畫點'],...(p?.kind==='xy'?[['bars','長條'] as const]:[])],value:c?.display??'line',wide:70,off:none,run:v=>{if(p&&c)edit({display:v as NonNullable<typeof c.display>,...withPoints(c,v as NonNullable<typeof c.display>,h.curves(p).find(q=>q.id===c.id)?.points.length??0)})}}]];
  const flat=p&&p.kind!=='xy'?'只有直角座標圖可以用':none,source=c&&!c.derivation?c.sourceId:h.sources().at(-1)?.id;
  return [{name:'檔案',tools:[files,data,{icon:'data',text:'看數值',small:true,off:!source&&'先匯入量測檔',run:()=>{if(source)this.table(source)}}]},
   {name:'圖的種類',tools:KINDS.map(([k,i,text])=>({icon:i,text,...kind(k)}))},{name:'文字與配色',rows:look,panel:{icon:'text',text:'字體、配色與圖例',off:!p&&'先新增曲線圖',run:()=>{if(!this.open.has('style'))this.toggle('style')}}},{name:'曲線樣式',rows:line},
   {name:'加註',tools:[{icon:'chart',text:'加曲線',off:!p&&'先新增曲線圖',run:from=>{if(p)openAddCurve(h,p.id,from)}},{icon:'mark',text:'標記',on:this.drawing==='mark',off:none,run:()=>{if(this.drawing==='mark')this.pen(undefined);else if(this.style('marks'))this.pen('mark')}},{icon:'grid',text:'格線',small:true,off:flat,run:from=>{if(p)this.grids(p,from)}},{icon:'ref',text:'參考線',small:true,off:flat,run:()=>{if(p){this.settings(p,addLine(p,h.curves(p)));this.props.turn('refs')}}},{icon:'shape',text:'畫圖形',rare:true,on:!!this.drawing&&this.drawing!=='mark',off:flat,run:from=>{const r=from.getBoundingClientRect();if(this.drawing&&this.drawing!=='mark'){this.pen(undefined);return}openContextMenu([...DRAWN.map(([k,name])=>({label:name,run:()=>this.pen(k)})),'-',{label:'文字',run:()=>this.pen('text')}],r.left,r.bottom+4,'畫圖形')}},{icon:'inset',text:'局部放大',rare:true,off:flat,run:()=>{if(p){if(addInset(h,p,h.curves(p)))this.props.turn('inset');else h.report('放大框最多四個')}}}]},
   {name:'檢視',tools:[{icon:'form',text:'曲線圖細節',keep:true,key:'Ctrl U',on:this.open.has('style'),off:!p&&'先新增曲線圖',run:()=>this.toggle('style')},{icon:'box',text:'框選放大',small:true,on:this.boxing,off:flat,run:()=>this.box(!this.boxing)},{icon:'fit',text:'看全部',small:true,key:'Ctrl R',off:none,run:()=>{const q=this.current();if(q)seeAll(h,q)}},{icon:'file',text:'輸出版面',rare:true,on:this.paper,off:none,run:()=>{this.paper=!this.paper;this.redraw();this.on.changed()}}]},
   {name:'輸出',tools:[{icon:'view',text:'預覽',small:true,off:none,run:()=>this.preview()},{icon:'copy',text:'複製圖片',small:true,key:'Ctrl J',off:none,run:()=>void this.copy()},{icon:'exp',text:'輸出',key:'Ctrl G',off:none,main:true,run:()=>this.export()}],rows:[[{kind:'pick',label:'輸出格式',options:FIGURE_FILES,value:this.out.page.format,wide:82,run:v=>{this.out.set({format:v as Page['format']});h.redraw()}}],this.out.page.format==='png'?[{kind:'pick',label:'輸出解析度',options:DPI.map(n=>[String(n),n+' dpi'] as const),value:String(this.out.page.dpi),wide:82,run:v=>{this.out.set({dpi:Number(v) as Page['dpi']});h.redraw()}}]:[]]}];
 }
 /** Keys known from Origin. */
 key(e:KeyboardEvent):boolean{
  const k=e.key.toLowerCase();if(e.key==='F6'){this.windows.next(e.shiftKey?-1:1);return true}if(e.key==='Escape'&&(this.boxing||this.drawing)){this.box(false);return true}
  if(this.tableNow){if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&(k==='f'||k==='h')){this.tableNow.find(k==='h');return true}if(e.key==='F11'||e.altKey&&e.key==='F1'){this.tableNow.plot();return true}return false}
  const p=this.current();if((e.key==='Delete'||e.key==='Backspace')&&p)return !!this.chartNow?.cut();if(e.key==='Escape'&&p)return !!this.chartNow?.drop();const way={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];if(way&&p&&!e.altKey&&!e.ctrlKey&&!e.metaKey)return !!this.chartNow?.step(way[0],way[1],e.shiftKey);if(!p||!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey)return false;
  if(k==='r')seeAll(this.host,p);else if(k==='i')this.chartNow?.zoom(.8);else if(k==='m')this.chartNow?.zoom(1.25);else if(k==='j')void this.copy(p);else if(k==='g')this.export();else if(k==='u')this.toggle('style');else return false;return true;
 }
}
