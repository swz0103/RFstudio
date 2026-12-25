import {rank,type Candidate,type Slot} from '../../../packages/calibration/file-match';
import {errorRange,type ErrorRange} from '../../../packages/calibration/error-range';
import {bands,commonGrid,outcomeNetwork,type Job,type Outcome,type Row} from '../../../packages/calibration/workflow';
import {stageSourceReplacement} from '../../../packages/app/replace-source';
import type {Curve} from '../../../packages/chart/multi';
import {DOUBTFUL,doubts,FINE,index,type NetworkView} from '../../../packages/model/network';
import {benchPalette} from '../../../packages/model/origin-style';
import {writeTouchstone} from '../../../packages/project/touchstone-writer';
import {download} from '../browser/export';
import {act,el,entry,refill} from '../dom';
import {frequencyRange,plotFile,shortName} from '../files';
import type {BenchHost} from '../host';
import {dbFloor,FigureView,type Band} from './figure-view';
import {closePicker,openPicker} from './picker';
export interface ResultInfo{readonly title:string;readonly name:string;readonly method:string;readonly notes:readonly string[];/** What was solved, to find how far the result can move. */readonly job:Job;/** What the result rests on, written into the exported file. */readonly assumed:readonly string[];readonly redo:()=>void;/** Things to correct, with the way to do it. */readonly alerts:readonly Alert[]}
export interface Alert{readonly say:string;readonly fix?:{readonly label:string;readonly run:()=>void}}
const number=(t:string)=>t.trim()?Number(t.trim().replace('−','-')):NaN;
const db=(re:number,im:number)=>20*Math.log10(Math.max(Math.hypot(re,im),1e-15));
/** Every frequency as a point; a frequency without a value breaks the line. */
export function magnitudeCurve(n:NetworkView,i:number,j:number,id:string,name:string,color:string):Curve{
 const doubt=doubts(n);return {...(doubt?{doubt}:{}),id,name,color,xLabel:'頻率 (GHz)',yLabel:'幅度 (dB)',axis:'left',points:Array.from(n.freqHz,(f,k)=>{const a=index(n,k,i,j);return {x:f/1e9,y:n.mask.at(a/2)?db(n.data.at(a)!,n.data.at(a+1)!):NaN}})};
}
export class ResultView {
 readonly root=el('div','b-cal-result');private readonly head=el('div','b-result-head');private readonly params=el('div','b-result-params');private readonly figure:FigureView;private readonly foot=el('p','b-note b-result-foot');
 private outcome?:Outcome;private info!:ResultInfo;private shown=new Set<string>();private files:readonly Candidate[]=[]; private against='';private added='';
 /** Reach of the errors for readings that repeat to −60 dB; other values follow in proportion. */
 private range?:ErrorRange;private ranging=0;private repeat='-50';
 constructor(private readonly host:BenchHost,private readonly back:()=>void,private readonly toChart:()=>void){this.figure=new FigureView(host);this.root.append(this.head,this.params,this.figure.root,this.foot)}
 set(o:Outcome,info:ResultInfo,files:readonly Candidate[]){this.outcome=o;this.info=info;delete this.range;this.ranging=0;this.files=files;this.added='';this.shown=new Set(o.ports===1?['0,0']:o.ports===2?['1,0','0,0']:['1,0','2,0','3,0','0,0']);if(this.against&&!files.some(f=>f.id===this.against&&f.net?.ports===o.ports))this.against=''}
 /** The settings were changed after this result. */outdated=false;
 get ready(){return !!this.outcome}
 clear(){delete this.outcome;delete this.range;this.ranging=0;this.against='';this.added=''}
 private get text(){const o=this.outcome!,n=outcomeNetwork(o),lost=o.rows.length-n.freqHz.length,bad=o.rows.filter(r=>'s' in r&&r.suspect).length,weak=o.rows.filter(r=>'s' in r&&r.weak&&!r.suspect).length;return `! ${this.info.method}，${n.freqHz.length} / ${o.rows.length} 個頻率點有解${bad?`，其中 ${bad} 點標準件互相對不上、不可信`:''}${weak?`，${weak} 點誤差較大`:''}${lost?`；${lost} 個解不出來的頻率沒有寫入`:''}\n${this.info.assumed.map(t=>`! ${t.replace(/[\r\n]+/g,' ')}\n`).join('')}${this.range?`! ${this.spread(true)}\n`:''}`+writeTouchstone(n)}
 private get file(){return `${this.info.name}_校正.s${this.outcome!.ports}p`}
 private async chart(){
  if(!this.added||!this.host.sources().some(s=>s.id===this.added))this.added=await this.host.addFile(this.file,this.text)??'';
  const s=this.host.sources().find(v=>v.id===this.added);if(s&&plotFile(this.host,s))this.toChart();
 }
 /** A chart still showing an earlier result of the same device. */
 private old():Alert[]{
  const now=outcomeNetwork(this.outcome!),same=(n:NetworkView)=>n.freqHz.length===now.freqHz.length&&n.data.length===now.data.length&&now.data.every((v,k)=>Math.abs(v-n.data.at(k)!)<1e-9);
  const s=this.host.sources().find(q=>{if(q.name!==this.file||!this.host.plots().some(p=>p.traces.some(t=>t.sourceId===q.id)))return false;const n=this.host.parsed(q.id)?.net;return !!n&&!same(n)});
  return s&&!this.outdated?[{say:'圖表畫的還是之前的結果',fix:{label:'更新圖表',run:()=>void this.replace(s.id)}}]:[];
 }
 private async replace(from:string){
  this.added=await this.host.addFile(this.file,this.text)??'';if(!this.added)return;
  try{const r=stageSourceReplacement(this.host.plots(),from,this.added,id=>this.host.parsed(id));if(this.host.dispatch({type:'replace',plots:r.plots})){this.render();this.host.report(`${r.plotCount} 張圖已更新`)}}catch(e){this.host.report('不能直接更新圖表：'+(e as Error).message)}
 }
 private render(){
  const o=this.outcome!,lost=bands(o.rows,r=>'reason' in r),suspect=bands(o.rows,r=>'s' in r&&!!r.suspect),weak=bands(o.rows,r=>'s' in r&&!!r.weak&&!r.suspect),count=(b:readonly {points:number}[])=>b.reduce((n,q)=>n+q.points,0),fine=o.rows.length-count(lost)-count(suspect)-count(weak),counts=([[fine,'正常'],[count(suspect),'不可信'],[count(weak),'誤差較大'],[count(lost),'沒有結果']] as const).filter(([n],k)=>n||!k).map(([n,t])=>`${n} 點${t}`).join('、');
  const range=(b:{from:number;to:number})=>b.from===b.to?(b.from/1e9).toPrecision(4)+' GHz':frequencyRange(b.from,b.to),list=(b:readonly {from:number;to:number}[])=>b.slice(0,2).map(range).join('、')+(b.length>2?` 等 ${b.length} 段`:'');
  const reason=o.rows.find((r):r is Extract<Row,{reason:string}>=>'reason' in r)?.reason,says=[...(lost.length?[`${list(lost)} 沒有結果：${reason}`]:[]),...(suspect.length?[`${list(suspect)} 標準件互相對不上，不可信`]:[]),...(weak.length?[`${list(weak)} 線長差不合適，誤差較大`]:[]),...this.gain()];
  refill(this.head,el('div','',el('h1','',`${this.info.title}，${fine===o.rows.length?`${fine} 點都正常`:counts}`),el('p','b-note',says.join('；')||`${this.info.name}　${this.info.method}`),...[...(this.outdated?[{say:'設定改過了，這是改之前的結果',fix:{label:'重新校正',run:this.info.redo}}]:[]),...this.info.alerts,...this.old()].map((a:Alert)=>el('p','b-note b-bad',a.say,...(a.fix?['　',act(a.fix.label,a.fix.run,'b-link b-blue')]:[])))),el('div','b-actions',act('改設定',()=>{closePicker();this.back()},'b-link'),act('畫成圖表',()=>void this.chart(),'b-link'),act(`輸出 S${o.ports}P`,()=>{download(new Blob([this.text],{type:'text/plain'}),this.file);this.host.report('已輸出 '+this.file)},'b-primary')));
  const cell=(i:number,j:number)=>{const key=i+','+j,b=act(`S${i+1}${j+1}`,()=>{if(this.shown.has(key)){if(this.shown.size>1)this.shown.delete(key)}else this.shown.add(key);this.render()},'b-param');b.setAttribute('aria-pressed',String(this.shown.has(key)));const k=[...this.shown].indexOf(key);if(k>=0)b.style.setProperty('--c',this.colour(k));return b};
  const slot:Slot={key:'compare',kind:'dut',ports:Array.from({length:o.ports},(_,p)=>p)},other=this.host.sources().find(s=>s.id===this.against);
  const compare=act(other?'對照 '+shortName(other):'和已知答案比較',()=>openPicker(compare,'對照檔案',()=>rank(slot,this.files).map(r=>{const n=this.files.find(f=>f.id===r.id)?.net;return {...r,best:false,net:n,info:n?[`${n.ports} 埠`,frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0),`${n.freqHz.length} 點`]:[]}}),this.against,id=>{this.against=id;this.render()}),'b-link b-blue');compare.setAttribute('aria-haspopup','listbox');
  this.params.className='b-result-params p'+o.ports;refill(this.params,el('div','b-params',...Array.from({length:o.ports**2},(_,k)=>cell(Math.floor(k/o.ports),k%o.ports))),compare,...this.errors(),el('span','b-note',this.difference()));
  const curves=this.curves();this.figure.show(curves,this.strip(),dbFloor(curves));this.foot.textContent=this.info.notes.join('　');
 }
 private colour(k:number){return benchPalette[k%benchPalette.length]}
 refresh(files:readonly Candidate[]){this.files=files;if(this.outcome)this.render()}
 private get reference(){return this.files.find(f=>f.id===this.against)?.net}
 private curves():Curve[]{
  const o=this.outcome!,n=o.ports,all:NetworkView={...outcomeNetwork(o)},full=new Float64Array(o.rows.length*n*n*2),mask=new Uint8Array(o.rows.length*n*n);
  o.rows.forEach((r,k)=>{if('s' in r)r.s.forEach((q,i)=>q.forEach((c,j)=>{const a=k*n*n+i*n+j;full[2*a]=c.re;full[2*a+1]=c.im;mask[a]=1}))});
  const net:NetworkView={...all,freqHz:Float64Array.from(o.rows,r=>r.hz),data:full,mask,quality:Uint8Array.from(o.rows,r=>'s' in r&&r.suspect?DOUBTFUL:FINE),gaps:undefined},ref=this.reference,out:Curve[]=[];
  [...this.shown].forEach((key,k)=>{const [i,j]=key.split(',').map(Number),name=`S${i+1}${j+1}`;if(ref)out.push({...magnitudeCurve(ref,i,j,'r'+key,name+' 對照',this.colour(k)),dash:'5 3',width:1.2});const c=magnitudeCurve(net,i,j,'c'+key,name,this.colour(k)),near=this.range?.radius;out.push(near?{...c,errorShow:'band',...this.width(i,j)}:c)});return out;
 }
 /** The band in dB. Downwards it is wider, and without end once the error is as large as the value. */
 private width(i:number,j:number){
  const part=this.outcome!.rows.map((r,q)=>{const e=this.range?.radius[q]?.[i][j];return 's' in r&&e!==undefined?e*this.reach/Math.max(Math.hypot(r.s[i][j].re,r.s[i][j].im),1e-9):NaN});
  return {err:part.map(e=>20*Math.log10(1+e)),errLow:part.map(e=>e<1?-20*Math.log10(1-e):e>=1?Infinity:NaN)};
 }
 /** A little more out than in is what a wrong standard looks like; an amplifier gives far more. */
 private gain():string[]{
  let top=0,at=0;for(const r of this.outcome!.rows)if('s' in r&&!r.suspect)for(const row of r.s)for(const c of row){const m=Math.hypot(c.re,c.im);if(m>top){top=m;at=r.hz}}
  const more=20*Math.log10(top);return more>.1&&more<3?[`${(at/1e9).toPrecision(4)} GHz 高出 0 dB 有 ${more.toFixed(1)} dB；待測件若沒有放大，請檢查標準件`]:[];
 }
 private get reach(){return 10**(number(this.repeat)/20)/1e-3}
 /** The usual and the largest radius of the error, over the parameters on screen or over all of them. */
 private spread(all=false):string{
  const d=(this.range?.radius??[]).flatMap(m=>m?m.flatMap((r,i)=>r.filter((_,j)=>all||this.shown.has(i+','+j))):[]).map(v=>v*this.reach).sort((a,b)=>a-b);
  return d.length?`95% 誤差：一般 ±${d[d.length>>1].toPrecision(2)}，最大 ±${d[d.length-1].toPrecision(2)}`+(all?`（複數值；每次量測重複到 ${this.repeat} dB，標準件的定義當作正確）`:''):'';
 }
 private errors():HTMLElement[]{
  if(!this.range)return [act(this.ranging?`計算中 ${Math.round(this.ranging*100)}%`:'顯示誤差範圍',e=>void this.measure(e.currentTarget as HTMLElement),'b-link b-blue')];
  const v=entry('每次量測重複到',this.repeat,t=>{const q=number(t);if(q>=-120&&q<=-20){this.repeat=String(q);this.render()}else{this.host.report('重複性要在 −120 到 −20 dB 之間');this.render()}},true);
  return [el('label','b-repeat','重複性',el('span','b-unit',v,el('span','','dB'))),el('span','b-note',this.spread()),act('隱藏誤差',()=>{delete this.range;this.render()},'b-link')];
 }
 private async measure(button:HTMLElement){
  if(this.ranging)return;const o=this.outcome!,job=this.info.job;this.ranging=.001;button.textContent='計算中';
  try{const r=await errorRange(job,o,1e-3,()=>new Promise(k=>setTimeout(k)),q=>{if(this.outcome!==o)return false;button.textContent=`計算中 ${Math.round(q*100)}%`;return true});if(r&&this.outcome===o)this.range=r}
  catch(e){this.host.report('算不出誤差範圍：'+(e as Error).message)}finally{if(this.outcome===o){this.ranging=0;this.render()}}
 }
 /** Largest and typical distance to the known answer, over the parameters on screen. */
 private difference():string{
  const ref=this.reference,o=this.outcome!;if(!ref)return '';if(ref.z0.some(z=>z.re!==o.z0||z.im!==0))return '參考阻抗不同，不能比較';const net=outcomeNetwork(o),g=commonGrid([net,ref]);if(!g.hz.length)return '沒有相同的頻率點';
  const d:number[]=[];g.hz.forEach((_,k)=>{for(const key of this.shown){const [i,j]=key.split(',').map(Number),a=index(net,g.at[0][k],i,j),b=index(ref,g.at[1][k],i,j);if(ref.mask.at(b/2))d.push(Math.hypot(net.data.at(a)!-ref.data.at(b)!,net.data.at(a+1)!-ref.data.at(b+1)!))}});
  if(!d.length)return '';d.sort((a,b)=>a-b);return `複數差異：一般 ${d[d.length>>1].toPrecision(2)}，最大 ${d[d.length-1].toPrecision(2)}`;
 }
 private strip():Band[]{
  const o=this.outcome!,step=(o.rows.at(-1)!.hz-o.rows[0].hz)/Math.max(1,o.rows.length-1)/2,test:[(r:Row)=>boolean,string,string][]=[[r=>'reason' in r,'#c2352b','沒有結果'],[r=>'s' in r&&!!r.suspect,'#d4551c','標準件對不上，不可信'],[r=>'s' in r&&!!r.weak&&!r.suspect,'#e8a317','誤差較大'],[r=>'s' in r&&!r.weak&&!r.suspect,'#1a7f4b','線長差合適']];
  if(!o.permittivity&&!o.rows.some(r=>'reason' in r))return [];
  return test.flatMap(([t,color,text])=>bands(o.rows,t).map(b=>({from:(b.from-step)/1e9,to:(b.to+step)/1e9,color,text:o.permittivity||text==='沒有結果'?text:'有結果'})));
 }
}
