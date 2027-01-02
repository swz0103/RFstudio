import {order} from '../range';
import {extractKit,loadPort,misfitCost} from '../../../packages/calibration/kit-extract';
import {evaluateKitModel,kitModelNetwork,pnaEntryFields} from '../../../packages/calibration/kit-fit';
import {autofill,filePorts,portOf,rank,servesBoth,type Candidate,type Slot} from '../../../packages/calibration/file-match';
import {zipFiles} from '../../../packages/chart/export';
import type {Curve} from '../../../packages/chart/multi';
import {index,type Network,type NetworkView} from '../../../packages/model/network';
import {writeTouchstone} from '../../../packages/project/touchstone-writer';
import {madeBy} from '../program';
import {download} from '../browser/export';
import {act,el,entry,refill} from '../dom';
import {frequencyRange,shortName} from '../files';
import type {BenchHost} from '../host';
import {dropPlace} from '../drop-place';
import {FigureView} from './figure-view';
import {extractSteps,kitSteps} from './formulas';
import {fileField,openPicker} from './picker';
type Kind='open'|'short'|'load'|'thru';type Extracted=ReturnType<typeof extractKit>;type Fit=Extracted['fit'];
/** `misfit` is the largest difference from the measurement, given when it is too large for a match. `file`: the measurement itself is the definition. */
export interface KitDefinition{readonly kind:Kind;readonly values:Readonly<Record<string,number>>;readonly misfit?:number;readonly file?:string}
const NAME:Record<Kind,string>={open:'開路',short:'短路',load:'匹配',thru:'直通'},KINDS=['open','short','load','thru'] as const,COLOR:Record<Kind,string>={open:'#2b3035',short:'#d6453d',load:'#2a9d5c',thru:'#7a5bd0'};
/** Largest difference between model and measurement that still counts as a match: -40 dB, the repeatability that the error range of a
 * calibration begins with (docs/DERIVATIONS.md). A device that is like the standard gets just this error. */
