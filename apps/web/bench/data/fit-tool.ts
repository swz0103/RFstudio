import {parseExpression} from '../../../../packages/analysis/expression';
import {firstGuess,fitCurve,fitModel,PRESETS,type FitResult,type PresetId} from '../../../../packages/analysis/fit';
import {networkTrace} from '../../../../packages/analysis/network-projection';
import {csvCell} from '../../../../packages/format/csv';
import {benchPlotSettings} from '../../../../packages/model/origin-style';
import type {Point} from '../../../../packages/model/point';
import type {Source} from '../../../../packages/model/source';
import {steps,v} from '../cal/formulas';
import {act,choice,el,entry} from '../dom';
import {columnTrace,newPlot,shortName} from '../files';
import type {BenchHost} from '../host';
import {BLUE,number,ORANGE,plain,remembered,show,ToolFrame} from '../rf/frame';
import {mathParts} from './math';
type ModelId=PresetId|'custom';
interface Curve{readonly points:Point[];readonly x:string;readonly y:string}
/** Any curve to any formula: parameters with their errors, for one file or for every file alike. */
export class FitTool extends ToolFrame{
 private readonly keep=remembered('fit',{model:'line' as ModelId,formula:'a + b*x'});private x=0;private y=1;private param='';private mode:'db'|'phase-unwrapped'='db';
 private from=NaN;private to=NaN;private start:Record<string,string>={};private view:'fit'|'rest'='fit';private many=false;private readonly table=el('div','b-fit-files');
 constructor(host:BenchHost,private readonly chart:()=>void){super(host);this.main.append(this.table)}
 private curve(s:Source):Curve|string{
  const d=this.host.parsed(s.id);if(!d)return '讀不到';
  if(d.net){const [i,j]=(this.param||(d.net.ports>1?'1,0':'0,0')).split(',').map(Number);if(i>=d.net.ports||j>=d.net.ports)return '沒有這個參數';
   return {points:networkTrace(d.net,i,j,this.mode,1e9,'engineering-v2').filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)),x:'頻率 (GHz)',y:`S${i+1}${j+1} `+(this.mode==='db'?'(dB)':'展開相位 (°)')}}
  const t=d.table;if(this.x>=t.columns.length||this.y>=t.columns.length)return '欄位不同';
  return {points:t.rows.flatMap(r=>r[this.x]!==null&&r[this.y]!==null?[{x:r[this.x]!,y:r[this.y]!}]:[]),x:t.columns[this.x],y:t.columns[this.y]};
 }
 private solve(c:Curve):{fit:FitResult;used:Point[]}{
  const used=c.points.filter(p=>!(p.x<this.from)&&!(p.x>this.to)),model=fitModel(this.keep.value.formula);if(used.length<2)throw Error('範圍內的點不夠');
  const guess=firstGuess(this.keep.value.model,model,used).map((g,i)=>{const own=number(this.start[model.names[i]]??'');return Number.isFinite(own)?own:g});return {fit:fitCurve(model,used,guess),used};
 }
 protected render(){
  const all=this.host.sources();if(!all.length){this.form.replaceChildren();this.table.replaceChildren();this.empty('先匯入要擬合的數據','CSV、TXT、XLSX 或 S 參數檔都可以');return}
  const s=all.find(q=>q.id===this.chosen)??all.at(-1)!;this.chosen=s.id;const d=this.host.parsed(s.id);if(!d)return;
  if(d.net){const p=(this.param||'9,9').split(',').map(Number);if(p.some(k=>k>=d.net.ports))this.param=d.net.ports>1?'1,0':'0,0'}else{const n=d.table.columns.length;if(this.x>=n)this.x=0;if(this.y>=n||this.y===this.x)this.y=d.table.columns.findIndex((_,i)=>i!==this.x)}
  const opt=(name:string,node:HTMLElement):HTMLElement=>el('div','b-opt',el('span','',name),node),reset=()=>{this.start={};this.render()},state=this.keep.value;
  const data:HTMLElement[]=[opt('檔案',choice('檔案',all.map(q=>[q.id,shortName(q)] as const),s.id,id=>{this.chosen=id;reset()}))];
  if(d.net){const list:[string,string][]=[];for(let i=0;i<d.net.ports;i++)for(let j=0;j<d.net.ports;j++)list.push([`${i},${j}`,`S${i+1}${j+1}`]);data.push(opt('參數',el('div','b-cell',choice('參數',list,this.param,p=>{this.param=p;reset()}),choice('格式',[['db','dB'],['phase-unwrapped','展開相位']] as const,this.mode,m=>{this.mode=m;reset()}))))}
  else{const list=d.table.columns.map((c,i)=>[String(i),c] as const);data.push(opt('X',choice('X',list,String(this.x),k=>{this.x=Number(k);reset()})),opt('Y',choice('Y',list,String(this.y),k=>{this.y=Number(k);reset()})))}
  const formula=entry('公式',state.formula,t=>{state.formula=t.trim();state.model=PRESETS.find(p=>p[2]===state.formula)?.[0]??'custom';this.keep.save();reset()});formula.classList.add('b-fit-formula');formula.title='自己寫也可以：x 是橫軸，其他名字都當作要求解的參數';
  const limit=(label:string,k:'from'|'to')=>{const i=entry(label,Number.isFinite(this[k])?String(this[k]):'',t=>{this[k]=number(t);this.render()},true);i.placeholder='全部';return i};
  data.push(opt('模型',choice('模型',[...PRESETS.map(([k,n])=>[k,n] as const),['custom','自訂'] as const],state.model,m=>{state.model=m;const p=PRESETS.find(q=>q[0]===m);if(p)state.formula=p[2];this.keep.save();reset()})),el('label','b-fit-line',el('span','','y ='),formula),opt('X 範圍',el('div','b-cell',limit('範圍起點','from'),el('span','b-dash','–'),limit('範圍終點','to'))));
  const c=this.curve(s);let r:ReturnType<FitTool['solve']>|undefined,why='';if(typeof c==='string')why=c;else try{r=this.solve(c)}catch(e){why=plain(e,'這個模型算不出來')}
  const written=()=>{try{const m=el('span','b-math-row',el('i','','y'),' = ',...mathParts(parseExpression(state.formula)));m.setAttribute('role','math');return m}catch{return null}};
  if(typeof c==='string'||!r){this.title('還不能擬合',why);this.table.replaceChildren();this.form.replaceChildren(...data,written()??'');this.draw(typeof c==='string'?[]:[{id:'d',name:'數據',color:ORANGE,axis:'left',xLabel:c.x,yLabel:c.y,display:'points',points:c.points}]);return}
  const {fit,used}=r,good=fit.converged&&!fit.degenerate,r2=fit.r2===null?'':`R² ${fit.r2>.9999?fit.r2.toFixed(6):show(fit.r2)}`,rows=fit.parameters.map(p=>this.parameter(p.name,p.value,p.error));
  this.title(good?(PRESETS.find(p=>p[0]===state.model)?.[1]??'自訂公式')+'擬合':fit.converged?'這些參數分不開':'還沒收斂',good?`${r2}　殘差 ${show(fit.rmse,3)}　${fit.count} 點`:fit.converged?'不同的參數組合算出一樣的曲線；請少用一個參數':'下面是目前找到最好的一組；請填起始值，或縮小 X 範圍',
   act('加到圖表',()=>void this.add(s,c,r!),'b-primary'));
  this.form.replaceChildren(...data,written()??'',el('p','b-opt-head','參數'),...rows,...(state.model==='custom'||!good?[el('p','b-opt-head','起始值'),...fit.parameters.map(p=>opt(p.name,(()=>{const i=entry('起始值 '+p.name,this.start[p.name]??'',t=>{this.start[p.name]=t;this.render()},true);i.placeholder='自動';return i})()))]:[]),
   steps([['找出讓差距平方和最小的參數','min Σ ( ',v('y'),' − ',v('f'),'(',v('x'),') )',el('sup','','2')],['誤差由殘差和曲線斜率推得',v('σ','','2'),' = ',v('s','','2'),' ( ',v('J','','T'),v('J'),' )',el('sup','','−1')]]),
   el('div','b-seg',...([['fit','曲線'],['rest','殘差']] as const).map(([k,t])=>{const b=act(t,()=>{this.view=k;this.render()},'b-seg-item');b.setAttribute('aria-pressed',String(k===this.view));return b})));
  const dots=(points:Point[],yLabel:string)=>({id:'d',name:'數據',color:ORANGE,axis:'left' as const,xLabel:c.x,yLabel,display:points.length>10000?'line' as const:'points' as const,pointSize:points.length>300?2:3,points});
  if(this.view==='rest')this.draw([dots(used.map(p=>({x:p.x,y:p.y-fit.at(p.x)})),'殘差')],[],[undefined,undefined],[0]);else this.draw([dots(c.points,c.y),{id:'f',name:'擬合',color:BLUE,width:2,axis:'left',xLabel:c.x,yLabel:c.y,points:this.smooth(used,fit)}]);
  this.files2(s,fit);
 }
 private smooth(used:readonly Point[],fit:FitResult):Point[]{let lo=Infinity,hi=-Infinity;for(const p of used){lo=Math.min(lo,p.x);hi=Math.max(hi,p.x)}return Array.from({length:401},(_,i)=>{const x=lo+(hi-lo)*i/400;return {x,y:fit.at(x)}})}
 private parameter(name:string,value:number,error:number|null){const digits=error&&value?Math.max(2,Math.min(10,Math.ceil(Math.log10(Math.abs(value/error)))+2)):5;return this.row(name,show(value,digits),error===null?'':'± '+show(error,2))}
 /** The same model on every other file that has the same data. */
 private files2(now:Source,first:FitResult){
  const mates=this.host.sources().filter(q=>q.id!==now.id&&!!this.host.parsed(q.id)?.net===!!this.host.parsed(now.id)?.net);
  if(!mates.length){this.table.replaceChildren();return}
  if(!this.many){this.table.replaceChildren(act(`其他 ${mates.length} 個檔案也照樣擬合`,()=>{this.many=true;this.render()},'b-link b-blue'));return}
  const label=(typeof this.curve(now)==='string'?null:this.curve(now) as Curve)!,names=first.parameters.map(p=>p.name),rows=[now,...mates].map(q=>{if(q.id===now.id)return {q,fit:first,why:''};const c=this.curve(q);if(typeof c==='string')return {q,why:c};if(c.y!==label.y||c.x!==label.x)return {q,why:'欄位不同'};try{return {q,fit:this.solve(c).fit,why:''}}catch(e){return {q,why:plain(e,'算不出來')}}});
  const t=el('table','',el('thead','',el('tr','',el('th','','檔案'),...names.map(n=>el('th','',n)),el('th','','R²')))),b=el('tbody');t.append(b);
  for(const {q,fit,why} of rows){const tr=el('tr',q.id===now.id?'on':'',el('td','',act(shortName(q),()=>{this.chosen=q.id;this.render()})));if(fit)tr.append(...fit.parameters.map(p=>el('td','',show(p.value,5),el('small','',p.error===null?'':' ± '+show(p.error,2)))),el('td','',fit.converged&&!fit.degenerate?show(fit.r2??undefined,5):'未收斂'));else{const td=el('td','',why);td.colSpan=names.length+1;tr.append(td)}b.append(tr)}
  this.table.replaceChildren(el('div','b-fit-head',act('收起',()=>{this.many=false;this.render()}),act('輸出表格',()=>this.csv('擬合結果.csv',[['檔案',...names.flatMap(n=>[n,n+' 誤差']),'R²','點數'],...rows.map(({q,fit,why})=>fit?[shortName(q),...fit.parameters.flatMap(p=>[p.value,p.error??'']),fit.r2??'',fit.count]:[shortName(q),why])]),'b-link b-blue')),el('div','b-fit-scroll',t));
 }
 /** The fitted numbers become a file of the project, so the chart can be opened, edited and saved like any other. */
 private async add(s:Source,c:Curve,r:{fit:FitResult;used:Point[]}){
  const head=[c.x,c.y,'擬合','殘差'],text=[head.map(csvCell).join(),...[...r.used].sort((a,b)=>a.x-b.x).map(p=>[p.x,p.y,r.fit.at(p.x),p.y-r.fit.at(p.x)].join())].join('\n')+'\n';
  if(new Set(head).size!==4){this.host.report('欄名不能叫「擬合」或「殘差」');return}
  const id=await this.host.addFile(shortName(s)+' 擬合.csv',text),file=this.host.sources().find(q=>q.id===id);if(!file)return;
  const p=newPlot(this.host,'xy',shortName(s)+' 擬合');p.traces.push({...columnTrace(this.host,p,file,0,0,1,'數據'),display:r.used.length>10000?'line':'points',color:ORANGE});p.traces.push({...columnTrace(this.host,p,file,0,0,2,'擬合'),color:BLUE});p.settings??=benchPlotSettings();p.settings.axisTitles={...p.settings.axisTitles,left:c.y};
  if(this.host.dispatch({type:'add',plot:p},p.id))this.chart();
 }
}
