import type {Curve} from '../../../packages/chart/multi';
import {networkSweep} from '../../../packages/analysis/network-sweep';
import {stabilityBoundary,type StabilityBoundary} from '../../../packages/rf-core/gain';
import {sampleScattering} from '../../../packages/rf-core/network-matrix';
import {act,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {DARK,ghz,GREEN,ORANGE,plain,show,type NetFile} from './frame';
import {listed,NetworkTool,stretches} from './network-tool';
const VERDICT={'criteria-met':'無條件穩定','criteria-not-met':'有條件穩定',indeterminate:'剛好在邊界'} as Record<string,string>;
/** Where |Γ| of the other port is 1, as far as it lies on the chart, and which side of it is safe. */
export function boundaryCurve(id:string,name:string,color:string,b:StabilityBoundary):Curve|undefined{
 const keep=(x:number,y:number)=>Math.hypot(x,y)<=1?{x,y}:{x:NaN,y:NaN};let points:{x:number;y:number}[]=[];
 if(b.kind==='circle')points=Array.from({length:721},(_,k)=>{const a=k*Math.PI/360;return keep(b.center.re+b.radius*Math.cos(a),b.center.im+b.radius*Math.sin(a))});
 else if(b.kind==='line')points=Array.from({length:401},(_,k)=>{const t=k/200-1;return keep(b.normal.re*b.offset-b.normal.im*t,b.normal.im*b.offset+b.normal.re*t)});
 return points.some(p=>Number.isFinite(p.x))?{id,name,color,axis:'left',points}:undefined;
}
/** A ratio for reading: rounded down, so that the printed number is still safe. */
const ratio=(v:number)=>{const p=10**(Math.floor(Math.log10(v))-1);return show(Math.max(1,Math.floor(v/p)*p),3)};
export class StabilityTool extends NetworkTool{
 protected get example(){return 2 as const}
 private view:'sweep'|'circles'='sweep';
 private readonly why=(f:NetFile)=>f.net.ports===2?undefined:'需要二埠檔';
 protected get draws(){return true}
 protected render(){
  const f=this.file(this.why);if(!f){this.empty('先匯入放大器的 S2P 檔','會看出哪些頻率可能振盪');return}
  let rows:ReturnType<StabilityTool['sweep']>;try{rows=this.once(f.source.id,()=>this.sweep(f))}catch(e){this.refuse('算不出穩定度',plain(e,'請換一個檔案'),this.fileRow(this.why,f));return}
  const one=rows.length<2,view=one?'circles':this.view,k=this.at(f.net),now=rows[k],risk=stretches(rows,r=>r.q?.verdict==='criteria-not-met'),edge=stretches(rows,r=>r.q?.verdict==='indeterminate'),bad=rows.filter(r=>!r.q).length;
  const radius=rows.reduce((a,r)=>Math.min(a,r.q?.radius??1),1),vswr=(r:number)=>r<1?(1+r)/(1-r):Infinity;
  const note=(risk.length?`源端和負載的 VSWR 都不超過 ${ratio(vswr(radius))}，就不會振盪`:edge.length===0?'接上任何被動負載都不會振盪':'沒有損耗也沒有增益的元件就在邊界上')+(bad?`，${bad} 個頻率算不出來`:'');
  this.title(one?`${ghz(now.hz)} ${now.q?VERDICT[now.q.verdict]??'':'算不出來'}`:risk.length?risk.length===1&&rows.every(r=>r.q?.verdict==='criteria-not-met')?'整段都是有條件穩定':`${listed(risk)} 有條件穩定`:edge.length?edge.length===1&&rows.every(r=>r.q?.verdict==='indeterminate')?'整段剛好在邊界':`${listed(edge)} 剛好在邊界`:'整段無條件穩定',note,
   one?null:act('畫成曲線圖',()=>void this.plot(f,'stability'),'b-link'),act('輸出數值',()=>this.csv(shortName(f.source)+'_穩定度.csv',[['頻率 (Hz)','K','|Δ|','μ','μ′','判定','不會振盪的最大 VSWR','最大輸出功率比'],...rows.map(r=>[r.hz,r.q?.k??'',r.q?.absDelta??'',r.q?.mu??'',r.q?.muPrime??'',r.q?VERDICT[r.q.verdict]??'':'算不出來',r.q?vswr(r.q.radius):'',r.q?.power??''])]),'b-primary'));
  const edges=(['source','load'] as const).map(side=>{try{return stabilityBoundary(sampleScattering(f.net,k).value,side)}catch{return undefined}}),side=(b:StabilityBoundary|undefined)=>!b||b.kind==='degenerate'?'':b.kind==='line'?'直線的一側':b.stableInside?'圓內穩定':'圓外穩定';
  refill(this.form,this.fileRow(this.why,f),...(one?[]:[this.views([['sweep','全頻段'],['circles','穩定圓']] as const,this.view,v=>{this.view=v}),this.frequency(f.net)]),this.row('判定',now.q?VERDICT[now.q.verdict]??'':'算不出來'),this.row('K',show(now.q?.k??undefined)),this.row('|Δ|',show(now.q?.absDelta)),this.row('μ',show(now.q?.mu??undefined)),this.row('μ′',show(now.q?.muPrime??undefined)),this.row('不會振盪的 VSWR',now.q?now.q.radius<1?`≤ ${ratio(vswr(now.q.radius))}`:'任何':''),this.row('輸出／輸入功率最大',show(now.q?.power)),
   ...(view==='circles'?edges.flatMap((b,i)=>b?.kind==='circle'?[this.row(i?'負載圓半徑':'源端圓半徑',show(b.radius),side(b))]:[]):[]),
   steps([['只看一個數就夠：μ 大於 1，接上任何被動負載都不會振盪',v('μ'),' = ',frac(['1 − |',v('S','11'),'|²'],['|',v('S','22'),' − ',v('Δ'),v('S','11','*'),'| + |',v('S','12'),v('S','21'),'|'])],['K 也要大於 1，但要同時看 |Δ| 小於 1',v('K'),' = ',frac(['1 − |',v('S','11'),'|² − |',v('S','22'),'|² + |',v('Δ'),'|²'],['2|',v('S','12'),v('S','21'),'|'])],['有條件穩定時，兩端反射都不超過 ρ 就安全：把 S 換成 ρS，仍然要符合第一式',v('VSWR'),' ≤ ',frac(['1 + ',v('ρ')],['1 − ',v('ρ')])]],'前提是元件接 50 Ω 時本來就不振盪。內部並聯多顆電晶體時，從兩個埠看不出內部的振盪；檔案沒有的頻率也要量。被動元件的輸出功率不會大於輸入；大於 1 的部分是量測誤差'));
  if(view==='circles'){
   const lines=edges.flatMap((b,i)=>{const c=b&&boundaryCurve(i?'l':'s',`${i?'負載':'源端'}，${side(b)}`,i?DARK:ORANGE,b);return c?[c]:[]});
   // An empty chart still shows where the circles would be.
   this.draw(lines.length?lines:[{id:'none',name:'圖內沒有穩定圓',color:GREEN,axis:'left',points:[{x:NaN,y:NaN}]}],[],[undefined,undefined],[],'smith');return;
  }
  const line=(id:string,name:string,color:string,get:(q:NonNullable<typeof now.q>)=>number|null):Curve=>({id,name,color,axis:'left',xLabel:'頻率 (GHz)',yLabel:'穩定度',points:rows.map(r=>({x:r.hz/1e9,y:r.q?get(r.q)??NaN:NaN}))}),mu=rows.flatMap(r=>r.q?[r.q.mu??NaN,r.q.muPrime??NaN]:[]).filter(Number.isFinite),top=Math.min(5,Math.max(1.5,...mu.map(m=>m*1.3)));
  this.draw([line('k','K',ORANGE,q=>q.k!==null&&q.k<=top*1.5&&q.k>=-2?q.k:null),line('m','μ',DARK,q=>q.mu),line('p','μ′',GREEN,q=>q.muPrime)],[...stretches(rows,r=>r.q?.verdict==='criteria-met').map(b=>({...b,text:'無條件穩定'})),...risk.map(b=>({...b,color:'#d4551c',text:'有條件穩定'}))],[Math.min(0,...mu,-.0),top],[1]);
 }
 private sweep(f:NetFile){return Array.from(networkSweep(f.net,'stability'),r=>({hz:r.frequencyHz,q:r.status==='ok'?r.stability:undefined}))}
}
