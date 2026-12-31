import {readCurve} from '../../../packages/app/worked-out';
import type {CurveFrom} from '../../../packages/model/recipe';
import {rfModeLabels} from '../../../packages/model/projection-version';
import {listed} from '../../../packages/model/dataset';
import type {Point} from '../../../packages/model/point';
import type {Source} from '../../../packages/model/source';
import {choice,el} from '../dom';
import {sign} from '../picture-rows';
import {frequencyRange,shortName} from '../files';
import {fileField,openPicker} from '../cal/picker';
import type {BenchHost} from '../host';
/** A curve ready to work on. A missing value is NaN, so nothing is joined across it. */
export interface PickedCurve{readonly points:Point[];readonly x:string;readonly y:string}
type Mode='db'|'mag'|'phase-unwrapped'|'group-delay'|'re'|'im';
export const opt=(name:string,node:HTMLElement):HTMLElement=>el('div','b-opt',el('span','',name),node);
/** One curve of any file: a network parameter in a format, or two columns of a table. */
export class CurvePick{
 file='';private x=0;private y=1;private param='';private chosen:Mode='db';private allowed:readonly Mode[]=['db','phase-unwrapped'];
 /** Asks for numbers to be pasted, offered beside the file. */ask:(()=>void)|undefined;
 constructor(private readonly host:BenchHost,private readonly tag=''){}
 /** The format in use: the chosen one, or the first that the work at hand accepts. */
 get mode():Mode{return this.allowed.includes(this.chosen)?this.chosen:this.allowed[0]}
 source():Source|undefined{return this.host.sources().find(q=>q.id===this.file)}
 /** The chosen file with columns that exist in it. No file is taken by itself; `prefer` is the one to start with. */
 settle(prefer?:string):Source|undefined{
  const all=this.host.sources(),s=all.find(q=>q.id===this.file)??all.find(q=>q.id===prefer);this.file=s?.id??'';const d=s&&this.host.parsed(s.id);if(!d)return undefined;
  if(d.net){const p=(this.param||'9,9').split(',').map(Number);if(p.some(k=>k>=d.net.ports))this.param=d.net.ports>1?'1,0':'0,0'}
  else{const all=listed(d.table);if(!all.includes(this.x))this.x=all[0];if(!all.includes(this.y)||this.y===this.x)this.y=all.find(i=>i!==this.x)??-1}
  return s;
 }
 /** The next curve of the same file, for a comparison that starts with two different curves. */
 step(){const d=this.host.parsed(this.file);if(d?.net)this.param=d.net.ports>1?'0,0':this.param;else if(d){const all=listed(d.table);if(all.length>2)this.y=all[2]}}
 /** What is chosen, as it is written down with a result. */
 from(s:Source):CurveFrom{const net=this.host.parsed(s.id)?.net;return net?{file:s.id,param:this.param||(net.ports>1?'1,0':'0,0'),mode:this.mode}:{file:s.id,x:this.x,y:this.y}}
 read(s:Source):PickedCurve|string{return readCurve(this.host.parsed(s.id),this.from(s))}
 /** Files that can be taken with one press. */
 ready(){return this.host.sources().flatMap(s=>{const d=this.host.parsed(s.id),n=d?.net;return d?[{id:s.id,name:shortName(s),net:n,points:n?undefined:this.first(s),info:n?`${n.ports} 埠　${frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0)}`:`${listed(d.table).length} 欄　${d.table.rows.length} 列`}]:[]})}
 private first(s:Source){const d=this.host.parsed(s.id),c=d?.table?listed(d.table):[];if(c.length<2)return undefined;const v=readCurve(d,{file:s.id,x:c[0]!,y:c[1]!});return typeof v==='string'?undefined:v.points}
 /** Shown while no file is chosen. */
 chooser(ways:readonly (readonly [string,()=>void])[],importing:()=>void,change:()=>void){
  return fileField('檔案',undefined,b=>openPicker(this.host,b,'檔案',()=>this.host.sources().map(s=>{const d=this.host.parsed(s.id),n=d?.net;return {id:s.id,name:shortName(s),best:false,...(n?{net:n}:{}),reason:d?undefined:'讀不到',info:n?[`${n.ports} 埠`,frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0),`${n.freqHz.length} 點`]:[]}}),'',id=>{this.file=id;change()},undefined,ways,importing));
 }
 rows(change:()=>void,modes:readonly Mode[]=['db','phase-unwrapped']):HTMLElement[]{
  this.allowed=modes;
  const s=this.source(),d=s&&this.host.parsed(s.id);if(!s||!d)return [];const n=(t:string)=>t+this.tag;
  const files=choice(n('檔案'),this.host.sources().map(q=>[q.id,shortName(q)] as const),s.id,id=>{this.file=id;change()}),out=[opt(n('檔案'),this.ask?el('div','b-cell',files,sign('copy','貼上數據'+this.tag,this.ask)):files)];
  if(d.net){const list:[string,string][]=[];for(let i=0;i<d.net.ports;i++)for(let j=0;j<d.net.ports;j++)list.push([`${i},${j}`,`S${i+1}${j+1}`]);
   const what=choice(n('參數'),list,this.param,p=>{this.param=p;change()});
   out.push(opt(n('參數'),modes.length>1?el('div','b-cell',what,choice(n('格式'),modes.map(m=>[m,m==='db'?'dB':rfModeLabels[m].replace(/ \(.*/,'')] as const),this.mode,m=>{this.chosen=m;change()})):what))}
  else{const list=listed(d.table).map(i=>[String(i),d.table.columns[i]] as const);out.push(opt(n('X'),choice(n('X'),list,String(this.x),k=>{this.x=Number(k);change()})),opt(n('Y'),choice(n('Y'),list,String(this.y),k=>{this.y=Number(k);change()})))}
  return out;
 }
}
