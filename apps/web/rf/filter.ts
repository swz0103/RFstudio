import {resonance,type Estimate,type Resonance,type Terms} from '../../../packages/analysis/resonance';
import {filterMetrics} from '../../../packages/rf-tools/filter-metrics';
import type {Curve} from '../../../packages/chart/multi';
import {magnitudeCurve} from '../cal/result';
import {act,choice,el,refill} from '../dom';
import {shortName} from '../files';
import {DARK,doubtNote,fixed,ghz,number,ORANGE,plain,show,ToolFrame,type NetFile} from './frame';
const SHAPE={band:'帶通',low:'低通',high:'高通',stop:'帶拒',all:'整段都通'} as const;
const SEEN={through:'穿透的峰',notch:'穿透的缺口',reflection:'反射'} as const;
const TERMS:readonly (readonly [Terms,string])[]=[['auto','自動'],['circle','只有共振'],['line','加一段量測線'],['neighbour','加旁邊的共振'],['both','兩個都加']];
/** A value with half of its 95 % interval: the interval to two digits, the value to the same place (JCGM 100:2008, 7.2.6). */
export const within=(e:Estimate|undefined,scale=1):string=>{
 if(!e)return '';const v=e.value/scale,r=e.range/scale,place=Math.floor(Math.log10(r))-1;if(!(r>0)||!Number.isFinite(r)||place<-9)return show(v,10);
 const unit=10**place;return place<0?`${v.toFixed(-place)} ± ${r.toFixed(-place)}`:`${Math.round(v/unit)*unit} ± ${Math.round(r/unit)*unit}`;
};
/** The numbers of a filter data sheet, or the Q of one resonance, read from a file. */
export class FilterTool extends ToolFrame{
 private mode:'filter'|'resonator'='filter';private terms:Terms='auto';private outer=false;
 /** Typed bands in GHz: for ripple, return loss and delay of a filter, and for the fit of a resonance. Empty is chosen here. */
 private low='';private high='';private from='';private to='';
 private readonly why=(f:NetFile)=>f.net.ports<=2?undefined:'需要一埠或二埠檔';
 protected render(){
  const f=this.file(this.why);if(!f){this.empty('放一個 S2P 進來','帶寬、損耗、漣波和帶外抑制會自動讀出；單一共振器可以讀出 Q');return}
  const clear=()=>{this.low=this.high=this.from=this.to='';this.outer=false},one=f.net.ports===1,mode=one?'resonator':this.mode;
  const head=[this.fileRow(this.why,f,clear),el('div','b-opt',el('span','','讀法'),one?el('span','','單一共振器'):choice('讀法',[['filter','濾波器'],['resonator','單一共振器']] as const,mode,v=>{this.mode=v;this.render()}))];
  if(mode==='resonator')this.resonator(f,head);else this.filter(f,head);
 }
 /** A band typed in GHz, in hertz; nothing when a field is empty, a reason when it cannot be used. */
 private band(a:string,b:string,f:NetFile):readonly [number,number]|string|undefined{
  if(!a.trim()&&!b.trim())return undefined;const n=f.net.freqHz,lo=a.trim()?number(a)*1e9:n.at(0)!,hi=b.trim()?number(b)*1e9:n.at(n.length-1)!;
  return !(lo<hi)?'頻率範圍的下限要小於上限':lo<n.at(0)!||hi>n.at(n.length-1)!?'頻率範圍超出檔案的量測範圍':[lo,hi];
 }
 private filter(f:NetFile,head:HTMLElement[]){
  const flat=this.band(this.low,this.high,f),asked=typeof flat==='object'?flat:undefined;
  let m:ReturnType<typeof filterMetrics>;try{m=filterMetrics(f.net,{flat:asked,outer:this.outer})}catch(e){refill(this.form,...head);this.title('讀不出濾波器',plain(e,'請換一個檔案'));this.draw([]);return}
  const wide=m.widthHz?`，帶寬 ${m.widthHz<1e9?show(m.widthHz/1e6)+' MHz':ghz(m.widthHz)}`:'',where=m.centerHz?` ${ghz(m.centerHz)}`:m.to?` 到 ${ghz(m.to)}`:m.from?` 從 ${ghz(m.from)} 起`:'';
  // The ends of the band lie between two samples; what is read there and what the samples alone show differ when the sweep is coarse.
  const coarse=(name:string,read:string,seen:string):[string,string,string][]=>seen&&seen!==read?[[name+'（只看量到的點）',seen,'dB']]:[];
  const list:[string,string,string][]=[['類型',SHAPE[m.shape],''],['最小插入損耗',fixed(m.lossDb,2),'dB'],['最低損耗頻率',show(m.peakHz/1e9),'GHz'],['−3 dB 下緣',m.from?show(m.from/1e9,5):'',m.from?'GHz':''],['−3 dB 上緣',m.to?show(m.to/1e9,5):'',m.to?'GHz':''],['相對帶寬',m.widthHz&&m.centerHz?fixed(m.widthHz/m.centerHz*100,1):'','%'],['通帶漣波',fixed(m.rippleDb,2),'dB'],...coarse('漣波',fixed(m.rippleDb,2),fixed(m.rippleSeenDb,2)),['通帶回波損耗',fixed(m.returnLossDb),'dB'],...coarse('回波損耗',fixed(m.returnLossDb),fixed(m.returnLossSeenDb)),['平均群延遲',m.delayS===undefined?'':show(m.delayS*1e9),'ns'],['最大帶外抑制',m.rejectionDb===Infinity?'∞':fixed(m.rejectionDb),'dB'],['抑制最大處',m.rejectionHz?show(m.rejectionHz/1e9):'','GHz'],['形狀因子 20/3 dB',show(m.shapeFactor,3),'']];
  const shown=list.filter(r=>r[1]),range=m.flatFrom===undefined?'':`${show(m.flatFrom/1e9,5)} 到 ${show(m.flatTo!/1e9,5)} GHz`;
  this.title(SHAPE[m.shape]+where+wide,(typeof flat==='string'?flat+'，改用通帶中間 80%':range?`漣波、回波損耗與群延遲取 ${range}${asked?'':'（通帶中間 80%，可以自己填）'}`:'')+doubtNote(f.net),act('輸出數值',()=>this.csv(shortName(f.source)+'_濾波器.csv',[['項目','數值','單位'],...shown,...(range?[['漣波的頻率範圍',range.replace(' GHz',''),'GHz']]:[])]),'b-primary'));
  // Above −3 dB again outside the band: ripple of more than 3 dB, or a second pass band. Which, only the reader knows.
  const o=m.outer,again=o?[el('p','b-note b-bad',`曲線在通帶外又回到 −3 dB 以上：最外側是 ${o.from?show(o.from/1e9,5):'檔案開頭'} 到 ${o.to?show(o.to/1e9,5)+' GHz':'檔案結尾'}，中間有 ${o.holes} 段低於 −3 dB。漣波超過 3 dB 的濾波器會這樣，另一個通帶也會。`),el('div','b-opt',el('span','','通帶邊緣'),choice('通帶邊緣',[['near','從最低損耗處往外找'],['far','取最外側']] as const,this.outer?'far':'near',v=>{this.outer=v==='far';this.render()}))]:[];
  const bands=m.shape==='stop'||m.flatFrom===undefined?[]:[this.input('漣波範圍 從',this.low||show(m.flatFrom/1e9,5),'GHz',t=>{this.low=t.trim()}),this.input('漣波範圍 到',this.high||show(m.flatTo!/1e9,5),'GHz',t=>{this.high=t.trim()})];
  refill(this.form,...head,...again,...bands,...shown.map(r=>this.row(...r)));
  const line=(id:string,name:string,color:string,i:number,j:number)=>magnitudeCurve(f.net,i,j,id,name,color),end=f.net.freqHz.at(f.net.freqHz.length-1)!;
  this.draw([line('t','S21',DARK,1,0),line('r','S11',ORANGE,0,0)],m.shape==='all'?[]:[{from:(m.from??f.net.freqHz.at(0)!)/1e9,to:(m.to??end)/1e9,color:m.shape==='stop'?'#d9805f':'#7fae95',text:m.shape==='stop'?'阻帶':'通帶'}],[-m.lossDb-Math.min(100,Math.ceil((Math.min(200,m.rejectionDb??30)+15)/10)*10),undefined],[-m.lossDb-3]);
 }
 /** One resonance: its frequency and Q from all complex points around it. */
 private resonator(f:NetFile,head:HTMLElement[]){
  const one=f.net.ports===1,[i,j]=one?[0,0]:[1,0],name=one?'S11':'S21',asked=this.band(this.from,this.to,f),measured=magnitudeCurve(f.net,i,j,'m',name,DARK);
  head.push(el('div','b-opt',el('span','','一起擬合'),choice('一起擬合',TERMS,this.terms,v=>{this.terms=v;this.render()})));
  const fields=(r?:Resonance)=>[this.input('擬合範圍 從',this.from||(r?show(r.from/1e9,7):''),'GHz',t=>{this.from=t.trim()}),this.input('擬合範圍 到',this.to||(r?show(r.to/1e9,7):''),'GHz',t=>{this.to=t.trim()})];
  let r:Resonance;try{if(typeof asked==='string')throw Error(asked);r=resonance(f.net,asked,this.terms)}catch(e){refill(this.form,...head,...fields());this.title('讀不出共振',plain(e,'請換一個檔案，或自己填共振附近的頻率範圍'));this.draw([measured]);return}
  const q0=r.unloaded,also=[r.line?'一段量測線':'',r.neighbour?'旁邊的共振':''].filter(Boolean).join('、')||'只有共振';
  const list:[string,string,string][]=[['看到的是',SEEN[r.seen],''],['共振頻率',within(r.hz,1e9),'GHz'],['有載 Q（QL）',within(r.loaded),''],['無載 Q（Q0）',q0?within(q0):'讀不出',''],
   ...(r.sides?[['兩側的耦合',r.sides==='measured'?'由兩邊的反射量得':'當作兩側一樣',''] as [string,string,string]]:[]),['一起擬合的',also,''],['用到的點',`${r.count}`,'點'],['點離擬合曲線',show(r.off*100,2),'% 圓的直徑']];
  this.title(`共振 ${ghz(r.hz.value)}，QL ${within(r.loaded)}`,`由共振附近全部的複數點擬合；± 是 95% 範圍，只算進雜訊和「一起擬合」的選擇${asked?'':'　頻率範圍取共振兩側各一個寬度，可以自己填'}`+doubtNote(f.net),act('輸出數值',()=>this.csv(shortName(f.source)+'_共振.csv',[['項目','數值','單位'],...list,['擬合範圍',`${show(r.from/1e9,7)} 到 ${show(r.to/1e9,7)}`,'GHz']]),'b-primary'));
  refill(this.form,...head,...fields(r),...list.map(x=>this.row(...x)));
  const hz=Array.from(f.net.freqHz).filter(x=>x>=r.from&&x<=r.to),fit:Curve={id:'f',name:'擬合',color:ORANGE,xLabel:measured.xLabel,yLabel:measured.yLabel,axis:'left',dash:'5 3',points:hz.map(x=>{const v=r.at(x);return {x:x/1e9,y:20*Math.log10(Math.max(Math.hypot(v.re,v.im),1e-15))}})};
  this.draw([measured,fit],[{from:r.from/1e9,to:r.to/1e9,color:'#7fae95',text:'擬合範圍'}]);
 }
}
