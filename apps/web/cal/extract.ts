import {extractKit} from '../../../packages/calibration/kit-extract';
import {evaluateKitModel,kitModelNetwork,pnaEntryFields} from '../../../packages/calibration/kit-fit';
import {filePorts,rank,type Candidate,type Slot} from '../../../packages/calibration/file-match';
import type {Curve} from '../../../packages/chart/multi';
import {index,type Network,type NetworkView} from '../../../packages/model/network';
import {writeTouchstone} from '../../../packages/project/touchstone-writer';
import {download} from '../browser/export';
import {act,el,entry,refill} from '../dom';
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
 private kind:Kind='open';private file='';private lo='';private hi='';private last='';private fit?:Fit;private message='';private apart:Extracted['apart']=null;private again='';private check:ReturnType<typeof evaluateKitModel>|undefined;private checkSay='';private files:readonly Candidate[]=[];private busy=false;
 constructor(private readonly host:BenchHost,private readonly back:()=>void,private readonly use:(d:KitDefinition)=>void){this.figure=new FigureView(host);this.root.append(this.head,el('div','b-design-body',el('div','b-design-main',this.figure.root),this.form))}
 private get slot():Slot{return {key:'kit',kind:this.kind,ports:this.kind==='thru'?[0,1]:[0]}}
 render(files=this.files){
  this.files=files;const ok=(f:Candidate|undefined)=>!!f&&'ports' in filePorts(this.slot,f.net);
  if(!this.file||!ok(files.find(f=>f.id===this.file))){this.file='';const first=rank(this.slot,files)[0];if(first?.best)this.file=first.id}
  const source=files.find(f=>f.id===this.file),n=source?.net,key=[this.file,this.kind,this.lo,this.hi].join('|');
  if(key!==this.last){this.last=key;this.fit=undefined;this.message='';this.apart=null;if(this.again===this.file)this.again='';if(n){this.busy=true;setTimeout(()=>{this.solve(n);this.busy=false;this.render()},30)}}
  this.compare(files.find(f=>f.id===this.again)?.net);
  const fit=this.fit,poor=!!fit&&!fit.accepted,q=fit?pnaEntryFields(fit).filter(f=>!/Frequency/.test(f.field)):[],show=(v:number)=>String(Number(v.toPrecision(4))).replace('-','−');
  const title=this.busy?'計算中':poor?`這個檔案和${NAME[this.kind]}的模型不合`:fit?`${NAME[this.kind]}的參數`:this.message?'解不出參數':'選一個校正件的量測檔',say=poor?`最多差 ${fit!.maxError.toPrecision(2)}。請用已經校正過的量測檔，或縮小頻率範圍`:fit?`模型和量測最多差 ${fit.maxError.toPrecision(2)}，平均 ${fit.rmsError.toPrecision(2)}`+(this.apart&&!this.apart.separable?`。這段頻率分不開延遲與 ${this.apart.leading.name}，兩個要一起用`:''):this.message;
  const save=()=>{if(!fit)return;download(new Blob([writeTouchstone(kitModelNetwork(fit))],{type:'text/plain'}),`${NAME[this.kind]}_模型.s${this.kind==='thru'?2:1}p`)};
  const use=act('用在校正',()=>fit&&this.use({kind:this.kind,values:{...fit.parametersSI,...fit.offset}}),'b-primary');use.disabled=!fit||poor;const out=act('輸出模型檔',save,'b-link');out.disabled=!fit||poor;
  refill(this.head,el('div','',el('h1','',title),el('p','b-note',say)),el('div','b-actions',act('回到校正',()=>this.back(),'b-link'),out,use));
  const f=this.host.sources().find(s=>s.id===this.file),LABEL:Record<string,string>={'Offset Delay':'延遲','Offset Loss':'損耗','Offset Z0':'線阻抗',loadRealOhm:'電阻',loadImagOhm:'電抗'},unit=(u:string)=>u.replace(/×10\^-(\d+)/,(_,d:string)=>'×10⁻'+[...d].map(c=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join('')).replace(' @ 1 GHz','');
  const range=(name:string,v:string,at:number|undefined,set:(t:string)=>void)=>{const e=entry(name,v,t=>{set(t);this.render()},true);e.placeholder=at===undefined?'':String(Number((at/1e9).toPrecision(5)));return el('label','b-opt',el('span','',name),el('span','b-unit',e,el('span','','GHz')))};
  const kinds=el('div','b-seg',...(['open','short','load','thru'] as const).map(k=>{const b=act(NAME[k],()=>{this.kind=k;this.file=this.again='';this.render()},'b-seg-item');b.setAttribute('aria-pressed',String(k===this.kind));return b}));
  refill(this.form,kinds,fileField('量測檔',f&&shortName(f),b=>openPicker(b,NAME[this.kind]+'的量測檔',()=>rank(this.slot,this.files).map(r=>{const m=this.files.find(v=>v.id===r.id)?.net;return {...r,net:m,info:m?[`${m.ports} 埠`,frequencyRange(m.freqHz.at(0)??0,m.freqHz.at(m.freqHz.length-1)??0),`${m.freqHz.length} 點`]:[]}}),this.file,id=>{this.file=id;this.lo=this.hi='';this.render()})),
   range('最低頻率',this.lo,n?.freqHz.at(0),t=>{this.lo=t}),range('最高頻率',this.hi,n?.freqHz.at((n?.freqHz.length??1)-1),t=>{this.hi=t}),
   ...(q.length&&!poor?[el('p','b-opt-head','結果'),...q.map(r=>el('div','b-opt b-value',el('span','',LABEL[r.field]??r.field),el('b','',show(r.value)),el('span','b-opt-unit',unit(r.unit))))]:[]),...(fit&&!poor?this.second():[]),extractSteps(this.kind));
  this.figure.show(fit?this.curves(fit):[]);
 }
 /** The same standard measured once more tells whether the parameters hold, or only suit the first reading. */
 private compare(n:NetworkView|undefined){
  this.check=undefined;this.checkSay='';const fit=this.fit;if(!fit?.accepted||!n)return;
  try{
   const p=filePorts(this.slot,n);if(!('ports' in p))throw Error(p.reason);const q=evaluateKitModel(reduce(n,p.ports),fit.kind,fit.offset,fit.parametersSI,fit.minHz,fit.maxHz,.05),worst=q.rows.reduce((a,r)=>{const e=Math.max(...r.observed.map((v,i)=>Math.hypot(v.re-r.modeled[i].re,v.im-r.modeled[i].im)));return e>a.e?{e,hz:r.frequencyHz}:a},{e:-1,hz:0});
   this.check=q;const part=q.minHz>fit.minHz*1.02||q.maxHz<fit.maxHz*.98?`，只比到 ${frequencyRange(q.minHz,q.maxHz)}`:'';
   this.checkSay=`${q.accepted?'符合':'不符合'}：最多差 ${q.maxError.toPrecision(2)}（${Number((worst.hz/1e9).toPrecision(4))} GHz）${part}`;
  }catch(e){const t=(e as Error).message;this.checkSay=/[\u4e00-\u9fff]/.test(t)?t:'這個檔案的頻率或阻抗對不上，不能比較'}
 }
 private second():HTMLElement[]{
  const f=this.host.sources().find(s=>s.id===this.again),say=el('p','b-note',this.checkSay||'同一個校正件拆下再接一次，量到的檔');if(this.checkSay&&!this.check?.accepted)say.classList.add('b-bad');
  return [el('p','b-opt-head','再量一次檢查'),fileField('第二份量測',f&&shortName(f),b=>openPicker(b,'同一個校正件的另一份量測',()=>rank(this.slot,this.files.filter(v=>v.id!==this.file)).map(r=>{const m=this.files.find(v=>v.id===r.id)?.net;return {...r,net:m,info:m?[`${m.ports} 埠`,frequencyRange(m.freqHz.at(0)??0,m.freqHz.at(m.freqHz.length-1)??0),`${m.freqHz.length} 點`]:[]}}),this.again,id=>{this.again=id;this.render()})),say];
 }
 private solve(n:NetworkView){
  try{
   const p=filePorts(this.slot,n);if(!('ports' in p))throw Error(p.reason);const m=reduce(n,p.ports),first=Array.from(m.freqHz).find(f=>f>0)??0,lo=this.lo.trim()?Number(this.lo)*1e9:first,hi=this.hi.trim()?Number(this.hi)*1e9:m.freqHz[m.freqHz.length-1];
   if(!(lo>=0&&hi>lo))throw Error('最高頻率要大於最低頻率');const r=extractKit(m,this.kind,Math.max(lo,m.freqHz[0]),Math.min(hi,m.freqHz[m.freqHz.length-1]),.05);this.fit=r.fit;this.apart=r.apart;
  }catch(e){const t=(e as Error).message;this.message=/[\u4e00-\u9fff]/.test(t)?t:'這個檔案不像'+NAME[this.kind]+'，或頻率範圍不合適'}
 }
 private curves(fit:Fit):Curve[]{
  const at=this.kind==='thru'?2:0,wrap=(v:{re:number;im:number})=>Math.atan2(v.im,v.re)*180/Math.PI,line=(id:string,name:string,color:string,of:(r:Fit['rows'][number])=>{re:number;im:number},rows:Fit['rows']=fit.rows):Curve=>{let last=NaN,turn=0;return {id,name,color,axis:'left',xLabel:'頻率 (GHz)',yLabel:(this.kind==='thru'?'S21':'S11')+' 相位 (°)',points:rows.map(r=>{const p=wrap(of(r));if(p-last>180)turn-=360;else if(last-p>180)turn+=360;last=p;return {x:r.frequencyHz/1e9,y:p+turn}})}};
  return [{...line('m','量測','#9aa3ab',r=>r.observed[at]),width:4},line('f','模型','#1c6fe0',r=>r.modeled[at]),...(this.check?[line('c','第二份量測','#c2701c',r=>r.observed[at],this.check.rows)]:[])];
 }
}
