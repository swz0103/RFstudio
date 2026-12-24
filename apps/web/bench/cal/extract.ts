import {extractKit} from '../../../../packages/calibration/kit-extract';
import {kitModelNetwork,pnaEntryFields} from '../../../../packages/calibration/kit-fit';
import {filePorts,rank,type Candidate,type Slot} from '../../../../packages/calibration/file-match';
import type {Curve} from '../../../../packages/chart/multi';
import {index,type Network,type NetworkView} from '../../../../packages/model/network';
import {writeTouchstone} from '../../../../packages/project/touchstone-writer';
import {download} from '../../browser-export';
import {act,el,entry} from '../dom';
import {frequencyRange,shortName} from '../files';
import type {BenchHost} from '../host';
import {FigureView} from './figure-view';
import {extractSteps} from './formulas';
import {fileField,openPicker} from './picker';
type Kind='open'|'short'|'load'|'thru';type Extracted=ReturnType<typeof extractKit>;type Fit=Extracted['fit'];
export interface KitDefinition{readonly kind:Kind;readonly values:Readonly<Record<string,number>>}
const NAME:Record<Kind,string>={open:'開路',short:'短路',load:'匹配',thru:'直通'};
/** Port 1 of a two-port reading serves as the one-port standard. */
function reduce(n:NetworkView,ports:readonly number[]):Network{
 const k=ports.length,N=n.freqHz.length,data=new Float64Array(2*k*k*N),mask=new Uint8Array(k*k*N);
 for(let i=0;i<N;i++)for(let a=0;a<k;a++)for(let b=0;b<k;b++){const s=index(n,i,ports[a],ports[b]),t=i*k*k+a*k+b;data[2*t]=n.data.at(s)!;data[2*t+1]=n.data.at(s+1)!;mask[t]=n.mask.at(s/2)!}
 return {ports:k,waveDef:'power',freqHz:Float64Array.from(n.freqHz),data,mask,z0:ports.map(p=>({...n.z0[p]})),sourceId:n.sourceId};
}
/** Parameters of one calibration standard from its measurement. */
export class ExtractView {
 readonly root=el('div','b-cal-design');private readonly head=el('div','b-result-head');private readonly figure:FigureView;private readonly form=el('div','b-form');
 private kind:Kind='open';private file='';private lo='';private hi='';private last='';private fit?:Fit;private message='';private apart:Extracted['apart']=null;private files:readonly Candidate[]=[];private busy=false;
 constructor(private readonly host:BenchHost,private readonly back:()=>void,private readonly use:(d:KitDefinition)=>void){this.figure=new FigureView(host);this.root.append(this.head,el('div','b-design-body',el('div','b-design-main',this.figure.root),this.form))}
 private get slot():Slot{return {key:'kit',kind:this.kind,ports:this.kind==='thru'?[0,1]:[0]}}
 render(files=this.files){
  this.files=files;const ok=(f:Candidate|undefined)=>!!f&&'ports' in filePorts(this.slot,f.net);
  if(!this.file||!ok(files.find(f=>f.id===this.file))){this.file='';const first=rank(this.slot,files)[0];if(first?.best)this.file=first.id}
  const source=files.find(f=>f.id===this.file),n=source?.net,key=[this.file,this.kind,this.lo,this.hi].join('|');
  if(key!==this.last){this.last=key;this.fit=undefined;this.message='';this.apart=null;if(n){this.busy=true;setTimeout(()=>{this.solve(n);this.busy=false;this.render()},30)}}
  const fit=this.fit,poor=!!fit&&!fit.accepted,q=fit?pnaEntryFields(fit).filter(f=>!/Frequency/.test(f.field)):[],show=(v:number)=>String(Number(v.toPrecision(4))).replace('-','−');
  const title=this.busy?'計算中':poor?`這個檔案和${NAME[this.kind]}的模型不合`:fit?`${NAME[this.kind]}的參數`:this.message?'解不出參數':'選一個校正件的量測檔',say=poor?`最多差 ${fit!.maxError.toPrecision(2)}。請用已經校正過的量測檔，或縮小頻率範圍`:fit?`模型和量測最多差 ${fit.maxError.toPrecision(2)}，平均 ${fit.rmsError.toPrecision(2)}`+(this.apart&&!this.apart.separable?`。這段頻率分不開延遲與 ${this.apart.leading.name}，兩個要一起用`:''):this.message;
  const save=()=>{if(!fit)return;download(new Blob([writeTouchstone(kitModelNetwork(fit))],{type:'text/plain'}),`${NAME[this.kind]}_模型.s${this.kind==='thru'?2:1}p`)};
  const use=act('用在校正',()=>fit&&this.use({kind:this.kind,values:{...fit.parametersSI,...fit.offset}}),'b-primary');use.disabled=!fit||poor;const out=act('輸出模型檔',save,'b-link');out.disabled=!fit||poor;
  this.head.replaceChildren(el('div','',el('h1','',title),el('p','b-note',say)),el('div','b-actions',act('回到校正',()=>this.back(),'b-link'),out,use));
  const f=this.host.sources().find(s=>s.id===this.file),LABEL:Record<string,string>={'Offset Delay':'延遲','Offset Loss':'損耗','Offset Z0':'線阻抗',loadRealOhm:'電阻',loadImagOhm:'電抗'},unit=(u:string)=>u.replace(/×10\^-(\d+)/,(_,d:string)=>'×10⁻'+[...d].map(c=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join('')).replace(' @ 1 GHz','');
  const range=(name:string,v:string,at:number|undefined,set:(t:string)=>void)=>{const e=entry(name,v,t=>{set(t);this.render()},true);e.placeholder=at===undefined?'':String(Number((at/1e9).toPrecision(5)));return el('label','b-opt',el('span','',name),el('span','b-unit',e,el('span','','GHz')))};
  const kinds=el('div','b-seg',...(['open','short','load','thru'] as const).map(k=>{const b=act(NAME[k],()=>{this.kind=k;this.file='';this.render()},'b-seg-item');b.setAttribute('aria-pressed',String(k===this.kind));return b}));
  this.form.replaceChildren(kinds,fileField('量測檔',f&&shortName(f),b=>openPicker(b,NAME[this.kind]+'的量測檔',()=>rank(this.slot,this.files).map(r=>{const m=this.files.find(v=>v.id===r.id)?.net;return {...r,net:m,info:m?[`${m.ports} 埠`,frequencyRange(m.freqHz.at(0)??0,m.freqHz.at(m.freqHz.length-1)??0),`${m.freqHz.length} 點`]:[]}}),this.file,id=>{this.file=id;this.lo=this.hi='';this.render()})),
   range('最低頻率',this.lo,n?.freqHz.at(0),t=>{this.lo=t}),range('最高頻率',this.hi,n?.freqHz.at((n?.freqHz.length??1)-1),t=>{this.hi=t}),
   ...(q.length&&!poor?[el('p','b-opt-head','結果'),...q.map(r=>el('div','b-opt b-value',el('span','',LABEL[r.field]??r.field),el('b','',show(r.value)),el('span','b-opt-unit',unit(r.unit))))]:[]),extractSteps(this.kind));
  this.figure.show(fit?this.curves(fit):[]);
 }
 private solve(n:NetworkView){
  try{
   const p=filePorts(this.slot,n);if(!('ports' in p))throw Error(p.reason);const m=reduce(n,p.ports),first=Array.from(m.freqHz).find(f=>f>0)??0,lo=this.lo.trim()?Number(this.lo)*1e9:first,hi=this.hi.trim()?Number(this.hi)*1e9:m.freqHz[m.freqHz.length-1];
   if(!(lo>=0&&hi>lo))throw Error('最高頻率要大於最低頻率');const r=extractKit(m,this.kind,Math.max(lo,m.freqHz[0]),Math.min(hi,m.freqHz[m.freqHz.length-1]),.05);this.fit=r.fit;this.apart=r.apart;
  }catch(e){const t=(e as Error).message;this.message=/[\u4e00-\u9fff]/.test(t)?t:'這個檔案不像'+NAME[this.kind]+'，或頻率範圍不合適'}
 }
 private curves(fit:Fit):Curve[]{
  const at=this.kind==='thru'?2:0,wrap=(v:{re:number;im:number})=>Math.atan2(v.im,v.re)*180/Math.PI,line=(id:string,name:string,color:string,of:(r:Fit['rows'][number])=>{re:number;im:number}):Curve=>{let last=NaN,turn=0;return {id,name,color,axis:'left',xLabel:'頻率 (GHz)',yLabel:(this.kind==='thru'?'S21':'S11')+' 相位 (°)',points:fit.rows.map(r=>{const p=wrap(of(r));if(p-last>180)turn-=360;else if(last-p>180)turn+=360;last=p;return {x:r.frequencyHz/1e9,y:p+turn}})}};
  return [{...line('m','量測','#9aa3ab',r=>r.observed[at]),width:4},line('f','模型','#1c6fe0',r=>r.modeled[at])];
 }
}
