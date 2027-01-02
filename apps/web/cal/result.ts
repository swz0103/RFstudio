import {typedNumber} from '../../../packages/model/typed-number';
import {rank,type Candidate,type Slot} from '../../../packages/calibration/file-match';
import {errorRange,inProportion,magnitudeBand,repeatability,type ErrorRange,type Tolerance} from '../../../packages/calibration/error-range';
import {repeatsOf} from '../../../packages/calibration/repeats';
import {bands,commonGrid,jobPicks,joinsOf,misfitOf,outcomeNetwork,passivityOf,referredTo,type Job,type Outcome,type Row} from '../../../packages/calibration/workflow';
import {stageSourceReplacement} from '../../../packages/app/replace-source';
import {zipFiles} from '../../../packages/chart/export';
import type {Curve} from '../../../packages/chart/multi';
import {doubts,index,type Network,type NetworkView} from '../../../packages/model/network';
import {benchPalette} from '../../../packages/model/origin-style';
import {writeTouchstone} from '../../../packages/project/touchstone-writer';
import {madeBy} from '../program';
import {download} from '../browser/export';
import {act,el,entry,refill} from '../dom';
import {frequencyRange,networkTrace,newPlot,plotFile,shortName} from '../files';
import type {BenchHost} from '../host';
import {applyRanges} from './figure-range';
import {dbFloor,FigureView,type Band} from './figure-view';
import {openContextMenu,type MenuItem} from '../menu';
import {PASSIVE,passivityShare} from './split-words';
import {closePicker,openPicker} from './picker';
import {keepPopover} from '../popover';
export interface ResultInfo{readonly title:string;readonly name:string;readonly method:string;readonly notes:readonly string[];/** What was solved, to find how far the result can move. */readonly job:Job;/** What the result rests on, written into the exported file. */readonly assumed:readonly string[];/** The files it was made from, to be told apart later. */readonly files:readonly {readonly name:string;readonly sha256:string}[];readonly redo:()=>void;/** Things to correct, with the way to do it. */readonly alerts:readonly Alert[]}
/** One device of a run: its result, or why there is none. */
export interface Device{readonly id:string;readonly name:string;/** Port that was calibrated by itself (SOL), from 0; negative when all ports belong together. */readonly port?:number;readonly outcome?:Outcome;readonly info?:ResultInfo;readonly reason?:string;readonly retry?:NonNullable<Alert['fix']>}
export interface Alert{readonly say:string;readonly fix?:{readonly label:string;readonly run:()=>void}}
const number=typedNumber,ALL='都有結果';
/** No published limit tells good from bad by the misfit of the standards, so it is shown and not judged (docs/DERIVATIONS.md, section 6). */
export function agreementOf(job:Job,o:Outcome):string[]{
 const q=misfitOf(job,o);return q?[`校正後的標準件和它該有的值，一般差 ${q.usual.toPrecision(2)}，最大 ${q.most.toPrecision(2)}（${(q.hz/1e9).toPrecision(4)} GHz）；這只表示標準件之間合不合，差得小不代表校正對`]:[];
}
/** −300 dB, so that the logarithm of zero can be drawn. The band of errors starts from the same value. */
const FLOOR=1e-15,db=(re:number,im:number)=>20*Math.log10(Math.max(Math.hypot(re,im),FLOOR));
/** Every frequency as a point; a frequency without a value breaks the line. */
export function magnitudeCurve(n:NetworkView,i:number,j:number,id:string,name:string,color:string):Curve{
 const doubt=doubts(n);return {...(doubt?{doubt}:{}),id,name,color,xLabel:'頻率 (GHz)',yLabel:'幅度 (dB)',axis:'left',points:Array.from(n.freqHz,(f,k)=>{const a=index(n,k,i,j);return {x:f/1e9,y:n.mask.at(a/2)?db(n.data.at(a)!,n.data.at(a+1)!):NaN}})};
}
export class ResultView {
 readonly root=el('div','b-cal-result');private readonly head=el('div','b-result-head');private readonly params=el('div','b-result-params');private readonly figure:FigureView;private readonly foot=el('p','b-note b-result-foot');
 private readonly list=el('div','b-result-list');private devices:readonly Device[]=[];/** Device on screen; −1 shows all of them together. */private at=0;private shown=new Set<string>();private files:readonly Candidate[]=[]; private against='';/** Files made from the results, by the file of the device. */private added:Record<string,string>={};
 private range?:ErrorRange;private ranging=0;/** Counts the requests: only the last one is finished. */private ranged=0;/** The button that shows how far the work on it is. */private busy?:HTMLElement;
 /** How well a reading repeats, and how well the standards are known: empty counts as exact. Coaxial connections of one public set stay within a circle made with −40 dB in 84 to 100 % of the cases, and with −50 dB in 59 to 93 %. */
 private repeat='-40';private known={length:'',reflection:'',ohms:''};/** Files that the repeatability was found from. The range is wider as they are few. */private repeats?:{readonly ids:readonly string[]};
 constructor(private readonly host:BenchHost,private readonly back:()=>void,private readonly toChart:()=>void,/** Opens a calculation with the result, when the program has them. */private readonly analyse:((tool:string,ids:readonly string[])=>void)|undefined,/** Look at what the pads add. */private readonly pads:()=>void){this.figure=new FigureView(host);this.list.setAttribute('role','group');this.list.setAttribute('aria-label','待測件');this.root.append(this.list,this.head,this.params,this.figure.root,this.foot)}
 set(devices:readonly Device[]){
  const ports=(d:readonly Device[])=>d.find(q=>q.outcome)?.outcome!.ports,n=ports(devices)??0;if(n!==ports(this.devices)||!this.shown.size)this.shown=new Set(n===1?['0,0']:n===2?['1,0','0,0']:['1,0','2,0','3,0','0,0']);
  this.devices=devices;this.at=devices.length>1?-1:0;this.added={};delete this.range;this.ranging=0;
 }
 private show(k:number){this.at=k;delete this.range;this.ranging=0;this.render()}
 /** The settings were changed after this result. */outdated=false;
 get ready(){return this.devices.length>0}
 /** A port that was calibrated by itself is S11 in its own file, and S22 on screen when it is port 2. */
 private sOf(i:number,j:number,port=this.devices[this.at]?.port??0):string{const p=Math.max(0,port);return `S${i+p+1}${j+p+1}`}
 private get outcome():Outcome|undefined{return this.devices[this.at]?.outcome}
 private get info():ResultInfo{return this.devices[this.at].info!}
 clear(){this.devices=[];this.at=0;delete this.range;this.ranging=0;this.against='';this.added={}}
 /** The result as a file, or something made from it, with what was done to it in the head. */
 text(d:Device,made?:Network,more:readonly string[]=[]){const o=d.outcome!,info=d.info!,range=!made&&d===this.devices[this.at]&&this.range,n=made??outcomeNetwork(o),lost=o.rows.length-outcomeNetwork(o).freqHz.length,weak=o.rows.filter(r=>'s' in r&&r.weak).length;return `! ${info.method}，${o.rows.length-lost} / ${o.rows.length} 個頻率點有解${weak?`，其中 ${weak} 點誤差較大`:''}${lost?`；${lost} 個解不出來的頻率沒有寫入`:''}\n${[...info.assumed,...more].map(t=>`! ${t.replace(/[\r\n]+/g,' ')}\n`).join('')}${range?`! ${this.spread(true)}\n`:''}`+writeTouchstone(n,madeBy)+(info.files.length?`! 使用的檔案（SHA-256）\n${info.files.map(f=>`! ${f.name.replace(/[\r\n]+/g,' ')}　${f.sha256}\n`).join('')}`:'')}
 private file(d:Device){return `${d.name.replace(/[\\/:*?"<>|]/g,' ')}_校正.s${d.outcome!.ports}p`}
 /** Device whose pads can be looked at: the one on screen, or the first with a result. */
 get current():Device|undefined{const d=this.devices[this.at];return d?.outcome?d:this.at<0?this.done[0]:undefined}
 private get done(){return this.devices.filter(d=>d.outcome)}
 /** Results as files of the project, made once. */
 private async keep(list:readonly Device[]):Promise<string[]>{
  const ids:string[]=[];for(const d of list){if(!this.added[d.id]||!this.host.sources().some(s=>s.id===this.added[d.id]))this.added[d.id]=await this.host.addFile(this.file(d),this.text(d))??'';if(this.added[d.id])ids.push(this.added[d.id])}return ids;
 }
 private async check(list:readonly Device[]){const ids=await this.keep(list);if(ids.length)this.analyse?.('規格檢查',ids)}
 /** Analyses that start from the numbers of a result, by the ports it has. What they are asked for comes before their names. */
 private ways(d:Device):MenuItem[]{
  const n=d.outcome!.ports,go=(tool:string,label=tool):MenuItem=>({label,run:()=>void this.keep([d]).then(ids=>{if(ids.length)this.analyse?.(tool,ids)})}),both:MenuItem[]=n===2?[go('傳輸線'),go('濾波器'),'-',go('穩定度'),go('最大增益'),'-']:[];
  return [...(n<=2?[go('電容與電感','元件值（電容、電感、Q）')]:[go('差動 S 參數')]),...both,go('時域 TDR','時域（沿線阻抗、時間閘）'),go('參數轉換','參數轉換（S、Z、Y）'),go('檔案比對'),go('曲線處理')];
 }
 /** Every result by itself, or all of them against each other. */
 private analysing(list:readonly Device[]):HTMLElement{
  const b=act('計算',()=>{const r=b.getBoundingClientRect(),one=list.length===1?list[0]:undefined;openContextMenu(one?this.ways(one):[{label:'批次統計',run:()=>void this.keep(list).then(ids=>{if(ids.length>1)this.analyse?.('批次統計',ids)})},'-',...list.map((d):MenuItem=>({label:d.name,items:this.ways(d),run:()=>{/* opens beside */}}))],r.left,r.bottom+4,'計算')},'b-link');
  b.setAttribute('aria-haspopup','menu');return b;
 }
 private async chartAll(){
  const [i,j]=[...this.shown][0].split(',').map(Number),ids=await this.keep(this.done),p=newPlot(this.host,'xy',this.unit==='顆'?`${this.done.length} 顆待測件`:'SOL 校正結果');
  for(const id of ids){const s=this.host.sources().find(v=>v.id===id);if(s)p.traces.push(networkTrace(this.host,p,s,i,j))}
  p.settings=applyRanges(p.settings!,this.figure.own);if(p.traces.length&&this.host.dispatch({type:'add',plot:p},p.id))this.toChart();
 }
 private saveAll(){
  const used=new Set<string>(),files=this.done.map(d=>{const [,stem,end]=/^(.*)(\.s\dp)$/.exec(this.file(d))!;let name=stem+end;for(let k=2;used.has(name.toLowerCase());k++)name=`${stem} ${k}${end}`;used.add(name.toLowerCase());return {name,bytes:new TextEncoder().encode(this.text(d))}});
  download(new Blob([zipFiles(files) as BlobPart],{type:'application/zip'}),'校正結果.zip');this.host.report(`已輸出 ${files.length} 個檔案`);
 }
 private async chart(){const [id]=await this.keep([this.devices[this.at]]),s=this.host.sources().find(v=>v.id===id);if(s&&plotFile(this.host,s,this.figure.own))this.toChart()}
 /** A chart still showing an earlier result of the same device. */
 private old():Alert[]{
  const now=outcomeNetwork(this.outcome!),same=(n:NetworkView)=>n.freqHz.length===now.freqHz.length&&n.data.length===now.data.length&&now.data.every((v,k)=>Math.abs(v-n.data.at(k)!)<1e-9);
  const s=this.host.sources().find(q=>{if(q.name!==this.file(this.devices[this.at])||!this.host.plots().some(p=>p.traces.some(t=>t.sourceId===q.id)))return false;const n=this.host.parsed(q.id)?.net;return !!n&&!same(n)});
  return s&&!this.outdated?[{say:'曲線圖畫的還是之前的結果',fix:{label:'更新曲線圖',run:()=>void this.replace(s.id)}}]:[];
 }
 private async replace(from:string){
  const [to]=await this.keep([this.devices[this.at]]);if(!to)return;
  try{const r=stageSourceReplacement(this.host.plots(),from,to,id=>this.host.parsed(id));if(this.host.dispatch({type:'replace',plots:r.plots})){this.render();this.host.report(`${r.plotCount} 張圖已更新`)}}catch(e){this.host.report('不能直接更新曲線圖：'+(e as Error).message)}
 }
 /** Quality of one device in a few words. */
 private brief(d:Device):string{const n=(t:(r:Row)=>boolean)=>d.outcome!.rows.filter(t).length;if(!d.outcome)return '沒有校正';const lost=n(r=>'reason' in r);return lost?`${lost} 點沒有結果`:ALL}
 private render(){
  const many=this.devices.length>1;this.root.classList.toggle('many',many);this.list.hidden=!many;
  if(many)refill(this.list,...[undefined,...this.devices].map((d,k)=>{const b=act('',()=>this.show(k-1),'b-tab');b.append(el('span','',d?.name??'全部'),el('span','b-note'+(d&&!d.outcome?' b-bad':''),d?this.brief(d):`${this.devices.length} ${this.unit}`));if(d)b.title=d.name;b.setAttribute('aria-pressed',String(k-1===this.at));return b}));
  if(this.at<0)this.together();else if(this.outcome)this.single();else this.missing(this.devices[this.at]);
 }
 /** With ports calibrated by themselves, the entries are results and not parts. */
 private get unit(){return this.devices.some(d=>(d.port??-1)>=0)?'個結果':'顆'}
 private missing(d:Device){
  refill(this.head,el('div','',el('h1','',d.name+' 沒有校正'),el('p','b-note b-bad',d.reason??'')),el('div','b-actions',act('改設定',()=>this.back(),'b-link'),d.retry?act(d.retry.label,d.retry.run,'b-primary'):null));
  refill(this.params);this.foot.textContent=this.unit==='顆'?'其他待測件不受影響':'其他結果不受影響';this.figure.show([],[],[undefined,undefined]);
 }
 /** One parameter of every device in one picture. */
 private together(){
  const done=this.done,failed=this.devices.length-done.length,first=done[0]?.outcome,unsure=done.filter(d=>this.brief(d)!==ALL).length,actions=done.length?[...(this.analyse?[this.analysing(done),act('規格檢查',()=>void this.check(done),'b-link')]:[]),act('畫成曲線圖',()=>void this.chartAll(),'b-link'),act('全部輸出',()=>this.saveAll(),'b-primary')]:[];
  refill(this.head,el('div','',el('h1','',done.length?this.unit==='顆'?`${done.length} 顆${done[0].info!.title}${failed?`，${failed} 顆沒有校正`:''}`:`${done[0].info!.title}，${done.length} 個結果${failed?`，${failed} 個沒有校正`:''}`:this.unit==='顆'?'沒有一顆能校正':'沒有校正'),el('p','b-note',unsure?`${unsure} ${this.unit}有算不出來的頻率`:done.length?`每一點都有結果　${done[0].info!.method}`:''),...(this.outdated&&done.length?[this.warn({say:'設定改過了，這是改之前的結果',fix:{label:'重新校正',run:done[0].info!.redo}})]:[])),el('div','b-actions',act('改設定',()=>{closePicker();this.back()},'b-link'),...actions));
  if(!first){refill(this.params);this.foot.textContent='';this.figure.show([],[],[undefined,undefined]);return}
  const n=first.ports,key=[...this.shown][0],[i,j]=key.split(',').map(Number),params=Array.from({length:n**2},(_,k)=>{const q=Math.floor(k/n)+','+k%n,b=act(n===1?[...new Set(done.map(d=>this.sOf(0,0,d.port??0)))].join('、'):'S'+q.split(',').map(v=>+v+1).join(''),()=>{this.shown=new Set([q]);this.render()},'b-param');b.setAttribute('aria-pressed',String(q===key));if(q===key)b.style.setProperty('--c',this.colour(0));return b});
  this.params.className='b-result-params p'+n;refill(this.params,el('div','b-params',...params));
  const curves=done.map((d,k)=>magnitudeCurve(this.whole(d.outcome!),i,j,'d'+k,d.name,this.colour(k)));this.figure.show(curves,[],dbFloor(curves));this.foot.textContent=done[0].info!.notes.join('　');
 }
 private warn(a:Alert){return el('p','b-note b-bad',a.say,...(a.fix?['　',act(a.fix.label,a.fix.run,'b-link b-accent')]:[]))}
 private single(){
  const o=this.outcome!,lost=bands(o.rows,r=>'reason' in r),weak=bands(o.rows,r=>'s' in r&&!!r.weak),count=(b:readonly {points:number}[])=>b.reduce((n,q)=>n+q.points,0),solved=o.rows.length-count(lost),unsure=count(weak),counts=`${solved} 點${lost.length?'':'都'}有結果${unsure?`（${unsure} 點誤差較大）`:''}${lost.length?`、${count(lost)} 點沒有結果`:''}`;
  const range=(b:{from:number;to:number})=>b.from===b.to?(b.from/1e9).toPrecision(4)+' GHz':frequencyRange(b.from,b.to),list=(b:readonly {from:number;to:number}[])=>b.slice(0,2).map(range).join('、')+(b.length>2?` 等 ${b.length} 段`:'');
  const reason=o.rows.find((r):r is Extract<Row,{reason:string}>=>'reason' in r)?.reason,says=[...(lost.length?[`${list(lost)} 沒有結果：${reason}`]:[]),...(weak.length?[`${list(weak)} ${o.load?'短路和另一個標準件的讀值太像':'線長差不合適'}，誤差較大`]:[])];
  refill(this.head,el('div','',el('h1','',`${this.info.title}，${counts}`),el('p','b-note',[says.join('；')||`${this.info.name}　${this.info.method}`,...this.gain()].join('；')),...[...(this.outdated?[{say:'設定改過了，這是改之前的結果',fix:{label:'重新校正',run:this.info.redo}}]:[]),...this.info.alerts,...this.old()].map((a:Alert)=>this.warn(a))),el('div','b-actions',act('改設定',()=>{closePicker();this.back()},'b-link'),this.analyse?this.analysing([this.devices[this.at]]):null,o.ports<=2&&this.info.job.method!=='split'&&this.info.job.method!=='deembed'?act('扣焊墊',()=>this.pads(),'b-link'):null,this.analyse?act('規格檢查',()=>void this.check([this.devices[this.at]]),'b-link'):null,act('畫成曲線圖',()=>void this.chart(),'b-link'),act(`輸出 S${o.ports}P`,()=>{const d=this.devices[this.at],name=this.file(d);download(new Blob([this.text(d)],{type:'text/plain'}),name);this.host.report('已輸出 '+name)},'b-primary')));
  const cell=(i:number,j:number)=>{const key=i+','+j,b=act(this.sOf(i,j),()=>{if(this.shown.has(key)){if(this.shown.size>1)this.shown.delete(key)}else this.shown.add(key);this.render()},'b-param');b.setAttribute('aria-pressed',String(this.shown.has(key)));const k=[...this.shown].indexOf(key);if(k>=0)b.style.setProperty('--c',this.colour(k));return b};
  const slot:Slot={key:'compare',kind:'dut',ports:Array.from({length:o.ports},(_,p)=>p)},other=this.host.sources().find(s=>s.id===this.against),own=this.devices[this.at]?.id,here=new Set(this.info.files.map(f=>f.sha256));
  const compare=act(other?'對照 '+shortName(other):'和已知答案比較',()=>openPicker(this.host,compare,'對照檔案',()=>rank(slot,this.files).map(r=>{const n=this.files.find(f=>f.id===r.id)?.net;return {...r,best:false,net:n,used:here.has(r.id)?r.id===own?'待測件':'標準件':undefined,info:n?[`${n.ports} 埠`,frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0),`${n.freqHz.length} 點`]:[]}}).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})),this.against,id=>{this.against=id;this.render()}),'b-link b-accent');compare.setAttribute('aria-haspopup','listbox');compare.dataset.place='compare';
  this.params.className='b-result-params p'+o.ports;refill(this.params,el('div','b-params',...Array.from({length:o.ports**2},(_,k)=>cell(Math.floor(k/o.ports),k%o.ports))),compare,...(e=>this.range?[el('span','b-note',this.difference()),...e]:[...e,el('span','b-note',this.difference())])(this.errors()));
  const curves=this.curves();this.figure.show(curves,this.strip(),dbFloor(curves));this.foot.textContent=this.info.notes.join('　');
 }
 private colour(k:number){return benchPalette[k%benchPalette.length]}
 refresh(files:readonly Candidate[]){this.files=files;if(this.against&&!files.some(f=>f.id===this.against&&(f.net?.ports===this.outcome?.ports||this.outcome?.ports===1&&f.net))&&this.outcome)this.against='';if(this.ready)this.render()}
 private converted?:{from:NetworkView;ohms:number;to:NetworkView|undefined};
 /** The file to compare with, brought to the impedance of the result. */
 private get reference(){
  const n=this.files.find(f=>f.id===this.against)?.net,o=this.outcome;if(!n||!o)return undefined;
  if(this.converted?.from!==n||this.converted.ohms!==o.z0)this.converted={from:n,ohms:o.z0,to:referredTo(n,o.z0)};return this.converted.to;
 }
 /** Every frequency, with holes where there is no result. */
 private whole(o:Outcome):NetworkView{
  const n=o.ports,all:NetworkView={...outcomeNetwork(o)},full=new Float64Array(o.rows.length*n*n*2),mask=new Uint8Array(o.rows.length*n*n);
  o.rows.forEach((r,k)=>{if('s' in r)r.s.forEach((q,i)=>q.forEach((c,j)=>{const a=k*n*n+i*n+j;full[2*a]=c.re;full[2*a+1]=c.im;mask[a]=1}))});
  return {...all,freqHz:Float64Array.from(o.rows,r=>r.hz),data:full,mask,quality:undefined,gaps:undefined};
 }
 /** Where the calibrated port is in the file it is compared with. */
 private shift(n:NetworkView|undefined):number{const p=this.devices[this.at]?.port??0;return n&&p>0&&n.ports>p?p:0}
 private curves():Curve[]{
  const net=this.whole(this.outcome!),ref=this.reference,out:Curve[]=[];
  [...this.shown].forEach((key,k)=>{const [i,j]=key.split(',').map(Number),name=this.sOf(i,j),at=this.shift(ref);if(ref)out.push({...magnitudeCurve(ref,i+at,j+at,'r'+key,name+' 對照',this.colour(k)),dash:'5 3',width:1.2});const c=magnitudeCurve(net,i,j,'c'+key,name,this.colour(k)),near=this.range;out.push(near?{...c,errorShow:'band',...this.width(i,j)}:c)});return out;
 }
 /** The band in dB. Downwards it is wider, and without end once the error is as large as the value. */
 private width(i:number,j:number){
  const radius=this.range!.radius(this.reach,this.repeats?.ids.length),part=this.outcome!.rows.map((r,q)=>{const e=radius[q]?.[i][j],size='s' in r?Math.max(Math.hypot(r.s[i][j].re,r.s[i][j].im),FLOOR):NaN;return e===undefined?[NaN,NaN]:magnitudeBand(size,e).map(v=>20*Math.log10(v/size))});
  return {err:part.map(b=>b[1]),errLow:part.map(b=>-b[0])};
 }
 /** More out than in, judged as IEEE 370 judges a file (passivity.ts). Only whoever measured knows whether the device amplifies, so the number is given with that condition. */
 private gain():string[]{
  const q=passivityOf(this.outcome!);if(!q||q.share>PASSIVE)return [];
  return [`被動性 ${passivityShare(q.share)}，${(q.hz/1e9).toPrecision(4)} GHz 出來的最多比進去的大 ${(10*Math.log10(q.power)).toPrecision(2)} dB；待測件若沒有放大，多出來的就是誤差`];
 }
 private get reach(){return Math.min(.1,10**(number(this.repeat)/20))}
 /** Two ports between lines: the files of the lines say how unlike each other they are, and not what they have in common. */
 private get lined(){const m=this.info.job.method;return (m==='trl'||m==='mtrl')&&this.outcome?.ports===2}
 /** What most of the range comes from: that is worth measuring again, or better. */
 private largest(use?:(to:number,from:number)=>boolean):string{const all=this.range?.shares(this.reach,use)??[];return all.length>1?`主要來自${all.slice(0,2).map(p=>`${p.from} ${Math.round(100*p.part)}%`).join('、')}`:''}
 /** Places whose reading is the mean of several files: their own scatter counts, not the stated repeatability. */
 private get several(){return this.info?[...new Set(jobPicks(this.info.job).map(p=>p.network))].filter(repeatsOf).length:0}
 /** The usual and the largest radius of the error, over the parameters on screen or over all of them. */
 private spread(all=false):string{
  const d=(this.range?.radius(this.reach,this.repeats?.ids.length)??[]).flatMap(m=>m?m.flatMap((r,i)=>r.filter((_,j)=>all||this.shown.has(i+','+j))):[]).sort((a,b)=>a-b);
  return d.length?`95% 誤差：一般 ±${d[d.length>>1].toPrecision(2)}，最大 ±${d[d.length-1].toPrecision(2)}`+(all?`（複數值；每次量測重複到 ${this.repeat} dB${this.repeats?`，由 ${this.repeats.ids.length} 個檔案算出，檔案少所以放寬`:""}${this.several?'；重複量測過的件用它自己的散佈':''}，${this.stated()}${this.outcome!.ports<2?'':this.range?.told.noise===undefined?'，儀器的雜訊沒有算進去':'，儀器的雜訊由反射標準的檔案算出'}${this.largest()&&'，'+this.largest()}）`:''):'';
 }
 private errors():HTMLElement[]{
  if(!this.range){this.busy=act(this.ranging?`計算中 ${Math.round(this.ranging*100)}%`:'顯示誤差範圍',()=>void this.measure(),'b-link b-accent');return [this.busy]}
  const method=this.info.job.method,again=()=>void this.measure();
  const field=(name:string,label:string,value:string,unit:string,fits:(v:number)=>boolean,wrong:string,put:(t:string)=>void,title:string,blank='不計')=>{const e=entry(label,value,t=>{const q=number(t);if(t.trim()===''&&name!=='重複性'){put('');return}if(fits(q))put(String(q));else{this.host.report(wrong);this.render()}},true);if(name!=='重複性')e.placeholder=blank;const row=el('label','b-repeat',name,el('span','b-unit',e,el('span','',unit)));row.title=title;return row};
  const fields:HTMLElement[]=[field('重複性','每次量測重複到',this.repeat,'dB',q=>q>=-120&&q<=-20,'重複性要在 −120 到 −20 dB 之間',t=>{this.repeat=t;delete this.repeats;if(this.range&&(this.range.only||!inProportion(this.reach)))again();else this.render()},'同一個標準件拆下再接上，讀值會差多少（均方根）')];
  const from=act(this.repeats?`由 ${this.repeats.ids.length} 個檔案算出`:'由檔案算',()=>openPicker(this.host,from,'同一個標準件重複接上的檔案',()=>rank({key:'repeat',kind:'dut',ports:[0]},this.files).map(r=>{const n=this.files.find(f=>f.id===r.id)?.net;return {...r,best:false,net:n,info:n?[`${n.ports} 埠`,frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0),`${n.freqHz.length} 點`]:[]}}).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})),'',()=>{},{on:this.repeats?.ids??[],set:ids=>this.fromFiles(ids,again)}),'b-link');
  fields.push(from);if(method==='sol'||method==='solt')fields.push(field('長度公差 ±','標準件的長度公差',this.known.length,'mm',q=>q>0&&q<=5,'長度公差要在 0 到 5 mm 之間',t=>{this.known.length=t;again()},'短路、開路和直通的長度可能差多少。校正件的規格書會寫，例如 NIST 用的 2.4 mm 校正件是 ±0.02 mm、3.5 mm 是 ±0.05 mm'),field('匹配公差','匹配的反射公差',this.known.reflection,'dB',q=>q>=-80&&q<=-10,'匹配公差要在 −80 到 −10 dB 之間',t=>{this.known.reflection=t;again()},'匹配和直通兩端的反射，規格書保證在多少以下'));
  const matched=method==='lrm'||method==='lrrm',told=this.range.told;
  if(matched)fields.push(field('匹配電阻 ±','匹配電阻的公差',this.known.ohms,'%',q=>q>0&&q<=20,'匹配電阻的公差要在 0 到 20% 之間',t=>{this.known.ohms=t;again()},'直流電阻可能差多少'));
  if(this.lined)fields.push(field('線的阻抗 ±','線的阻抗的公差',this.known.ohms,'%',q=>q>0&&q<=20,'線的阻抗的公差要在 0 到 20% 之間',t=>{this.known.ohms=t;again()},'所有的線一起差多少。線的檔案看不出來；有兩埠的匹配檔時，由兩埠算出的差推算',told.ohms===undefined?'不計':`${(100*told.ohms).toPrecision(2)}`));
  if(matched||this.lined)fields.push(field('標準件反射','標準件多出來的反射',this.known.reflection,'dB',q=>q>=-80&&q<=-10,'標準件反射要在 −80 到 −10 dB 之間',t=>{this.known.reflection=t;again()},'每一件標準件的接頭多反射多少。三條線以上時由線的檔案算出，不用填',told.lines===undefined?'不計':`${(20*Math.log10(told.lines)).toFixed(0)}`));
  this.busy=el('span','b-note',this.ranging?`計算中 ${Math.round(this.ranging*100)}%`:[this.spread(),this.largest((i,j)=>this.shown.has(i+','+j)),this.agreement()].filter(Boolean).join('　'));return [el('div','b-range',...fields,this.busy,act('隱藏誤差',()=>{this.ranged++;this.ranging=0;delete this.range;this.render()},'b-link'))];
 }
 /** The spare equation of a known thru against what the stated tolerances allow: without them nothing can be said. */
 private agreement():string{
  const o=this.outcome!,{length,reflection}=this.known;if(!o.spare||!this.range||!length&&!reflection)return '';const room=this.range.spare(this.reach,this.repeats?.ids.length),each=o.spare.map((v,k)=>v.reduce((m,q,i)=>q&&room[i]?Math.max(m,Math.hypot(q.re-1,q.im)/room[i]![k]):m,0)),part=Math.max(...each),job=this.info!.job,at=job.method==='solt'&&o.ports>2?` ${joinsOf(job)[each.indexOf(part)].ports.map(p=>p+1).join('–')} `:'';
  return part>1.5?`直通檢查：${at&&`直通${at}`}差是公差允許的 ${part.toPrecision(2)} 倍，可能有檔案放錯或定義不對`:`直通檢查：${at&&`最多的是${at}，`}差是公差允許的 ${part.toPrecision(2)} 倍，沒有發現問題`;
 }
 private fromFiles(ids:readonly string[],again:()=>void){
  const nets=ids.flatMap(id=>this.files.find(f=>f.id===id)?.net??[]);if(nets.length<2){if(this.repeats){delete this.repeats;keepPopover(again)}return}
  try{const q=repeatability(nets);this.repeat=String(Number((20*Math.log10(Math.min(.1,Math.max(1e-6,q.rms)))).toFixed(1)));this.repeats={ids};keepPopover(again)}catch(e){this.host.report('算不出重複性：'+(e as Error).message)}
 }
 /** What the range takes for granted, or what it allows for. */
 private stated():string{
  const {length,reflection,ohms}=this.known,method=this.info.job.method,told=this.range?.told,ends=reflection?`標準件反射 ${reflection} dB`:told?.lines===undefined?'標準件反射當作正確':`標準件反射由線算出 ${(20*Math.log10(told.lines)).toFixed(0)} dB`;
  if(method==='lrm'||method==='lrrm')return (ohms?`匹配電阻 ±${ohms}%`:'匹配電阻當作正確')+'，'+ends;
  if(this.lined)return (ohms?`線的阻抗 ±${ohms}%`:told?.ohms===undefined?'線的阻抗當作正確':`線的阻抗由兩埠的匹配算出 ±${(100*told.ohms).toPrecision(2)}%`)+'，'+ends;
  if(method!=='sol'&&method!=='solt')return '標準件的定義當作正確';
  return length||reflection?[length?`標準件長度 ±${length} mm`:'標準件長度當作正確',reflection?`匹配公差 ${reflection} dB`:'匹配當作正確'].join('，'):'標準件的定義當作正確';
 }
 private async measure(){
  const o=this.outcome!,turn=++this.ranged,here=()=>this.outcome===o&&turn===this.ranged,job=this.info.job,{length,reflection,ohms}=this.known,allowed:Tolerance={...(length?{lengthM:number(length)/1e3}:{}),...(reflection?{reflection:10**(number(reflection)/20)}:{}),...(ohms?{ohms:number(ohms)/100}:{})};this.ranging=.001;this.render();
  try{const r=await errorRange(job,o,this.reach,allowed,()=>new Promise(k=>setTimeout(k)),q=>{if(!here())return false;this.ranging=Math.max(q,.001);if(this.busy)this.busy.textContent=`計算中 ${Math.round(q*100)}%`;return true});if(r&&here())this.range=r}
  catch(e){this.host.report('算不出誤差範圍：'+(e as Error).message)}finally{if(here()){this.ranging=0;this.render()}}
 }
 /** Largest and typical distance to the known answer, over the parameters on screen. */
 private difference():string{
  const ref=this.reference,o=this.outcome!;if(!ref)return this.against?'對照檔案的參考阻抗不是實數，不能比較':'';const was=[...new Set(this.converted!.from.z0.map(z=>z.re))].join('、');const net=outcomeNetwork(o),g=commonGrid([net,ref]);if(!g.hz.length)return '沒有相同的頻率點';
  const d:number[]=[];g.hz.forEach((_,k)=>{for(const key of this.shown){const [i,j]=key.split(',').map(Number),a=index(net,g.at[0][k],i,j),b=index(ref,g.at[1][k],i+this.shift(ref),j+this.shift(ref));if(ref.mask.at(b/2))d.push(Math.hypot(net.data.at(a)!-ref.data.at(b)!,net.data.at(a+1)!-ref.data.at(b+1)!))}});
  if(!d.length)return '';d.sort((a,b)=>a-b);return `複數差異：一般 ${d[d.length>>1].toPrecision(2)}，最大 ${d[d.length-1].toPrecision(2)}`+(ref!==this.converted!.from?`（對照檔案已從 ${was} Ω 換算到 ${o.z0} Ω）`:was===String(o.z0)?'':'（有一方的參考阻抗寫 1 Ω，是正規化的寫法，直接比較）');
 }
 private strip():Band[]{
  const o=this.outcome!,step=(o.rows.at(-1)!.hz-o.rows[0].hz)/Math.max(1,o.rows.length-1)/2,test:[(r:Row)=>boolean,string|undefined,string][]=[[r=>'reason' in r,'#c2352b','沒有結果'],[r=>'s' in r&&!!r.weak,'#e8a317','誤差較大'],[r=>'s' in r&&!r.weak,undefined,'線長差合適']];
  if(!o.permittivity&&!o.delays&&!o.rows.some(r=>'reason' in r||r.weak))return [];
  return test.flatMap(([t,color,text])=>bands(o.rows,t).map(b=>({from:(b.from-step)/1e9,to:(b.to+step)/1e9,...(color?{color}:{}),text:o.permittivity||o.delays||text==='沒有結果'||text==='誤差較大'?text:'有結果'})));
 }
}
