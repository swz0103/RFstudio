import {sourceLabel,type Source} from '../../packages/model/source';
import {benchPalette,benchPlotSettings,nextTraceColor} from '../../packages/model/origin-style';
import {axisForNewTrace} from '../../packages/model/rf-axis-policy';
import {hasGeneratedColumns} from '../../packages/parsers/table';
import type {Plot} from '../../packages/model/plot';
import {madeFrom} from '../../packages/model/recipe';
import {listed,listedAll} from '../../packages/model/dataset';
import {stageSourceReplacement} from '../../packages/app/replace-source';
import {openContextMenu} from './menu';
import {act,el,entry,glyph,iconAct,press,refill} from './dom';
import type {BenchHost} from './host';
/** "0.1 – 20 GHz" in the unit that keeps the numbers short. */
export function frequencyRange(lo:number,hi:number):string{
 const [scale,unit]=hi>=1e9?[1e9,'GHz']:hi>=1e6?[1e6,'MHz']:hi>=1e3?[1e3,'kHz']:[1,'Hz'];
 const n=(v:number)=>String(Number((v/scale).toPrecision(4)));return `${n(lo)} – ${n(hi)} ${unit}`;
}
export function describe(host:BenchHost,s:Source,points=true):string{
 const d=host.parsed(s.id);if(!d)return '';
 if(d.net){const n=d.net.freqHz.length;return `${d.net.ports} 埠　${frequencyRange(d.net.freqHz.at(0)??0,d.net.freqHz.at(n-1)??0)}${points?`　${n} 點`:''}`}
 return `${listedAll(d.table).length} 欄　${d.table.rows.length} 列`;
}
/** Which data a result follows. */
export const followed=(host:BenchHost,s:Source):string=>{if(!s.made)return '';if(s.made.held)return '　不跟著更新';const names=madeFrom(s.made).flatMap(id=>{const q=host.sources().find(v=>v.id===id);return q?[shortName(q)]:[]});return names.length?`　跟著「${names[0]}」${names.length>1?`等 ${names.length} 個檔案`:''}更新`:''};
export const shortName=(s:Source)=>sourceLabel(s).replace(/\.[a-z0-9]{1,5}$/i,'');
const inUse=(p:Plot|undefined,id:string,param:string)=>p?.traces.find(t=>t.sourceId===id&&t.param===param&&!t.derivation);

export function newPlot(host:BenchHost,kind:Plot['kind']='xy',title?:string):Plot{
 return {id:host.newId(),title:title??'圖表 '+(host.plots().length+1),kind,grid:'z',traces:[],markers:[],settings:benchPlotSettings()};
}
export type NewTrace=Plot['traces'][number];
export function networkTrace(host:BenchHost,p:Plot,s:Source,i:number,j:number):NewTrace{
 // A new curve follows the chart it joins, so S21 in phase next to S11 in phase needs no second step.
 const like=p.kind==='xy'?(p.traces.find(t=>!t.mode.startsWith('table:')&&!/^(stability|gain)-/.test(t.mode))?.mode??'db'):'db',mode=like==='vswr'&&i!==j?'db':like;
 const axis=axisForNewTrace(p.traces,mode),many=host.sources().length>1;
 return {id:host.newId(),sourceId:s.id,param:`${i},${j}`,mode,projectionVersion:2,...(axis==='right'?{axis}:{}),name:`S${i+1}${j+1}`+(many?' '+shortName(s):''),color:nextTraceColor(p)};
}
export function columnTrace(host:BenchHost,p:Plot,s:Source,sheet:number,x:number,y:number,name:string):NewTrace{
 return {id:host.newId(),sourceId:s.id,param:String(y),mode:`table:${sheet}:${x}`,name,color:nextTraceColor(p)};
}
/** First view of a file: transmission and reflection for a two-port, reflection for a one-port. */
export function plotFile(host:BenchHost,s:Source):boolean{
 const d=host.parsed(s.id);if(!d)return false;const p=newPlot(host,'xy',shortName(s));
 if(d.net)for(const [i,j] of d.net.ports>1?[[1,0],[0,0]]:[[0,0]])p.traces.push(networkTrace(host,p,s,i,j));
 else{const [x,...ys]=listed(d.table);for(const y of ys.slice(0,3))p.traces.push(columnTrace(host,p,s,0,x,y,d.table.columns[y]))}
 return p.traces.length>0&&host.dispatch({type:'add',plot:p},p.id);
}
/** Several measurements in one chart: a colour for each file, transmission solid and reflection dashed. Many files show the
 * transmission only, or the chart could not be read. */
