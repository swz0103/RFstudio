import {cascade,gainRange,type Budget,type Stage} from '../../../packages/rf-tools/budget';
import {act,el,entry,iconAct,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {DARK,fixed,number,ORANGE,plain,show,ToolFrame} from './frame';
import {kept} from './kept';
import type {BudgetRow as Row} from '../../../packages/model/tool-settings';
const START:Row[]=[{name:'濾波器',gain:'-1.5',nf:'1.5',oip3:''},{name:'低雜訊放大器',gain:'20',nf:'1.2',oip3:'30'},{name:'鏡像濾波器',gain:'-2',nf:'2',oip3:''},{name:'混頻器',gain:'-7',nf:'7',oip3:'12'},{name:'中頻放大器',gain:'15',nf:'3',oip3:'32'}];
const box=kept('budget','系統增益與雜訊的設定',{stages:START,bandwidth:'20',temperature:'290'},true);
/** Show another chain, such as the one drawn in a block diagram. */
export function loadBudget(stages:Row[]){box.value.stages=stages;box.save()}
/** Narrowest and widest column, and the names before them. */
const COL=132,WIDE=230,LEFT=54,NS='http://www.w3.org/2000/svg';
/** Gain, noise and linearity of a receiver chain, stage by stage. Every column is one part. */
export class BudgetTool extends ToolFrame{
 private readonly store=box;private readonly chain=el('div','b-chain');private col=COL;
 constructor(host:ConstructorParameters<typeof ToolFrame>[0]){super(host);refill(this.main,this.chain);
  // The parts share the width there is; a field that is being typed in is left alone.
  new ResizeObserver(()=>{if(this.chain.clientWidth&&this.fit()!==this.col&&!this.chain.contains(document.activeElement?.closest('input')??null))this.render()}).observe(this.chain)}
 private fit(){const w=this.chain.clientWidth;return w?Math.max(COL,Math.min(WIDE,Math.floor((w-LEFT-4)/this.store.value.stages.length))):this.col}
 protected render(){
  this.col=this.fit();const s=this.store.value,save=()=>{this.store.save();this.render()},set=(k:'bandwidth'|'temperature')=>(t:string)=>{s[k]=t;this.store.save()};
  let r:Budget|undefined,range:ReturnType<typeof gainRange>|undefined,problem='';
  try{const stages=s.stages.map((x):Stage=>({name:x.name,gainDb:number(x.gain),nfDb:number(x.nf),oip3Dbm:x.oip3.trim()?number(x.oip3):undefined}));if(stages.some(x=>x.oip3Dbm!==undefined&&!Number.isFinite(x.oip3Dbm)))throw Error('OIP3 要是數字，不知道就留空');r=cascade(stages,number(s.bandwidth)*1e6,number(s.temperature));if(s.loss?.trim())range=gainRange(stages,number(s.loss))}catch(e){problem=plain(e,'請把每一格都填上數字')}
  const last=r?.rows[r.rows.length-1],out=act('輸出數值',()=>r&&this.csv('系統增益與雜訊.csv',[['元件','增益 (dB)','雜訊指數 (dB)','OIP3 (dBm)','累積增益 (dB)','累積雜訊 (dB)','累積 IIP3 (dBm)','佔總雜訊 (%)','佔總失真 (%)'],...s.stages.map((x,i)=>[x.name,x.gain,x.nf,x.oip3,r.rows[i].gainDb.toFixed(3),r.rows[i].nfDb.toFixed(3),Number.isFinite(r.rows[i].iip3Dbm)?r.rows[i].iip3Dbm.toFixed(3):'',(r.rows[i].noise*100).toFixed(2),(r.rows[i].distortion*100).toFixed(2)])]),'b-primary');out.disabled=!r;
  const reach=range&&`${fixed(range.low)} 到 ${Number.isFinite(range.high)?'+'+fixed(range.high):'+∞'} dB`;
  this.title(last?`總增益 ${fixed(last.gainDb)} dB，雜訊 ${fixed(last.nfDb,2)} dB`:'這組數值算不出來',problem||(JSON.stringify(s.stages)===JSON.stringify(START)?'範例數值，點數字就能改。':'')+(reach?`各埠回波損耗 ${s.loss!.trim()} dB 時，總增益會差 ${reach}`:'各級之間當作完全匹配'),out);
  const x=this.chain.scrollLeft,row=(name:string,key:keyof Row)=>[el('span','b-chain-label',name),...s.stages.map((q,i)=>{const e=entry(`第 ${i+1} 級${name}`,key==='name'?q.name:q[key].replace('-','−'),t=>{q[key]=key==='name'?t:t.replace('−','-');save()},key!=='name');if(key==='oip3')e.placeholder='—';return e})];
  const share=(name:string,parts:readonly number[])=>{const most=Math.max(...parts);return [el('span','b-chain-label',name),...parts.map(x=>el('span','b-chain-share'+(x===most&&x>0?' most':''),`${fixed(x*100)}%`))]};
  const table=el('div','b-chain-grid',...row('','name'),...row('增益','gain'),...row('雜訊','nf'),...row('OIP3','oip3'),...(r?[...share('佔雜訊',r.rows.map(q=>q.noise)),...(r.rows.some(q=>q.distortion)?share('佔失真',r.rows.map(q=>q.distortion)):[])]:[]),el('span'),...s.stages.map((_,i)=>el('span','b-chain-tools',iconAct('plus',`在第 ${i+1} 級後面加一級`,()=>{s.stages.splice(i+1,0,{name:'新元件',gain:'0',nf:'0',oip3:''});save()}),...(s.stages.length>1?[iconAct('close',`刪除第 ${i+1} 級`,()=>{s.stages.splice(i,1);save()})]:[]))));
  table.style.gridTemplateColumns=`${LEFT}px repeat(${s.stages.length},${this.col}px)`;
  refill(this.chain,table,...(r?[this.stems('累積增益 (dB)',r.rows.map(q=>q.gainDb),DARK,1),this.stems('累積雜訊指數 (dB)',r.rows.map(q=>q.nfDb),ORANGE,2)]:[]));this.chain.scrollLeft=x;
  const before=JSON.stringify(s.stages)===JSON.stringify(START)?box.last():undefined;
  const linear=last&&Number.isFinite(last.iip3Dbm);
  refill(this.form,before&&JSON.stringify(before.stages)!==JSON.stringify(START)?act(`用上次的 ${before.stages.length} 級`,()=>{Object.assign(s,before);save()},'b-link b-accent'):'',this.input('頻寬',s.bandwidth,'MHz',set('bandwidth')),this.input('輸入溫度',s.temperature,'K',set('temperature')),this.input('各埠回波損耗',s.loss??'','dB',t=>{if(t.trim())s.loss=t;else delete s.loss;this.store.save()}),el('p','b-opt-head','整條鏈'),this.row('輸入端雜訊',fixed(r?.floorDbm),'dBm'),this.row('IIP3',linear?fixed(last.iip3Dbm):'',linear?'dBm':''),this.row('OIP3',linear?fixed(last.iip3Dbm+last.gainDb):'',linear?'dBm':''),this.row('無雜散範圍',linear?fixed(r?.sfdrDb):'',linear?'dB':''),...(reach?[this.row('總增益誤差',reach)]:[]),
   steps([['雜訊：前面的增益越大，後面影響越小',v('F'),' = ',v('F','1'),' + ',frac([v('F','2'),' − 1'],[v('G','1')]),' + ',frac([v('F','3'),' − 1'],[v('G','1'),v('G','2')]),' + …'],['線性度：前面的增益越大，後面的級越吃緊',frac(['1'],[v('IIP','總')]),' = ',frac(['1'],[v('IIP','1')]),' + ',frac([v('G','1')],[v('IIP','2')]),' + …']],'OIP3 留空表示不影響線性度。IIP3 是最壞情況：各級的失真同相相加；無雜散範圍指兩個音的三階失真。回波損耗留空表示完全匹配'));
 }
 /** One value per stage, on the same columns as the table above, with its own vertical axis. */
 private stems(name:string,values:readonly number[],color:string,places:number){
  const COL=this.col,svg=document.createElementNS(NS,'svg'),w=LEFT+COL*values.length,h=190,t=34,b=16,lo=Math.min(0,...values),hi=Math.max(0,...values),raw=Math.max(hi-lo,1e-3)/3,p=10**Math.floor(Math.log10(raw)),step=[1,2,5,10].map(m=>m*p).find(v=>v>=raw)!,y0=Math.floor(lo/step)*step,y1=Math.ceil(hi*1.02/step)*step||step,Y=(v:number)=>t+(y1-v)/(y1-y0)*(h-t-b);
  svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.setAttribute('width',String(w));svg.setAttribute('height',String(h));svg.setAttribute('role','img');svg.setAttribute('aria-label',name+'：'+values.map(v=>fixed(v,places)).join('、'));
  let body=`<text x="0" y="14" fill="#171c21" font-size="13" font-weight="600">${name}</text><path d="M${LEFT-6} ${t}V${h-b}" stroke="#8b949d" fill="none"/>`;
  for(let v=y0,i=0;v<=y1+step/2&&i<20;v+=step,i++)body+=`<path d="M${LEFT-6} ${Y(v)}H${w}" stroke="${Math.abs(v)<step/1e3?'#aab2ba':'#e8ecf1'}"/><text x="${LEFT-12}" y="${Y(v)+4}" text-anchor="end" font-size="12" fill="#59636d">${show(v,3)}</text>`;
  values.forEach((v,i)=>{const x=LEFT+COL*(i+.5);body+=`<path d="M${x} ${Y(0)}V${Y(v)}" stroke="${color}" stroke-width="2"/><circle cx="${x}" cy="${Y(v)}" r="5" fill="${color}"/><text x="${x+11}" y="${Y(v)+(v<0?12:-4)}" font-size="14" font-weight="600" fill="#171c21">${fixed(v,places)}</text>`});
  svg.innerHTML=body;return svg;
 }
}
