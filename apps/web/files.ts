import {sourceLabel,type Source} from '../../packages/model/source';
import {benchPalette,benchPlotSettings,nextTraceColor} from '../../packages/model/origin-style';
import {axisForNewTrace,axisForUnit} from '../../packages/model/rf-axis-policy';
import {hasGeneratedColumns} from '../../packages/parsers/table';
import type {Plot} from '../../packages/model/plot';
import {madeFrom} from '../../packages/model/recipe';
import {tableChoice} from '../../packages/app/resolve-plot';
import {unitOf} from '../../packages/app/curve-tool';
import {columnTitle,listed,listedAll} from '../../packages/model/dataset';
import {stageSourceReplacement} from '../../packages/app/replace-source';
import {openContextMenu} from './menu';
import {act,el,entry,glyph,iconAct,press,refill} from './dom';
import type {BenchHost} from './host';
import {applyRanges,type Ranges} from './cal/figure-range';
import {icon} from './frame/icons';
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
 return {id:host.newId(),title:title??'曲線圖 '+(host.plots().length+1),kind,grid:'z',traces:[],markers:[],settings:benchPlotSettings()};
}
export type NewTrace=Plot['traces'][number];
export function networkTrace(host:BenchHost,p:Plot,s:Source,i:number,j:number):NewTrace{
 // A new curve follows the chart it joins, so S21 in phase next to S11 in phase needs no second step.
 const like=p.kind==='xy'?(p.traces.find(t=>!t.mode.startsWith('table:')&&!/^(stability|gain)-/.test(t.mode))?.mode??'db'):'db',mode=like==='vswr'&&i!==j?'db':like;
 const axis=axisForNewTrace(p.traces,mode),many=host.sources().length>1;
 return {id:host.newId(),sourceId:s.id,param:`${i},${j}`,mode,projectionVersion:2,...(axis==='right'?{axis}:{}),name:`S${i+1}${j+1}`+(many?' '+shortName(s):''),color:nextTraceColor(p)};
}
/** The unit written with a column, in its name or on the line for it. */
const columnUnit=(host:BenchHost,id:string,sheet:number,y:number)=>{const d=host.parsed(id),t=d?.sheets?.[sheet]??d?.table;return t?unitOf(columnTitle(t,y)):''};
export function columnTrace(host:BenchHost,p:Plot,s:Source,sheet:number,x:number,y:number,name:string):NewTrace{
 const own=p.traces.filter(t=>!t.hidden),units=own.map(t=>[t.axis??'left',t.derivation||!t.mode.startsWith('table:')?'':columnUnit(host,t.sourceId,tableChoice(t.mode).sheet,Number(t.param))] as const);
 return {id:host.newId(),sourceId:s.id,param:String(y),mode:`table:${sheet}:${x}`,...(p.kind==='xy'&&axisForUnit(units,columnUnit(host,s.id,sheet,y))==='right'?{axis:'right' as const}:{}),name,color:nextTraceColor(p)};
}
/** First view of a file: transmission and reflection for a two-port, reflection for a one-port. */
export function plotFile(host:BenchHost,s:Source,/** Ranges it was looked at with. */ranges:Ranges={}):boolean{
 const d=host.parsed(s.id);if(!d)return false;const p=newPlot(host,'xy',shortName(s));
 if(d.net)for(const [i,j] of d.net.ports>1?[[1,0],[0,0]]:[[0,0]])p.traces.push(networkTrace(host,p,s,i,j));
 else{const [x,...ys]=listed(d.table);for(const y of ys.slice(0,3))p.traces.push(columnTrace(host,p,s,0,x,y,d.table.columns[y]))}
 p.settings=applyRanges(p.settings!,ranges);return p.traces.length>0&&host.dispatch({type:'add',plot:p},p.id);
}
/** Several measurements in one chart: a colour for each file, transmission solid and reflection dashed. Many files show the
 * transmission only, or the chart could not be read. */