export function plotTogether(host:BenchHost,files:readonly Source[]):boolean{
 const list=files.filter(s=>host.parsed(s.id)?.net).slice(0,TOGETHER);if(list.length<2)return !!files[0]&&plotFile(host,files[0]);
 const p=newPlot(host,'xy',list.length+' 個檔案'),through=list.filter(s=>host.parsed(s.id)!.net!.ports>1),both=list.length<5&&through.length>0;
 for(const [k,s] of list.entries()){const color=benchPalette[k%benchPalette.length],two=through.includes(s);if(two)p.traces.push({...networkTrace(host,p,s,1,0),color,...(k<benchPalette.length?{}:{dash:'6 4'})});if(both||!two)p.traces.push({...networkTrace(host,p,s,0,0),color,...(two?{dash:'6 4'}:{})})}
 return host.dispatch({type:'add',plot:p},p.id);
}
const TOGETHER=12;
/** What a file adds to a chart: the parameters or columns that are drawn there already, or else its first view. */
export function joining(host:BenchHost,p:Plot,s:Source):NewTrace[]{
 const d=host.parsed(s.id);if(!d)return [];const q=structuredClone(p),out:NewTrace[]=[],put=(t:NewTrace)=>{if(!q.traces.some(o=>!o.derivation&&o.sourceId===s.id&&o.param===t.param&&o.mode===t.mode)){q.traces.push(t);out.push(t)}},own=p.traces.filter(t=>!t.derivation);
 if(d.net){const n=d.net.ports,seen=[...new Set(own.filter(t=>!t.mode.startsWith('table:')).map(t=>t.param))].filter(k=>k.split(',').every(v=>Number(v)<n)),usual=p.kind!=='xy'||n<2?['0,0']:['1,0','0,0'];
  // Files that have a colour each, with the dashes telling the parameters apart, stay readable that way.
  const grouped=own.some((t,i)=>own.some((o,j)=>j>i&&o.sourceId===t.sourceId&&o.color===t.color)),first=nextTraceColor(q);
  for(const k of seen.length?seen:usual){const [i,j]=k.split(',').map(Number),dash=grouped?own.find(t=>t.param===k)?.dash:undefined;put({...networkTrace(host,q,s,i,j),...(grouped?{color:first}:{}),...(dash?{dash}:{})})}return out}
 if(p.kind!=='xy')throw Error('這種圖只能畫 S 參數檔');
 const [x,...ys]=listed(d.table),names=new Set(own.flatMap(t=>{const c=t.mode.startsWith('table:')?host.parsed(t.sourceId)?.table?.columns[Number(t.param)]:undefined;return c?[c]:[]})),like=ys.filter(y=>names.has(d.table.columns[y]));
 for(const y of like.length?like:ys.slice(0,1))put(columnTrace(host,q,s,0,x,y,d.table.columns[y]+(like.length?' '+shortName(s):'')));return out;
}
/** Carry work done on one file over to others of the same kind: its chart, and the changes to its table. */
function likeThis(host:BenchHost,s:Source):{label:string;run:()=>void}[]{
 const out:{label:string;run:()=>void}[]=[],d=host.parsed(s.id),view=host.plotView()??(host.plots().length===1?host.plots()[0].id:undefined),plot=host.plots().find(p=>p.id===view&&p.traces.some(t=>t.sourceId===s.id)&&p.traces.every(t=>t.sourceId===s.id&&!t.derivation));if(!d)return out;
 const fits=(q:Source)=>{const o=host.parsed(q.id);return q.id!==s.id&&!!o&&(d.net?o.net?.ports===d.net.ports:!!o.table&&o.table.columns.join('\n')===d.table.columns.join('\n'))},mates=host.sources().filter(fits);
 if(plot&&mates.length)out.push({label:`其他 ${mates.length} 個檔案也畫成這樣`,run:()=>{let n=0;for(const q of mates){const p=structuredClone(plot);p.id=host.newId();p.title=shortName(q);p.markers=[];delete p.xLink;delete p.figure;const ids=new Map(p.traces.map(t=>[t.id,host.newId()]));for(const t of p.traces){t.id=ids.get(t.id)!;t.sourceId=q.id;t.name=t.name.replace(shortName(s),shortName(q));if(t.fill&&ids.has(t.fill.to))t.fill={to:ids.get(t.fill.to)!}}for(const i of [...(p.insets??[]),...(p.inset?[p.inset]:[])])if(i.traceIds)i.traceIds=i.traceIds.map(k=>ids.get(k)??k);if(host.dispatch({type:'add',plot:p}))n++}host.report(`多畫了 ${n} 張圖`)}});
 const base=host.original(s.id),columns=s.edits?.filter(e=>e.columns.some(c=>c.formula)&&e.columns.every(c=>c.formula));
 if(base?.table&&columns?.length){const same=host.sources().filter(q=>q.id!==s.id&&!q.edits?.length&&host.original(q.id)?.table?.columns.join('\n')===base.table.columns.join('\n'));
  if(same.length)out.push({label:`公式欄加到其他 ${same.length} 個檔案`,run:()=>{const why=host.editTables(new Map(same.map(q=>[q.id,columns.map(e=>({sheet:e.sheet,cells:[],masked:[],rows:0,columns:e.columns,names:e.names}))])),'套用公式欄');host.report(why??`公式欄已加到 ${same.length} 個檔案`)}})}
 return out;
}
/** Point every chart of one file at another file with the same X, for a second measurement of the same part. */
function swap(host:BenchHost,s:Source,x:number,y:number):{label:string;run:()=>void}[]{
 if(!host.plots().some(p=>p.traces.some(t=>t.sourceId===s.id)))return [];
 const fits=host.sources().flatMap(q=>{if(q.id===s.id)return [];try{return [{q,staged:stageSourceReplacement(host.plots(),s.id,q.id,id=>host.parsed(id))}]}catch{return []}});if(!fits.length)return [];
 return [{label:'圖表改用別的檔案',run:()=>openContextMenu(fits.slice(0,20).map(({q,staged})=>({label:shortName(q),run:()=>{if(host.dispatch({type:'replace',plots:staged.plots}))host.report(`${staged.plotCount} 張圖改用「${shortName(q)}」`)}})),x,y,'改用哪個檔案')}];
}
export function fileMenu(host:BenchHost,s:Source,x:number,y:number,rename:()=>void){
 openContextMenu([{label:'畫成新圖表',run:()=>plotFile(host,s)},...likeThis(host,s),...swap(host,s,x,y),{label:'改名',run:rename},{label:s.made?'下載數據':'下載原始檔',run:()=>host.downloadSource(s.id)},...(s.made?[{label:s.made.held?'跟著原始數據更新':'不再跟著原始數據更新',run:()=>host.follow(s.id,!!s.made?.held)}]:[]),'-',{label:'移除',run:()=>host.remove(s.id)}],x,y,'檔案');
}
/** File list used by the chart drawer and the data page. `below` fills the open row. */
export class FileList {
 readonly root=el('div','b-files');private open='';private query='';private editing='';
 constructor(private readonly host:BenchHost,private readonly pick:(id:string)=>void,private readonly below?:(s:Source)=>HTMLElement|null,/** Two presses. */private readonly enter?:(id:string)=>void,/** A press on a name that may become a pull. */private readonly lift?:(e:PointerEvent,s:Source)=>void){
  // The first press may move the rows, so the second one counts for the file pressed first, wherever that stands by now.
  this.root.addEventListener('click',e=>{const p=this.pressed;if(!this.enter||!p||e.timeStamp-p.t>450||Math.hypot(e.clientX-p.x,e.clientY-p.y)>6)return;this.pressed=undefined;e.preventDefault();e.stopPropagation();this.enter(p.id)},true);
 }
 private pressed:{id:string;t:number;x:number;y:number}|undefined;
 get selected(){return this.open}
 select(id:string){this.open=id;this.render()}
 render(){
  const host=this.host,all=host.sources();if(!all.some(s=>s.id===this.open))this.open=all.at(-1)?.id??'';
  const list=el('div','b-file-rows');
  for(const s of all){
   if(this.query&&!sourceLabel(s).toLowerCase().includes(this.query))continue;
   const on=s.id===this.open,used=host.plots().some(p=>p.traces.some(t=>t.sourceId===s.id));
   const rename=()=>{this.editing=s.id;this.render()};
   if(this.editing===s.id){
    const input=entry('檔案名稱',sourceLabel(s),v=>{this.editing='';host.rename(s.id,v)});input.addEventListener('blur',()=>{if(this.editing){this.editing='';this.render()}});
    list.append(el('div','b-file on',input));queueMicrotask(()=>{input.focus();input.select()});continue;
   }
   const row=act('',e=>{this.pressed={id:s.id,t:e.timeStamp,x:e.clientX,y:e.clientY};this.open=s.id;this.pick(s.id);this.render()},'b-file'+(on?' on':''));row.setAttribute('aria-pressed',String(on));row.title=sourceLabel(s)+'\n'+describe(host,s);
   row.append(glyph('file'),el('span','b-file-name',shortName(s)),...(used?[el('span','b-file-used','已畫')]:[]),el('span','b-file-info',describe(host,s,false)));
   if(this.lift)row.onpointerdown=e=>this.lift!(e,s);
   row.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();fileMenu(host,s,e.clientX,e.clientY,rename)};
   const more=iconAct('more','檔案動作：'+shortName(s),e=>{const r=(e.currentTarget as HTMLElement).getBoundingClientRect();fileMenu(host,s,r.left,r.bottom,rename)});
   list.append(el('div','b-file-line',row,more));
   const extra=on&&this.below?.(s);if(extra)list.append(extra);
  }
  const search=el('input','b-input b-find');search.type='search';search.placeholder='找檔案';search.setAttribute('aria-label','找檔案');search.value=this.query;
  search.oninput=()=>{this.query=search.value.toLowerCase();this.render();const next=this.root.querySelector<HTMLInputElement>('.b-find');next?.focus();next?.setSelectionRange(next.value.length,next.value.length)};
  const old=this.root.querySelector('.b-file-rows')?.scrollTop??0;
  refill(this.root,...(all.length>8?[search]:[]),list,act(all.length?'匯入更多檔案':'匯入量測檔',()=>press('file'),'b-link b-blue'));
  list.scrollTop=old;
 }
}
/** Click a cell to draw that S-parameter, click again to take it away. */
export function parameterGrid(host:BenchHost,s:Source,plot:()=>Plot|undefined,lift?:(e:PointerEvent,label:string,build:(p:Plot)=>NewTrace)=>void):HTMLElement|null{
 const d=host.parsed(s.id);if(!d)return null;const box=el('div','b-params'),p=plot();
 const cell=(label:string,param:string,build:(p:Plot)=>NewTrace)=>{
  const now=inUse(p,s.id,param),b=act(label,()=>{const q=plot();
   if(!q){const n=newPlot(host,'xy',shortName(s));n.traces.push(build(n));host.dispatch({type:'add',plot:n},n.id);return}
   const drawn=inUse(q,s.id,param);
   host.dispatch(drawn?{type:'trace-remove',plotId:q.id,traceId:drawn.id}:{type:'trace-add',plotId:q.id,trace:build(q)});},'b-param');
  if(lift)b.onpointerdown=e=>lift(e,label,build);b.title=label;b.setAttribute('aria-pressed',String(!!now));if(now)b.style.setProperty('--c',now.color);return b;
 };
 if(d.net){box.style.setProperty('--n',String(Math.min(d.net.ports,4)));for(let i=0;i<d.net.ports;i++)for(let j=0;j<d.net.ports;j++)box.append(cell(`S${i+1}${d.net.ports>9?',':''}${j+1}`,`${i},${j}`,q=>networkTrace(host,q,s,i,j)))}
 else{box.classList.add('wide');const [x,...ys]=listed(d.table);for(const y of ys){const c=d.table.columns[y];box.append(cell(c,String(y),q=>columnTrace(host,q,s,0,x,y,c)))}}
 return box;
}
export const guessedColumns=(columns:readonly string[])=>hasGeneratedColumns([...columns]);
export {benchPalette};
