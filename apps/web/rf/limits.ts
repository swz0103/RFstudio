import type {Curve} from '../../../packages/chart/multi';
import {levels} from '../../../packages/rf-tools/curve';
import {judge,type Limit,type Verdict} from '../../../packages/rf-tools/limits';
import {act,choice,el,entry,iconAct,refill} from '../dom';
import {shortName} from '../files';
import {benchPalette} from '../../../packages/model/origin-style';
import {fixed,GREEN,number,plain,RED,remembered,show,ToolFrame,type NetFile} from './frame';
interface Row{param:string;side:'max'|'min';db:string;from:string;to:string}
const STATE:Record<Verdict['state'],string>={pass:'合格',fail:'不合格',partial:'資料不足',none:'沒有資料'};
/** Pass or fail of a measurement against a specification. */
export class LimitsTool extends ToolFrame{
 private readonly store=remembered<Row[]>('limits',[]);
 private readonly why=()=>undefined;
 protected render(){
  const f=this.file(this.why);if(!f){refill(this.form);this.empty('先匯入一個 S 參數檔','再填上規格，就會標出哪一段不合格');return}
  const {net}=f,GHz=(k:number)=>String(Number((net.freqHz.at(k)!/1e9).toPrecision(4))),rows=this.store.value,add=(param:string,side:Row['side'],db:string)=>rows.push({param,side,db,from:GHz(0),to:GHz(net.freqHz.length-1)});
  const limit=(r:Row):Limit=>{const [i,j]=r.param.split(',').map(Number);return {i,j,side:r.side,db:number(r.db),from:number(r.from)*1e9,to:number(r.to)*1e9}};
  const verdicts=rows.map((r):Verdict|string=>{const l=limit(r);if(![l.db,l.from,l.to].every(Number.isFinite))return '請填數字';try{return judge(net,[l])[0]}catch(e){return plain(e,'請填數字')}}),state=(s:Verdict['state'])=>verdicts.filter(v=>typeof v!=='string'&&v.state===s).length,pass=state('pass'),fail=state('fail'),open=rows.length-pass-fail;
  const report=act('輸出報告',()=>this.report(f,rows,verdicts),'b-primary');report.disabled=!rows.length||verdicts.some(v=>typeof v==='string');
  const only=rows.length===1&&typeof verdicts[0]!=='string'?verdicts[0]:undefined;
  this.title(!rows.length?'加一條規格，就會判定合格與否':only&&fail?`不合格，在 ${show(only.at!/1e9)} GHz 差 ${fixed(-only.margin!)} dB`:only&&pass?`合格，最少餘 ${fixed(only.margin)} dB`:fail?`${fail} 條不合格${pass?`，${pass} 條合格`:''}`:open?`${open} 條還不能判定`:'全部合格',shortName(f.source)+(open&&fail?`　另有 ${open} 條不能判定`:''),report);
  const params=[...new Set(rows.length?rows.map(r=>r.param):['0,0'])].filter(p=>p.split(',').every(v=>Number(v)<net.ports)),label=(p:string)=>'S'+p.split(',').map(v=>+v+1).join(net.ports>9?',':'');
  const curves:Curve[]=params.map((p,k)=>{const [i,j]=p.split(',').map(Number);return {id:'m'+k,name:label(p),color:benchPalette[k%benchPalette.length],axis:'left' as const,xLabel:'頻率 (GHz)',yLabel:'幅度 (dB)',points:levels(net,i,j).map(v=>({x:v.f/1e9,y:v.db}))}});
  rows.forEach((r,k)=>{const v=verdicts[k],l=limit(r);if(typeof v==='string'||v.state==='none')return;const color=v.state==='fail'?RED:v.state==='pass'?GREEN:'#8b949d';curves.push({id:'l'+k,name:`${label(r.param)} ${r.side==='max'?'≤':'≥'} ${show(l.db)} dB`,color,width:3.2,axis:'left',points:[{x:l.from/1e9,y:l.db},{x:l.to/1e9,y:l.db}]})});
  this.draw(curves);
  const all=Array.from({length:net.ports**2},(_,k)=>`${Math.floor(k/net.ports)},${k%net.ports}`),save=()=>{this.store.save();this.render()};
  refill(this.form,this.fileRow(this.why,f),rows.length?el('p','b-opt-head','規格'):'',...rows.map((r,k)=>{
   const v=verdicts[k],num=(key:'db'|'from'|'to',name:string)=>entry(`第 ${k+1} 條${name}`,r[key].replace('-','−'),t=>{r[key]=t.replace('−','-');save()},true),bad=typeof v==='string',options=(all.includes(r.param)?all:[r.param,...all]).map(p=>[p,label(p)] as const);
   return el('div','b-limit',el('div','',choice(`第 ${k+1} 條參數`,options,r.param,p=>{r.param=p;save()}),choice(`第 ${k+1} 條方向`,[['max','低於'],['min','高於']] as const,r.side,s=>{r.side=s;save()}),num('db','數值'),el('span','','dB'),iconAct('close',`刪除第 ${k+1} 條`,()=>{rows.splice(k,1);save()})),
    el('div','',num('from','開始'),el('span','','–'),num('to','結束'),el('span','','GHz'),el('b',bad?'':v.state,bad?v:STATE[v.state]+(v.margin!==undefined?` ${v.margin<0?'差':'餘'} ${fixed(Math.abs(v.margin))} dB`:''))));
  }),act(rows.length?'加一條':'加一條規格',()=>{const last=rows[rows.length-1];if(last)rows.push({...last});else add('0,0','max','');save();if(!last)this.form.querySelector<HTMLInputElement>('[aria-label="第 1 條數值"]')?.focus()},rows.length?'b-link b-blue':'b-primary'));
 }
 private report(f:NetFile,rows:readonly Row[],verdicts:readonly (Verdict|string)[]){
  this.csv(shortName(f.source)+'_規格判定.csv',[['參數','條件','限制 (dB)','開始 (GHz)','結束 (GHz)','結果','最差值 (dB)','最差頻率 (GHz)','餘量 (dB)'],...rows.map((r,k)=>{const v=verdicts[k] as Verdict;return ['S'+r.param.split(',').map(x=>+x+1).join(f.net.ports>9?',':''),r.side==='max'?'低於':'高於',r.db,r.from,r.to,STATE[v.state],v.worst?.toFixed(3)??'',v.at===undefined?'':v.at/1e9,v.margin?.toFixed(3)??'']})]);
 }
}