export function plotTogether(host:BenchHost,files:readonly Source[]):boolean{
 const list=files.filter(s=>host.parsed(s.id)?.net).slice(0,TOGETHER);if(list.length<2)return !!files[0]&&plotFile(host,files[0]);
 const p=newPlot(host,'xy',list.length+' 個檔案'),through=list.filter(s=>host.parsed(s.id)!.net!.ports>1),both=list.length<5&&through.length>0;
 for(const [k,s] of list.entries()){const color=benchPalette[k%benchPalette.length],two=through.includes(s);if(two)p.traces.push({...networkTrace(host,p,s,1,0),color,...(k<benchPalette.length?{}:{dash:'6 4'})});if(both||!two)p.traces.push({...networkTrace(host,p,s,0,0),color,...(two?{dash:'6 4'}:{})})}
 return host.dispatch({type:'add',plot:p},p.id);
}
const TOGETHER=12;const DASHES=['','6 4','2 3','8 3 2 3'];
/** One more parameter of a file. Where each file has a colour of its own and the dashes tell the parameters apart, it stays that way. */
function parameterTrace(host:BenchHost,p:Plot,s:Source,i:number,j:number,/** Several files are being drawn alike. */alike=false):NewTrace{
 const t=networkTrace(host,p,s,i,j),own=p.traces.filter(o=>!o.derivation),mine=own.filter(o=>o.sourceId===s.id);if(!alike&&!own.some((a,k)=>own.some((b,m)=>m>k&&a.sourceId===b.sourceId&&a.color===b.color)))return t;
 const like=own.find(o=>o.param===t.param),used=new Set(own.map(o=>o.dash??'')),dash=like?like.dash??'':own.length?DASHES.find(d=>!used.has(d))??'':'',{dash:_,...rest}=t;return {...rest,...(mine[0]?{color:mine[0].color}:{}),...(dash?{dash}:{})};
}
/** What a file adds to a chart: the parameters or columns that are drawn there already, or else its first view. */
export function joining(host:BenchHost,p:Plot,s:Source):NewTrace[]{
 const d=host.parsed(s.id);if(!d)return [];const q=structuredClone(p),out:NewTrace[]=[],put=(t:NewTrace)=>{if(!q.traces.some(o=>!o.derivation&&o.sourceId===s.id&&o.param===t.param&&o.mode===t.mode)){q.traces.push(t);out.push(t)}},own=p.traces.filter(t=>!t.derivation);
 if(d.net){const n=d.net.ports,seen=[...new Set(own.filter(t=>!t.mode.startsWith('table:')).map(t=>t.param))].filter(k=>k.split(',').every(v=>Number(v)<n)),usual=p.kind!=='xy'||n<2?['0,0']:['1,0','0,0'];
  for(const k of seen.length?seen:usual){const [i,j]=k.split(',').map(Number);put(parameterTrace(host,q,s,i,j))}return out}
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
 return [{label:'曲線圖改用別的檔案',run:()=>openContextMenu(fits.slice(0,20).map(({q,staged})=>({label:shortName(q),run:()=>{if(host.dispatch({type:'replace',plots:staged.plots}))host.report(`${staged.plotCount} 張圖改用「${shortName(q)}」`)}})),x,y,'改用哪個檔案')}];
}
/** Several files in one chart, whatever they hold. */
function drawAll(host:BenchHost,list:readonly Source[]){
 if(list.every(s=>host.parsed(s.id)?.net)){plotTogether(host,list);return}
 const p=newPlot(host,'xy',list.length+' 個檔案');for(const s of list)p.traces.push(...joining(host,p,s));if(p.traces.length)host.dispatch({type:'add',plot:p},p.id);
}
export function fileMenu(host:BenchHost,s:Source,x:number,y:number,rename:()=>void,/** All that are chosen, when this is one of them. */all:readonly Source[]=[s]){
 if(all.length>1){openContextMenu([{label:'畫在同一張圖',run:()=>drawAll(host,all)},{label:'各畫一張圖',run:()=>{for(const q of all)plotFile(host,q)}},'-',{label:`移除 ${all.length} 個檔案`,shortcut:'Del',run:()=>host.remove(...all.map(q=>q.id))}],x,y,'檔案');return}
 openContextMenu([{label:'畫成新曲線圖',run:()=>plotFile(host,s)},...likeThis(host,s),...swap(host,s,x,y),{label:'改名',run:rename},{label:s.made?'下載數據':'下載原始檔',run:()=>host.downloadSource(s.id)},...(s.made?[{label:s.made.held?'跟著原始數據更新':'不再跟著原始數據更新',run:()=>host.follow(s.id,!!s.made?.held)}]:[]),'-',{label:'移除',shortcut:'Del',run:()=>host.remove(s.id)}],x,y,'檔案');
}
/** File list used by the chart drawer and the data page. `below` fills the open row. */
export class FileList {
 readonly root=el('div','b-files');private open='';private query='';private editing='';/** Chosen besides the open one, with Ctrl or Shift. */private more=new Set<string>();
 constructor(private readonly host:BenchHost,private readonly pick:(id:string)=>void,private readonly below?:(list:readonly Source[])=>HTMLElement|null,/** Two presses. */private readonly enter?:(id:string)=>void,/** A press on a name that may become a pull. */private readonly lift?:(e:PointerEvent,list:readonly Source[])=>void){
  // The first press may move the rows, so the second one counts for the file pressed first, wherever that stands by now.
  // Anything else pressed in between makes them two single presses.
  this.root.addEventListener('click',e=>{const p=this.pressed;this.pressed=undefined;if(!this.enter||!p||e.timeStamp-p.t>450||Math.hypot(e.clientX-p.x,e.clientY-p.y)>6)return;e.preventDefault();e.stopPropagation();this.enter(p.id)},true);
 }
 private pressed:{id:string;t:number;x:number;y:number}|undefined;
 get selected(){return this.open}
 select(id:string){if(id!==this.open)this.more.clear();this.open=id;this.render()}
 /** All that are chosen, as they stand in the list. */
 private get chosen():Source[]{return this.host.sources().filter(s=>s.id===this.open||this.more.has(s.id))}
 private press(e:MouseEvent,s:Source){
  const all=this.host.sources().map(q=>q.id),many=e.ctrlKey||e.metaKey;
  if(e.shiftKey&&this.open){const [a,b]=[all.indexOf(this.open),all.indexOf(s.id)].sort((x,y)=>x-y);this.more=new Set(all.slice(a,b+1));this.render(true);return}
  if(many){if(s.id===this.open){const next=this.chosen.find(q=>q.id!==s.id);if(next){this.open=next.id;this.more.delete(next.id)}}else if(this.more.has(s.id))this.more.delete(s.id);else{this.more.add(this.open);this.open=s.id}this.render(true);return}
  this.pressed={id:s.id,t:e.timeStamp,x:e.clientX,y:e.clientY};this.more.clear();this.open=s.id;this.pick(s.id);this.render(true);
 }
 private key(e:KeyboardEvent,s:Source){
  const rows=Array.from(this.root.querySelectorAll<HTMLElement>('button.b-file')),at=rows.indexOf(e.currentTarget as HTMLElement),step={ArrowUp:-1,ArrowDown:1}[e.key];
  if(e.key==='Delete'){e.preventDefault();e.stopPropagation();const all=this.chosen;this.host.remove(...(all.includes(s)||all.some(q=>q.id===s.id)?all.map(q=>q.id):[s.id]))}
  else if(e.key==='F2'){e.preventDefault();e.stopPropagation();this.editing=s.id;this.render()}
  else if(step&&rows[at+step]){e.preventDefault();e.stopPropagation();rows[at+step].click()}
 }
 render(/** A row was pressed; the keys go to the list from now on. */focus=false){
  const host=this.host,all=host.sources();if(!all.some(s=>s.id===this.open))this.open=all.at(-1)?.id??'';
  for(const id of this.more)if(!all.some(s=>s.id===id))this.more.delete(id);this.more.delete(this.open);
  const list=el('div','b-file-rows'),chosen=this.chosen,held=focus||this.root.contains(document.activeElement)&&document.activeElement!.matches('button.b-file');let now:HTMLElement|undefined;
  for(const s of all){
   if(this.query&&!sourceLabel(s).toLowerCase().includes(this.query))continue;
   const on=s.id===this.open||this.more.has(s.id),used=host.plots().some(p=>p.traces.some(t=>t.sourceId===s.id));
   const rename=()=>{this.editing=s.id;this.render()};
   if(this.editing===s.id){
    const input=entry('檔案名稱',sourceLabel(s),v=>{this.editing='';host.rename(s.id,v)});input.addEventListener('blur',()=>{if(this.editing){this.editing='';this.render()}});
    list.append(el('div','b-file on',input));queueMicrotask(()=>{input.focus();input.select()});continue;
   }
   const row=act('',e=>this.press(e,s),'b-file'+(on?' on':''));row.setAttribute('aria-pressed',String(on));row.title=sourceLabel(s)+'\n'+describe(host,s);
   row.append(glyph('file'),el('span','b-file-name',shortName(s)),...(used?[drawn()]:[]),el('span','b-file-info',describe(host,s,false)));
   if(s.id===this.open)now=row;const them=()=>on?this.chosen:[s];row.onkeydown=e=>this.key(e,s);if(this.lift)row.onpointerdown=e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey)this.lift!(e,them())};
   row.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();fileMenu(host,s,e.clientX,e.clientY,rename,them())};
   const more=iconAct('more','檔案動作：'+shortName(s),e=>{const r=(e.currentTarget as HTMLElement).getBoundingClientRect();fileMenu(host,s,r.left,r.bottom,rename,them())});
   list.append(el('div','b-file-line',row,more));
   const extra=s.id===this.open&&this.below?.(chosen);if(extra)list.append(extra);
  }
  const search=el('input','b-input b-find');search.type='search';search.placeholder='找檔案';search.setAttribute('aria-label','找檔案');search.value=this.query;
  search.oninput=()=>{this.query=search.value.toLowerCase();this.render();const next=this.root.querySelector<HTMLInputElement>('.b-find');next?.focus();next?.setSelectionRange(next.value.length,next.value.length)};
  const old=this.root.querySelector('.b-file-rows')?.scrollTop??0;
  refill(this.root,el('div','b-files-head',el('h2','','檔案'),el('span','',all.length?String(all.length):'')),...(all.length>8?[search]:[]),list,act(all.length?'匯入更多檔案':'匯入量測檔',()=>press('file'),'b-link b-accent'));
  list.scrollTop=old;if(held)now?.focus({preventScroll:true});
 }
}
/** The sign of a file that is on a chart. */
const drawn=()=>{const n=el('span','b-file-used',icon('chart'));n.title='已經畫在圖上';n.setAttribute('role','img');n.setAttribute('aria-label','已畫');return n};
/** Click a cell to draw that S-parameter or column, click again to take it away. With several files it is done for all of them. */
export function parameterGrid(host:BenchHost,files:readonly Source[],plot:()=>Plot|undefined,lift?:(e:PointerEvent,label:string,build:(p:Plot)=>NewTrace[])=>void):HTMLElement|null{
 type Build=(p:Plot)=>NewTrace;const s=files[0],d=s&&host.parsed(s.id),many=files.length>1;if(!d)return null;const box=el('div','b-params'),p=plot();
 const cell=(label:string,each:readonly {readonly s:Source;readonly param:string;readonly build:Build}[])=>{
  const seen=(q:Plot|undefined)=>each.map(o=>inUse(q,o.s.id,o.param)),now=seen(p),all=now.every(Boolean),add=(n:Plot)=>{const q=structuredClone(n),have=seen(q);return each.flatMap((o,i)=>{if(have[i])return [];const t=o.build(q);q.traces.push(t);return [t]})};
  const b=act(label,()=>{const q=plot();
   if(!q){const n=newPlot(host,'xy',many?files.length+' 個檔案':shortName(s));n.traces.push(...add(n));host.dispatch({type:'add',plot:n},n.id);return}
   const on=seen(q);if(on.every(Boolean)){host.dispatch({type:'trace-remove',plotId:q.id,traceId:on[0]!.id,also:on.slice(1).map(t=>t!.id)});return}
   const fresh=add(q);if(fresh.length===1){host.dispatch({type:'trace-add',plotId:q.id,trace:fresh[0]});return}
   const n=structuredClone(q);n.traces.push(...fresh);delete n.xLink;host.dispatch({type:'replace',plots:host.plots().map(o=>o.id===q.id?n:o)})},'b-param');
  if(lift)b.onpointerdown=e=>lift(e,label,add);b.title=label;b.setAttribute('aria-pressed',String(all));if(all)b.style.setProperty('--c',many?'var(--b-accent)':now[0]!.color);return b;
 };
 if(d.net){const n=Math.min(...files.map(q=>host.parsed(q.id)?.net?.ports??0));if(!n)return many?el('p','b-note b-many','選了不同種類的檔案；按右鍵可以畫在同一張圖'):null;
  box.style.setProperty('--n',String(Math.min(n,4)));for(let i=0;i<n;i++)for(let j=0;j<n;j++)box.append(cell(`S${i+1}${n>9?',':''}${j+1}`,files.map(q=>({s:q,param:`${i},${j}`,build:t=>parameterTrace(host,t,q,i,j,many)}))))}
 else{
  box.classList.add('wide');const tables=files.map(q=>({q,t:host.parsed(q.id)?.net?undefined:host.parsed(q.id)?.table})),[,...ys]=listed(d.table);
  for(const y of ys){const c=d.table.columns[y],each=tables.flatMap(({q,t})=>{if(!t)return [];const [x,...rest]=listed(t),at=rest.find(k=>q===s?k===y:t.columns[k]===c);return at===undefined?[]:[{s:q,param:String(at),build:(p:Plot)=>columnTrace(host,p,q,0,x,at,c+(many?' '+shortName(q):''))}]});if(each.length===files.length)box.append(cell(c,each))}
  if(!box.childElementCount)return many?el('p','b-note b-many','這些檔案沒有同名的欄；按右鍵可以畫在同一張圖'):null;
 }
 return many?el('div','b-many',el('p','b-note',`選了 ${files.length} 個檔案，一起加或拿掉`),box):box;
}
export const guessedColumns=(columns:readonly string[])=>hasGeneratedColumns([...columns]);
export {benchPalette};
