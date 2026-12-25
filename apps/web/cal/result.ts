import {rank,type Candidate,type Slot} from '../../../packages/calibration/file-match';
import {bands,commonGrid,outcomeNetwork,type Outcome,type Row} from '../../../packages/calibration/workflow';
import type {Curve} from '../../../packages/chart/multi';
import {index,type NetworkView} from '../../../packages/model/network';
import {benchPalette} from '../../../packages/model/origin-style';
import {writeTouchstone} from '../../../packages/project/touchstone-writer';
import {download} from '../browser/export';
import {act,el,refill} from '../dom';
import {frequencyRange,plotFile,shortName} from '../files';
import type {BenchHost} from '../host';
import {dbFloor,FigureView,type Band} from './figure-view';
import {closePicker,openPicker} from './picker';
export interface ResultInfo{readonly title:string;readonly name:string;readonly method:string;readonly notes:readonly string[];/** Something to correct, with the way to do it. */readonly alert?:{readonly say:string;readonly fix?:{readonly label:string;readonly run:()=>void}}}
const db=(re:number,im:number)=>20*Math.log10(Math.max(Math.hypot(re,im),1e-15));
/** Every frequency as a point; a frequency without a value breaks the line. */
export function magnitudeCurve(n:NetworkView,i:number,j:number,id:string,name:string,color:string):Curve{
 return {id,name,color,xLabel:'頻率 (GHz)',yLabel:'幅度 (dB)',axis:'left',points:Array.from(n.freqHz,(f,k)=>{const a=index(n,k,i,j);return {x:f/1e9,y:n.mask.at(a/2)?db(n.data.at(a)!,n.data.at(a+1)!):NaN}})};
}
export class ResultView {
 readonly root=el('div','b-cal-result');private readonly head=el('div','b-result-head');private readonly params=el('div','b-result-params');private readonly figure:FigureView;private readonly foot=el('p','b-note b-result-foot');
 private outcome?:Outcome;private info!:ResultInfo;private shown=new Set<string>();private files:readonly Candidate[]=[];private against='';private added='';
 constructor(private readonly host:BenchHost,private readonly back:()=>void,private readonly toChart:()=>void){this.figure=new FigureView(host);this.root.append(this.head,this.params,this.figure.root,this.foot)}
 set(o:Outcome,info:ResultInfo,files:readonly Candidate[]){this.outcome=o;this.info=info;this.files=files;this.added='';this.shown=new Set(o.ports===1?['0,0']:o.ports===2?['1,0','0,0']:['1,0','2,0','3,0','0,0']);if(this.against&&!files.some(f=>f.id===this.against&&f.net?.ports===o.ports))this.against='';this.render()}
 private get text(){const o=this.outcome!,n=outcomeNetwork(o),lost=o.rows.length-n.freqHz.length,bad=o.rows.filter(r=>'s' in r&&r.suspect).length;return `! ${this.info.method}，${n.freqHz.length} / ${o.rows.length} 個頻率點有解${bad?`，其中 ${bad} 點標準件互相對不上、不可信`:''}${lost?`；${lost} 個解不出來的頻率沒有寫入`:''}\n`+writeTouchstone(n)}
 private get file(){return `${this.info.name}_校正.s${this.outcome!.ports}p`}
 private async chart(){
  if(!this.added||!this.host.sources().some(s=>s.id===this.added))this.added=await this.host.addFile(this.file,this.text)??'';
  const s=this.host.sources().find(v=>v.id===this.added);if(s&&plotFile(this.host,s))this.toChart();
 }
 private render(){
  const o=this.outcome!,good=o.rows.filter(r=>'s' in r).length,lost=bands(o.rows,r=>'reason' in r),suspect=bands(o.rows,r=>'s' in r&&!!r.suspect),weak=bands(o.rows,r=>'s' in r&&!!r.weak&&!r.suspect),doubtful=o.rows.filter(r=>'s' in r&&r.suspect).length;
  const range=(b:{from:number;to:number})=>b.from===b.to?(b.from/1e9).toPrecision(4)+' GHz':frequencyRange(b.from,b.to),list=(b:readonly {from:number;to:number}[])=>b.slice(0,2).map(range).join('、')+(b.length>2?` 等 ${b.length} 段`:'');
  const reason=o.rows.find((r):r is Extract<Row,{reason:string}>=>'reason' in r)?.reason,says=[...(lost.length?[`${list(lost)} 沒有結果：${reason}`]:[]),...(suspect.length?[`${list(suspect)} 標準件互相對不上，不可信`]:[]),...(weak.length?[`${list(weak)} 線長差不合適，誤差較大`]:[])];
  refill(this.head,el('div','',el('h1','',`${this.info.title}，${good-doubtful} / ${o.rows.length} 點可用`),el('p','b-note',says.join('；')||`${this.info.name}　${this.info.method}`),...(this.info.alert?[el('p','b-note b-bad',this.info.alert.say,...(this.info.alert.fix?['　',act(this.info.alert.fix.label,this.info.alert.fix.run,'b-link b-blue')]:[]))]:[])),el('div','b-actions',act('改設定',()=>{closePicker();this.back()},'b-link'),act('畫成圖表',()=>void this.chart(),'b-link'),act(`輸出 S${o.ports}P`,()=>{download(new Blob([this.text],{type:'text/plain'}),this.file);this.host.report('已輸出 '+this.file)},'b-primary')));
  const cell=(i:number,j:number)=>{const key=i+','+j,b=act(`S${i+1}${j+1}`,()=>{if(this.shown.has(key)){if(this.shown.size>1)this.shown.delete(key)}else this.shown.add(key);this.render()},'b-param');b.setAttribute('aria-pressed',String(this.shown.has(key)));const k=[...this.shown].indexOf(key);if(k>=0)b.style.setProperty('--c',this.colour(k));return b};
  const slot:Slot={key:'compare',kind:'dut',ports:Array.from({length:o.ports},(_,p)=>p)},other=this.host.sources().find(s=>s.id===this.against);
  const compare=act(other?'對照 '+shortName(other):'和已知答案比較',()=>openPicker(compare,'對照檔案',()=>rank(slot,this.files).map(r=>{const n=this.files.find(f=>f.id===r.id)?.net;return {...r,best:false,net:n,info:n?[`${n.ports} 埠`,frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0),`${n.freqHz.length} 點`]:[]}}),this.against,id=>{this.against=id;this.render()}),'b-link b-blue');compare.setAttribute('aria-haspopup','listbox');
  this.params.className='b-result-params p'+o.ports;refill(this.params,el('div','b-params',...Array.from({length:o.ports**2},(_,k)=>cell(Math.floor(k/o.ports),k%o.ports))),compare,el('span','b-note',this.difference()));
  const curves=this.curves();this.figure.show(curves,this.strip(),dbFloor(curves));this.foot.textContent=this.info.notes.join('　');
 }
 private colour(k:number){return benchPalette[k%benchPalette.length]}
 private get reference(){return this.files.find(f=>f.id===this.against)?.net}
 private curves():Curve[]{
  const o=this.outcome!,n=o.ports,all:NetworkView={...outcomeNetwork(o)},full=new Float64Array(o.rows.length*n*n*2),mask=new Uint8Array(o.rows.length*n*n);
  o.rows.forEach((r,k)=>{if('s' in r)r.s.forEach((q,i)=>q.forEach((c,j)=>{const a=k*n*n+i*n+j;full[2*a]=c.re;full[2*a+1]=c.im;mask[a]=1}))});
  const net:NetworkView={...all,freqHz:Float64Array.from(o.rows,r=>r.hz),data:full,mask},ref=this.reference,out:Curve[]=[];
  [...this.shown].forEach((key,k)=>{const [i,j]=key.split(',').map(Number),name=`S${i+1}${j+1}`;if(ref)out.push({...magnitudeCurve(ref,i,j,'r'+key,name+' 對照',this.colour(k)),dash:'5 3',width:1.2});out.push(magnitudeCurve(net,i,j,'c'+key,name,this.colour(k)))});return out;
 }
 /** Largest and typical distance to the known answer, over the parameters on screen. */
 private difference():string{
  const ref=this.reference,o=this.outcome!;if(!ref)return '';const net=outcomeNetwork(o),g=commonGrid([net,ref]);if(!g.hz.length)return '沒有相同的頻率點';
  const d:number[]=[];g.hz.forEach((_,k)=>{for(const key of this.shown){const [i,j]=key.split(',').map(Number),a=index(net,g.at[0][k],i,j),b=index(ref,g.at[1][k],i,j);if(ref.mask.at(b/2))d.push(Math.hypot(net.data.at(a)!-ref.data.at(b)!,net.data.at(a+1)!-ref.data.at(b+1)!))}});
  if(!d.length)return '';d.sort((a,b)=>a-b);return `複數差異：一般 ${d[d.length>>1].toPrecision(2)}，最大 ${d[d.length-1].toPrecision(2)}`;
 }
 private strip():Band[]{
  const o=this.outcome!,step=(o.rows.at(-1)!.hz-o.rows[0].hz)/Math.max(1,o.rows.length-1)/2,test:[(r:Row)=>boolean,string,string][]=[[r=>'reason' in r,'#c2352b','沒有結果'],[r=>'s' in r&&!!r.suspect,'#d4551c','標準件對不上，不可信'],[r=>'s' in r&&!!r.weak&&!r.suspect,'#e8a317','誤差較大'],[r=>'s' in r&&!r.weak&&!r.suspect,'#1a7f4b','線長差合適']];
  if(!o.permittivity&&!o.rows.some(r=>'reason' in r))return [];
  return test.flatMap(([t,color,text])=>bands(o.rows,t).map(b=>({from:(b.from-step)/1e9,to:(b.to+step)/1e9,color,text:o.permittivity||text==='沒有結果'?text:'有結果'})));
 }
}
