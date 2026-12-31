import type {NetFile} from './remembered';
import {show} from './number-text';
export {fixed,show} from './number-text';
import {madeFrom,type Recipe} from '../../../packages/model/recipe';
import type {Curve,Plot} from '../../../packages/chart/multi';
import {DOUBTFUL,type NetworkView} from '../../../packages/model/network';
import {csvCell,csvField} from '../../../packages/format/csv';
import {download} from '../browser/export';
import {FigureView,type Band} from '../cal/figure-view';
import {curves,fileField,openPicker,outline} from '../cal/picker';
import {act,choice,el,entry,press,refill} from '../dom';
import {dropPlace} from '../drop-place';
import {frequencyRange,shortName} from '../files';
import type {BenchHost} from '../host';
import {chartable,type Figure} from '../../../packages/chart/figure-table';
import {isOwn,ownFiles,ownRows,pasteIn,typeIn} from './own-data';
import {chartsFor,figureToChart} from './to-chart';
interface Ready{readonly id:string;readonly name:string;readonly info:string;readonly net?:NetworkView|undefined;/** Curve of a file without a network. */readonly points?:Curve['points']|undefined}
/** One RF tool: the answer as the headline, one picture, and what it depends on beside it. */
export interface RfTool{readonly root:HTMLElement;label:string;open():void;/** The files that come next were asked for here, so the tool uses them. */expect():void;/** What was asked for is no longer waited for. */forget():void;/** Files have arrived. */receive(ids:readonly string[]):void;/** These files take the place of what the tool showed. */showFiles(ids:readonly string[]):void;/** Text pasted while the tool is on screen. */paste(text:string):void}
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
 constructor(protected readonly host:BenchHost,protected readonly chart?:()=>void){this.toChart.hidden=true;this.figure=new FigureView(host);this.main.append(this.figure.root);this.root.append(this.head,el('div','b-design-body',this.main,this.form))}
 private waiting:((ids:readonly string[])=>void)|undefined;
 open(){this.render()}
 expect(use:(ids:readonly string[])=>void=ids=>this.bring(ids)){this.waiting=use}
 forget(){this.waiting=undefined}
 receive(ids:readonly string[]){const use=this.waiting;if(!use)return;this.waiting=undefined;use(ids);this.render()}
 showFiles(ids:readonly string[]){this.forget();this.bring(ids);this.render()}
 /** The first of these files that fits. */
 protected fitting(ids:readonly string[],why:(f:NetFile)=>string|undefined){return this.files().find(f=>ids.includes(f.source.id)&&!why(f))?.source.id??''}
 protected bring(ids:readonly string[]){const id=this.fitting(ids,f=>this.reason(f,this.why0));if(id)this.chosen=id;else this.host.report('已匯入，但這個工具用不上；原因在「選檔案」裡')}
 protected abstract render():void;
 /** A tool that draws its own chart of the project does not need the general button. */
 protected get draws(){return false}
 protected title(text:string,note:string|{readonly bad:string},...actions:(HTMLElement|null)[]){this.form.classList.remove('none');refill(this.head,el('div','',el('h1','',text),typeof note==='string'?el('p','b-note',note):el('p','b-note b-bad',note.bad)),el('div','b-actions',this.place(),...actions.slice(0,-1),this.toChart,...actions.slice(-1)))}
 /** Chart the results are drawn in, offered as soon as there is one. A tool may say which one suits when nothing was chosen. */
 protected suits():string{return ''}
 private place():HTMLElement|null{
  if(!this.chart)return null;const all=chartsFor(this.host);if(!this.asked||!all.some(([id])=>id===this.into)&&this.into)this.into=this.suits();if(!all.length)return null;
  const c=choice('畫在哪張圖',[['','畫成新圖表'],...all.map(([id,t])=>[id,'加進「'+t+'」'] as const)],this.into,v=>{this.into=v;this.asked=true});c.classList.add('b-target');return c;
 }
 private async plotFigure(){
  const f=this.picture,s=this.host.sources().find(q=>q.id===this.chosen);if(!f||!chartable(f))return;
  try{if(await figureToChart(this.host,[s&&shortName(s),this.label].filter(Boolean).join(' '),f,this.into,this.figure.own))this.chart?.()}catch(e){this.host.report((e as Error).message)}
 }
 protected row(name:string,value:string,unit=''){return el('div','b-opt b-value',el('span','',name),el('b','',value),el('span','b-opt-unit',unit))}
 protected input(name:string,value:string,unit:string,set:(v:string)=>void){return el('label','b-opt',el('span','',name),el('span','b-unit',entry(name,value,t=>{set(t);this.render()},true),el('span','',unit)))}
 protected csv(file:string,rows:readonly (readonly (string|number)[])[]){download(new Blob(['\ufeff'+rows.map(r=>r.map(csvField).join()).join('\r\n')],{type:'text/csv'}),file);this.host.report('已輸出 '+file)}
 /** A table becomes a file of the project, to be drawn, edited and saved with it. */
 protected addTable(name:string,t:{readonly columns:readonly string[];readonly rows:readonly (readonly (string|number|null)[])[]},work?:Recipe['work']){
  const text=[t.columns,...t.rows].map(r=>r.map(v=>v===null?'':typeof v==='number'?String(v):csvCell(v)).join()).join('\n')+'\n',file=name.replace(/[\\/:*?"<>|]/g,' ')+'.csv';
  // Only a table can change; what comes from measurements alone stays as it is.
  return work&&madeFrom({work}).some(id=>this.host.parsed(id)?.table)?this.host.addResult(file,text,{work}):this.host.addFile(file,text);
 }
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
 private why0:(f:NetFile)=>string|undefined=()=>undefined;
 private reason(f:NetFile,why:(f:NetFile)=>string|undefined){return why(f)??(!this.single&&f.net.freqHz.length<2?'只有一個頻率':undefined)}
 /** Files of the project, then the numbers that were typed or pasted. */
 protected files():NetFile[]{return [...this.host.sources().flatMap(source=>{const net=this.host.parsed(source.id)?.net;return net?[{source,net}]:[]}),...ownFiles()]}
 /** The chosen file. A file of the project is never taken by itself: a tool starts with numbers of its own, or asks. `why` explains why a file cannot be used. */
 protected file(why:(f:NetFile)=>string|undefined):NetFile|undefined{
  this.why0=why;const find=()=>{const fit=(f:NetFile)=>!this.reason(f,why);return this.files().find(f=>f.source.id===this.chosen&&fit(f))??(this.example?ownFiles().find(fit):undefined)};
  const f=find()??(this.example?(typeIn(this.host,this.example),find()):undefined);this.chosen=f?.source.id??'';return f;
 }
 protected fileRow(why:(f:NetFile)=>string|undefined,f:NetFile|undefined,change:()=>void=()=>{}){
  const field=fileField('資料',f&&shortName(f.source),b=>openPicker(this.host,b,'資料',()=>{const rows=this.files().map(({source,net},i)=>({id:source.id,name:source.alias??source.name,net,best:false,reason:this.reason({source,net},why),info:[`${net.ports} 埠`,frequencyRange(net.freqHz.at(0)??0,net.freqHz.at(net.freqHz.length-1)??0),`${net.freqHz.length} 點`],i}));return rows.sort((a,b)=>Number(!!a.reason)-Number(!!b.reason)||a.i-b.i)},this.chosen,id=>{this.chosen=id;change();this.render()},undefined,this.ways(id=>{change();this.use(id)}),()=>this.expect(ids=>{const id=this.fitting(ids,q=>this.reason(q,why));if(id){change();this.chosen=id}})));
  // Made-up numbers are on screen: measured files of the project are one press away.
  const other=f&&isOwn(f.source.id)?this.files().filter(q=>!isOwn(q.source.id)&&!this.reason(q,why)).slice(0,3):[],ready=other.length?el('div','b-ready-row','改用',...other.map(q=>{const b=act(shortName(q.source),()=>{change();this.use(q.source.id)},'b-link');b.title=q.source.name;return b})):'';
  return f&&isOwn(f.source.id)?el('div','b-own',field,ready,...ownRows(this.host,f.source.id,this.noisy,id=>{this.chosen=id;this.render()})):field;
 }
 protected draw(curves:Curve[],bands:readonly Band[]=[],range:readonly [number|undefined,number|undefined]=[undefined,undefined],lines:readonly number[]=[],kind:Plot['kind']='xy'){this.main.querySelector('.b-ready')?.remove();this.figure.root.hidden=false;this.picture={curves,range,lines,kind};this.toChart.hidden=this.draws||!this.chart||!chartable(this.picture);this.figure.show(curves,bands,range,lines,kind)}
 /** Field that chooses among the files of the project, shown while nothing is chosen. */
 protected chooser():HTMLElement{return this.fileRow(this.why0,undefined)}
 /** Files that can be taken with one press while the tool has none. */
 protected ready():readonly Ready[]{return this.files().filter(f=>!isOwn(f.source.id)&&!this.reason(f,this.why0)).map(({source,net})=>({id:source.id,name:shortName(source),net,info:`${net.ports} 埠　${frequencyRange(net.freqHz.at(0)??0,net.freqHz.at(net.freqHz.length-1)??0)}`}))}
 protected get prompt(){return '按一下就用這個檔案'}
 /** What the press does. */
 protected begin(id:string){this.use(id)}
 protected empty(text:string,note:string){
  const some=this.host.sources().length>0||this.files().length>0,field=some?this.chooser():null,pick=field?.querySelector<HTMLButtonElement>('button.empty');refill(this.form,...(field&&!pick?[field]:[]));
  // A field with nothing in it stands at the top, as the thing to press, and leaves the page to what can be chosen.
  if(pick){pick.className='b-link b-primary';pick.replaceChildren('選檔案');pick.removeAttribute('aria-label')}
  this.title(text,note,...this.ways(id=>this.use(id)).map(([t,run])=>act(t,run)),pick??(field?act('選檔案',()=>field.querySelector('button')?.click(),'b-primary'):act('匯入檔案',()=>{this.expect();press('file')},'b-primary')));this.form.classList.toggle('none',!field||!!pick);this.head.querySelector('.b-target')?.remove();this.draw([]);
  const list=this.ready();this.figure.root.hidden=true;
  if(!list.length){const place=dropPlace('把檔案拖到這裡',some?'專案裡的檔案這個工具用不上，原因在「選檔案」裡':'');place.classList.add('b-ready');this.main.append(place);return}
  this.main.append(el('div','b-ready',el('p','',this.prompt),...list.map(q=>{const b=act('',()=>this.begin(q.id),'b-ready-file');b.title=q.name;b.append(q.net?curves({id:q.id,name:q.name,best:false,info:[],net:q.net},200,64):q.points?outline(q.points,200,64):'',el('b','',q.name),el('span','',q.info));return b})));
 }
}
