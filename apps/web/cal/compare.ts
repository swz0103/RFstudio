import type {Comparison,Compared,Entry} from '../../../packages/calibration/compare';
import {PASS,SMOOTH} from '../../../packages/calibration/line-check';
import type {SeriesPart} from '../../../packages/calibration/series-part';
import {bands,outcomeNetwork,type Outcome} from '../../../packages/calibration/workflow';
import type {Curve} from '../../../packages/chart/multi';
import {benchPalette} from '../../../packages/model/origin-style';
import {act,el,refill} from '../dom';
import type {BenchHost} from '../host';
import {dbFloor,FigureView} from './figure-view';
import {compareSteps} from './formulas';
import {magnitudeCurve} from './result';
/** A method the files allow, with what it takes for granted and the way to use it on the page. */
export interface Choice extends Entry{readonly name:string;readonly assumes:string;readonly use:()=>void}
export interface Lack{readonly name:string;readonly why:string}
/** A number with its unit in steps of a thousand. */
export function quantity(v:number,unit:string,digits=4):string{
 if(!Number.isFinite(v))return '—';const steps=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p'],[1e-15,'f']] as const,[by,letter]=steps.find(([s])=>Math.abs(v)>=s*.99995)??(v?steps[8]:steps[3]);
 return `${Number((v/by).toPrecision(digits))}`.replace('-','−')+' '+letter+unit;
}
/** Resistances stay in ohms, however small they are. */
export const ohms=(v:number)=>v.toFixed(Math.abs(v)<10?2:1).replace('-','−')+' Ω';
/** A load whose reactance is an inductance comes out with a capacitance below zero. */
export const loadText=(l:{readonly ohms:number;readonly farads:number},digits=3)=>`${ohms(l.ohms)} 並聯 ${quantity(l.farads,'F',digits)}${l.farads<0?'（偏電感）':''}`;
export const partCells=(p:SeriesPart|undefined):string[]=>p?[p.farads===undefined?'—':quantity(p.farads,'F'),quantity(p.henries,'H'),ohms(p.ohms)]:['—','—','—'];
const percent=(v:number)=>v<1e-4?'小於 0.01 %':`${Number((v*100).toPrecision(2))} %`,giga=(hz:number)=>`${Number((hz/1e9).toPrecision(3))} GHz`;
/** Where a method stops being checked, in the words used everywhere. */
export const limitText=(c:Compared|undefined):string=>!c?.check?'沒有線可以驗證':c.check.whole?`整段到 ${giga(c.check.limit)} 都通過驗證`:c.check.limit?`${giga(c.check.limit)} 以上沒通過驗證`:'沒有一段通過驗證';
type Look='error'|'0,0'|'1,0';
export class CompareView{
 readonly root=el('div','b-cal-design b-cal-compare');private readonly head=el('div','b-result-head');private readonly tabs=el('div','b-params b-compare-tabs');private readonly figure:FigureView;private readonly table=el('div','b-compare-table');private readonly form=el('div','b-form');
 private list:readonly Choice[]=[];private lack:readonly Lack[]=[];private data?:Comparison|undefined;private look:Look='error';private progress='';
 /** What the comparison was made from has changed. */outdated=false;
 constructor(host:BenchHost,private readonly back:()=>void,private readonly again:()=>void){this.figure=new FigureView(host);this.tabs.setAttribute('role','group');this.tabs.setAttribute('aria-label','圖上畫什麼');this.root.append(this.head,el('div','b-design-body',el('div','b-design-main',this.tabs,this.figure.root,this.table),this.form))}
 get ready(){return !!this.data}
 clear(){this.data=undefined;this.list=[];this.lack=[];this.outdated=false}
 working(progress:string){this.progress=progress;this.render()}
 set(list:readonly Choice[],lack:readonly Lack[],data:Comparison){this.list=list;this.lack=lack;this.data=data;this.progress='';this.look=data.rows.some(r=>r.check)?'error':'1,0'}
 /** What the lines say about one method, for its result. */
 of(key:string):Compared|undefined{return this.data?.rows.find(r=>r.key===key)}
 private colour(k:number){return benchPalette[k%benchPalette.length]}
 /** Colours that come round again are drawn dashed, and their dot is a ring. */
 private line(k:number):Partial<Curve>{return k<benchPalette.length?{}:{dash:'6 4'}}
 private name(key:string|undefined){return this.list.find(c=>c.key===key)?.name??''}
 render(){
  const back=act('改設定',()=>this.back(),'b-link'),d=this.data;if(this.progress||!d){refill(this.head,el('div','',el('h1','',this.progress||'還沒有比較'),el('p','b-note','每一種檔案夠用的方法都算一次')),el('div','b-actions',back));this.figure.show([]);refill(this.tabs);refill(this.table);refill(this.form,compareSteps(PASS,SMOOTH));return}
  const best=d.rows.find(r=>r.key===d.best),choice=this.list.find(c=>c.key===d.best),better=best&&!choice!.given?this.list.filter(c=>c.given&&(this.of(c.key)?.error??Infinity)<best.error!).map(c=>c.name.replace('　',' ')).join('、'):'',lines=Math.max(0,...d.rows.map(r=>r.check?.lines.length??0)),counts=d.rows.flatMap(r=>r.outcome?[r.outcome.rows.length]:[]),most=Math.max(0,...this.list.map(c=>c.job.dut.network.freqHz.length)),fewer=counts.some(n=>n<most);
  refill(this.head,el('div','',el('h1','',best?`建議用 ${choice!.name}，${limitText(best)}`:lines?'沒有方法通過驗證':'沒有線可以驗證'),
   el('p','b-note',best?`到 ${giga(d.top)} 為止，沒用到的線校正後和均勻的線差 ${percent(best.error!)}；${choice!.given?`其他方法不能驗證，這個方法要先相信「${choice!.assumes}」`:'這個方法的數值都從量測檔算出'}`:lines?'校正後的線和均勻的線差太多，先檢查檔案有沒有放錯':'放進一條傳輸線（不用知道長度），就能看出哪個方法比較準'),
   ...(better?[el('p','b-note',`${better} 的驗證誤差更小，但要先相信檔案裡沒有的值，所以沒有建議它`)]:[]),
   ...(fewer?[el('p','b-note',`檔案的頻率點不一樣，只用共同的 ${Math.min(...counts)} 點`)]:[]),...(this.outdated?[el('p','b-note b-bad','檔案或設定改過了，這是改之前的比較','　',act('重新比較',()=>this.again(),'b-link b-accent'))]:[])),el('div','b-actions',back,...(choice?[act(`用 ${choice.name} 看結果`,()=>choice.use(),'b-primary')]:[])));
  this.draw(d);this.fill(d);
  const load=d.rows.find(r=>r.outcome?.load)?.outcome!.load,own=best??d.rows.find(r=>r.check),fact=(name:string,value:string)=>el('div','b-opt',el('span','',name),el('span','',value));
  refill(this.form,...(load||own?.check?[el('h2','','從檔案算出來的值')]:[]),...(load?[fact('匹配的值',loadText(load)),el('p','b-note',`由匹配和直通的檔案，在 ${giga(load.from)} 到 ${giga(load.to)} 算出`)]:[]),
   ...(own?.check?own.check.lines.map((l,i)=>fact(`沒用到的線 ${i+1}`,`${ohms(l.ohms)}，${(l.seconds*1e12).toFixed(1)} ps`)):[]),
   ...(d.second?[fact('匹配改由線算出',`S 參數差 ${percent(d.second.apart)}`),el('p','b-note','另一種估計誤差的方法。線這樣就用掉了，不能再拿來驗證，所以不用它選方法。')]:[]),el('h2','b-form-next','驗證誤差怎麼算'),compareSteps(PASS,SMOOTH));
 }
 private draw(d:Comparison){
  const some=d.rows.some(r=>r.check),looks:(readonly [Look,string])[]=[...(some?[['error','驗證誤差'] as const]:[]),['1,0','S21'],['0,0','S11']];
  refill(this.tabs,...looks.map(([k,t])=>{const b=act(t,()=>{this.look=k;this.render()},'b-param');b.setAttribute('aria-pressed',String(k===this.look));if(k===this.look)b.style.setProperty('--c',this.colour(0));return b}));
  if(this.look==='error'){
   const curves=d.rows.flatMap((r,k):Curve[]=>r.check?[{id:'e'+k,name:this.name(r.key),color:this.colour(k),...this.line(k),xLabel:'頻率 (GHz)',yLabel:'驗證誤差 (%)',axis:'left',points:r.check.smoothed.map((e,i)=>({x:r.check!.hz[i]/1e9,y:e*100}))}]:[]),most=Math.max(...curves.flatMap(c=>c.points.map(p=>p.y)));
   this.figure.show(curves,[],[0,Math.min(5*PASS*100,Math.max(1.2*PASS*100,most*1.05))],[PASS*100]);return;
  }
  const [i,j]=this.look.split(',').map(Number),curves=d.rows.flatMap((r,k)=>r.outcome?[{...magnitudeCurve(outcomeNetwork(r.outcome),i,j,'s'+k,this.name(r.key),this.colour(k)),...this.line(k)}]:[]);this.figure.show(curves,[],dbFloor(curves));
 }
 private fill(d:Comparison){
  const parts=d.rows.some(r=>r.part),lead=this.name(d.lead),head=['方法',...(parts?['電容','電感','電阻']:[]),`和 ${lead} 差`,'驗證誤差','驗證到','需要先相信',''];
  const row=(r:Compared,k:number)=>{
   const c=this.list.find(q=>q.key===r.key)!,dot=el('i',k<benchPalette.length?'':'ring');dot.style.setProperty('--c',this.colour(k));const name=el('th','',dot,c.name,...(r.key===d.best?[el('span','b-pick-tag','建議')]:[]));name.scope='row';
   if(!r.outcome){const why=el('td','b-compare-why',r.reason??'');why.colSpan=head.length-1;return el('tr','',name,why)}
   const lost=lostPoints(r.outcome),use=act('用這個方法',()=>c.use(),'b-link b-accent','用這個方法：'+c.name);
   return el('tr',r.key===d.best?'best':'',name,...(parts?partCells(r.part).map(t=>el('td','',t)):[]),el('td','',r.key===d.lead?'—':r.apart===undefined?'':percent(r.apart)),el('td','',r.error===undefined?'不能驗證':percent(r.error)),el('td','',!r.check?c.used?'線都用掉了':'沒有線':r.check.limit?giga(r.check.limit)+(r.check.whole?'（整段）':''):'沒通過'),el('td','b-compare-says',c.assumes+(lost?`；${lost} 點沒有結果`:'')),el('td','',use));
  };
  const table=el('table','b-methods',el('thead','',el('tr','',...head.map(t=>{const h=el('th',t==='需要先相信'?'b-compare-says':'',t);h.scope='col';return h}))),el('tbody','',...d.rows.map(row)));table.setAttribute('aria-label','各方法的結果');
  refill(this.table,table,...(this.lack.length?[el('p','b-note','沒有比較：'+this.lack.map(l=>`${l.name}（${l.why}）`).join('、'))]:[]));
 }
}
const lostPoints=(o:Outcome)=>bands(o.rows,r=>'reason' in r).reduce((n,b)=>n+b.points,0);
