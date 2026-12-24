import {act,byId,el,glyph} from './dom';
import type {BenchHost} from './host';
import {CurveTool} from './data/curve-tool';
import {FitTool} from './data/fit-tool';
import {BudgetTool} from './rf/budget';
import {ComponentTool} from './rf/component';
import {FilterTool} from './rf/filter';
import type {RfTool} from './rf/frame';
import {LimitsTool} from './rf/limits';
import {LineTool} from './rf/line';
import {NoiseTool} from './rf/noise';
/** One entry per tool. On the shared network page `sections` names the headings that belong to it,
 * `fields` how many of the source/sample/format fields it uses and `buttons` its own commands. */
export interface Tool {name:string;words:string;tool:number;sections?:RegExp;fields?:number;buttons?:readonly string[];icon:string;/** A tool with its own page instead of a part of the shared panel. */make?:(host:BenchHost,chart:()=>void)=>RfTool}
/** The full calibration panels, for what the calibration page does not offer (SOLR, stored kits, reports). */
export const ADVANCED:readonly Tool[]=[
 {name:'SOLT 詳細',words:'短路 開路 匹配 直通',tool:1,icon:''},{name:'單線 TRL 詳細',words:'直通 反射 傳輸線',tool:2,icon:''},{name:'多線 TRL 詳細',words:'multiline 傳輸線',tool:3,icon:''},
 {name:'SOL 詳細',words:'單埠 一埠',tool:4,icon:''},{name:'四埠與 SOLR',words:'四埠 SOLT SOLR',tool:0,sections:/^(成熟校正結果|四埠 (SOLT|TRL))/,icon:''},{name:'校正件萃取詳細',words:'cal kit C0 L0 延遲',tool:5,icon:''},{name:'TRL 設計詳細',words:'線長 設計',tool:6,icon:''},{name:'PCB 標準',words:'標準件 模型 S1P',tool:7,icon:''},
];
export const ANALYSES:readonly Tool[]=[
 {name:'曲線運算',words:'平滑 微分 積分 基線 重採樣 頻譜 FFT 峰值 帶寬 延遲 相減 誤差 比較 smooth peak bandwidth',tool:-1,make:(h,chart)=>new CurveTool(h,chart),icon:'M3 3v18h18M6 15c3-11 5-11 7-5s4 4 7-5M7 19h4M16 17v4M14 19h4'},
 {name:'曲線擬合',words:'fit 回歸 公式 高斯 指數 直線 斜率 regression',tool:-1,make:(h,chart)=>new FitTool(h,chart),icon:'M3 3v18h18M6 17l1 0M9 12.500l1 0M12.500 11l1 0M16 6.500l1 0M5 18.500C10 15 14 11 20 4'},
 {name:'規格判定',words:'limit spec 合格 不合格 限制線 報告',tool:-1,make:h=>new LimitsTool(h),icon:'M3 4h18M3 4v16h18M3 13c4 0 5 5 8 5s4-9 10-9M14 5l2 2 4-4'},
 {name:'濾波器指標',words:'filter 帶寬 漣波 插入損耗 帶外抑制 bandwidth',tool:-1,make:h=>new FilterTool(h),icon:'M3 3v18h18M4 19c4 0 3-12 6-12h4c3 0 2 12 6 12'},
 {name:'元件模型',words:'電感 電容 Q 自振 SRF inductor capacitor',tool:-1,make:h=>new ComponentTool(h),icon:'M1 12h3a2.500 2.500 0 0 1 5 0a2.500 2.500 0 0 1 5 0a2.500 2.500 0 0 1 5 0h4M4 12v7h5M14 19h5v-7M10 16.500v5M13 16.500v5'},
 {name:'雜訊圓',words:'noise figure NF 低雜訊放大器 LNA 增益圓',tool:-1,make:h=>new NoiseTool(h),icon:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M6 12a4.500 4.500 0 1 0 9 0a4.500 4.500 0 1 0-9 0M9 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0'},
 {name:'串接預算',words:'budget cascade 接收機 IIP3 OIP3 雜訊指數 friis',tool:-1,make:h=>new BudgetTool(h),icon:'M1 8h4M5 4v8l6-4zM11 8h3M14 5h6v6h-6zM20 8h3M4 20v-3M10 20v-5M16 20v-2M22 20v-4'},
 {name:'線路尺寸',words:'microstrip 微帶線 帶線 CPW 共面波導 50 歐姆 線寬 calculator',tool:-1,make:h=>new LineTool(h),icon:'M2 11h20v7H2zM8 8h8v3H8zM2 20.500h20M8 5h8M8 3.500v3M16 3.500v3'},
 {name:'穩定度',words:'K μ stability 二埠',tool:0,sections:/^(二埠穩定度|增益與穩定度)/,fields:2,buttons:['analysisStabilitySweep','analysisPlotStability'],icon:'M4 14a8 8 0 1 0 16 0a8 8 0 1 0-16 0M15 5a4 4 0 1 0 6 3'},
 {name:'增益與匹配',words:'gain GT MAG MSG 阻抗匹配 L 型 match',tool:0,sections:/^(增益與穩定度|源／負載匹配|L 型)/,fields:2,buttons:['analysisGainSweep','analysisPlotGain'],icon:'M3 3v18h18M4 9c6 0 11 3 15 8'},
 {name:'時域',words:'TDR gating 時間 閘',tool:0,sections:/^時域分析/,fields:1,icon:'M2 13h6l2-6 3 12 2-6h7'},
 {name:'串接與扣除',words:'cascade 串接 運算',tool:9,icon:'M2 9h5v6H2zM9.500 9h5v6h-5zM17 9h5v6h-5zM7 12h2.500M14.500 12H17'},
 {name:'去嵌入',words:'2xThru fixture deembed 夾具',tool:10,icon:'M3 7h5v10H3zM16 7h5v10h-5zM10 12h4M8 12h1M15 12h1'},
 {name:'傳輸線',words:'特性阻抗 損耗 介電 line',tool:8,icon:'M2 14h20v5H2zM8 11h8v3H8z'},
 {name:'參考阻抗',words:'renormalize 阻抗 更換 Z0',tool:0,sections:/^Reference Impedance/,fields:1,icon:'M4 8h15l-4-4M20 16H5l4 4'},
 {name:'差模與共模',words:'mixed mode 差動 埠序',tool:0,sections:/^四埠埠序/,fields:1,icon:'M2 9c4-5 6-5 10 0s6 5 10 0M2 16c4 5 6 5 10 0s6-5 10 0'},
 {name:'矩陣數值',words:'S 參數 Z Y ABCD T 轉換',tool:0,sections:/^複數矩陣/,fields:3,buttons:['analysisExport','analysisSweep','analysisTouchstone'],icon:'M7 4H4v16h3M17 4h3v16h-3M8 9h2M14 9h2M8 15h2M14 15h2'},
];
/** Hosts the existing calibration and analysis panels, one tool at a time. */
export class ToolsPage {
 readonly root=el('section','b-page b-tools-page');private readonly home=el('div','b-home');private readonly head=el('div','b-tool-head');private readonly body=el('div','b-tool-body');
 private readonly panel=byId('rfAnalysisPanel');private shown?:Tool;private readonly own=el('div','b-tool-own');private readonly made=new Map<Tool,RfTool>();private readonly missing=el('p','b-note b-missing');private readonly current:Record<'cal'|'analysis',Tool|undefined>={cal:ADVANCED[0],analysis:undefined};
 constructor(private readonly host:BenchHost,private readonly chart:()=>void){
  this.body.append(this.panel,this.missing);this.root.append(this.head,this.home,this.body,this.own);
  const grid=el('div','b-home-grid');for(const t of ANALYSES){const b=act('',()=>this.open('analysis',t),'b-home-item');b.append(glyph(t.icon),el('span','',t.name));grid.append(b)}
  // Results are written anew for every sample, so the selection is applied again.
  new MutationObserver(()=>{const t=this.shown;if(t)this.narrow(t)}).observe(this.panel,{childList:true,subtree:true});
  this.home.append(el('h1','','要算什麼？'),grid);
 }
 open(mode:'cal'|'analysis',tool?:Tool|null){
  if(tool!==undefined)this.current[mode]=tool??undefined;
  const t=this.current[mode];this.home.hidden=mode==='cal'||!!t;this.body.hidden=!t||!!t.make;this.own.hidden=!t?.make;this.head.hidden=!t;
  if(!t)return;
  const tabs=mode==='cal'?ADVANCED.map(c=>{const b=act(c.name,()=>this.open('cal',c),'b-tab');b.setAttribute('aria-pressed',String(c===t));return b}):[act('全部分析',()=>this.open('analysis',null),'b-tab'),el('h2','',t.name)];
  this.head.replaceChildren(...tabs);
  if(t.make){this.shown=undefined;let v=this.made.get(t);if(!v)this.made.set(t,v=t.make(this.host,this.chart));this.own.replaceChildren(v.root);v.open();return}
  const launch=this.panel.querySelector<HTMLButtonElement>(`.analysis-launch [data-tool="${t.tool}"]`);if(launch&&launch.getAttribute('aria-pressed')!=='true')launch.click();
  this.missing.textContent='';this.shown=t;this.narrow(t);this.body.scrollTop=0;
 }
 /** Files came or went while a tool is on screen. */
 update(){const t=this.current.analysis;if(t?.make&&!this.root.hidden&&!this.own.hidden&&!this.own.contains(document.activeElement?.closest('input')??null))this.made.get(t)?.open()}
 private narrow(t:Tool){
  for(const n of Array.from(this.panel.querySelectorAll('.b-aside')))n.classList.remove('b-aside');
  const want=t.sections;if(!want)return;
  const heading=(n:Element)=>n.matches('details')?n.querySelector(':scope > summary'):n.matches('h3')?n:null,hasHeading=(n:Element)=>!!n.querySelector('h3,details > summary');
  // Whatever follows a heading belongs to it, down to the next heading in the same block.
  const visit=(block:Element,own:boolean):boolean=>{let on=own,any=false;for(const c of Array.from(block.children)){
   const h=heading(c);let keep:boolean;if(h){keep=want.test((h.textContent??'').trim());if(c===h)on=keep}else keep=hasHeading(c)?visit(c,on):on;
   c.classList.toggle('b-aside',!keep);any||=keep}return any};
  for(const block of Array.from(this.panel.querySelectorAll(':scope > .analysis-card, :scope > .analysis-grid')))block.classList.toggle('b-aside',!visit(block,false));
  const row=byId('analysisExport').parentElement!;let field=0;
  for(const c of Array.from(row.children))c.classList.toggle('b-aside',c.matches('label')?field++>=(t.fields??0):!t.buttons?.includes(c.id));
  row.classList.toggle('b-aside',!t.fields);byId('analysisMeta').classList.toggle('b-aside',!t.fields);
  // A tool that hides itself for the chosen file would otherwise leave an empty page.
  const usable=Array.from(this.panel.querySelectorAll('h3,details > summary')).some(h=>want.test((h.textContent??'').trim())&&!h.closest('[hidden],.b-aside,.studio-off'));
  this.missing.textContent=usable||!byId<HTMLSelectElement>('analysisSource').options.length?'':'這個檔案不適用。'+(t.name==='差模與共模'?'差模與共模需要 S4P 檔。':'請換一個檔案。');
 }
}
