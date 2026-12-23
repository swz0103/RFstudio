import {sourceLabel,type Source} from '../../../packages/model/source';
import {benchPalette,benchPlotSettings,nextTraceColor} from '../../../packages/model/origin-style';
import {axisForNewTrace} from '../../../packages/model/rf-axis-policy';
import {hasGeneratedColumns} from '../../../packages/parsers/table';
import type {Plot} from '../../../packages/model/plot';
import {openContextMenu} from '../context-menu';
import {act,el,entry,glyph,iconAct,press} from './dom';
import type {BenchHost} from './host';
/** "0.1 – 20 GHz" in the unit that keeps the numbers short. */
export function frequencyRange(lo:number,hi:number):string{
 const [scale,unit]=hi>=1e9?[1e9,'GHz']:hi>=1e6?[1e6,'MHz']:hi>=1e3?[1e3,'kHz']:[1,'Hz'];
 const n=(v:number)=>String(Number((v/scale).toPrecision(4)));return `${n(lo)} – ${n(hi)} ${unit}`;
}
export function describe(host:BenchHost,s:Source):string{
 const d=host.parsed(s.id);if(!d)return '';
 if(d.net){const n=d.net.freqHz.length;return `${d.net.ports} 埠　${frequencyRange(d.net.freqHz.at(0)??0,d.net.freqHz.at(n-1)??0)}　${n} 點`}
 return `${d.table.columns.length} 欄　${d.table.rows.length} 列`;
}
export const shortName=(s:Source)=>sourceLabel(s).replace(/\.[a-z0-9]{1,5}$/i,'');
const inUse=(p:Plot|undefined,id:string,param:string)=>p?.traces.find(t=>t.sourceId===id&&t.param===param&&!t.derivation);

export function newPlot(host:BenchHost,kind:Plot['kind']='xy',title?:string):Plot{
 return {id:host.newId(),title:title??'圖表 '+(host.plots().length+1),kind,grid:'z',traces:[],markers:[],settings:benchPlotSettings()};
}
export type NewTrace=Plot['traces'][number];
export function networkTrace(host:BenchHost,p:Plot,s:Source,i:number,j:number):NewTrace{
 // A new curve follows the chart it joins, so S21 in phase next to S11 in phase needs no second step.
 const mode=p.kind==='xy'?(p.traces.find(t=>!t.mode.startsWith('table:')&&!/^(stability|gain)-/.test(t.mode))?.mode??'db'):'db';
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
 else for(let y=1;y<Math.min(4,d.table.columns.length);y++)p.traces.push(columnTrace(host,p,s,0,0,y,d.table.columns[y]));
 return p.traces.length>0&&host.dispatch({type:'add',plot:p},p.id);
}
export function fileMenu(host:BenchHost,s:Source,x:number,y:number,rename:()=>void){
 openContextMenu([{label:'畫成新圖表',run:()=>plotFile(host,s)},{label:'改名',run:rename},{label:'下載原始檔',run:()=>host.downloadSource(s.id)},'-',{label:'移除',run:()=>host.remove(s.id)}],x,y,'檔案');
}
/** File list used by the chart drawer and the data page. `below` fills the open row. */
export class FileList {
 readonly root=el('div','b-files');private open='';private query='';private editing='';
 constructor(private readonly host:BenchHost,private readonly pick:(id:string)=>void,private readonly below?:(s:Source)=>HTMLElement|null){}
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
   const row=act('',()=>{this.open=s.id;this.pick(s.id);this.render()},'b-file'+(on?' on':''));row.setAttribute('aria-pressed',String(on));row.title=sourceLabel(s);
   row.append(glyph('file'),el('span','b-file-name',shortName(s)),...(used?[el('span','b-file-used','已畫')]:[]),el('span','b-file-info',describe(host,s)));
   row.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();fileMenu(host,s,e.clientX,e.clientY,rename)};
   const more=iconAct('more','檔案動作：'+shortName(s),e=>{const r=(e.currentTarget as HTMLElement).getBoundingClientRect();fileMenu(host,s,r.left,r.bottom,rename)});
   list.append(el('div','b-file-line',row,more));
   const extra=on&&this.below?.(s);if(extra)list.append(extra);
  }
  const search=el('input','b-input b-find');search.type='search';search.placeholder='找檔案';search.setAttribute('aria-label','找檔案');search.value=this.query;
  search.oninput=()=>{this.query=search.value.toLowerCase();this.render();const next=this.root.querySelector<HTMLInputElement>('.b-find');next?.focus();next?.setSelectionRange(next.value.length,next.value.length)};
  const old=this.root.querySelector('.b-file-rows')?.scrollTop??0;
  this.root.replaceChildren(...(all.length>8?[search]:[]),list,act(all.length?'匯入更多檔案':'匯入量測檔',()=>press('file'),'b-link b-blue'));
  list.scrollTop=old;
 }
}
/** Click a cell to draw that S-parameter, click again to take it away. */
export function parameterGrid(host:BenchHost,s:Source,plot:()=>Plot|undefined):HTMLElement|null{
 const d=host.parsed(s.id);if(!d)return null;const box=el('div','b-params'),p=plot();
 const cell=(label:string,param:string,build:(p:Plot)=>NewTrace)=>{
  const now=inUse(p,s.id,param),b=act(label,()=>{const q=plot();
   if(!q){const n=newPlot(host,'xy',shortName(s));n.traces.push(build(n));host.dispatch({type:'add',plot:n},n.id);return}
   const drawn=inUse(q,s.id,param);
   host.dispatch(drawn?{type:'trace-remove',plotId:q.id,traceId:drawn.id}:{type:'trace-add',plotId:q.id,trace:build(q)});},'b-param');
  b.setAttribute('aria-pressed',String(!!now));if(now)b.style.setProperty('--c',now.color);return b;
 };
 if(d.net){box.style.setProperty('--n',String(Math.min(d.net.ports,4)));for(let i=0;i<d.net.ports;i++)for(let j=0;j<d.net.ports;j++)box.append(cell(`S${i+1}${d.net.ports>9?',':''}${j+1}`,`${i},${j}`,q=>networkTrace(host,q,s,i,j)))}
 else{box.classList.add('wide');d.table.columns.forEach((c,y)=>{if(y)box.append(cell(c,String(y),q=>columnTrace(host,q,s,0,0,y,c)))})}
 return box;
}
export const guessedColumns=(columns:readonly string[])=>hasGeneratedColumns([...columns]);
export {benchPalette};
