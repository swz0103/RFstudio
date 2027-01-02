import type {Curve} from '../../../packages/chart/multi';
import type {Network,NetworkView} from '../../../packages/model/network';
import {gainModes,rfModeLabels,stabilityModes} from '../../../packages/model/projection-version';
import {benchPalette} from '../../../packages/model/origin-style';
import {writeTouchstone} from '../../../packages/project/touchstone-writer';
import {madeBy} from '../program';
import type {Complex} from '../../../packages/rf-core/complex';
import type {ComplexMatrix} from '../../../packages/rf-core/matrix';
import {download} from '../browser/export';
import {act,choice,el,refill} from '../dom';
import {fileField,openPicker} from '../cal/picker';
import {dbFloor,type Band} from '../cal/figure-view';
import {frequencyRange,newPlot,shortName} from '../files';
import type {BenchHost} from '../host';
import {decodeText} from '../../../packages/parsers/text';
import {isOwn,ownRows,ownTurn} from './own-data';
import {number,show,ToolFrame,type NetFile} from './frame';
export const PURPLE='#7a56b8',GREY='#8b949d';
export type Row={readonly hz:number;readonly s?:ComplexMatrix|undefined;readonly reason?:string|undefined};
export type Quantity='db'|'phase'|'smith';
export const QUANTITIES=[['db','幅度'],['phase','相位'],['smith','史密斯圖']] as const;
export const span=(n:NetworkView)=>frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0);
/** "25 + j10", the way an impedance is written. */
export const impedance=(z:Complex,digits=4)=>`${show(z.re,digits)} ${z.im<0?'−':'+'} j${show(Math.abs(z.im),digits)}`;
export const sName=(i:number,j:number,ports=2)=>`S${i+1}${ports>9?',':''}${j+1}`;
const GAP={x:NaN,y:NaN};
/** One value of a network against frequency, or on the Smith chart. A frequency without a value breaks the line. */
export function trace(id:string,name:string,color:string,quantity:Quantity,values:readonly {hz:number;v:Complex|undefined}[]):Curve{
 const point=(hz:number,v:Complex|undefined)=>!v?quantity==='smith'?GAP:{x:hz/1e9,y:NaN}:quantity==='smith'?{x:v.re,y:v.im}:{x:hz/1e9,y:quantity==='phase'?Math.atan2(v.im,v.re)*180/Math.PI:20*Math.log10(Math.max(Math.hypot(v.re,v.im),1e-15))};
 return {id,name,color,axis:'left',...(quantity==='smith'?{}:{xLabel:'頻率 (GHz)',yLabel:quantity==='phase'?'相位 (°)':'幅度 (dB)'}),...(values.length===1?{display:'points' as const,pointSize:5}:{}),points:values.map(q=>point(q.hz,q.v))};
}
/** Lower end of the axis, as for the calibration results; other quantities show all they have. */
export const floor=(curves:readonly Curve[],quantity:Quantity='db'):readonly [number|undefined,undefined]=>quantity==='db'?dbFloor(curves):[undefined,undefined];
/** An axis for a value that hardly changes: at least a tenth of the value high, so that noise in the last digit stays noise. */
export function calm(values:readonly number[]):readonly [number|undefined,number|undefined]{
 const y=values.filter(Number.isFinite);if(!y.length)return [undefined,undefined];const lo=y.reduce((a,b)=>Math.min(a,b)),hi=y.reduce((a,b)=>Math.max(a,b)),mid=(lo+hi)/2,least=Math.abs(mid)*.1;return hi-lo<least?[mid-least/2,mid+least/2]:[undefined,undefined];
}
export const netValues=(n:NetworkView,i:number,j:number)=>Array.from(n.freqHz,(hz,k)=>{const a=k*n.ports*n.ports+i*n.ports+j;return {hz,v:n.mask.at(a)?{re:n.data.at(2*a)!,im:n.data.at(2*a+1)!}:undefined}});
export const rowValues=(rows:readonly Row[],i:number,j:number)=>rows.map(r=>({hz:r.hz,v:r.s?.[i][j]}));
/** The rows as a network. Frequencies without a result are kept and marked, so a next step can report them too. */
export function asNetwork(rows:readonly Row[],ports:number,z0:number):Network{
 const w=ports*ports,data=new Float64Array(rows.length*w*2),mask=new Uint8Array(rows.length*w);
 rows.forEach((r,k)=>r.s?.forEach((row,i)=>row.forEach((v,j)=>{const a=k*w+i*ports+j;data[2*a]=v.re;data[2*a+1]=v.im;mask[a]=1})));
 return {ports,waveDef:'power',freqHz:Float64Array.from(rows,r=>r.hz),data,mask,z0:Array.from({length:ports},()=>({re:z0,im:0})),sourceId:''};
}
/** Neighbouring frequencies with the same finding, in GHz, reaching half a step to each side. */
export function stretches<T extends {hz:number}>(rows:readonly T[],test:(r:T)=>boolean):{from:number;to:number}[]{
 const out:{from:number;to:number}[]=[],half=rows.length>1?(rows.at(-1)!.hz-rows[0].hz)/(rows.length-1)/2:0;let open=false;
 for(const r of rows){if(!test(r)){open=false;continue}if(open)out.at(-1)!.to=(r.hz+half)/1e9;else{out.push({from:Math.max(0,r.hz-half)/1e9,to:(r.hz+half)/1e9});open=true}}
 return out;
}
/** In words, a stretch ends where the measurement does. */
export const inside=(b:readonly {from:number;to:number}[],n:NetworkView)=>b.map(s=>({from:Math.max(s.from,n.freqHz.at(0)!/1e9),to:Math.min(s.to,n.freqHz.at(n.freqHz.length-1)!/1e9)}));
export const listed=(b:readonly {from:number;to:number}[])=>b.slice(0,2).map(s=>`${show(s.from,3)} – ${show(s.to,3)} GHz`).join('、')+(b.length>2?` 等 ${b.length} 段`:'');
/** A tool that works on measured networks. */
export abstract class NetworkTool extends ToolFrame{
 protected hz=0;private readonly slots:Record<string,string>={};/** The last few results, by what they were made from. */private readonly memo=new Map<string,unknown>();
 constructor(host:BenchHost,protected readonly chart:()=>void){super(host,chart)}
 /** Work that depends only on `key` is done once, however often the page is drawn. */
 protected once<T>(what:string,make:()=>T):T{const key=what+'|'+ownTurn(),v=this.memo.has(key)?this.memo.get(key) as T:make();this.memo.delete(key);this.memo.set(key,v);if(this.memo.size>6)this.memo.delete(this.memo.keys().next().value!);return v}
 protected option<T extends string>(name:string,options:readonly (readonly [T,string])[],value:T,set:(v:T)=>void){return el('div','b-opt',el('span','',name),choice(name,options,value,v=>{set(v);this.render()}))}
 protected views<T extends string>(options:readonly (readonly [T,string])[],value:T,set:(v:T)=>void){return el('div','b-seg b-views',...options.map(([k,t])=>{const b=act(t,()=>{set(k);this.render()},'b-seg-item');b.setAttribute('aria-pressed',String(k===value));return b}))}
 /** Position of the chosen frequency; the middle of the file until one is typed. */
 protected at(n:NetworkView):number{const N=n.freqHz.length;if(!this.hz)return N>>1;let best=0;for(let k=1;k<N;k++)if(Math.abs(n.freqHz.at(k)!-this.hz)<Math.abs(n.freqHz.at(best)!-this.hz))best=k;return best}
 protected frequency(n:NetworkView){const f=n.freqHz.at(this.at(n))!;return this.input('頻率',show(f/1e9,7),'GHz',t=>{const v=number(t);if(v>=0)this.hz=v*1e9})}
 /** Another file besides the first one. */
 protected other(key:string,why:(f:NetFile)=>string|undefined):NetFile|undefined{const f=this.files().find(f=>f.source.id===this.slots[key]);return f&&!why(f)?f:undefined}
 protected put(key:string,id:string){this.slots[key]=id}
 protected otherRow(key:string,label:string,why:(f:NetFile)=>string|undefined,optional=false){
  const f=this.other(key,why);const field=fileField(label,f&&shortName(f.source),b=>openPicker(this.host,b,label,()=>this.files().map(({source,net})=>({id:source.id,name:source.alias??source.name,net,best:false,reason:why({source,net}),info:[`${net.ports} 埠`,span(net),`${net.freqHz.length} 點`]})),f?.source.id??'',id=>{this.slots[key]=id;this.render()},undefined,this.ways(id=>{this.slots[key]=id;this.render()}),()=>this.expect(ids=>{const id=this.fitting(ids,why);if(id)this.slots[key]=id})),optional);
  return !optional&&f&&isOwn(f.source.id)?el('div','b-own',field,...ownRows(this.host,f.source.id,false,id=>{this.slots[key]=id;this.render()})):field;
 }
 /** Click to show or hide a parameter; at least one stays. */
 protected chips(labels:readonly (readonly [string,string])[],shown:Set<string>,columns:number){
  const box=el('div','b-params b-chips');box.style.setProperty('--n',String(columns));
  for(const [key,label] of labels){const b=act(label,()=>{if(shown.has(key)){if(shown.size>1)shown.delete(key)}else shown.add(key);this.render()},'b-param');b.setAttribute('aria-pressed',String(shown.has(key)));if(shown.has(key))b.style.setProperty('--c',this.tint(shown,key));box.append(b)}
  return box;
 }
 protected tint(shown:Set<string>,key:string){return benchPalette[[...shown].indexOf(key)%benchPalette.length]}
 protected portChips(ports:number,shown:Set<string>){for(const k of [...shown])if(k.split(',').some(v=>Number(v)>=ports))shown.delete(k);if(!shown.size)shown.add(ports>1?'1,0':'0,0');return this.chips(Array.from({length:ports*ports},(_,k)=>{const i=Math.floor(k/ports),j=k%ports;return [`${i},${j}`,sName(i,j,ports)] as const}),shown,Math.min(ports,4))}
 /** What can be done with a computed network: keep it in the project, or write it to a file. */
 protected results(file:string,text:()=>string,name:string){
  return [this.keep(file,text),act('輸出 '+name,()=>this.write(file,text),'b-primary')];
 }
 protected keep(file:string,text:()=>string){return act('加入專案',()=>void(async()=>{try{if(await this.host.addFile(file,text()))this.host.report(`已加入「${file}」`)}catch(e){this.host.report((e as Error).message)}})(),'b-link')}
 protected write(file:string,text:()=>string){try{download(new Blob([text()],{type:'text/plain'}),file);this.host.report('已輸出 '+file)}catch(e){this.host.report((e as Error).message)}}
 /** Frequencies without a result are left out of the file, and its first line says so. */
 protected touchstone(rows:readonly Row[],ports:number,z0:number,what:string){
  const good=rows.filter(r=>r.s);if(!good.length)throw Error('沒有任何頻率算得出來');
  return `! ${what}${good.length<rows.length?`；${rows.length-good.length} 個算不出來的頻率沒有寫入`:''}\n`+writeTouchstone(asNetwork(good,ports,z0),madeBy);
 }
 protected lost(rows:readonly Row[]){const hz=rows.map(r=>r.hz/1e9),b=stretches(rows,r=>!r.s).map(s=>({from:Math.max(s.from,hz[0]),to:Math.min(s.to,hz.at(-1)!)}));return b.length?`${listed(b)} 沒有結果`:''}
 protected strip(rows:readonly Row[]):Band[]{return stretches(rows,r=>!r.s).map(b=>({...b,color:'#c2352b',text:'沒有結果'}))}
 /** The same numbers as a chart of the project. */
 protected async plot(f:NetFile,kind:'gain'|'stability'){
  const id=isOwn(f.source.id)?await this.host.addFile(f.source.name,decodeText(f.source.bytes).text):f.source.id;if(!id)return;
  const p=newPlot(this.host,'xy',shortName(f.source)+(kind==='gain'?' 增益':' 穩定度'));
  (kind==='gain'?gainModes:stabilityModes).forEach((mode,i)=>p.traces.push({id:this.host.newId(),sourceId:id,param:'0,0',mode,projectionVersion:2,name:rfModeLabels[mode],color:benchPalette[i%benchPalette.length]}));
  if(this.host.dispatch({type:'add',plot:p},p.id))this.chart();
 }
 protected refuse(title:string,note:string,...form:HTMLElement[]){refill(this.form,...form);this.title(title,note);this.draw([])}
}
