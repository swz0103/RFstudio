import {readClipboard} from '../../../packages/app/table-edits';
import {openPaste} from '../rf/own-data';
import {freshTable} from './table-view';
import {CURVE_OPS,curveDefaults,needsTwo,runCurve,unitOf,type CurveAnswer,type CurveOp,type CurveSettings} from '../../../packages/app/curve-tool';
import {batchCurves,batchRows,batchValues,runBatch} from '../../../packages/app/curve-batch';
import {benchPlotSettings} from '../../../packages/model/origin-style';
import type {Curve} from '../../../packages/chart/multi';
import {act,choice,el,entry,refill} from '../dom';
import type {CurveWork} from '../../../packages/model/recipe';
import type {Source} from '../../../packages/model/source';
import {columnTrace,newPlot,shortName} from '../files';
import type {BenchHost} from '../host';
import {joinChart} from '../rf/to-chart';
import {DARK,GREEN,number,ORANGE,plain,show,ToolFrame} from '../rf/frame';
import {kept} from '../rf/kept';
import {CurvePick,opt,type PickedCurve} from './curve-pick';
/** Column of the table that holds a curve of the answer. */
const columnOf=(r:CurveAnswer,c:CurveAnswer['curves'][number])=>{const k=r.table.columns.map(n=>n===c.y||n.startsWith(c.name)).lastIndexOf(true);return k>0?k:r.table.columns.length-1};
const LINEAR=['mag','re','im'] as const,ANY=['db','mag','phase-unwrapped','group-delay','re','im'] as const;
let asked:{op?:CurveOp;file?:string}={};
/** What the tool shows when it is opened next. */
export const startCurve=(op?:CurveOp,file?:string)=>{asked={op,file}};
/** Smoothing, slope, area, spectrum, peaks, bandwidth and two-curve arithmetic, one at a time on one picture. */
export class CurveTool extends ToolFrame{
 private readonly keep=kept('curve','曲線處理的設定',{op:'smooth',...curveDefaults});private readonly a:CurvePick;private readonly b:CurvePick;private second=false;private many=false;private from=NaN;private to=NaN;private readonly table=el('div','b-fit-files');
 constructor(host:BenchHost,protected readonly chart:()=>void){super(host,chart);this.a=new CurvePick(host);this.b=new CurvePick(host,' B');this.a.ask=()=>this.ask(this.a);this.b.ask=()=>this.ask(this.b);this.main.append(this.table)}
 private readonly reach={get:():[number,number]=>[this.from,this.to],set:(from:number,to:number)=>{this.from=from;this.to=to;this.render()}};
 /** Pasted numbers become a table of the project, where they can also be typed over. */
 private take=async(text:string|undefined,at:CurvePick)=>{const id=await freshTable(this.host,text);if(id){at.file=id;this.render()}};
 private ask(at:CurvePick){openPaste('貼上數據','從試算表複製，或每列「X, Y」',t=>{readClipboard(t);void this.take(t,at)})}
 paste(text:string){void this.take(text,this.a)}
 protected ready(){return this.a.ready()}
 protected begin(id:string){this.a.file=id;this.render()}
 protected chooser(){return this.a.chooser(this.ways(),()=>this.expect(),()=>this.render())}
 protected bring(ids:readonly string[]){this.a.file=ids[0]??''}
 protected ways():(readonly [string,()=>void])[]{return [['貼上數據',()=>this.ask(this.a)]]}
 open(){const {op,file}=asked;asked={};if(op)this.keep.value.op=op;if(file)this.a.file=file;super.open()}
 private set(change:Partial<CurveSettings>&{op?:CurveOp}){Object.assign(this.keep.value,change);this.keep.save();this.render()}
 /** The two ends may be typed in any order. */
 private get span():[number,number]{return this.from>this.to?[this.to,this.from]:[this.from,this.to]}
 private field(name:string,k:'window'|'count'|'prominence'|'level'|'tolerance',unit:string,ok:(v:number)=>boolean,why:string){
  return this.input(name,String(this.keep.value[k]),unit,t=>{const v=number(t);if(!ok(v)){this.host.report(why);return}this.keep.value[k]=v;this.keep.save()});
 }
 private settings(op:CurveOp,unit:string):HTMLElement[]{
  const s=this.keep.value,flag=(text:string,on:boolean,run:()=>void)=>{const b=act(text,run,'b-flag');b.setAttribute('aria-pressed',String(on));return b};
  switch(op){
   case 'smooth':case 'slope':return [this.field('視窗','window','點',v=>Number.isInteger(v)&&v%2===1&&v>=5&&v<=101,'視窗要是 5 到 101 的奇數')];
   case 'baseline':{const i=entry('參考範圍',s.bands,t=>this.set({bands:t}));i.placeholder='頭尾各 10%';i.title='只有基線的地方，例如 1~2, 8~9';return [opt('基線',choice('基線',[['1','斜線'],['0','水平線']] as const,String(s.degree),v=>this.set({degree:Number(v) as 0|1}))),opt('參考範圍',i)]}
   case 'resample':return [this.field('點數','count','點',v=>Number.isInteger(v)&&v>=2&&v<=65536,'點數要在 2 到 65536 之間')];
   case 'spectrum':return [opt('視窗函數',choice('視窗函數',[['hann','Hann'],['rectangular','不加窗']] as const,s.taper,taper=>this.set({taper}))),opt('平均值',flag('先扣掉',s.demean,()=>this.set({demean:!s.demean})))];
   case 'peaks':return [opt('要找',choice('要找',[['0','峰'],['1','谷']] as const,String(Number(s.dips)),v=>this.set({dips:v==='1'}))),this.field('至少高出','prominence',unit,v=>v>=0,'請輸入 0 以上的數字')];
   case 'width':return [opt('依據',choice('依據',[['peak','峰值往下'],['below','低於'],['above','高於']] as const,s.edge,edge=>this.set({edge,level:edge==='peak'?Math.abs(s.level)||3:s.edge==='peak'?-10:s.level}))),this.field('數值','level',unit,v=>s.edge==='peak'?v>0:Number.isFinite(v),s.edge==='peak'?'要往下多少，請輸入正數':'請輸入數字')];
   case 'math':return [opt('算式',choice('算式',[['sub','A − B'],['add','A + B'],['mul','A × B'],['div','A ÷ B']] as const,s.math,math=>this.set({math})))];
   case 'error':return [this.field('容許差距','tolerance',unit,v=>v>=0,'請輸入 0 以上的數字')];
   default:return [];
  }
 }
 protected get draws(){return true}
 /** What keeps its unit belongs beside the curve it came from. */
 protected suits(){const own=this.host.plots().filter(p=>p.kind==='xy'&&p.traces.some(t=>t.sourceId===this.a.file));return ['smooth','baseline','resample','delay'].includes(this.keep.value.op)?own.at(-1)?.id??'':''}
 protected render(){
  const s=this.a.settle(),op=this.keep.value.op,two=needsTwo(op);if(!s){refill(this.table);this.empty('放一條曲線進來','CSV、TXT、XLSX 或 S 參數檔都可以');return}
  const t=two?this.b.settle(s.id):undefined;if(two&&!this.second){this.second=true;if(this.b.file===s.id)this.b.step()}
  const again=()=>this.render(),net=!!this.host.parsed(s.id)?.net,modes=op==='delay'?['phase-unwrapped'] as const:op==='integral'?LINEAR:ANY;
  const limit=(label:string,k:'from'|'to')=>{const i=entry(label,Number.isFinite(this[k])?String(this[k]):'',v=>{this[k]=number(v);this.render()},true);i.placeholder='全部';return i};
  const first=this.a.rows(again,modes),other=two?this.b.rows(again,net?[this.a.mode]:ANY):[],a=this.a.read(s),b=t?this.b.read(t):undefined;
  let r:CurveAnswer|undefined,why=typeof a==='string'?a:typeof b==='string'?b:'';if(!why)try{r=runCurve(op,a as PickedCurve,b as PickedCurve|undefined,this.keep.value,...this.span)}catch(e){why=plain(e,'這條曲線算不出來')}
  const input=typeof a==='string'?undefined:a,unit=input?unitOf(input.y):'';
  refill(this.form,opt('運算',choice('要做什麼',CURVE_OPS.filter(([k])=>k!=='delay'||net||op==='delay'),op,v=>this.set({op:v}))),...this.settings(op,unit),el('p','b-opt-head',two?'曲線 A':'曲線'),...first,...(two?[el('p','b-opt-head','曲線 B'),...other]:[]),
   opt('X 範圍',el('div','b-cell',limit('範圍起點','from'),el('span','b-dash','–'),limit('範圍終點','to'))),...(r?.values.length?[el('p','b-opt-head','結果'),...r.values.map(([n,v,u])=>this.row(n,show(v,5),u)),...(op==='stats'?[el('p','b-steps-note b-note','曲線平均依 X 的間隔加權；各點平均與各點標準差和試算表的 AVERAGE、STDEV 相同。')]:[])]:[]));
  const base:Curve[]=input?[{id:'a',name:two?'A':'原始',color:ORANGE,axis:'left',xLabel:input.x,yLabel:input.y,points:input.points}]:[];if(two&&b&&typeof b!=='string')base.push({id:'b',name:'B',color:GREEN,axis:'left',xLabel:b.x,yLabel:b.y,points:b.points});
  // A spectrum is drawn over frequency, where the range does not belong.
  this.figure.reach=op==='spectrum'&&r?undefined:this.reach;
  if(!r||!input){this.title('還不能計算',why);refill(this.table);this.draw(base);return}
  const ink=[DARK,GREEN],made:Curve[]=r.curves.map((c,i)=>({id:'r'+i,name:c.name,color:two&&!r!.apart?DARK:ink[i],axis:'left',xLabel:c.x??input.x,yLabel:c.y??input.y,points:c.points,width:2,...(c.dots?{display:'points' as const,pointSize:4}:{})}));
  const file=r.table.rows.length>0&&!['peaks','width','stats'].includes(op),name=shortName(s)+' '+CURVE_OPS.find(q=>q[0]===op)![1];
  this.title(r.head,two&&t?`${shortName(s)}　與　${shortName(t)}`:shortName(s),file?act('加到曲線圖',()=>void this.add(name,r!,input,s),'b-primary'):r.table.rows.length?act('輸出表格',()=>this.csv(name+'.csv',[r!.table.columns,...r!.table.rows.map(q=>q.map(v=>v??''))]),'b-primary'):null);
  this.list(file||op==='stats'?undefined:r.table);this.others(op,s,t,input,b as PickedCurve|undefined);
  // The colour of a limit band says whether it is wanted: a passband is blue, an excess is red.
  this.draw(r.apart?made:[...base,...made],r.bands.map(q=>({...q,color:op==='error'?'#d9805f':'#7fae95',text:op==='baseline'?'參考':''})),[undefined,undefined],r.lines);
 }
 private list(t?:CurveAnswer['table']){
  if(!t||!t.rows.length){refill(this.table);return}const body=el('tbody'),max=200;for(const r of t.rows.slice(0,max))body.append(el('tr','',...r.map(v=>el('td','',v===null?'':show(v,6)))));
  refill(this.table,el('div','b-fit-scroll',el('table','',el('thead','',el('tr','',...t.columns.map(c=>el('th','',c)))),body)),t.rows.length>max?el('p','b-note',`只列前 ${max} 筆，輸出的表格是完整的`):'');
 }
 /** The same operation, with the same settings, on every other file that has the curve. */
 private others(op:CurveOp,now:Source,second:Source|undefined,like:PickedCurve,b:PickedCurve|undefined){
  const net=!!this.host.parsed(now.id)?.net,mates=this.host.sources().filter(q=>q.id!==now.id&&q.id!==second?.id&&!!this.host.parsed(q.id)?.net===net);if(!mates.length)return;
  if(!this.many){this.table.append(act(`其他 ${mates.length} 個檔案也照樣${needsTwo(op)?'和 B '+(op==='math'?'計算':'比較'):'處理'}`,()=>{this.many=true;this.render()},'b-link b-accent'));return}
  const lines=runBatch(op,[now,...mates].map(q=>({id:q.id,name:shortName(q),curve:this.a.read(q)})),like,b,this.keep.value,...this.span),values=batchValues(lines),every=op==='peaks'?batchRows(lines):values,what=CURVE_OPS.find(q=>q[0]===op)![1],curves=!['stats','peaks','width'].includes(op);
  const body=el('tbody'),t=el('table','',el('thead','',el('tr','',...values.columns.map(c=>el('th','',c)))),body);
  lines.forEach((l,i)=>{const tr=el('tr',l.id===now.id?'on':'',el('td','',act(l.name,()=>{this.a.file=l.id;this.render()})));if(l.answer)tr.append(...values.rows[i].slice(1).map(v=>el('td','',typeof v==='number'?show(v,5):'')));else{const td=el('td','',l.why);td.colSpan=Math.max(1,values.columns.length-1);tr.append(td)}body.append(tr)});
  refill(this.table,el('div','b-fit-head',act('收起',()=>{this.many=false;this.render()}),act('輸出表格',()=>this.csv(what+' 結果.csv',[every.columns,...every.rows.map(r=>r.map(v=>v??''))]),'b-link b-accent'),act('做成專案表格',()=>void this.keepTable(what+' 結果',every),'b-link b-accent'),...(curves?[act('全部加到曲線圖',()=>void this.together(what,lines,like),'b-link b-accent')]:[])),el('div','b-fit-scroll',t));
 }
 /** What was done, so that it can be done again when the numbers change. */
 private work(s:Source):CurveWork{const {op,...set}=this.keep.value,[lo,hi]=this.span,t=needsTwo(op)?this.b.source():undefined;return {kind:'curve',op,set,from:Number.isFinite(lo)?lo:null,to:Number.isFinite(hi)?hi:null,a:this.a.from(s),...(t?{b:this.b.from(t)}:{})}}
 private async together(what:string,lines:ReturnType<typeof runBatch>,like:PickedCurve){
  try{const t=batchCurves(lines,like),each=lines.flatMap(l=>{const q=l.answer?.curves.at(-1)?.points.length&&this.host.sources().find(q=>q.id===l.id);return q?[this.a.from(q)]:[]}),now=this.a.source(),id=await this.addTable(`${what} ${t.pairs.length} 個檔案`,t,now&&{...this.work(now),each}),file=this.host.sources().find(q=>q.id===id);if(!file)return;
   if(this.into){if(joinChart(this.host,this.into,p=>t.pairs.map(([x,y])=>({trace:columnTrace(this.host,p,file,0,x,y,t.columns[y]),x:t.columns[t.pairs[0][0]],y:t.y}))))this.chart();return}
   const p=newPlot(this.host,'xy',what);
   t.pairs.forEach(([x,y])=>p.traces.push(columnTrace(this.host,p,file,0,x,y,t.columns[y])));p.settings??=benchPlotSettings();p.settings.axisTitles={...p.settings.axisTitles,x:t.columns[t.pairs[0][0]],left:t.y};if(this.host.dispatch({type:'add',plot:p},p.id))this.chart()}catch(e){this.host.report((e as Error).message)}
 }
 /** The result becomes a file of the project, so it can be drawn, edited and saved like any other. */
 private async add(name:string,r:CurveAnswer,from0:PickedCurve,s:Source){
  const {columns}=r.table,id=await this.addTable(name,r.table,this.work(s)),file=this.host.sources().find(q=>q.id===id);if(!file)return;
  const p=newPlot(this.host,'xy',name),from=r.apart?columnOf(r,r.curves[0]):1,to=r.apart?from+1:columns.length;
  if(this.into){try{
   // The curve itself is in the chart already, so only what was worked out from it is added.
   const own=from0.y.replace(/ \([^()]*\)$/,''),list=r.curves.map(c=>({c,y:columnOf(r,c)}));
   if(joinChart(this.host,this.into,q=>list.map(({c,y})=>({trace:columnTrace(this.host,q,file,0,0,y,`${own} ${c.name} ${shortName(s)}`),x:c.x??from0.x,y:c.y??from0.y}))))this.chart();
  }catch(e){this.host.report((e as Error).message)}return}
  for(let y=from;y<to;y++)p.traces.push({...columnTrace(this.host,p,file,0,0,y,columns[y]),color:[DARK,ORANGE,GREEN][(y-from)%3]});
  p.settings??=benchPlotSettings();if(p.traces.length>1)p.settings.axisTitles={...p.settings.axisTitles,left:columns[1]};if(this.host.dispatch({type:'add',plot:p},p.id))this.chart();
 }
}
