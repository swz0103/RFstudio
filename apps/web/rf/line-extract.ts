import {order} from '../range';
import {characterizeLineSweep,MEASURED_LINE_TOLERANCE,type LineSweepRow} from '../../../packages/analysis/line-sweep';
import {reasonOf} from '../../../packages/calibration/workflow';
import {index,type NetworkView} from '../../../packages/model/network';
import {act,refill} from '../dom';
import {exp,frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {BLUE,number,plain,show,type NetFile} from './frame';
import {calm,inside,listed,NetworkTool,stretches} from './network-tool';
const C=299792458,DB=20/Math.LN10;
type Ok=Extract<LineSweepRow,{status:'ok'}>;type View='z'|'eps'|'loss'|'r'|'l'|'g'|'c';
const SHOWN:Record<View,readonly [string,string,(q:Ok)=>number]>={z:['特性阻抗','Ω',q=>q.value.characteristicOhms.re],eps:['等效介電常數','',q=>q.effectivePermittivity],loss:['損耗','dB/cm',q=>q.value.gammaPerM.re*DB/100],r:['串聯電阻','Ω/m',q=>q.value.resistanceOhmsPerM],l:['串聯電感','nH/m',q=>q.value.inductanceHPerM*1e9],g:['並聯電導','mS/m',q=>q.value.conductanceSPerM*1e3],c:['並聯電容','pF/m',q=>q.value.capacitanceFPerM*1e12]};
/** Effective permittivity from the slope of the phase between two lines, or along one. */
function slope(a:NetworkView,b:NetworkView|undefined,length:number):number|undefined{
 let phase=0,last:number|undefined,sw=0,sp=0;const read=(n:NetworkView,k:number)=>{const i=index(n,k,1,0);return n.mask.at(i/2)?Math.atan2(n.data.at(i+1)!,n.data.at(i)!):NaN},rows:[number,number][]=[];
 for(let k=0;k<a.freqHz.length;k++){const p=read(a,k)-(b?read(b,k):0);if(!Number.isFinite(p))continue;if(last!==undefined){let d=p-last;d-=2*Math.PI*Math.round(d/(2*Math.PI));phase+=d}last=p;rows.push([2*Math.PI*a.freqHz.at(k)!,phase])}
 if(rows.length<2)return undefined;const mw=rows.reduce((t,r)=>t+r[0],0)/rows.length,mp=rows.reduce((t,r)=>t+r[1],0)/rows.length;for(const [w,p] of rows){sw+=(w-mw)**2;sp+=(w-mw)*(p-mp)}
 const delay=-sp/sw,e=(delay*C/length)**2;return delay>0&&Number.isFinite(e)?e:undefined;
}
export class LineExtractTool extends NetworkTool{
 private long='';private short='';private low='';private high='';private view:View='z';
 private readonly why=(f:NetFile)=>f.net.ports===2?undefined:'需要二埠檔';
 protected render(){
  const f=this.file(this.why);if(!f){refill(this.form,...(this.files().length?[this.fileRow(this.why,f)]:[]));this.empty('放傳輸線的 S2P 進來','知道長度，就能算出特性阻抗、損耗和介電常數');return}
  const n=f.net,fits=(g:NetFile)=>this.why(g)??(g.source.id===f.source.id?'就是較長的那條':g.net.freqHz.length!==n.freqHz.length||Array.from(n.freqHz).some((x,k)=>x!==g.net.freqHz.at(k))?'頻率點不同':g.net.z0[0].re!==n.z0[0].re?'參考阻抗不同':undefined),b=this.other('short',fits),first=this.fileRow(this.why,f,()=>{this.low=this.high=''});
  first.querySelector('.b-slot-label')!.textContent=b?'較長的線':'傳輸線';
  const L=number(this.long)/1e3,S=b?number(this.short)/1e3:0,delta=L-S,form:HTMLElement[]=[first,this.input('長度',this.long,'mm',t=>{this.long=t.trim();this.low=this.high=''}),this.otherRow('short','較短的線（可不選）',fits,true),...(b?[this.input('較短的長度',this.short,'mm',t=>{this.short=t.trim();this.low=this.high=''})]:[])];
  if(!(L>0)||b&&!(S>0)){this.refuse('輸入線的長度','檔案要先校正到線的兩端；同一種線量兩條不同長度會更準',...form);return}
  if(!(delta>0)){this.refuse('長度對不起來','較長的線要比較短的線長',...form);return}
  const guess=slope(n,b?.net,delta),top=n.freqHz.at(n.freqHz.length-1)!;
  // The range must hold only one whole number of turns at the highest frequency, so long lines get a narrower one.
  const turns=guess?top*delta*Math.sqrt(guess)/C:0,room=Math.min(1.3,1+.4/Math.max(turns,1e-9)),from=this.low?number(this.low):guess?Math.max(1,guess/room**2):1,[lo,hi]=order(from,this.high?number(this.high):guess?Math.max(from*1.0001,guess*room**2):12);
  form.push(this.input('介電常數最小',this.low||show(lo,4),'',t=>{this.low=t.trim()}),this.input('介電常數最大',this.high||show(hi,4),'',t=>{this.high=t.trim()}));
  if(!(lo>0)||!(hi>=lo)){this.refuse('介電常數範圍不對','最大值要大於最小值',...form);return}
  let rows:LineSweepRow[];try{rows=this.once([f.source.id,b?.source.id,L,S,lo,hi].join('|'),()=>Array.from(characterizeLineSweep({longer:n,lengthM:L,...(b?{shorter:{network:b.net,lengthM:S}}:{}),referencePlane:'calibrated-line-ends',phaseVelocityMin:C/Math.sqrt(hi),phaseVelocityMax:C/Math.sqrt(lo),modelTolerance:MEASURED_LINE_TOLERANCE})))}catch(e){this.refuse('算不出傳輸線參數',plain(e,'請檢查長度和檔案'),...form);return}
  const good=rows.filter((r):r is Ok=>r.status==='ok'),sure=good.filter(q=>!q.value.nearHalfWave),pool=sure.length?sure:good,middle=(get:(q:Ok)=>number)=>{const a=pool.map(get).sort((x,y)=>x-y);return a[a.length>>1]};
  if(!good.length){const r=rows[0],why=r.status==='invalid'?r.diagnostic:'';this.refuse('這些頻率都算不出來',/branch|velocity/i.test(why)?'相位對不上介電常數範圍，請檢查長度':/[Mm]odel|symm|recip/.test(why)?'量測不像一條均勻的線，請確認已校正到線的兩端':reasonOf(why),...form);return}
  const marks=rows.map(r=>({hz:r.frequencyHz,r})),lost=stretches(marks,q=>q.r.status!=='ok'),brief=(q:Ok)=>q.value.nearHalfWave&&q.value.gammaPerM.im*delta<Math.PI/2,close=stretches(marks,q=>q.r.status==='ok'&&brief(q.r)),half=stretches(marks,q=>q.r.status==='ok'&&q.r.value.nearHalfWave&&!brief(q.r)),weak=[...close,...half],[name,unit,get]=SHOWN[this.view],at=n.freqHz.at(this.at(n))!,near=good.reduce((x,y)=>Math.abs(y.frequencyHz-at)<Math.abs(x.frequencyHz-at)?y:x),file=shortName(f.source);
  this.title(`特性阻抗 ${show(middle(SHOWN.z[2]),3)} Ω，等效介電常數 ${show(middle(SHOWN.eps[2]),3)}`,[lost.length?`${listed(inside(lost,n))} 沒有結果`:'',close.length?`${listed(inside(close,n))} 線不夠長，誤差較大`:'',half.length?`${listed(inside(half,n))} 接近半波長，誤差較大`:''].filter(Boolean).join('；')||file,
   act('輸出數值',()=>this.csv(file+'_傳輸線.csv',[['頻率 (Hz)','特性阻抗 實部 (Ω)','特性阻抗 虛部 (Ω)','衰減 (Np/m)','相位常數 (rad/m)','等效介電常數','R (Ω/m)','L (H/m)','G (S/m)','C (F/m)','和均勻線的差異','備註'],...rows.map(r=>r.status==='ok'?[r.frequencyHz,r.value.characteristicOhms.re,r.value.characteristicOhms.im,r.value.gammaPerM.re,r.value.gammaPerM.im,r.effectivePermittivity,r.value.resistanceOhmsPerM,r.value.inductanceHPerM,r.value.conductanceSPerM,r.value.capacitanceFPerM,r.value.modelResidual,brief(r)?'線不夠長':r.value.nearHalfWave?'接近半波長':'']:[r.frequencyHz,'','','','','','','','','','','沒有結果'])]),'b-primary'));
  refill(this.form,...form,this.option('畫出',(Object.keys(SHOWN) as View[]).map(k=>[k,SHOWN[k][0]] as const),this.view,k=>{this.view=k}),this.frequency(n),...(['z','eps','loss','r','l','g','c'] as const).map(k=>this.row(SHOWN[k][0],show(SHOWN[k][2](near)),SHOWN[k][1])),
   steps(b?[['兩條線相除，只留下長度差',v('T','長'),v('T','短','−1'),' = ',v('A'),v('L'),v('A','','−1'),' ,  ',v('λ'),' = ',exp('±γΔℓ')],['相位給介電常數，幅度給損耗',v('γ'),' = ',v('α'),' + j',v('β'),' ,  ',v('ε','eff'),' = (',v('c'),v('β'),' / ',v('ω'),')²']]:[['由 ABCD 得到傳播常數與阻抗',v('A'),' = cosh ',v('γℓ'),' ,  ',v('Z','c'),' = √',frac([v('B')],[v('C')])],['相位給介電常數，幅度給損耗',v('γ'),' = ',v('α'),' + j',v('β'),' ,  ',v('ε','eff'),' = (',v('c'),v('β'),' / ',v('ω'),')²']]));
  this.draw([{id:'l',name,color:BLUE,axis:'left',xLabel:'頻率 (GHz)',yLabel:name+(unit?` (${unit})`:''),points:rows.map(r=>({x:r.frequencyHz/1e9,y:r.status==='ok'?get(r):NaN}))}],[...lost.map(q=>({...q,color:'#c2352b',text:'沒有結果'})),...weak.map(q=>({...q,color:'#e8a317',text:'誤差較大'}))],calm(pool.map(get)));
 }
}
