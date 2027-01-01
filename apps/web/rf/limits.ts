import {order} from '../range';
import type {Curve} from '../../../packages/chart/multi';
import {judge,type Limit,type Verdict} from '../../../packages/rf-tools/limits';
import {dbFloor} from '../cal/figure-view';
import {magnitudeCurve} from '../cal/result';
import {act,choice,el,entry,iconAct,refill} from '../dom';
import {openPicker} from '../cal/picker';
import {frequencyRange,shortName} from '../files';
import {benchPalette} from '../../../packages/model/origin-style';
import {doubtNote,fixed,GREEN,number,plain,RED,show,ToolFrame,type NetFile} from './frame';
import {kept} from './kept';
import {isOwn} from './own-data';
import {openReport,reportPages,type ReportFile} from './report';
import {madeBy} from '../program';
/** Empty frequencies mean the first and the last one of whatever file is open. */
import type {LimitRow as Row,LimitSettings} from '../../../packages/model/tool-settings';
const STATE:Record<Verdict['state'],string>={pass:'合格',fail:'不合格',partial:'資料不足',none:'資料不足'};
/** A margin or level; an exact zero is infinitely far away. */
const amount=(v:number|undefined)=>v===undefined?'':Number.isFinite(v)?fixed(v):show(v);
const range=([a,b]:readonly [number,number])=>`${show(a/1e9)}–${show(b/1e9)} GHz`;
/** Pass or fail of a measurement against a specification. */
export class LimitsTool extends ToolFrame{
 protected get single(){return true}
 private readonly store=kept('limits','規格檢查的設定',{rows:[],files:[],shown:''},true);private seen:LimitSettings|undefined;
 private readonly why=()=>undefined;/** Pictures in one document must not share names. */private drawn=0;
 /** Files judged together, in the order they were chosen. */private get group():readonly string[]{return this.store.value.files}
 private together(ids:readonly string[]){const s=this.store.value,files=ids.length>1?[...ids]:[];if(JSON.stringify(files)===JSON.stringify(s.files))return;s.files=files;this.store.save()}
 override showFiles(ids:readonly string[]){this.settle();this.together(ids);this.chosen=ids[0]??'';this.render()}
 /** Another project, or a step that was taken back, brings its own file to show. */
 private settle(){const s=this.store.value;if(s===this.seen)return;this.seen=s;if(s.shown)this.chosen=s.shown}
 protected render(){
  this.settle();const f=this.file(this.why);if(!f){this.empty('放一個 S 參數檔進來','再填上規格，就會標出哪一段不合格');return}
  if(!isOwn(f.source.id)&&this.store.value.shown!==f.source.id){this.store.value.shown=f.source.id;this.store.look()}
  const {net}=f,all=this.files(),mates=this.group.flatMap(id=>all.find(q=>q.source.id===id)??[]),together=mates.length>1&&mates.some(q=>q.source.id===f.source.id)?mates:[f];
  // Without a frequency every file has to cover the widest sweep of the group; a shorter one is not enough data.
  const ends=[Math.min(...together.map(q=>q.net.freqHz.at(0)!)),Math.max(...together.map(q=>q.net.freqHz.at(q.net.freqHz.length-1)!))] as const,rows=this.store.value.rows,add=(param:string,side:Row['side'],db:string)=>rows.push({param,side,db,from:'',to:''});
  const limit=(r:Row):Limit=>{const [i,j]=r.param.split(',').map(Number),[from,to]=order(r.from.trim()?number(r.from)*1e9:ends[0],r.to.trim()?number(r.to)*1e9:ends[1]);return {i,j,side:r.side,db:number(r.db),from,to}};
  const decide=(n:NetFile['net'])=>rows.map((r):Verdict|string=>{const l=limit(r);if(![l.db,l.from,l.to].every(Number.isFinite))return '請填數字';try{return judge(n,[l])[0]}catch(e){return plain(e,'請填數字')}});
  const table=together.map(q=>({file:q,verdicts:decide(q.net)})),verdicts=table.find(q=>q.file.source.id===f.source.id)!.verdicts,state=(s:Verdict['state'])=>verdicts.filter(v=>typeof v!=='string'&&v.state===s).length,pass=state('pass'),fail=state('fail'),open=rows.length-pass-fail,blank=verdicts.filter(v=>typeof v==='string').length;
    const only=rows.length===1&&typeof verdicts[0]!=='string'?verdicts[0]:undefined;
  const several=table.length>1,whole=table.map(q=>this.sum(q.verdicts)),of=(v:Verdict['state'])=>whole.filter(w=>w===v).length;
  const report=act('輸出報告',()=>{
   const old=this.store.value.report??{title:'',operator:localStorage.getItem('rf-report-operator')??'',note:''},limits=rows.map(limit),project=(this.host.save().name??'').replace(/\.rfproject$/i,'');
   openReport({words:old,numbers:()=>this.report(table,rows,ends),name:w=>`${w.title||(several?`${table.length} 個檔案`:shortName(f.source))} 規格檢查報告`.replace(/[\\/:*?"<>|]/g,'_'),
    pages:w=>reportPages(table.map(q=>{const c=figure(q.file.net,q.verdicts);return this.page(q,limits,l=>label(l.i+','+l.j),this.figure.picture('report'+this.drawn++,c,dbFloor(c),{width:760,height:330}))}),w,project),
    save:w=>{this.store.value.report=w;this.store.save();try{localStorage.setItem('rf-report-operator',w.operator)}catch{/* Typed again next time. */}}});
  },'b-primary');report.disabled=!rows.length||table.some(q=>q.verdicts.some(v=>typeof v==='string'));
  this.title(several&&rows.length&&!whole.includes(undefined)?(of('pass')===table.length?`${table.length} 個檔案都合格`:[of('fail')?`${of('fail')} 個不合格`:'',of('partial')?`${of('partial')} 個資料不足`:'',of('pass')?`${of('pass')} 個合格`:''].filter(Boolean).join('，')):!rows.length?'加一條規格，就會判定合格與否':only&&fail?`不合格，在 ${show(only.at!/1e9)} GHz 差 ${amount(-only.margin!)} dB`:only&&pass?`合格，最少餘 ${amount(only.margin)} dB`:fail?`${fail} 條不合格${pass?`，${pass} 條合格`:''}`:open?blank<open?`資料不足，${open-blank} 條不能判定`:'填好規格的數值，就會判定':'全部合格',shortName(f.source)+(open&&fail?`　另有 ${open} 條資料不足`:'')+doubtNote(net)+this.weak(verdicts),report);
  const params=[...new Set(rows.length?rows.map(r=>r.param):['0,0'])].filter(p=>p.split(',').every(v=>Number(v)<net.ports)),label=(p:string)=>'S'+p.split(',').map(v=>+v+1).join(net.ports>9?',':'');
  /** The measurement with its limits, for the screen and for the report. */
  const figure=(n:NetFile['net'],answers:readonly (Verdict|string)[])=>{
  const curves:Curve[]=params.map((p,k)=>{const [i,j]=p.split(',').map(Number);return magnitudeCurve(n,i,j,'m'+k,label(p),benchPalette[k%benchPalette.length])});
  rows.forEach((r,k)=>{const v=answers[k],l=limit(r);if(typeof v==='string'||v.state==='none'||!Number.isFinite(l.db))return;const color=v.state==='fail'?RED:v.state==='pass'?GREEN:'#8b949d';curves.push({id:'l'+k,name:`${label(r.param)} ${r.side==='max'?'≤':'≥'} ${show(l.db)} dB`,color,width:3.2,axis:'left',points:[{x:l.from/1e9,y:l.db},{x:l.to/1e9,y:l.db}]})});return curves};
  const curves=figure(net,verdicts);
  this.draw(curves,[],dbFloor(curves));
  const names=Array.from({length:net.ports**2},(_,k)=>`${Math.floor(k/net.ports)},${k%net.ports}`),save=()=>{this.store.save();this.render()},before=rows.length?undefined:this.store.last();
  refill(this.form,this.fileRow(this.why,f),rows.length?el('p','b-opt-head','規格'):'',...rows.map((r,k)=>{
   const v=verdicts[k],num=(key:'db'|'from'|'to',name:string)=>{const e=entry(`第 ${k+1} 條${name}`,r[key].replace('-','−'),t=>{r[key]=t.trim().replace('−','-');save()},true);if(key!=='db')e.placeholder=show(ends[key==='from'?0:1]/1e9);return e},bad=typeof v==='string',options=(names.includes(r.param)?names:[r.param,...names]).map(p=>[p,label(p)] as const);
   return el('div','b-limit',el('div','',choice(`第 ${k+1} 條參數`,options,r.param,p=>{r.param=p;save()}),choice(`第 ${k+1} 條方向`,[['max','低於'],['min','高於']] as const,r.side,s=>{r.side=s;save()}),num('db','數值'),el('span','','dB'),iconAct('close',`刪除第 ${k+1} 條`,()=>{rows.splice(k,1);save()})),
    el('div','',num('from','開始'),el('span','','–'),num('to','結束'),el('span','','GHz'),el('b',bad?'':v.state,bad?v:this.verdict(v))));
  }),act(rows.length?'加一條':'加一條規格',()=>{const last=rows[rows.length-1];if(last)rows.push({...last});else add('0,0','max','');save();if(!last)this.form.querySelector<HTMLInputElement>('[aria-label="第 1 條數值"]')?.focus()},rows.length?'b-link b-accent':'b-primary'),before?.rows.length?act(`用上次的 ${before.rows.length} 條規格`,()=>{rows.push(...before.rows);save()},'b-link b-accent'):'',
   ...(several?[el('p','b-opt-head','一起判定的檔案'),el('div','b-judged',...table.map((q,k)=>{const b=act('',()=>{this.chosen=q.file.source.id;this.render()},'b-tab'),w=whole[k];b.append(el('span','',shortName(q.file.source)),el('b',w??'',w?STATE[w]:''));b.title=shortName(q.file.source);b.setAttribute('aria-pressed',String(q.file.source.id===f.source.id));return b}))]:[]),this.more(all,f));
 }
 /** Worst answer of a file over all rows of the specification. */
 private sum(v:readonly (Verdict|string)[]):Verdict['state']|undefined{if(!v.length||v.some(q=>typeof q==='string'))return undefined;const s=v.map(q=>(q as Verdict).state);return s.includes('fail')?'fail':s.every(q=>q==='pass')?'pass':'partial'}
 private more(all:readonly NetFile[],f:NetFile):HTMLElement|string{
  if(all.length<2)return '';const b=act(this.group.length>1?'換一起判定的檔案':'一起判定多個檔案',()=>openPicker(this.host,b,'一起判定的檔案',()=>all.map(({source,net})=>({id:source.id,name:shortName(source),net,best:false,reason:net.ports===f.net.ports?undefined:`${net.ports} 埠檔，這裡要 ${f.net.ports} 埠`,info:[`${net.ports} 埠`,frequencyRange(net.freqHz.at(0)??0,net.freqHz.at(net.freqHz.length-1)??0),`${net.freqHz.length} 點`]})),'',()=>{},{on:this.group.length>1?this.group:[f.source.id],set:ids=>{this.together(ids);if(ids.length&&!ids.includes(this.chosen))this.chosen=ids[0];this.render()}}),'b-link b-accent');
  b.setAttribute('aria-haspopup','listbox');return el('div','b-cal-links',b);
 }
 private verdict(v:Verdict){return STATE[v.state]+(v.state==='pass'||v.state==='fail'?` ${v.margin!<0?'差':'餘'} ${amount(Math.abs(v.margin!))} dB`:v.missing?` ${range(v.missing)}`:'')}
 private weak(all:readonly (Verdict|string)[]){const n=all.reduce((m,v)=>Math.max(m,typeof v==='string'?0:v.weak??0),0);return n?`　其中 ${n} 點誤差較大`:''}
 /** What one file says in the report. */
 private page({file,verdicts}:{file:NetFile;verdicts:readonly (Verdict|string)[]},limits:readonly Limit[],label:(l:Limit)=>string,picture:string):ReportFile{
  const {source:s,net}=file,all=verdicts as readonly Verdict[],bad=all.filter(v=>v.state==='fail'),known=all.filter(v=>v.margin!==undefined),least=known.length?known.reduce((a,b)=>b.margin!<a.margin!?b:a):undefined,state=this.sum(all)!,z=net.z0[0],doubt=doubtNote(net).trim(),weak=this.weak(all).trim();
  return {name:shortName(s),original:shortName(s)===s.name.replace(/\.[a-z0-9]{1,5}$/i,'')?'':s.name,sha256:isOwn(s.id)?'':s.id,state,head:bad.length?`${all.length} 條規格，${bad.length} 條不合格`:state==='pass'?`最少餘 ${amount(least?.margin)} dB`:'有規格不能判定',picture,
   about:`${net.ports} 埠，${range([net.freqHz.at(0)!,net.freqHz.at(net.freqHz.length-1)!])}，${net.freqHz.length} 點${z?`，參考阻抗 ${show(z.re)}${z.im?(z.im<0?' − j':' + j')+show(Math.abs(z.im)):''} Ω`:''}`,
   rows:limits.map((l,k)=>{const v=all[k];return {state:v.state,cells:[label(l),`${l.side==='max'?'≤':'≥'} ${show(l.db)} dB`,range([l.from,l.to]),STATE[v.state],v.worst===undefined?'—':`${amount(v.worst)} dB`,v.at===undefined?'—':`${show(v.at/1e9,6)} GHz`,v.margin===undefined?'—':`${v.margin<0?'−':''}${amount(Math.abs(v.margin))} dB`]}}),
   notes:[doubt&&doubt+'。',weak&&weak+'。',...all.flatMap((v,k)=>v.missing?[`${label(limits[k])} 在 ${range(v.missing)} 沒有資料。`]:[])].filter(Boolean)};
 }
 private report(table:readonly {file:NetFile;verdicts:readonly (Verdict|string)[]}[],rows:readonly Row[],ends:readonly [number,number]){
  const several=table.length>1,wide=table[0].file.net.ports>9?',':'';
  this.csv((several?`${table.length} 個檔案`:shortName(table[0].file.source))+'_規格檢查.csv',[[...(several?['檔案']:[]),'參數','條件','限制 (dB)','開始 (GHz)','結束 (GHz)','結果','最差值 (dB)','最差頻率 (GHz)','餘量 (dB)','誤差較大的點','缺資料 (GHz)'],...table.flatMap(({file,verdicts})=>rows.map((r,k)=>{const v=verdicts[k] as Verdict;return [...(several?[shortName(file.source)]:[]),'S'+r.param.split(',').map(x=>+x+1).join(wide),r.side==='max'?'低於':'高於',r.db,r.from||ends[0]/1e9,r.to||ends[1]/1e9,STATE[v.state],v.worst?.toFixed(3)??'',v.at===undefined?'':v.at/1e9,v.margin?.toFixed(3)??'',v.weak??0,v.missing?v.missing.map(q=>q/1e9).join('–'):'']})),[],['檔案','SHA-256'],...table.map(({file:{source:s}})=>[s.name,isOwn(s.id)?'輸入的數值，不是量測檔':s.id]),['程式',madeBy]]);
 }
}
