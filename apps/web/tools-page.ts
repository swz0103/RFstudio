import {CURVE_OPS} from '../../packages/app/curve-tool';
import type {AnalysisPage,AnalysisPart} from './analysis';
import {el,refill} from './dom';
import {chainRows} from './diagram/chain';
import type {Group} from './frame/ribbon';
import type {BenchHost} from './host';
import {CurveTool,startCurve} from './data/curve-tool';
import {FitTool} from './data/fit-tool';
import {BudgetTool,loadBudget} from './rf/budget';
import {ComponentTool} from './rf/component';
import {FilterTool} from './rf/filter';
import type {RfTool} from './rf/frame';
import {ANALYSIS_HELP} from './rf/help';
import {keepIn} from './rf/kept';
import {CascadeTool,CompareTool} from './rf/cascade';
import {GainTool} from './rf/gain';
import {LineExtractTool} from './rf/line-extract';
import {matchLoad,MatchTool} from './rf/match';
import {MatrixTool} from './rf/matrix';
import {MixedModeTool} from './rf/mixed-mode';
import {StabilityTool} from './rf/stability';
import {TimeTool} from './rf/time';
import {LimitsTool} from './rf/limits';
import {SpreadTool} from './rf/spread';
import {LineTool} from './rf/line';
import {NoiseTool} from './rf/noise';
/** Where a tool can lead: its result as a chart or another tool. */
export interface Ways{chart():void;tool(name:string):void}
export interface Analysis{readonly name:string;readonly words:string;readonly icon:string;readonly make:(host:BenchHost,go:Ways)=>RfTool}
export const ANALYSES:readonly Analysis[]=[
 {name:'曲線處理',words:'平滑 微分 積分 基線 重採樣 頻譜 FFT 峰值 帶寬 延遲 相減 誤差 比較 smooth peak bandwidth',make:(h,go)=>new CurveTool(h,go.chart),icon:'M3 3v18h18M6 15c3-11 5-11 7-5s4 4 7-5M7 19h4M16 17v4M14 19h4'},
 {name:'公式擬合',words:'fit 回歸 公式 高斯 指數 直線 斜率 regression',make:(h,go)=>new FitTool(h,go.chart),icon:'M3 3v18h18M6 17l1 0M9 12.500l1 0M12.500 11l1 0M16 6.500l1 0M5 18.500C10 15 14 11 20 4'},
 {name:'規格檢查',words:'limit spec 合格 不合格 限制線 報告',make:(h,go)=>new LimitsTool(h,go.chart),icon:'M3 4h18M3 4v16h18M3 13c4 0 5 5 8 5s4-9 10-9M14 5l2 2 4-4'},
 {name:'批次統計',words:'最大 最小 中位數 範圍 一致性 良率 包絡 envelope spread statistics',make:(h,go)=>new SpreadTool(h,go.chart),icon:'M3 3v18h18M4 9c5-5 11 1 17-4M4 17c5-3 11 3 17-2M4 13c5-4 11 2 17-3'},
 {name:'濾波器',words:'filter 帶寬 漣波 插入損耗 帶外抑制 bandwidth',make:(h,go)=>new FilterTool(h,go.chart),icon:'M3 3v18h18M4 19c4 0 3-12 6-12h4c3 0 2 12 6 12'},
 {name:'電容與電感',words:'電感 電容 Q 自振 SRF inductor capacitor',make:(h,go)=>new ComponentTool(h,go.chart),icon:'M1 12h3a2.500 2.500 0 0 1 5 0a2.500 2.500 0 0 1 5 0a2.500 2.500 0 0 1 5 0h4M4 12v7h5M14 19h5v-7M10 16.500v5M13 16.500v5'},
 {name:'低雜訊匹配',words:'noise figure NF 低雜訊放大器 LNA 增益圓',make:h=>new NoiseTool(h),icon:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M6 12a4.500 4.500 0 1 0 9 0a4.500 4.500 0 1 0-9 0M9 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0'},
 {name:'系統增益與雜訊',words:'budget cascade 接收機 IIP3 OIP3 雜訊指數 friis',make:h=>new BudgetTool(h),icon:'M1 8h4M5 4v8l6-4zM11 8h3M14 5h6v6h-6zM20 8h3M4 20v-3M10 20v-5M16 20v-2M22 20v-4'},
 {name:'線寬計算',words:'microstrip 微帶線 帶線 CPW 共面波導 50 歐姆 線寬 calculator',make:(h,go)=>new LineTool(h,go.chart),icon:'M2 11h20v7H2zM8 8h8v3H8zM2 20.500h20M8 5h8M8 3.500v3M16 3.500v3'},
 {name:'穩定度',words:'K μ stability 二埠 振盪 穩定圓',make:(h,go)=>new StabilityTool(h,go.chart),icon:'M4 14a8 8 0 1 0 16 0a8 8 0 1 0-16 0M15 5a4 4 0 1 0 6 3'},
 {name:'最大增益',words:'gain GT MAG MSG 共軛匹配 match',make:(h,go)=>new GainTool(h,go.chart,q=>{matchLoad(q);go.tool('阻抗匹配')}),icon:'M3 3v18h18M4 9c6 0 11 3 15 8'},
 {name:'阻抗匹配',words:'阻抗匹配 L 型 電感 電容 matching network',make:(h,go)=>new MatchTool(h,go.chart),icon:'M2 7h5M7 7a2 2 0 0 1 4 0a2 2 0 0 1 4 0M15 7h7M18 7v4M14.500 11h7M14.500 14h7M18 14v4M15.500 18h5'},
 {name:'時域 TDR',words:'TDR gating 時間 閘 沿線阻抗 步階',make:(h,go)=>new TimeTool(h,go.chart),icon:'M2 13h6l2-6 3 12 2-6h7'},
 {name:'S 參數串接',words:'cascade 級聯 相接',make:(h,go)=>new CascadeTool(h,go.chart),icon:'M2 9h5v6H2zM9.500 9h5v6h-5zM17 9h5v6h-5zM7 12h2.500M14.500 12H17'},
 {name:'檔案比對',words:'verify 驗證 差異 誤差 對照',make:(h,go)=>new CompareTool(h,go.chart),icon:'M3 6h8M3 12h8M3 18h8M14 6l3 3 4-5M14 15l6 5M20 15l-6 5'},
 {name:'傳輸線',words:'特性阻抗 損耗 介電 RLGC line',make:(h,go)=>new LineExtractTool(h,go.chart),icon:'M2 14h20v5H2zM8 11h8v3H8z'},
 {name:'差動 S 參數',words:'mixed mode 差動 埠序 S4P',make:(h,go)=>new MixedModeTool(h,go.chart),icon:'M2 9c4-5 6-5 10 0s6 5 10 0M2 16c4 5 6 5 10 0s6-5 10 0'},
 {name:'參數轉換',words:'S 參數 Z Y ABCD 轉換 touchstone 參考阻抗 更換 Z0 renormalize',make:(h,go)=>new MatrixTool(h,go.chart),icon:'M7 4H4v16h3M17 4h3v16h-3M8 9h2M14 9h2M8 15h2M14 15h2'},
];
/** The tools by what they are for, in the order of the ribbon and of the first page. */
export const TOOLS:readonly (readonly [string,readonly string[]])[]=[['元件特性',['電容與電感','傳輸線','濾波器','時域 TDR','參數轉換']],['電路設計',['阻抗匹配','線寬計算','S 參數串接','系統增益與雜訊']],['放大器與差動',['穩定度','最大增益','低雜訊匹配','差動 S 參數']],['資料處理',['規格檢查','檔案比對','批次統計','曲線處理','公式擬合']]];
/** The analyses: chosen in the ribbon, one at a time on the page. */
class ToolsPage implements AnalysisPage {
 readonly root=el('section','b-page b-tools-page');private readonly own=el('div','b-tool-own');private readonly made=new Map<Analysis,RfTool>();private analysis:Analysis=ANALYSES.find(t=>t.name===TOOLS[0]![1][0])!;
 constructor(private readonly host:BenchHost,private readonly go:Omit<Ways,'tool'>,private readonly changed:()=>void){
  keepIn(host);this.root.append(this.own);
  // A file dropped on a tool is meant for it.
  this.root.addEventListener('drop',e=>{if(e.dataTransfer?.types.includes('Files'))this.made.get(this.analysis)?.expect()});
 }
 /** An analysis by name, or the one shown last. */
 open(which?:Analysis|string){
  if(which!==undefined)this.analysis=(typeof which==='string'?ANALYSES.find(t=>t.name===which):which)??this.analysis;
  const t=this.analysis;let v=this.made.get(t);if(!v){this.made.set(t,v=t.make(this.host,{...this.go,tool:n=>this.open(n)}));v.label=t.name}refill(this.own,v.root);this.root.setAttribute('aria-label',t.name);v.forget();v.open();this.changed();
 }
 get name(){return this.analysis.name}
 ribbon():Group[]{return TOOLS.map(([name,list])=>({name,many:true,tools:list.map(n=>{const t=ANALYSES.find(a=>a.name===n)!;return {icon:t.icon,text:n,on:t===this.analysis,run:()=>this.open(t)}})}))}
 paste(text:string){this.made.get(this.analysis)?.paste(text)}
 receive(ids:readonly string[]){this.made.get(this.analysis)?.receive(ids)}
 /** Opens an analysis with these files in it. */
 take(name:string,ids:readonly string[]){this.open(name);this.made.get(this.analysis)?.showFiles(ids)}
 /** Files came or went while a tool is on screen. */
 update(){if(!this.root.hidden&&!this.own.contains(document.activeElement?.closest('input')??null))this.made.get(this.analysis)?.open()}
}
export const ANALYSIS:AnalysisPart={
 groups:TOOLS,tools:ANALYSES,curves:CURVE_OPS,help:ANALYSIS_HELP,
 page:(host,chart,changed)=>new ToolsPage(host,{chart},changed),
 curve(page,op,file){startCurve(op,file);page.open('曲線處理')},
 budget(page,r){loadBudget(chainRows(r.chain));page.open('系統增益與雜訊')},
};
