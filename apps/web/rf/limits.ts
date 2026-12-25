import type {Curve} from '../../../packages/chart/multi';
import {judge,type Limit,type Verdict} from '../../../packages/rf-tools/limits';
import {dbFloor} from '../cal/figure-view';
import {magnitudeCurve} from '../cal/result';
import {act,choice,el,entry,iconAct,refill} from '../dom';
import {shortName} from '../files';
import {benchPalette} from '../../../packages/model/origin-style';
import {doubtNote,fixed,GREEN,number,plain,RED,remembered,show,ToolFrame,type NetFile} from './frame';
/** Empty frequencies mean the first and the last one of whatever file is open. */
interface Row{param:string;side:'max'|'min';db:string;from:string;to:string}
const STATE:Record<Verdict['state'],string>={pass:'合格',fail:'不合格',partial:'資料不足',none:'資料不足'};
/** A margin or level; an exact zero is infinitely far away. */
const amount=(v:number|undefined)=>v===undefined?'':Number.isFinite(v)?fixed(v):show(v);
const range=([a,b]:readonly [number,number])=>`${show(a/1e9)}–${show(b/1e9)} GHz`;
/** Pass or fail of a measurement against a specification. */
export class LimitsTool extends ToolFrame{
 private readonly store=remembered<Row[]>('limits',[]);
 private readonly why=()=>undefined;
 protected render(){
  const f=this.file(this.why);if(!f){refill(this.form);this.empty('先匯入一個 S 參數檔','再填上規格，就會標出哪一段不合格');return}
  const {net}=f,ends=[net.freqHz.at(0)!,net.freqHz.at(net.freqHz.length-1)!] as const,rows=this.store.value,add=(param:string,side:Row['side'],db:string)=>rows.push({param,side,db,from:'',to:''});
  const limit=(r:Row):Limit=>{const [i,j]=r.param.split(',').map(Number);return {i,j,side:r.side,db:number(r.db),from:r.from.trim()?number(r.from)*1e9:ends[0],to:r.to.trim()?number(r.to)*1e9:ends[1]}};
  const verdicts=rows.map((r):Verdict|string=>{const l=limit(r);if(![l.db,l.from,l.to].every(Number.isFinite))return '請填數字';try{return judge(net,[l])[0]}catch(e){return plain(e,'請填數字')}}),state=(s:Verdict['state'])=>verdicts.filter(v=>typeof v!=='string'&&v.state===s).length,pass=state('pass'),fail=state('fail'),open=rows.length-pass-fail;
  const report=act('輸出報告',()=>this.report(f,rows,verdicts),'b-primary');report.disabled=!rows.length||verdicts.some(v=>typeof v==='string');
  const only=rows.length===1&&typeof verdicts[0]!=='string'?verdicts[0]:undefined;
  this.title(!rows.length?'加一條規格，就會判定合格與否':only&&fail?`不合格，在 ${show(only.at!/1e9)} GHz 差 ${amount(-only.margin!)} dB`:only&&pass?`合格，最少餘 ${amount(only.margin)} dB`:fail?`${fail} 條不合格${pass?`，${pass} 條合格`:''}`:open?`資料不足，${open} 條不能判定`:'全部合格',shortName(f.source)+(open&&fail?`　另有 ${open} 條資料不足`:'')+doubtNote(net)+this.weak(verdicts),report);
  const params=[...new Set(rows.length?rows.map(r=>r.param):['0,0'])].filter(p=>p.split(',').every(v=>Number(v)<net.ports)),label=(p:string)=>'S'+p.split(',').map(v=>+v+1).join(net.ports>9?',':'');
  const curves:Curve[]=params.map((p,k)=>{const [i,j]=p.split(',').map(Number);return magnitudeCurve(net,i,j,'m'+k,label(p),benchPalette[k%benchPalette.length])});
  rows.forEach((r,k)=>{const v=verdicts[k],l=limit(r);if(typeof v==='string'||v.state==='none'||!Number.isFinite(l.db))return;const color=v.state==='fail'?RED:v.state==='pass'?GREEN:'#8b949d';curves.push({id:'l'+k,name:`${label(r.param)} ${r.side==='max'?'≤':'≥'} ${show(l.db)} dB`,color,width:3.2,axis:'left',points:[{x:l.from/1e9,y:l.db},{x:l.to/1e9,y:l.db}]})});
  this.draw(curves,[],dbFloor(curves));
  const all=Array.from({length:net.ports**2},(_,k)=>`${Math.floor(k/net.ports)},${k%net.ports}`),save=()=>{this.store.save();this.render()};
  refill(this.form,this.fileRow(this.why,f),rows.length?el('p','b-opt-head','規格'):'',...rows.map((r,k)=>{
   const v=verdicts[k],num=(key:'db'|'from'|'to',name:string)=>{const e=entry(`第 ${k+1} 條${name}`,r[key].replace('-','−'),t=>{r[key]=t.trim().replace('−','-');save()},true);if(key!=='db')e.placeholder=show(ends[key==='from'?0:1]/1e9);return e},bad=typeof v==='string',options=(all.includes(r.param)?all:[r.param,...all]).map(p=>[p,label(p)] as const);
   return el('div','b-limit',el('div','',choice(`第 ${k+1} 條參數`,options,r.param,p=>{r.param=p;save()}),choice(`第 ${k+1} 條方向`,[['max','低於'],['min','高於']] as const,r.side,s=>{r.side=s;save()}),num('db','數值'),el('span','','dB'),iconAct('close',`刪除第 ${k+1} 條`,()=>{rows.splice(k,1);save()})),
    el('div','',num('from','開始'),el('span','','–'),num('to','結束'),el('span','','GHz'),el('b',bad?'':v.state,bad?v:this.verdict(v))));
  }),act(rows.length?'加一條':'加一條規格',()=>{const last=rows[rows.length-1];if(last)rows.push({...last});else add('0,0','max','');save();if(!last)this.form.querySelector<HTMLInputElement>('[aria-label="第 1 條數值"]')?.focus()},rows.length?'b-link b-blue':'b-primary'));
 }
 private verdict(v:Verdict){return STATE[v.state]+(v.state==='pass'||v.state==='fail'?` ${v.margin!<0?'差':'餘'} ${amount(Math.abs(v.margin!))} dB`:v.missing?` ${range(v.missing)}`:'')}
 private weak(all:readonly (Verdict|string)[]){const n=all.reduce((m,v)=>Math.max(m,typeof v==='string'?0:v.weak??0),0);return n?`　其中 ${n} 點誤差較大`:''}
 private report(f:NetFile,rows:readonly Row[],verdicts:readonly (Verdict|string)[]){
  this.csv(shortName(f.source)+'_規格判定.csv',[['參數','條件','限制 (dB)','開始 (GHz)','結束 (GHz)','結果','最差值 (dB)','最差頻率 (GHz)','餘量 (dB)','誤差較大的點','缺資料 (GHz)'],...rows.map((r,k)=>{const v=verdicts[k] as Verdict,ends=[f.net.freqHz.at(0)!/1e9,f.net.freqHz.at(f.net.freqHz.length-1)!/1e9];return ['S'+r.param.split(',').map(x=>+x+1).join(f.net.ports>9?',':''),r.side==='max'?'低於':'高於',r.db,r.from||ends[0],r.to||ends[1],STATE[v.state],v.worst?.toFixed(3)??'',v.at===undefined?'':v.at/1e9,v.margin?.toFixed(3)??'',v.weak??0,v.missing?v.missing.map(q=>q/1e9).join('–'):'']})]);
 }
}
