import type {ReportWords} from '../../../packages/model/tool-settings';
import type {Verdict} from '../../../packages/rf-tools/limits';
import {printSheets} from '../browser/print';
import {act,byId,el,entry,refill} from '../dom';
import {icon} from '../frame/icons';
import {madeBy} from '../program';
export type State=Verdict['state'];
/** One measured file with its answer. `cells` are the rows of the table, in the order of the columns below. */
export interface ReportFile{readonly name:string;/** Name of the file as it was imported, when it was renamed. */readonly original:string;/** Empty for numbers that were typed or pasted. */readonly sha256:string;readonly about:string;readonly state:State;readonly head:string;readonly picture:string;readonly rows:readonly {readonly state:State;readonly cells:readonly string[]}[];readonly notes:readonly string[]}
const COLUMNS=['參數','條件','頻率範圍','結果','最差值','最差頻率','餘量'],WORD:Record<State,string>={pass:'合格',fail:'不合格',partial:'資料不足',none:'資料不足'};
const two=(n:number)=>String(n).padStart(2,'0');
/** Local time with its distance from UTC, so that it means the same everywhere. */
function stamp(d=new Date()):string{const z=-d.getTimezoneOffset(),a=Math.abs(z);return `${d.getFullYear()}-${two(d.getMonth()+1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}（UTC${z<0?'−':'+'}${Math.floor(a/60)}${a%60?':'+two(a%60):''}）`}
/** Proves which file was judged. Nobody reads it, so it stands small at the end. */
const mark=(f:ReportFile)=>f.sha256?el('p','rp-mark','檔案 SHA-256　'+f.sha256):null;
const table=(head:readonly string[],rows:readonly {readonly state:State;readonly cells:readonly string[]}[],at:number)=>el('table','',el('thead','',el('tr','',...head.map(t=>el('th','',t)))),el('tbody','',...rows.map(r=>el('tr','',...r.cells.map((t,i)=>el('td',i===at?r.state:'',t))))));
const facts=(list:readonly (readonly [string,string])[])=>el('dl','',...list.filter(([,v])=>v).flatMap(([k,v])=>[el('dt','',k),el('dd','',v)]));
const top=(title:string,state:State,head:string)=>el('header','',el('div','',el('span','rp-kind','規格判定報告'),el('h1','',title)),el('div','rp-badge '+state,el('b','',WORD[state]),el('span','',head)));
const sign=()=>el('div','rp-sign',...['測試','核准','日期'].map(t=>el('div','',el('span','',t))));
/** Worst answer of several files. */
export const worst=(all:readonly State[]):State=>all.includes('fail')?'fail':all.every(s=>s==='pass')?'pass':'partial';
/** Pages in A4. One file is one page; several start with a page that lists them. */
export function reportPages(files:readonly ReportFile[],words:ReportWords,project:string,when=stamp()):HTMLElement[]{
 const several=files.length>1,title=words.title||(several?`${files.length} 個檔案`:files[0].name),end=()=>el('footer','',el('span','',madeBy),el('span','',when));
 const rule='判定方式：範圍內每個可信的量測點都要符合，範圍兩端用相鄰兩點內插；缺資料時不判合格。沒有計入量測不確定度。';
 const common=[['專案',project],['測試者',words.operator],['時間',when],['備註',words.note]] as const;
 const page=(f:ReportFile,alone:boolean)=>el('section','rp-page',top(alone?title:f.name,f.state,f.head),facts([['檔案',f.name],['原始檔名',f.original],['來源',f.sha256?'':'輸入的數值，不是量測檔'],['內容',f.about],...(alone?common:[])]),picture(f),table(COLUMNS,f.rows,3),el('p','rp-note',[...f.notes,...(alone?[rule]:[])].join('　')),alone?sign():null,mark(f),end());
 const picture=(f:ReportFile)=>{const d=el('div','rp-figure');d.innerHTML=f.picture;return d};
 if(!several)return [page(files[0],true)];
 const state=worst(files.map(f=>f.state)),bad=files.filter(f=>f.state!=='pass').length;
 return [el('section','rp-page',top(title,state,bad?`${files.length} 個檔案，${bad} 個沒有通過`:`${files.length} 個檔案都合格`),facts(common),table(['檔案','結果','說明'],files.map(f=>({state:f.state,cells:[f.name+(f.sha256?'':'（輸入的數值）'),WORD[f.state],f.head]})),1),el('p','rp-note',rule),sign(),end()),...files.map(f=>page(f,false))];
}
const PAPER='@page{size:A4;margin:12mm 14mm}.b-print .rp-page{break-after:page}.b-print .rp-page:last-child{break-after:auto}';
/** The report as it will be printed, with the few words a person adds. */
export function openReport(o:{words:ReportWords;pages(words:ReportWords):HTMLElement[];name(words:ReportWords):string;save(words:ReportWords):void;numbers():void}){
 if(document.querySelector('dialog[open]'))return;
 const d=el('dialog','w-keys w-report'),shut=act('',()=>d.close(),'b-icon','關閉'),view=el('div','rp-view'),words={...o.words},draw=()=>refill(view,...o.pages(words));shut.append(icon('x'));d.setAttribute('aria-label','規格判定報告');
 const field=(name:string,key:keyof ReportWords,hint:string)=>{const i=entry(name,words[key],v=>{words[key]=v.trim();o.save({...words});draw()});i.placeholder=hint;return el('label','',el('span','',name),i)};
 d.append(el('header','',el('h2','','規格判定報告'),shut),el('div','rp-tools',field('標題','title','料號或序號'),field('測試者','operator','姓名'),field('備註','note','治具、溫度、偏壓'),el('div','b-actions',act('輸出數值',o.numbers),act('存成 PDF',()=>printSheets(o.name(words),PAPER,o.pages(words)),'b-primary'))),view);
 draw();d.onclick=e=>{if(e.target===d)d.close()};d.onclose=()=>d.remove();byId('bench').append(d);d.showModal();
}
