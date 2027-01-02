import {closest,distance,floorAt,largest,worst,type Comparison,type Compared,type Entry,type Floor} from '../../../packages/calibration/compare';
import {bands,lineOf,outcomeNetwork,type Outcome} from '../../../packages/calibration/workflow';
import type {Curve} from '../../../packages/chart/multi';
import {benchPalette} from '../../../packages/model/origin-style';
import {act,el,entry,refill} from '../dom';
import type {BenchHost} from '../host';
import {dbFloor,FigureView} from './figure-view';
import {atMost,giga,loadWords,ohms,partCells,percent,reading} from './amounts';
import {compareSteps} from './formulas';
import {magnitudeCurve} from './result';
/** A method the files allow, with what it takes for granted and the way to use it on the page. */
export interface Choice extends Entry{readonly name:string;readonly assumes:string;readonly use:()=>void}
export interface Lack{readonly name:string;readonly why:string}
type Look='most'|'0,0'|'1,0';
export interface Judgement{readonly list:readonly Choice[];readonly data:Comparison;/** Highest frequency that counts. */readonly top:number}
export class CompareView{
 readonly root=el('div','b-cal-design b-cal-compare');private readonly head=el('div','b-result-head');private readonly tabs=el('div','b-params b-compare-tabs');private readonly figure:FigureView;private readonly table=el('div','b-compare-table');private readonly form=el('div','b-form');
 private list:readonly Choice[]=[];private lack:readonly Lack[]=[];private data?:Comparison|undefined;private look:Look='most';private progress='';/** Highest frequency to compare up to, in GHz as typed. */private upTo='';
 /** What the comparison was made from has changed. */outdated=false;
 constructor(host:BenchHost,private readonly back:()=>void,private readonly again:()=>void,/** Opens the chapter that explains this. */private readonly theory:()=>void){this.figure=new FigureView(host);this.tabs.setAttribute('role','group');this.tabs.setAttribute('aria-label','圖上畫什麼');this.root.append(this.head,el('div','b-design-body',el('div','b-design-main',this.tabs,this.figure.root,this.table),this.form))}
 get ready(){return !!this.data}
 /** The methods that were compared and what came out. */
 get latest():Judgement|undefined{return this.data&&{list:this.list,data:this.data,top:this.top(this.data)}}
 private top(d:Comparison):number{const f=Number(this.upTo.trim().replace(',','.'))*1e9;return f>0&&f<d.top?f:d.top}
 clear(){this.data=undefined;this.list=[];this.lack=[];this.outdated=false}
 working(progress:string){this.progress=progress;this.render()}
 set(list:readonly Choice[],lack:readonly Lack[],data:Comparison){this.list=list;this.lack=lack;this.data=data;this.progress='';this.look=data.rows.some(r=>r.deviation)?'most':'1,0'}
 /** What the lines say about one method, for its result. */
 of(key:string):Compared|undefined{return this.data?.rows.find(r=>r.key===key)}
 private colour(k:number){return benchPalette[k%benchPalette.length]}
 /** Colours that come round again are drawn dashed, and their dot is a ring. */
 private line(k:number):Partial<Curve>{return k<benchPalette.length?{}:{dash:'6 4'}}
 private name(key:string|undefined){return (this.list.find(c=>c.key===key)?.name??'').replace('　',' ')}
 render(){
  const back=act('改設定',()=>this.back(),'b-link'),d=this.data;if(this.progress||!d){refill(this.head,el('div','',el('h1','',this.progress||'還沒有比較'),el('p','b-note','每一種檔案夠用的方法都算一次')),el('div','b-actions',back));this.figure.show([]);refill(this.tabs);refill(this.table);refill(this.form,compareSteps());return}
  const top=this.top(d),near=closest(d,top),choice=this.list.find(c=>c.key===d.benchmark),own=choice&&lineOf(choice.job),name=this.name(d.benchmark),lost=this.list.find(c=>c.benchmark&&c.key!==d.benchmark),why=lost&&d.rows.find(r=>r.key===lost.key)?.reason,at=worst(near?.deviation,top),own1=at===undefined?undefined:floorAt(d.floor,near!.deviation!.hz[at]),counts=d.rows.flatMap(r=>r.outcome?[r.outcome.rows.length]:[]),most=Math.max(0,...this.list.map(c=>c.job.dut.network.freqHz.length)),fewer=counts.some(n=>n<most);
  refill(this.head,el('div','',el('h1','',!choice?'沒有傳輸線可以當基準':near?`和 ${name} 最接近的是 ${this.name(near.key)}`:`基準是 ${name}，沒有別的方法可以比`),
   el('p','b-note',!choice?why?`${lost.name.replace('　',' ')} 算不出來：${why}。沒有基準，只看得出方法之間差多少`:'只看得出方法之間差多少，看不出哪個比較準。放進一條傳輸線（不用知道長度）就有基準':near?`到 ${giga(top)}，任何被動元件用這兩種方法校正，S 參數${atMost(largest(near.deviation,top)!)}${own1!==undefined&&own1>=largest(near.deviation,top)!?`。基準自己在那裡就會動 ${percent(own1)}，所以看不出哪一個比較準`:''}`:'放進短路、開路、匹配，就能和別的方法比'),
   ...(choice?.given?[el('p','b-note',`基準要先相信「${choice.assumes}」。${typeof own==='object'?'用電表量匹配的直流電阻，填進「標準件與選項」':'放進兩埠的匹配，就能從檔案算出來'}`)]:[]),
   ...(fewer?[el('p','b-note',`檔案的頻率點不一樣，只用共同的 ${Math.min(...counts)} 點`)]:[]),...(this.outdated?[el('p','b-note b-bad','檔案或設定改過了，這是改之前的比較','　',act('重新比較',()=>this.again(),'b-link b-accent'))]:[])),el('div','b-actions',back,...(choice?[act(`用 ${name} 看結果`,()=>choice.use(),'b-primary')]:[])));
  this.draw(d);this.fill(d,top);
  const load=d.rows.find(r=>r.outcome?.load)?.outcome!.load,fact=(name:string,value:string)=>el('div','b-opt',el('span','',name),el('span','',value)),limit=entry('比到幾 GHz',this.upTo,v=>{this.upTo=v;this.render()},true);limit.placeholder=giga(d.top).replace(' GHz','');
  refill(this.form,...(choice?[el('label','b-opt',el('span','','比到'),el('span','b-unit',limit,el('span','','GHz')))]:[]),...(load||typeof own==='object'?[el('h2','','從檔案算出來的值')]:[]),...(load?[fact('匹配的值',loadWords(load)),el('p','b-note',`${load.given?'':`直流電阻${load.assumed?'沒有填，當作和檔案相同':'是填的'}`}${load.points?`；${load.line?'其餘由傳輸線':'電感'}在 ${giga(load.from)} 到 ${giga(load.to)} 算出`:''}`)]:[]),
   ...(typeof own==='object'?[fact('線的阻抗',ohms(own.ohms))]:[]),el('h2','b-form-next','最多差多少怎麼算'),compareSteps(),act('完整推導',this.theory,'b-link b-accent'));
 }
 private draw(d:Comparison){
  const some=d.rows.some(r=>r.deviation),looks:(readonly [Look,string])[]=[...(some?[['most','最多差多少'] as const]:[]),['1,0','S21'],['0,0','S11']];
  refill(this.tabs,...looks.map(([k,t])=>{const b=act(t,()=>{this.look=k;this.render()},'b-param');b.setAttribute('aria-pressed',String(k===this.look));if(k===this.look)b.style.setProperty('--c',this.colour(0));return b}));
  if(this.look==='most'){
   // Where the lines are not told apart the benchmark itself says nothing, so the curve has a gap there.
   const curves=d.rows.flatMap((r,k):Curve[]=>r.deviation?[{id:'e'+k,name:this.name(r.key),color:this.colour(k),...this.line(k),xLabel:'頻率 (GHz)',yLabel:'最多差 (%)',axis:'left',points:r.deviation.most.map((e,i)=>({x:r.deviation!.hz[i]/1e9,y:r.deviation!.clear[i]?Math.min(1e6,e*100):NaN}))}]:[]),f=d.floor;
   if(f)curves.push({id:'floor',name:`${this.name(d.benchmark)} 自己會動`,color:'#8a8a8a',dash:'2 4',xLabel:'頻率 (GHz)',yLabel:'最多差 (%)',axis:'left',points:f.most.map((e,i)=>({x:f.hz[i]/1e9,y:f.clear[i]?Math.min(1e6,e*100):NaN}))});
   // A passive device reflects no more than everything, so above that the number says nothing more.
   this.figure.show(curves,[],[0,Math.min(100,1.05*Math.max(.01,...curves.flatMap(c=>c.points.map(p=>p.y).filter(Number.isFinite))))]);return;
  }
  const [i,j]=this.look.split(',').map(Number),curves=d.rows.flatMap((r,k)=>r.outcome?[{...magnitudeCurve(outcomeNetwork(r.outcome),i,j,'s'+k,this.name(r.key),this.colour(k)),...this.line(k)}]:[]);this.figure.show(curves,[],dbFloor(curves));
 }
 private fill(d:Comparison,top:number){
  const parts=d.rows.some(r=>r.part),lead=d.rows.find(r=>r.key===d.lead),near=closest(d,top),some=!!d.benchmark,whole=`${Number((lead?.outcome?.z0??50).toPrecision(4))} Ω`,head=['方法',...(parts?['電容','電感','電阻']:[]),'待測件差',...(some?['最多差',...(d.floor?['基準自己會動']:[]),whole+' 會量成','阻抗一樣時','參考面差']:[]),'需要先相信',''];
  const row=(r:Compared,k:number)=>{
   const c=this.list.find(q=>q.key===r.key)!,dot=el('i',k<benchPalette.length?'':'ring');dot.style.setProperty('--c',this.colour(k));const tag=r.key===d.benchmark?'基準':r===near?'最接近':'',name=el('th','',dot,c.name,...(tag?[el('span','b-pick-tag',tag)]:[]));name.scope='row';
   if(!r.outcome){const why=el('td','b-compare-why',r.reason??'');why.colSpan=head.length-1;return el('tr','',name,why)}
   const lost=lostPoints(r.outcome),use=act('用這個方法',()=>c.use(),'b-link b-accent','用這個方法：'+c.name),own=r===lead,apart=own?undefined:distance(r.outcome,lead!.outcome!,top),k0=worst(r.deviation,top),v=k0===undefined?undefined:r.deviation,at=(t:(k:number)=>string)=>k0===undefined?'—':t(k0);
   return el('tr',r.key===d.benchmark?'best':'',name,...(parts?partCells(r.part).map(t=>el('td','',t)):[]),el('td','',own?'—':apart===undefined?'':percent(apart)),...(some?[el('td','',own?'—':v?percent(v.most[k0!]):'比不出來'),...(d.floor?[el('td','',at(k=>{const e=floorAt(d.floor,v!.hz[k]);return e===undefined?'—':percent(e)}))]:[]),el('td','',at(k=>reading(v!.shown[k]))),el('td','',at(k=>percent(v!.rest(k)))),el('td','',r.deviation?picoseconds(r.deviation.seconds):'—')]:[]),el('td','b-compare-says',c.assumes+(lost?`；${lost} 點沒有結果`:'')),el('td','',use));
  };
  const table=el('table','b-methods',el('thead','',el('tr','',...head.map(t=>{const h=el('th',t==='需要先相信'?'b-compare-says':'',t);h.scope='col';return h}))),el('tbody','',...d.rows.map(row)));table.setAttribute('aria-label','各方法的結果');const dim=d.rows.find(r=>r.deviation)?.deviation?.clear.filter(v=>!v).length??0;
  refill(this.table,table,el('p','b-note',`「待測件差」是這個待測件的 S 參數和 ${this.name(d.lead)} 最多差多少${some?'，包含參考面的差':''}。`+(some?'「最多差」是換成任何被動元件時的上限，先對齊參考面才算。':'')),...(some&&d.rows.some(r=>r.deviation)?[el('p','b-note',`後面幾欄都看差最多的那個頻率。「${whole} 會量成」是把 ${whole} 的元件用這個方法量，會看到的阻抗；「阻抗一樣時」是把這一點換算掉以後，還剩多少差。`),el('p','b-note',movesText(d.floor))]:[]),...(dim?[el('p','b-note',`有 ${dim} 個頻率點，線的相位差不到 20° 或太接近半波長，基準自己就不準，不算在「最多差」裡`)]:[]),...(this.lack.length?[el('p','b-note','沒有比較：'+this.lack.map(l=>`${l.name}（${l.why}）`).join('、'))]:[]));
 }
}
/** How it was found how much the benchmark moves, or why that is not known. */
const movesText=(f:Floor|undefined):string=>{const ways=f?[...(f.lines?[`把 ${f.lines} 條線輪流拿掉一條`]:[]),...(f.reflect?[`把反射換成${f.reflect==='short'?'短路':'開路'}`]:[])]:[];return ways.length?`「基準自己會動」是${ways.join('、再')}，各重算一次推算的：換一組板子再做一次，基準大約會差這麼多。比它小的差，不能說是那個方法的錯。${f!.lines?'':'線（含直通）不到 4 條，這裡沒有算進接頭的重複性。'}`:'線（含直通）不到 4 條，也沒有另一種反射，所以不知道基準自己會動多少。'};
const picoseconds=(s:number)=>{const v=Number((s*1e12).toFixed(2));return `${v?String(v).replace('-','−'):'0'} ps`};
const lostPoints=(o:Outcome)=>bands(o.rows,r=>'reason' in r).reduce((n,b)=>n+b.points,0);
