import type {ParsedView} from '../../../packages/model/dataset';
import {act,byId,choice,el,iconAct,press} from './dom';
import {FileList,columnTrace,describe,guessedColumns,networkTrace,newPlot,plotFile,shortName} from './files';
import type {BenchHost} from './host';

type Format='db'|'angle'|'complex';
interface Column {name:string;value:(row:number)=>number|null|undefined;plot?:string}
const ROW=30;
const show=(v:number|null|undefined)=>v===null||v===undefined||Number.isNaN(v)?'':Number.isFinite(v)?String(Number(v.toPrecision(7))).replace('-','−'):v>0?'∞':'−∞';
function columns(d:ParsedView,format:Format,sheet:number):{list:Column[];rows:number}{
 if(!d.net){const t=d.sheets?.[sheet]??d.table;return {rows:t.rows.length,list:t.columns.map((name,i)=>({name,value:r=>t.rows[r][i],plot:i?String(i):undefined}))}}
 const n=d.net,list:Column[]=[{name:'頻率 (GHz)',value:r=>n.freqHz.at(r)!/1e9}];
 for(let i=0;i<n.ports;i++)for(let j=0;j<n.ports;j++){
  const at=(r:number)=>r*n.ports*n.ports+i*n.ports+j,ok=(r:number)=>!!n.mask.at(at(r)),re=(r:number)=>ok(r)?n.data.at(2*at(r))!:null,im=(r:number)=>ok(r)?n.data.at(2*at(r)+1)!:null,name=`S${i+1}${n.ports>9?',':''}${j+1}`,plot=`${i},${j}`;
  const db=(r:number)=>ok(r)?20*Math.log10(Math.hypot(re(r)!,im(r)!)):null,deg=(r:number)=>ok(r)?Math.atan2(im(r)!,re(r)!)*180/Math.PI:null;
  if(format==='complex')list.push({name:name+' 實部',value:re,plot},{name:name+' 虛部',value:im,plot});
  else{list.push({name:name+' (dB)',value:db,plot});if(format==='angle')list.push({name:name+' (°)',value:deg,plot})}
 }
 return {list,rows:n.freqHz.length};
}
/** Data page: the numbers of one file. Only the visible rows exist in the page, so long sweeps stay quick. */
export class DataPage {
 readonly root=el('section','b-page b-data');private readonly files:FileList;private readonly body=el('div','b-table-area');private readonly tools=el('aside','b-worksheet');
 private format:Format='db';private sheet=0;private chosen=new Set<string>();private shown='';
 constructor(private readonly host:BenchHost,private readonly chart:()=>void){
  this.files=new FileList(host,()=>{this.sheet=0;this.chosen.clear();this.table()});
  this.tools.hidden=true;this.tools.append(el('div','b-panel-head',el('h2','','資料運算'),iconAct('close','收合資料運算',()=>{this.tools.hidden=true})),byId('sourceManager'));
  this.root.append(el('aside','b-drawer left',el('div','b-panel-head',el('h2','','資料')),this.files.root),this.body,this.tools);
 }
 open(id:string){this.files.select(id);this.sheet=0;this.chosen.clear();this.table()}
 private plot(){
  const host=this.host,s=host.sources().find(s=>s.id===this.files.selected),d=s&&host.parsed(s.id);if(!s||!d)return;
  if(!this.chosen.size){if(plotFile(host,s))this.chart();return}
  const p=newPlot(host,'xy',shortName(s));
  for(const c of this.chosen)if(d.net){const [i,j]=c.split(',').map(Number);p.traces.push(networkTrace(host,p,s,i,j))}else{const t=d.sheets?.[this.sheet]??d.table;p.traces.push(columnTrace(host,p,s,this.sheet,0,Number(c),t.columns[Number(c)]))}
  if(host.dispatch({type:'add',plot:p},p.id))this.chart();
 }
 update(){this.files.render();const key=this.files.selected+fingerprint(this.host);if(key!==this.shown){this.shown=key;this.table()}}
 private table(){
  const host=this.host,s=host.sources().find(s=>s.id===this.files.selected),d=s&&host.parsed(s.id);
  if(!s||!d){this.body.replaceChildren(el('div','b-empty',el('h2','','把量測檔拖到這裡'),el('p','','S1P 到 S16P、CSV、TXT、XLSX'),el('div','b-actions',act('匯入量測檔',()=>press('file'),'b-primary'),act('示範資料',()=>press('demo')))));return}
  const {list,rows}=columns(d,this.format,this.sheet),head=el('div','b-table-head',el('div','',el('h1','',shortName(s)),el('p','',describe(host,s))));
  const right=el('div','b-actions');
  if(d.net)right.append(choice('數值格式',[['db','幅度 dB'],['angle','幅度與相位'],['complex','實部與虛部']] as const,this.format,v=>{this.format=v;this.table()}));
  if(d.sheets&&d.sheets.length>1)right.append(choice('工作表',d.sheets.map((t,i)=>[String(i),t.name??'工作表 '+(i+1)] as const),String(this.sheet),v=>{this.sheet=Number(v);this.chosen.clear();this.table()}));
  right.append(act('資料運算',()=>{this.tools.hidden=!this.tools.hidden}),act(this.chosen.size?`畫 ${this.chosen.size} 欄`:'畫成圖表',()=>this.plot(),'b-primary'));head.append(right);
  const scroller=el('div','b-table'),table=el('table'),thead=table.createTHead().insertRow(),tbody=table.createTBody();table.setAttribute('aria-rowcount',String(rows+1));
  thead.append(el('th','b-rownum',''));
  for(const c of list){const th=el('th');th.scope='col';if(c.plot){const b=act(c.name,()=>{if(this.chosen.has(c.plot!))this.chosen.delete(c.plot!);else this.chosen.add(c.plot!);const x=scroller.scrollLeft,y=scroller.scrollTop;this.table();const n=this.body.querySelector('.b-table')!;n.scrollLeft=x;n.scrollTop=y},'b-link');b.setAttribute('aria-pressed',String(this.chosen.has(c.plot)));th.append(b)}else th.append(c.name);thead.append(th)}
  const top=el('tr','b-pad'),bottom=el('tr','b-pad');let from=-1;
  const fill=()=>{
   const first=Math.max(0,Math.floor(scroller.scrollTop/ROW)-10),count=Math.ceil((scroller.clientHeight||900)/ROW)+20;if(first===from)return;from=first;const last=Math.min(rows,first+count);
   top.style.height=first*ROW+'px';bottom.style.height=(rows-last)*ROW+'px';
   const out:HTMLElement[]=[top];for(let r=first;r<last;r++){const tr=el('tr');tr.append(el('td','b-rownum',String(r+1)));for(const c of list){const td=el('td','',show(c.value(r)));if(c.plot&&this.chosen.has(c.plot))td.className='on';tr.append(td)}out.push(tr)}
   tbody.replaceChildren(...out,bottom);
  };
  scroller.append(table);scroller.onscroll=fill;fill();
  const note=!d.net&&guessedColumns((d.sheets?.[this.sheet]??d.table).columns)?el('p','b-note b-hint','第一列就是數據，所以欄名是暫定的；全部列都保留。'):null;
  this.body.replaceChildren(head,...(note?[note]:[]),scroller);
 }
}
const fingerprint=(h:BenchHost)=>h.sources().map(s=>s.id+(s.alias??'')).join();
