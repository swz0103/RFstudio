import type {NetFile} from './remembered';
import {show} from './number-text';
export {fixed,show} from './number-text';
import type {Curve,Plot} from '../../../packages/chart/multi';
import {DOUBTFUL,type NetworkView} from '../../../packages/model/network';
import {csvCell} from '../../../packages/format/csv';
import {download} from '../browser/export';
import {FigureView,type Band} from '../cal/figure-view';
import {fileField,openPicker} from '../cal/picker';
import {act,choice,el,entry,refill} from '../dom';
import {frequencyRange,shortName} from '../files';
import type {BenchHost} from '../host';
import {chartable,type Figure} from '../../../packages/chart/figure-table';
import {isOwn,ownFiles,ownRows,pasteIn,typeIn} from './own-data';
import {chartsFor,figureToChart} from './to-chart';
/** One RF tool: the answer as the headline, one picture, and what it depends on beside it. */
export interface RfTool{readonly root:HTMLElement;label:string;open():void;/** Text pasted while the tool is on screen. */paste(text:string):void}
export {remembered,type NetFile} from './remembered';
export const RED='#cf3b2e',GREEN='#1b8a4b',BLUE='#1f5fa8',ORANGE='#d6453d';
/** Said wherever a result is read from a file with points that its calibration does not vouch for. */
export const doubtNote=(n:NetworkView)=>{let k=0;for(const q of n.quality??[])if(q===DOUBTFUL)k++;return k?`　${k} 個不可信的點沒有採用`:''};
/** Some instruments write their files against 1 Ω, whatever the real impedance was. Where ohms matter, 50 Ω is taken and said. */
export const inOhms=(n:NetworkView):NetworkView=>n.z0.every(z=>z.re===1&&!z.im)?{...n,z0:n.z0.map(()=>({re:50,im:0}))}:n;
export const ohmNote=(...nets:readonly NetworkView[])=>nets.some(n=>inOhms(n)!==n)?'　檔案沒寫實際阻抗，當作 50 Ω':'';
export const ghz=(hz:number|undefined)=>hz===undefined?'':show(hz/1e9)+' GHz';
export const plain=(e:unknown,fallback:string)=>{const t=(e as Error).message;return /[\u4e00-\u9fff]/.test(t)?t:fallback};
export const number=(t:string)=>{const v=t.trim().replace('−','-');return v===''?NaN:Number(v)};
export abstract class ToolFrame implements RfTool{
 readonly root=el('div','b-cal-design b-rf');protected readonly head=el('div','b-result-head');protected readonly main=el('div','b-design-main');protected readonly form=el('div','b-form');protected readonly figure:FigureView;protected chosen='';
 /** Name of the tool, for the files and charts it makes. */
 label='';
 /** The chart that results are added to; empty for a new one. */
 protected into='';private asked=false;private picture?:Figure;private readonly toChart=act('畫成圖表',()=>void this.plotFigure(),'b-link');
 constructor(protected readonly host:BenchHost,protected readonly chart?:()=>void){this.figure=new FigureView(host);this.main.append(this.figure.root);this.root.append(this.head,el('div','b-design-body',this.main,this.form))}
 open(){this.render()}
 protected abstract render():void;
 /** A tool that draws its own chart of the project does not need the general button. */
 protected get draws(){return false}
 protected title(text:string,note:string,...actions:(HTMLElement|null)[]){refill(this.head,el('div','',el('h1','',text),el('p','b-note',note)),el('div','b-actions',this.place(),...actions.slice(0,-1),this.toChart,...actions.slice(-1)))}
 /** Chart the results are drawn in, offered as soon as there is one. A tool may say which one suits when nothing was chosen. */
 protected suits():string{return ''}
 private place():HTMLElement|null{
  if(!this.chart)return null;const all=chartsFor(this.host);if(!this.asked||!all.some(([id])=>id===this.into)&&this.into)this.into=this.suits();if(!all.length)return null;
  const c=choice('畫在哪張圖',[['','畫成新圖表'],...all.map(([id,t])=>[id,'加進「'+t+'」'] as const)],this.into,v=>{this.into=v;this.asked=true});c.classList.add('b-target');return c;
 }
 private async plotFigure(){
  const f=this.picture,s=this.host.sources().find(q=>q.id===this.chosen);if(!f||!chartable(f))return;
  try{if(await figureToChart(this.host,[s&&shortName(s),this.label].filter(Boolean).join(' '),f,this.into))this.chart?.()}catch(e){this.host.report((e as Error).message)}
 }
 protected row(name:string,value:string,unit=''){return el('div','b-opt b-value',el('span','',name),el('b','',value),el('span','b-opt-unit',unit))}
 protected input(name:string,value:string,unit:string,set:(v:string)=>void){return el('label','b-opt',el('span','',name),el('span','b-unit',entry(name,value,t=>{set(t);this.render()},true),el('span','',unit)))}
 protected csv(file:string,rows:readonly (readonly (string|number)[])[]){const cell=(v:string|number)=>{const t=String(v);return /[",\n]/.test(t)?`"${t.replace(/"/g,'""')}"`:t};download(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join()).join('\r\n')],{type:'text/csv'}),file);this.host.report('已輸出 '+file)}
 /** A table becomes a file of the project, to be drawn, edited and saved with it. */
 protected addTable(name:string,t:{readonly columns:readonly string[];readonly rows:readonly (readonly (string|number|null)[])[]}){return this.host.addFile(name+'.csv',[t.columns,...t.rows].map(r=>r.map(v=>v===null?'':typeof v==='number'?String(v):csvCell(v)).join()).join('\n')+'\n')}
 protected async keepTable(name:string,t:Parameters<ToolFrame['addTable']>[1]){if(await this.addTable(name,t))this.host.report(`「${name}」已放進檔案清單`)}
 /** Ports of the numbers a tool starts with when there is no file for it. Such a tool also works at one frequency. */
 protected get example():0|1|2{return 0}
 protected get single(){return this.example>0}
 /** Whether noise numbers are asked for beside typed parameters. */
 protected get noisy(){return false}
 protected use(id:string){this.chosen=id;this.render()}
 paste(text:string){pasteIn(this.host,id=>this.use(id),text)}
 /** Ways to give numbers without a measured file. */
 protected ways(use:(id:string)=>void):(readonly [string,()=>void])[]{return [...(this.single?[['輸入數值',()=>use(typeIn(this.host))] as const]:[]),['貼上資料',()=>pasteIn(this.host,use)] as const]}
 private reason(f:NetFile,why:(f:NetFile)=>string|undefined){return why(f)??(!this.single&&f.net.freqHz.length<2?'只有一個頻率':undefined)}
 /** Files of the project, then the numbers that were typed or pasted. */
 protected files():NetFile[]{return [...this.host.sources().flatMap(source=>{const net=this.host.parsed(source.id)?.net;return net?[{source,net}]:[]}),...ownFiles()]}
 /** The chosen file, or the first one that fits. `why` explains why a file cannot be used. */
 protected file(why:(f:NetFile)=>string|undefined):NetFile|undefined{
  const find=()=>{const all=this.files();return all.find(f=>f.source.id===this.chosen&&!this.reason(f,why))??all.find(f=>!this.reason(f,why))};
  const f=find()??(this.example?(typeIn(this.host,this.example),find()):undefined);this.chosen=f?.source.id??'';return f;
 }
 protected fileRow(why:(f:NetFile)=>string|undefined,f:NetFile|undefined,change:()=>void=()=>{}){
  const field=fileField('資料',f&&shortName(f.source),b=>openPicker(b,'資料',()=>{const rows=this.files().map(({source,net},i)=>({id:source.id,name:source.alias??source.name,net,best:false,reason:this.reason({source,net},why),info:[`${net.ports} 埠`,frequencyRange(net.freqHz.at(0)??0,net.freqHz.at(net.freqHz.length-1)??0),`${net.freqHz.length} 點`],i}));return rows.sort((a,b)=>Number(!!a.reason)-Number(!!b.reason)||a.i-b.i)},this.chosen,id=>{this.chosen=id;change();this.render()},undefined,this.ways(id=>{change();this.use(id)})));
  return f&&isOwn(f.source.id)?el('div','b-own',field,...ownRows(this.host,f.source.id,this.noisy,id=>{this.chosen=id;this.render()})):field;
 }
 protected draw(curves:Curve[],bands:readonly Band[]=[],range:readonly [number|undefined,number|undefined]=[undefined,undefined],lines:readonly number[]=[],kind:Plot['kind']='xy'){this.picture={curves,range,lines,kind};this.toChart.hidden=this.draws||!this.chart||!chartable(this.picture);this.figure.show(curves,bands,range,lines,kind)}
 protected empty(text:string,note:string){this.title(text,note,...this.ways(id=>this.use(id)).map(([t,run])=>act(t,run)),act('匯入檔案',()=>document.getElementById('file')!.click(),'b-primary'));this.draw([])}
}