const LIMIT=.01;
/** No standard is as long as this (ps), a cable is: where the search for the delay begins at most (`LONGEST` in kit-closest.ts, docs/DERIVATIONS.md, 6). */
const CABLE=500;
interface Solved{readonly key:string;readonly fit?:Fit;readonly together:Extracted['together'];readonly message:string}
/** Largest difference of any S-parameter at one frequency. */
const gap=(r:Fit['rows'][number])=>Math.max(...r.observed.map((v,i)=>Math.hypot(v.re-r.modeled[i].re,v.im-r.modeled[i].im)));
const worstAt=(rows:Fit['rows'])=>{const r=rows.reduce((a,b)=>gap(b)>gap(a)?b:a);return Number((r.frequencyHz/1e9).toPrecision(4))+' GHz'};
/** Why a standard does not fit, where the numbers tell. */
const cable=(fit:Fit)=>fit.accepted||fit.offset.delayPs<.98*CABLE?'':`延遲 ${Number(fit.offset.delayPs.toPrecision(3))} ps，檔案裡可能還有電纜`;
const two=(v:number)=>String(Number(v.toPrecision(2)));
/** What the difference does to a result, for a device that reflects nothing and for one that reflects everything. */
const cost=(fit:Fit)=>{const q=misfitCost(fit.kind,fit.maxError);return !q?`像直通的待測件最多錯 ${two(fit.maxError)}`:q.matched?`匹配的待測件最多錯 ${two(q.matched)}，全反射的最多錯 ${two(q.reflecting)}`:`全反射的待測件最多錯 ${two(q.reflecting)}，匹配的幾乎不受影響`};
/** Delay, line impedance and the first coefficient lean on each other: what they do together is known better than each of them. */
const sums=(list:readonly (readonly [Kind,number])[])=>{const own=[...new Set(list.map(([k])=>k==='open'?'C0':'L0'))].join('／');return `延遲、線阻抗和 ${own} 合起來，低頻時相當於${list.length>1?list.map(([k,ps])=>`${NAME[k]} ${Number(ps.toPrecision(4))} ps`).join('、'):` ${Number(list[0][1].toPrecision(4))} ps`}。這三個數值會互相抵消，要整組一起用；和別的數值比較時，比這個數字`};
/** No table of an instrument has a field for it. */
const coil=(fit:Fit)=>fit.parametersSI.loadHenries?'儀器的校正件表格沒有匹配的電感這一欄，要改用輸出的模型檔':'';
/** A load can fit well and still be none. */
const far=(fit:Fit)=>{const r=fit.parametersSI.loadRealOhm,z=fit.referenceZ0;return fit.kind==='load'&&(r<z/2||r>2*z)?`電阻離 ${z} Ω 很遠，不像匹配，請檢查檔案`:''};
/** The model has no cut-off frequency, and no file says that it is waveguide. */
const GUIDE=()=>el('p','b-note','波導的標準件不能在這裡萃取：這裡的模型沒有截止頻率。請在校正頁選「輸入參數」，照校正件手冊填延遲和截止頻率，或直接用量測檔。');
const slotOf=(kind:Kind):Slot=>({key:kind,kind,ports:kind==='thru'?[0,1]:[0],optional:true});
/** One port of a two-port reading serves as the one-port standard. */
function reduce(n:NetworkView,ports:readonly number[]):Network{
 const k=ports.length,N=n.freqHz.length,data=new Float64Array(2*k*k*N),mask=new Uint8Array(k*k*N);
 for(let i=0;i<N;i++)for(let a=0;a<k;a++)for(let b=0;b<k;b++){const s=index(n,i,ports[a],ports[b]),t=i*k*k+a*k+b;data[2*t]=n.data.at(s)!;data[2*t+1]=n.data.at(s+1)!;mask[t]=n.mask.at(s/2)!}
 return {ports:k,waveDef:'power',freqHz:Float64Array.from(n.freqHz),data,mask,z0:ports.map(p=>({...n.z0[p]})),sourceId:n.sourceId};
}
/** Parameters of calibration standards from their measurements: the whole kit at once, or one standard in detail. */
export class ExtractView {
 readonly root=el('div','b-cal-design');private readonly head=el('div','b-result-head');private readonly figure:FigureView;private readonly form=el('div','b-form');private readonly drop=dropPlace('把校正件的量測檔拖到這裡','檔名有 open、short、load、thru 會自動放好');
 /** The standard shown in detail; the whole kit when there is none. */
 private one:Kind|null=null;private lo='';private hi='';/** Files are matched by their names: asked for with one press, or brought in while this page is open. */private named=false;private files:readonly Candidate[]=[];private timer=0;
 /** Files chosen by hand ('' means deliberately none); the others are found by their names. */
 private readonly chosen:Partial<Record<Kind,string>>={};private readonly again:Partial<Record<Kind,string>>={};private readonly solved:Partial<Record<Kind,Solved>>={};/** The port the standard was on, chosen by hand. */private readonly side:Partial<Record<Kind,number>>={};
 private check:ReturnType<typeof evaluateKitModel>|undefined;private checkSay='';
 constructor(private readonly host:BenchHost,private readonly back:()=>void,private readonly use:(d:readonly KitDefinition[])=>void){this.figure=new FigureView(host);this.root.append(this.head,el('div','b-design-body',el('div','b-design-main',this.figure.root,this.drop),this.form))}
 private get picked():Partial<Record<Kind,string>>{return this.matched(this.named)}
 private matched(named:boolean):Partial<Record<Kind,string>>{
  const usable=(k:Kind,id:string)=>'ports' in filePorts(slotOf(k),this.files.find(f=>f.id===id)?.net),kept=KINDS.filter(k=>{const id=this.chosen[k];return id===''||id!==undefined&&usable(k,id)});
  return {...(named?autofill(KINDS.filter(k=>!kept.includes(k)).map(slotOf),this.files,Object.fromEntries(kept.filter(k=>this.chosen[k]).map(k=>[k,this.chosen[k]!]))):{}),...Object.fromEntries(kept.map(k=>[k,this.chosen[k]]))};
 }
 /** Files came in while the page is open: they are meant for it. */
 arrived(){this.named=true;this.render()}
 /** Another project was opened. */
 forget(){this.named=false;for(const o of [this.chosen,this.again,this.side])for(const k of KINDS)delete o[k]}
 /** Files of the project whose names say which standard they are, ready to be taken with one press. */
 private offer():HTMLElement[]{
  if(this.named)return [];const now=this.picked,all=this.matched(true),found=(this.one?[this.one]:KINDS).filter(k=>all[k]&&now[k]===undefined);if(!found.length)return [];
  return [act('照檔名放好：'+found.map(k=>NAME[k]).join('、'),()=>{this.named=true;this.render()},'b-flag b-offer')];
 }
 /** Port of a two-port file that the standard was on: chosen, said by the name, or the only one a load can have been on. */
 private portIn(kind:Kind,f:Candidate|undefined):number{
  if(kind==='thru'||!f?.net)return 0;if(!servesBoth(f.net)){const p=filePorts(slotOf(kind),f.net);return 'ports' in p?p.ports[0]:0}return this.side[kind]??portOf(f)??(kind==='load'?loadPort(f.net):0);
 }
 private take(kind:Kind,id:string):Network{
  const f=this.files.find(v=>v.id===id)!,p=filePorts(kind==='thru'?slotOf(kind):{...slotOf(kind),ports:[this.portIn(kind,f)]},f.net);if(!('ports' in p))throw Error(p.reason);return reduce(f.net!,p.ports);
 }
 private key(id:string,kind:Kind){return [id,this.lo,this.hi,this.side[kind]??''].join('|')}
 /** What is known about a standard with its present file and range. */
 private state(k:Kind,picked=this.picked):Solved|undefined{const id=picked[k],q=this.solved[k];return id&&q?.key===this.key(id,k)?q:undefined}
 /** One standard at a time, so that each result shows as soon as it is there. */
 private next(){
  if(this.timer)return;const due=()=>{const p=this.picked;return (this.one?[this.one]:KINDS).find(k=>p[k]&&!this.state(k,p))};if(!due())return;
  this.timer=window.setTimeout(()=>{this.timer=0;if(this.root.hidden)return;const k=due(),id=k&&this.picked[k];if(k&&id&&this.files.find(f=>f.id===id)?.net)this.solved[k]=this.solve(k,id);this.render()},30);
 }
 render(files=this.files){this.files=files;const now=this.picked;this.drop.hidden=(this.one?[this.one]:KINDS).some(k=>now[k]);this.figure.root.hidden=!this.drop.hidden;if(this.one)this.drawOne(this.one);else this.drawAll();this.next()}
 private kinds():HTMLElement{
  const tab=(name:string,k:Kind|null)=>{const b=act(name,()=>{this.one=k;this.render()},'b-seg-item');b.setAttribute('aria-pressed',String(k===this.one));return b};return el('div','b-seg b-kinds',tab('整組',null),...KINDS.map(k=>tab(NAME[k],k)));
 }
 private range(nets:readonly (NetworkView|undefined)[]):HTMLElement[]{
  const known=nets.filter(n=>!!n),at=(v:number[],f:(...v:number[])=>number)=>v.length?String(Number((f(...v)/1e9).toPrecision(5))):'';
  const field=(name:string,v:string,hint:string,set:(t:string)=>void)=>{const e=entry(name,v,t=>{set(t);this.render()},true);e.placeholder=hint;return el('label','b-opt',el('span','',name),el('span','b-unit',e,el('span','','GHz')))};
  return [field('最低頻率',this.lo,at(known.map(n=>n.freqHz.at(0)??0),Math.min),t=>{this.lo=t}),field('最高頻率',this.hi,at(known.map(n=>n.freqHz.at(n.freqHz.length-1)??0),Math.max),t=>{this.hi=t})];
 }
 /** Which port the standard was on, for a file that holds both. */
 private ports(kind:Kind,id:string):HTMLElement[]{
  const f=this.files.find(v=>v.id===id);if(kind==='thru'||!f?.net||!servesBoth(f.net))return [];const now=this.portIn(kind,f),seg=el('div','b-seg',...[0,1].map(p=>{const b=act('埠 '+(p+1),()=>{this.side[kind]=p;this.render()},'b-seg-item');b.setAttribute('aria-pressed',String(p===now));return b}));
  seg.setAttribute('role','group');seg.setAttribute('aria-label','接在哪一埠');return [el('div','b-opt',el('span','','接在'),seg)];
 }
 private field(k:Kind,label:string,title:string,id:string,files:readonly Candidate[],pick:(id:string)=>void,used:(id:string)=>string|undefined=()=>undefined):HTMLElement{
  const f=this.host.sources().find(s=>s.id===id);
  return fileField(label,f&&shortName(f),b=>openPicker(this.host,b,title,()=>rank(slotOf(k),files).map(r=>{const m=files.find(v=>v.id===r.id)?.net;return {...r,net:m,used:used(r.id),info:m?[`${m.ports} 埠`,frequencyRange(m.freqHz.at(0)??0,m.freqHz.at(m.freqHz.length-1)??0),`${m.freqHz.length} 點`]:[]}}),id,pick));
 }
 /** The file itself as the definition of what does not fit. A reading of one port serves every port; of a reading of two, only a thru does. */
 private direct(fits:readonly {kind:Kind;fit:Fit}[]):HTMLElement[]{
  const poor=fits.filter(({kind,fit})=>!fit.accepted&&this.files.find(f=>f.id===this.picked[kind])?.net?.ports===(kind==='thru'?2:1));if(!poor.length)return [];
  return [act(this.one?'直接用量測檔':`${poor.map(f=>NAME[f.kind]).join('、')}直接用量測檔`,()=>this.use(fits.map(f=>poor.includes(f)?{kind:f.kind,values:{},file:this.picked[f.kind]!}:this.definition(f))),'b-link')];
 }
 private definition({kind,fit}:{kind:Kind;fit:Fit}):KitDefinition{return {kind,values:{...fit.parametersSI,...fit.offset},...(fit.accepted?{}:{misfit:fit.maxError})}}
 /** A standard that does not fit is used as well, and carries its difference along. */
 private top(title:string,say:string,fits:readonly {kind:Kind;fit:Fit}[],save:()=>void,bad=false){
  const use=act('用在校正',()=>this.use(fits.map(f=>this.definition(f))),'b-primary'),out=act('輸出模型檔',save,'b-link');use.disabled=out.disabled=!fits.length;
  refill(this.head,el('div','',el('h1','',title),el('p','b-note'+(bad?' b-bad':''),say)),el('div','b-actions',act('回到校正',()=>this.back(),'b-link'),out,...this.direct(fits),use));
 }
 private model(k:Kind,fit:Fit){return {name:`${NAME[k]}_模型${fit.accepted?'':'_不合'}.s${k==='thru'?2:1}p`,text:writeTouchstone(kitModelNetwork(fit),madeBy+(fit.accepted?'':`\n! 和量測最多差 ${fit.maxError.toPrecision(2)}，超過 ${LIMIT}，只供參考`))}}
 private drawAll(){
  const picked=this.picked,rows=KINDS.flatMap(kind=>{const id=picked[kind];return id?[{kind,q:this.state(kind,picked)}]:[]}),done=rows.filter(r=>r.q).length,busy=done<rows.length;
  const fits=rows.flatMap(({kind,q})=>q?.fit?[{kind,fit:q.fit}]:[]),good=fits.filter(f=>f.fit.accepted),poor=fits.filter(f=>!f.fit.accepted),none=rows.filter(r=>r.q&&!r.q.fit),names=(list:readonly {kind:Kind}[])=>list.map(r=>NAME[r.kind]).join('、'),odd=[...(poor.length?[names(poor)+'不合']:[]),...(none.length?[names(none)+'解不出']:[])],worst=good.reduce<(typeof good)[number]|undefined>((a,b)=>a&&a.fit.maxError>=b.fit.maxError?a:b,undefined);
  const title=busy?`計算中，${done} / ${rows.length}`:!rows.length?'選校正件的量測檔':!fits.length?'解不出參數':!good.length?'這些檔案和模型不合':odd.length?`${good.length} 個符合，${odd.join('，')}`:`${good.length} 個校正件的參數`;
  const say=busy?'':!rows.length?'要用已經校正過的量測檔':poor.length?'不合的也有數值，但可能不準。直接用已經校正過的量測檔，或縮小頻率範圍，會更準':!good.length?'請用已經校正過的量測檔，或改頻率範圍':`模型和量測最多差 ${worst!.fit.maxError.toPrecision(2)}（${NAME[worst!.kind]}）`;
  this.top(title,say,busy?[]:fits,()=>{const list=fits.map(({kind,fit})=>this.model(kind,fit));if(list.length===1)download(new Blob([list[0].text],{type:'text/plain'}),list[0].name);else download(new Blob([zipFiles(list.map(m=>({name:m.name,bytes:new TextEncoder().encode(m.text)}))) as BlobPart],{type:'application/zip'}),'校正件模型.zip')});
  const files=el('div','b-opt-files',...KINDS.map(k=>this.field(k,NAME[k],NAME[k]+'的量測檔',picked[k]??'',this.files,id=>{this.chosen[k]=id;this.render()},id=>{const o=KINDS.find(v=>v!==k&&picked[v]===id);return o&&NAME[o]})));
  const show=(v:number)=>String(Number(v.toPrecision(3))).replace('-','−');
  const table=el('table','b-kit');table.append(el('tr','',...['','主要參數','延遲 ps','最多差'].map(t=>el('th','',t))),...rows.map(({kind,q})=>{
   const f=q?.fit,main=!f?'':kind==='open'?`C0　${show((f.parametersSI.C0??0)*1e15)} fF`:kind==='short'?`L0　${show((f.parametersSI.L0??0)*1e12)} pH`:kind==='load'?`${show(f.parametersSI.loadRealOhm??0)} Ω`:`損耗　${show(f.offset.lossGohmPerS)} GΩ/s`;
   const dot=el('i','');dot.style.background=COLOR[kind];const end=el('td',q&&!f?.accepted?'odd':'',!q?'…':f?f.maxError.toPrecision(2):'解不出');
   return el('tr',f&&(!f.accepted||far(f))?'b-poor':'',el('td','',dot,NAME[kind]),el('td','',main),el('td','',f?show(f.offset.delayPs):''),end);
  }));
  const second=rows.filter(r=>this.portIn(r.kind,this.files.find(f=>f.id===picked[r.kind]))).map(r=>NAME[r.kind]),why=rows.flatMap(({kind,q})=>{const t=q?.message||(q?.fit?far(q.fit)||cable(q.fit):'');return t?[`${NAME[kind]}：${t}`]:[]}),both=rows.flatMap(({kind,q})=>q?.fit&&!cable(q.fit)&&q.together!==null?[[kind,q.together] as const]:[]),joined=[...(both.length?[sums(both)]:[]),...rows.flatMap(({kind,q})=>q?.fit&&coil(q.fit)?[`${NAME[kind]}：${coil(q.fit)}`]:[])],price=rows.flatMap(({kind,q})=>q?.fit&&!q.fit.accepted&&!cable(q.fit)&&!far(q.fit)?[`用${NAME[kind]}的這些數值，${cost(q.fit)}`]:[]);
  refill(this.form,this.kinds(),files,...this.offer(),...(rows.length?this.range(rows.map(r=>this.files.find(f=>f.id===picked[r.kind])?.net)):[]),...(rows.length?[el('p','b-opt-head','結果'),table,...[...(second.length?[second.join('、')+'用埠 2（S22）']:[]),...why,...price,...joined].map(t=>el('p','b-note b-kit-say',t))]:[]),...(rows.length&&!poor.length?[]:[GUIDE()]),kitSteps(LIMIT));
  this.figure.show(rows.flatMap(({kind,q})=>q?.fit?[this.misfit(kind,q.fit)]:[]),[],undefined,rows.some(r=>r.q?.fit)?[20*Math.log10(LIMIT)]:[]);
 }
 private misfit(kind:Kind,fit:Fit):Curve{
  return {id:kind,name:NAME[kind],color:COLOR[kind],axis:'left',xLabel:'頻率 (GHz)',yLabel:'模型和量測的差 (dB)',points:fit.rows.map(r=>({x:r.frequencyHz/1e9,y:20*Math.log10(Math.max(1e-6,gap(r)))}))};
 }
 private drawOne(kind:Kind){
  const id=this.picked[kind]??'',n=this.files.find(f=>f.id===id)?.net,q0=this.state(kind),busy=!!id&&!q0,fit=q0?.fit,together=q0?.together??null;if(this.again[kind]===id)delete this.again[kind];
  this.compare(kind,fit,this.files.find(f=>f.id===this.again[kind])?.net);
  const poor=!!fit&&!fit.accepted,q=fit?pnaEntryFields(fit).filter(f=>!/Frequency/.test(f.field)):[],show=(v:number)=>String(Number(v.toPrecision(6))).replace('-','−');
  const title=busy?'計算中':poor?`這個檔案和${NAME[kind]}的模型不合`:fit?`${NAME[kind]}的參數`:q0?.message?'解不出參數':'選一個校正件的量測檔',say=poor?`最多差 ${fit!.maxError.toPrecision(2)}（${worstAt(fit!.rows)}），數值可能不準。${far(fit!)||cable(fit!)||`用這些數值，${cost(fit!)}。直接用已經校正過的量測檔，或縮小頻率範圍，會更準`}`:fit?`模型和量測最多差 ${fit.maxError.toPrecision(2)}，平均 ${fit.rmsError.toPrecision(2)}。`+(far(fit)||cost(fit)):q0?.message??'';
  this.top(title,say,fit?[{kind,fit}]:[],()=>{const m=this.model(kind,fit!);download(new Blob([m.text],{type:'text/plain'}),m.name)},poor);
  const LABEL:Record<string,string>={'Offset Delay':'延遲','Offset Loss':'損耗','Offset Z0':'線阻抗',loadRealOhm:'電阻',loadImagOhm:'電抗',loadHenries:'電感'},unit=(u:string)=>u.replace(/×10\^-(\d+)/,(_,d:string)=>'×10⁻'+[...d].map(c=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]).join('')).replace(' @ 1 GHz','');
  refill(this.form,this.kinds(),this.field(kind,'量測檔',NAME[kind]+'的量測檔',id,this.files,v=>{this.chosen[kind]=v;this.lo=this.hi='';delete this.side[kind];this.render()}),...this.offer(),...this.ports(kind,id),...this.range([n]),
   ...(q.length?[el('p','b-opt-head',poor?'最接近的數值':'結果'),...q.map(r=>el('div','b-opt b-value'+(poor?' b-poor':''),el('span','',LABEL[r.field]??r.field),el('b','',show(r.value)),el('span','b-opt-unit',unit(r.unit)))),...[...(together!==null&&!cable(fit!)?[sums([[kind,together]])]:[]),...(coil(fit!)?[coil(fit!)]:[])].map(t=>el('p','b-note b-kit-say',t))]:[]),...(fit&&!poor?this.second(kind,id):[GUIDE()]),extractSteps(kind,LIMIT));
  this.figure.show(fit?this.curves(kind,fit):[]);
 }
 /** The same standard measured once more tells whether the parameters hold, or only suit the first reading. */
 private compare(kind:Kind,fit:Fit|undefined,n:NetworkView|undefined){
  this.check=undefined;this.checkSay='';if(!fit?.accepted||!n)return;
  try{
   const q=evaluateKitModel(this.take(kind,this.again[kind]!),fit.kind,fit.offset,fit.parametersSI,fit.minHz,fit.maxHz,LIMIT);
   this.check=q;const part=q.minHz>fit.minHz*1.02||q.maxHz<fit.maxHz*.98?`，只比到 ${frequencyRange(q.minHz,q.maxHz)}`:'';
   this.checkSay=`和同一組數值最多差 ${q.maxError.toPrecision(2)}（${worstAt(q.rows)}）${part}，第一份是 ${fit.maxError.toPrecision(2)}`;
  }catch(e){const t=(e as Error).message;this.checkSay=/[\u4e00-\u9fff]/.test(t)?t:'這個檔案的頻率或阻抗對不上，不能比較'}
 }
 private second(kind:Kind,id:string):HTMLElement[]{
  const say=el('p','b-note',this.checkSay||'同一個校正件拆下再接一次，量到的檔');if(this.checkSay&&!this.check)say.classList.add('b-bad');
  return [el('p','b-opt-head','再量一次檢查'),this.field(kind,'第二份量測','同一個校正件的另一份量測',this.again[kind]??'',this.files.filter(v=>v.id!==id),v=>{this.again[kind]=v;this.render()}),say];
 }
 private solve(kind:Kind,id:string):Solved{
  const key=this.key(id,kind);
  try{
   const m=this.take(kind,id),first=Array.from(m.freqHz).find(f=>f>0)??0,[lo,hi]=order(this.lo.trim()?Number(this.lo)*1e9:first,this.hi.trim()?Number(this.hi)*1e9:m.freqHz[m.freqHz.length-1]);
   if(!(lo>=0&&hi>lo))throw Error('最高頻率要大於最低頻率');return {key,message:'',...extractKit(m,kind,Math.max(lo,m.freqHz[0]),Math.min(hi,m.freqHz[m.freqHz.length-1]),LIMIT)};
  }catch(e){const t=(e as Error).message;return {key,together:null,message:/[\u4e00-\u9fff]/.test(t)?t:'這個檔案不像'+NAME[kind]+'，或頻率範圍不合適'}}
 }
 private curves(kind:Kind,fit:Fit):Curve[]{
  const at=kind==='thru'?2:0,wrap=(v:{re:number;im:number})=>Math.atan2(v.im,v.re)*180/Math.PI,line=(id:string,name:string,color:string,of:(r:Fit['rows'][number])=>{re:number;im:number},rows:Fit['rows']=fit.rows):Curve=>{let last=NaN,turn=0;return {id,name,color,axis:'left',xLabel:'頻率 (GHz)',yLabel:(kind==='thru'?'S21':this.portIn(kind,this.files.find(f=>f.id===this.picked[kind]))?'S22':'S11')+' 相位 (°)',points:rows.map(r=>{const p=wrap(of(r));if(p-last>180)turn-=360;else if(last-p>180)turn+=360;last=p;return {x:r.frequencyHz/1e9,y:p+turn}})}};
  return [{...line('m','量測','#9aa3ab',r=>r.observed[at]),width:4},line('f','模型','#2b3035',r=>r.modeled[at]),...(this.check?[line('c','第二份量測','#c2701c',r=>r.observed[at],this.check.rows)]:[])];
 }
}
