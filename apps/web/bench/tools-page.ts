import {act,byId,el,glyph} from './dom';
import type {BenchHost} from './host';
import {CurveTool} from './data/curve-tool';
import {FitTool} from './data/fit-tool';
import {BudgetTool} from './rf/budget';
import {ComponentTool} from './rf/component';
import {FilterTool} from './rf/filter';
import type {RfTool} from './rf/frame';
import {CascadeTool,CompareTool} from './rf/cascade';
import {GainTool} from './rf/gain';
import {LineExtractTool} from './rf/line-extract';
import {matchLoad,MatchTool} from './rf/match';
import {MatrixTool} from './rf/matrix';
import {MixedModeTool} from './rf/mixed-mode';
import {RenormalizeTool} from './rf/renormalize';
import {StabilityTool} from './rf/stability';
import {TimeTool} from './rf/time';
import {LimitsTool} from './rf/limits';
import {LineTool} from './rf/line';
import {NoiseTool} from './rf/noise';
/** Where a tool can lead: its result as a chart, another tool, or a method of the calibration page. */
export interface Ways{chart():void;tool(name:string):void;calibrate(family:string):void}
export interface Analysis{readonly name:string;readonly words:string;readonly icon:string;readonly make?:(host:BenchHost,go:Ways)=>RfTool;/** Lives on the calibration page. */readonly link?:string}
/** A part of the shared calibration panel. `sections` names the headings that belong to it. */
export interface Panel{readonly name:string;readonly words:string;readonly tool:number;readonly sections?:RegExp}
/** The full calibration panels, for what the calibration page does not offer (SOLR, stored kits, reports). */
export const ADVANCED:readonly Panel[]=[
 {name:'SOLT 詳細',words:'短路 開路 匹配 直通',tool:1},{name:'單線 TRL 詳細',words:'直通 反射 傳輸線',tool:2},{name:'多線 TRL 詳細',words:'multiline 傳輸線',tool:3},
 {name:'SOL 詳細',words:'單埠 一埠',tool:4},{name:'四埠與 SOLR',words:'四埠 SOLT SOLR',tool:0,sections:/^(成熟校正結果|四埠 (SOLT|TRL))/},{name:'校正件萃取詳細',words:'cal kit C0 L0 延遲',tool:5},{name:'TRL 設計詳細',words:'線長 設計',tool:6},{name:'PCB 標準',words:'標準件 模型 S1P',tool:7},
];
export const ANALYSES:readonly Analysis[]=[
 {name:'曲線運算',words:'平滑 微分 積分 基線 重採樣 頻譜 FFT 峰值 帶寬 延遲 相減 誤差 比較 smooth peak bandwidth',make:(h,go)=>new CurveTool(h,go.chart),icon:'M3 3v18h18M6 15c3-11 5-11 7-5s4 4 7-5M7 19h4M16 17v4M14 19h4'},
 {name:'曲線擬合',words:'fit 回歸 公式 高斯 指數 直線 斜率 regression',make:(h,go)=>new FitTool(h,go.chart),icon:'M3 3v18h18M6 17l1 0M9 12.500l1 0M12.500 11l1 0M16 6.500l1 0M5 18.500C10 15 14 11 20 4'},
 {name:'規格判定',words:'limit spec 合格 不合格 限制線 報告',make:h=>new LimitsTool(h),icon:'M3 4h18M3 4v16h18M3 13c4 0 5 5 8 5s4-9 10-9M14 5l2 2 4-4'},
 {name:'濾波器指標',words:'filter 帶寬 漣波 插入損耗 帶外抑制 bandwidth',make:h=>new FilterTool(h),icon:'M3 3v18h18M4 19c4 0 3-12 6-12h4c3 0 2 12 6 12'},
 {name:'元件模型',words:'電感 電容 Q 自振 SRF inductor capacitor',make:h=>new ComponentTool(h),icon:'M1 12h3a2.500 2.500 0 0 1 5 0a2.500 2.500 0 0 1 5 0a2.500 2.500 0 0 1 5 0h4M4 12v7h5M14 19h5v-7M10 16.500v5M13 16.500v5'},
 {name:'雜訊圓',words:'noise figure NF 低雜訊放大器 LNA 增益圓',make:h=>new NoiseTool(h),icon:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M6 12a4.500 4.500 0 1 0 9 0a4.500 4.500 0 1 0-9 0M9 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0'},
 {name:'串接預算',words:'budget cascade 接收機 IIP3 OIP3 雜訊指數 friis',make:h=>new BudgetTool(h),icon:'M1 8h4M5 4v8l6-4zM11 8h3M14 5h6v6h-6zM20 8h3M4 20v-3M10 20v-5M16 20v-2M22 20v-4'},
 {name:'線路尺寸',words:'microstrip 微帶線 帶線 CPW 共面波導 50 歐姆 線寬 calculator',make:h=>new LineTool(h),icon:'M2 11h20v7H2zM8 8h8v3H8zM2 20.500h20M8 5h8M8 3.500v3M16 3.500v3'},
 {name:'穩定度',words:'K μ stability 二埠 振盪 穩定圓',make:(h,go)=>new StabilityTool(h,go.chart),icon:'M4 14a8 8 0 1 0 16 0a8 8 0 1 0-16 0M15 5a4 4 0 1 0 6 3'},
 {name:'增益與匹配',words:'gain GT MAG MSG 共軛匹配 match',make:(h,go)=>new GainTool(h,go.chart,q=>{matchLoad(q);go.tool('匹配電路')}),icon:'M3 3v18h18M4 9c6 0 11 3 15 8'},
 {name:'匹配電路',words:'阻抗匹配 L 型 電感 電容 matching network',make:(h,go)=>new MatchTool(h,go.chart),icon:'M2 7h5M7 7a2 2 0 0 1 4 0a2 2 0 0 1 4 0M15 7h7M18 7v4M14.500 11h7M14.500 14h7M18 14v4M15.500 18h5'},
 {name:'時域',words:'TDR gating 時間 閘 沿線阻抗 步階',make:(h,go)=>new TimeTool(h,go.chart),icon:'M2 13h6l2-6 3 12 2-6h7'},
 {name:'串接',words:'cascade 級聯 相接',make:(h,go)=>new CascadeTool(h,go.chart),icon:'M2 9h5v6H2zM9.500 9h5v6h-5zM17 9h5v6h-5zM7 12h2.500M14.500 12H17'},
 {name:'去嵌入',words:'2xThru fixture deembed 夾具 扣除治具',link:'split',icon:'M3 7h5v10H3zM16 7h5v10h-5zM10 12h4M8 12h1M15 12h1'},
 {name:'兩檔比較',words:'verify 驗證 差異 誤差 對照',make:(h,go)=>new CompareTool(h,go.chart),icon:'M3 6h8M3 12h8M3 18h8M14 6l3 3 4-5M14 15l6 5M20 15l-6 5'},
 {name:'傳輸線',words:'特性阻抗 損耗 介電 RLGC line',make:(h,go)=>new LineExtractTool(h,go.chart),icon:'M2 14h20v5H2zM8 11h8v3H8z'},
 {name:'參考阻抗',words:'renormalize 阻抗 更換 Z0',make:(h,go)=>new RenormalizeTool(h,go.chart),icon:'M4 8h15l-4-4M20 16H5l4 4'},
 {name:'差模與共模',words:'mixed mode 差動 埠序 S4P',make:(h,go)=>new MixedModeTool(h,go.chart),icon:'M2 9c4-5 6-5 10 0s6 5 10 0M2 16c4 5 6 5 10 0s6-5 10 0'},
 {name:'矩陣數值',words:'S 參數 Z Y ABCD 轉換 touchstone',make:(h,go)=>new MatrixTool(h,go.chart),icon:'M7 4H4v16h3M17 4h3v16h-3M8 9h2M14 9h2M8 15h2M14 15h2'},
];
/** The analyses, each on its own page, and the full calibration panels, one at a time. */
export class ToolsPage {
 readonly root=el('section','b-page b-tools-page');private readonly home=el('div','b-home');private readonly head=el('div','b-tool-head');private readonly body=el('div','b-tool-body');private readonly own=el('div','b-tool-own');
 private readonly panel=byId('rfAnalysisPanel');private readonly made=new Map<Analysis,RfTool>();private analysis?:Analysis|undefined;private part:Panel=ADVANCED[0];
 constructor(private readonly host:BenchHost,private readonly go:Omit<Ways,'tool'>){
  this.body.append(this.panel);this.root.append(this.head,this.home,this.body,this.own);
  const grid=el('div','b-home-grid');for(const t of ANALYSES){const b=act('',()=>this.open(t),'b-home-item');b.append(glyph(t.icon),el('span','',t.name));grid.append(b)}
  this.home.append(el('h1','','要算什麼？'),grid);
  // The panels write their results anew, so the selection is applied again.
  new MutationObserver(()=>{if(!this.body.hidden)this.narrow()}).observe(this.panel,{childList:true,subtree:true});
 }
 /** An analysis by name, the list of all of them (null), or the one shown last. */
 open(which?:Analysis|string|null){
  if(which!==undefined)this.analysis=which===null?undefined:typeof which==='string'?ANALYSES.find(t=>t.name===which):which;
  const t=this.analysis;if(t?.link){this.analysis=undefined;this.show('home');this.go.calibrate(t.link);return}
  this.show(t?'own':'home');if(!t?.make)return;
  this.head.replaceChildren(act('全部分析',()=>this.open(null),'b-tab'),el('h2','',t.name));
  let v=this.made.get(t);if(!v)this.made.set(t,v=t.make(this.host,{...this.go,tool:n=>this.open(n)}));this.own.replaceChildren(v.root);v.open();
 }
 /** One of the full calibration panels. */
 calibration(part:Panel=this.part){
  this.part=part;this.show('body');this.head.replaceChildren(...ADVANCED.map(c=>{const b=act(c.name,()=>this.calibration(c),'b-tab');b.setAttribute('aria-pressed',String(c===part));return b}));
  const launch=this.panel.querySelector<HTMLButtonElement>(`.analysis-launch [data-tool="${part.tool}"]`);if(launch&&launch.getAttribute('aria-pressed')!=='true')launch.click();
  this.narrow();this.body.scrollTop=0;
 }
 private show(area:'home'|'own'|'body'){this.home.hidden=area!=='home';this.own.hidden=area!=='own';this.body.hidden=area!=='body';this.head.hidden=area==='home'}
 /** Files came or went while a tool is on screen. */
 update(){const t=this.analysis;if(t&&!this.root.hidden&&!this.own.hidden&&!this.own.contains(document.activeElement?.closest('input')??null))this.made.get(t)?.open()}
 /** Leaves only the sections of the chosen part: whatever follows a heading belongs to it, down to the next heading in the same block. */
 private narrow(){
  for(const n of Array.from(this.panel.querySelectorAll('.b-aside')))n.classList.remove('b-aside');
  const want=this.part.sections;if(!want)return;
  const heading=(n:Element)=>n.matches('details')?n.querySelector(':scope > summary'):n.matches('h3')?n:null,hasHeading=(n:Element)=>!!n.querySelector('h3,details > summary');
  const visit=(block:Element,own:boolean):boolean=>{let on=own,any=false;for(const c of Array.from(block.children)){
   const h=heading(c);let keep:boolean;if(h){keep=want.test((h.textContent??'').trim());if(c===h)on=keep}else keep=hasHeading(c)?visit(c,on):on;
   c.classList.toggle('b-aside',!keep);any||=keep}return any};
  for(const block of Array.from(this.panel.querySelectorAll(':scope > .analysis-card, :scope > .analysis-grid')))block.classList.toggle('b-aside',!visit(block,false));
  byId('analysisExport').parentElement!.classList.add('b-aside');byId('analysisMeta').classList.add('b-aside');
 }
}
