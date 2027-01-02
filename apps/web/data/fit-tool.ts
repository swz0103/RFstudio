import {readClipboard} from '../../../packages/app/table-edits';
import {openPaste} from '../rf/own-data';
import {freshTable} from './table-view';
import {parseExpression} from '../../../packages/analysis/expression';
import {fitRows,solveFit} from '../../../packages/app/worked-out';
import type {FitWork} from '../../../packages/model/recipe';
import {PRESETS,type FitResult} from '../../../packages/analysis/fit';
import {benchPlotSettings} from '../../../packages/model/origin-style';
import type {ParsedView} from '../../../packages/model/dataset';
import type {Point} from '../../../packages/model/point';
import type {Source} from '../../../packages/model/source';
import {steps,v} from '../cal/formulas';
import {act,choice,el,entry,refill} from '../dom';
import {CurvePick,opt,type PickedCurve as Curve} from './curve-pick';
import {columnTrace,newPlot,shortName} from '../files';
import type {BenchHost} from '../host';
import {joinChart} from '../rf/to-chart';
import {DARK,RED,number,ORANGE,plain,show,ToolFrame} from '../rf/frame';
import {kept} from '../rf/kept';
import {mathParts} from './math';
interface Solved{fit:FitResult;used:Point[]}
/** Any curve to any formula: parameters with their errors, for one file or for every file alike. */
export class FitTool extends ToolFrame{
 private readonly keep=kept('fit','公式擬合的設定',{model:'line',formula:'a + b*x'});private readonly pick=new CurvePick(this.host);
 private from=NaN;private to=NaN;private start:Record<string,string>={};private view:'fit'|'rest'='fit';private many=false;private readonly table=el('div','b-fit-files');
 constructor(host:BenchHost,protected readonly chart:()=>void){super(host,chart);this.pick.ask=()=>this.ask(this.pick);this.main.append(this.table)}
 private readonly reach={get:():[number,number]=>[this.from,this.to],set:(from:number,to:number)=>{this.from=from;this.to=to;this.render()}};
 /** Pasted numbers become a table of the project, where they can also be typed over. */
 private take=async(text:string|undefined,at:CurvePick)=>{const id=await freshTable(this.host,text);if(id){at.file=id;this.render()}};
 private ask(at:CurvePick){openPaste('貼上數據','從試算表複製，或每列「X, Y」',t=>{readClipboard(t);void this.take(t,at)})}
 paste(text:string){void this.take(text,this.pick)}
 protected ready(){return this.pick.ready()}
 protected begin(id:string){this.pick.file=id;this.render()}
 protected chooser(){return this.pick.chooser(this.ways(),()=>this.expect(),()=>this.render())}
 protected bring(ids:readonly string[]){this.pick.file=ids[0]??''}
 protected ways():(readonly [string,()=>void])[]{return [['貼上數據',()=>this.ask(this.pick)]]}
 private curve(s:Source):Curve|string{const c=this.pick.read(s);return typeof c==='string'?c:{...c,points:c.points.filter(p=>Number.isFinite(p.y))}}
 private get work():Omit<FitWork,'a'>{const [lo,hi]=this.from>this.to?[this.to,this.from]:[this.from,this.to];return {kind:'fit',model:this.keep.value.model,formula:this.keep.value.formula,start:Object.fromEntries(Object.entries(this.start).map(([k,t])=>[k,number(t)] as const).filter(([,v])=>Number.isFinite(v))),from:Number.isFinite(lo)?lo:null,to:Number.isFinite(hi)?hi:null}}
 /** Worked out once for the same data and settings, however often the page is drawn. */
 private readonly known=new WeakMap<ParsedView,Map<string,Solved>>();
 private solve(s:Source,c:Curve):Solved{
  const d=this.host.parsed(s.id),key=JSON.stringify([this.pick.from(s),this.work]);if(!d)return solveFit(c,this.work);
  const had=this.known.get(d)??new Map<string,Solved>();this.known.set(d,had);let r=had.get(key);if(!r){r=solveFit(c,this.work);had.set(key,r)}return r;
 }
 protected get draws(){return true}
 protected render(){
  const s=this.pick.settle();if(!s){refill(this.table);this.empty('放要擬合的數據進來','CSV、TXT、XLSX 或 S 參數檔都可以');return}
  const reset=()=>{this.start={};this.render()},state=this.keep.value,data=this.pick.rows(reset);
  const formula=entry('公式',state.formula,t=>{state.formula=t.trim();state.model=PRESETS.find(p=>p[2]===state.formula)?.[0]??'custom';this.keep.save();reset()});formula.classList.add('b-fit-formula');formula.title='自己寫也可以：x 是橫軸，其他名字都當作要求解的參數';
  const limit=(label:string,k:'from'|'to')=>{const i=entry(label,Number.isFinite(this[k])?String(this[k]):'',t=>{this[k]=number(t);this.render()},true);i.placeholder='全部';return i};
  data.push(opt('模型',choice('模型',[...PRESETS.map(([k,n])=>[k,n] as const),['custom','自訂'] as const],state.model,m=>{state.model=m;const p=PRESETS.find(q=>q[0]===m);if(p)state.formula=p[2];this.keep.save();reset()})),el('label','b-fit-line',el('span','','y ='),formula),opt('X 範圍',el('div','b-cell',limit('範圍起點','from'),el('span','b-dash','–'),limit('範圍終點','to'))));
  const c=this.curve(s);let r:ReturnType<FitTool['solve']>|undefined,why='';if(typeof c==='string')why=c;else try{r=this.solve(s,c)}catch(e){why=plain(e,'這個模型算不出來')}
  const written=()=>{try{const m=el('span','b-math-row',el('i','','y'),' = ',...mathParts(parseExpression(state.formula)));m.setAttribute('role','math');return m}catch{return null}};
  this.figure.reach=this.reach;if(typeof c==='string'||!r){this.title('還不能擬合',why);refill(this.table);refill(this.form,...data,written()??'');this.draw(typeof c==='string'?[]:[{id:'d',name:'數據',color:ORANGE,axis:'left',xLabel:c.x,yLabel:c.y,display:'points',points:c.points}]);return}
  const {fit,used}=r,good=fit.converged&&!fit.degenerate,r2=fit.r2===null?'':`R² ${fit.r2>.9999?fit.r2.toFixed(6):show(fit.r2)}`,rows=fit.parameters.map(p=>this.parameter(p.name,p.value,p.error));
  this.title(good?(PRESETS.find(p=>p[0]===state.model)?.[1]??'自訂公式')+'擬合':fit.converged?'這些參數分不開':'還沒收斂',good?`${r2}　殘差 ${show(fit.rmse,3)}　${fit.count} 點`:fit.converged?'不同的參數組合算出一樣的曲線；請少用一個參數':'下面是目前找到最好的一組；請填起始值，或縮小 X 範圍',
   act('加到曲線圖',()=>void this.add(s,c,r!),'b-primary'));
  refill(this.form,...data,written()??'',el('p','b-opt-head','參數'),...rows,...(state.model==='custom'||!good?[el('p','b-opt-head','起始值'),...fit.parameters.map(p=>opt(p.name,(()=>{const i=entry('起始值 '+p.name,this.start[p.name]??'',t=>{this.start[p.name]=t;this.render()},true);i.placeholder='自動';return i})()))]:[]),
   steps([['從多個起點找出讓差距平方和最小的參數','min Σ ( ',v('y'),' − ',v('f'),'(',v('x'),') )',el('sup','','2')],['誤差由殘差和曲線斜率推得',v('σ','','2'),' = ',v('s','','2'),' ( ',v('J','','T'),v('J'),' )',el('sup','','−1')],['R² 以平均值為基準',v('R','','2'),' = 1 − Σ ( ',v('y'),' − ',v('f'),' )',el('sup','','2'),' ∕ Σ ( ',v('y'),' − 平均 )',el('sup','','2')]]),
   el('div','b-seg',...([['fit','曲線'],['rest','殘差']] as const).map(([k,t])=>{const b=act(t,()=>{this.view=k;this.render()},'b-seg-item');b.setAttribute('aria-pressed',String(k===this.view));return b})));
  const dots=(points:Point[],yLabel:string)=>({id:'d',name:'數據',color:ORANGE,axis:'left' as const,xLabel:c.x,yLabel,display:points.length>10000?'line' as const:'points' as const,pointSize:points.length>300?2:3,points});
  if(this.view==='rest')this.draw([dots(used.map(p=>({x:p.x,y:p.y-fit.at(p.x)})),'殘差')],[],[undefined,undefined],[0]);else this.draw([dots(c.points,c.y),{id:'f',name:'擬合',color:DARK,width:2,axis:'left',xLabel:c.x,yLabel:c.y,points:this.smooth(used,fit)}]);
  this.files2(s,fit);
 }
 private smooth(used:readonly Point[],fit:FitResult):Point[]{let lo=Infinity,hi=-Infinity;for(const p of used){lo=Math.min(lo,p.x);hi=Math.max(hi,p.x)}return Array.from({length:401},(_,i)=>{const x=lo+(hi-lo)*i/400;return {x,y:fit.at(x)}})}
 private parameter(name:string,value:number,error:number|null){const digits=error&&value?Math.max(2,Math.min(10,Math.ceil(Math.log10(Math.abs(value/error)))+2)):5;return this.row(name,show(value,digits),error===null?'':'± '+show(error,2))}
 /** The same model on every other file that has the same data. */
 private files2(now:Source,first:FitResult){
  const mates=this.host.sources().filter(q=>q.id!==now.id&&!!this.host.parsed(q.id)?.net===!!this.host.parsed(now.id)?.net);
  if(!mates.length){refill(this.table);return}
  if(!this.many){refill(this.table,act(`其他 ${mates.length} 個檔案也照樣擬合`,()=>{this.many=true;this.render()},'b-link b-accent'));return}
  const label=(typeof this.curve(now)==='string'?null:this.curve(now) as Curve)!,names=first.parameters.map(p=>p.name),rows=[now,...mates].map(q=>{if(q.id===now.id)return {q,fit:first,why:''};const c=this.curve(q);if(typeof c==='string')return {q,why:c};if(c.y!==label.y||c.x!==label.x)return {q,why:'欄位不同'};try{return {q,fit:this.solve(q,c).fit,why:''}}catch(e){return {q,why:plain(e,'算不出來')}}});
  const t=el('table','',el('thead','',el('tr','',el('th','','檔案'),...names.map(n=>el('th','',n)),el('th','','R²')))),b=el('tbody');t.append(b);
  for(const {q,fit,why} of rows){const tr=el('tr',q.id===now.id?'on':'',el('td','',act(shortName(q),()=>{this.pick.file=q.id;this.render()})));if(fit)tr.append(...fit.parameters.map(p=>el('td','',show(p.value,5),el('small','',p.error===null?'':' ± '+show(p.error,2)))),el('td','',fit.converged&&!fit.degenerate?show(fit.r2??undefined,5):'未收斂'));else{const td=el('td','',why);td.colSpan=names.length+1;tr.append(td)}b.append(tr)}
  const head=['檔案',...names.flatMap(n=>[n,n+' 誤差']),'R²','點數'],line=(q:Source,fit:FitResult)=>[shortName(q),...fit.parameters.flatMap(p=>[p.value,p.error]),fit.r2,fit.count];
  refill(this.table,el('div','b-fit-head',act('收起',()=>{this.many=false;this.render()}),act('輸出表格',()=>this.csv('擬合結果.csv',[head,...rows.map(({q,fit,why})=>fit?line(q,fit).map(v=>v??''):[shortName(q),why])]),'b-link b-accent'),act('做成專案表格',()=>void this.keepTable('擬合結果',{columns:head,rows:rows.flatMap(({q,fit})=>fit?[line(q,fit)]:[])}),'b-link b-accent')),el('div','b-fit-scroll',t));
 }
 /** The fitted numbers become a file of the project, so the chart can be opened, edited and saved like any other. */
 private async add(s:Source,c:Curve,r:{fit:FitResult;used:Point[]}){
  const head=[c.x,c.y,'擬合','殘差'];
  if(new Set(head).size!==4){this.host.report('欄名不能叫「擬合」或「殘差」');return}
  const id=await this.addTable(shortName(s)+' 擬合',{columns:head,rows:fitRows(r)},{...this.work,a:this.pick.from(s)}),file=this.host.sources().find(q=>q.id===id);if(!file)return;
  if(this.into){try{if(joinChart(this.host,this.into,q=>[{trace:{...columnTrace(this.host,q,file,0,0,2,`擬合 ${shortName(s)}`),color:RED},x:c.x,y:c.y}]))this.chart()}catch(e){this.host.report((e as Error).message)}return}
  const p=newPlot(this.host,'xy',shortName(s)+' 擬合');p.traces.push({...columnTrace(this.host,p,file,0,0,1,'數據'),display:r.used.length>10000?'line':'points',color:ORANGE});p.traces.push({...columnTrace(this.host,p,file,0,0,2,'擬合'),color:DARK});p.settings??=benchPlotSettings();p.settings.axisTitles={...p.settings.axisTitles,left:c.y};
  if(this.host.dispatch({type:'add',plot:p},p.id))this.chart();
 }
}
