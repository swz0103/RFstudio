import {characterizeLine,slopePermittivity,type LineResult,type LineRow} from '../../../packages/analysis/line-sweep';
import {alike} from '../../../packages/analysis/two-port-workspace';
import {reasonOf} from '../../../packages/calibration/workflow';
import {act,refill} from '../dom';
import {exp,frac,steps,v,type Step} from '../cal/formulas';
import {shortName} from '../files';
import {changed} from './cascade';
import {DARK,number,plain,show,type NetFile} from './frame';
import {GREY,calm,inside,listed,NetworkTool,stretches} from './network-tool';
const DB=20/Math.LN10;
type Ok=Extract<LineRow,{status:'ok'}>;type View='z'|'eps'|'loss'|'r'|'l'|'g'|'c';
/** Name, unit, value, and whether it needs files corrected up to the line. */
const SHOWN:Record<View,readonly [string,string,(q:Ok)=>number,boolean]>={z:['特性阻抗','Ω',q=>q.line?.ohms.re??NaN,true],eps:['等效介電常數','',q=>q.effectivePermittivity,false],loss:['損耗','dB/cm',q=>q.gammaPerM.re*DB/100,false],r:['串聯電阻','Ω/m',q=>q.line?.resistance??NaN,true],l:['串聯電感','nH/m',q=>(q.line?.inductance??NaN)*1e9,true],g:['並聯電導','mS/m',q=>(q.line?.conductance??NaN)*1e3,true],c:['並聯電容','pF/m',q=>(q.line?.capacitance??NaN)*1e12,true]};
const WEAK={short:'線不夠長','half-wave':'長度差接近半波長'} as const;
export class LineExtractTool extends NetworkTool{
 private long='';private short='';private about='';private ends:'line'|'connectors'='line';private view:View='z';
 private readonly why=(f:NetFile)=>f.net.ports===2?undefined:'需要二埠檔';
 protected render(){
  const f=this.file(this.why);if(!f){this.empty('放傳輸線的 S2P 進來','知道長度，就能算出特性阻抗、損耗和介電常數');return}
  const fits=(g:NetFile)=>this.why(g)??(g.source.id===f.source.id?'就是較長的那條':undefined),b=this.other('short',fits),first=this.fileRow(this.why,f,()=>{this.about=''});
  first.querySelector('.b-slot-label')!.textContent=b?'較長的線':'傳輸線';
  let both:ReturnType<typeof alike>|undefined;if(b)try{both=alike([f.net,b.net])}catch(e){this.refuse('兩條線不能一起算',plain(e,'請檢查兩個檔案'),first,this.otherRow('short','較短的線（可不選）',fits,true));return}
  const n=both?.nets[0]??f.net,brief=both?.nets[1],was=both?changed(both,k=>k?'較短的線':'較長的線'):'',L=number(this.long)/1e3,S=b?number(this.short)/1e3:0,delta=L-S,form:HTMLElement[]=[first,this.input('長度',this.long,'mm',t=>{this.long=t.trim();this.about=''}),this.otherRow('short','較短的線（可不選）',fits,true),...(b?[this.input('較短的長度',this.short,'mm',t=>{this.short=t.trim();this.about=''}),this.option('檔案校正到',[['line','線的兩端'],['connectors','接頭還在裡面']] as const,this.ends,k=>{this.ends=k})]:[])];
  if(!(L>0)||b&&!(S>0)){this.refuse('輸入線的長度',b?'兩個檔案都填線的長度；接頭還在檔案裡也可以，只是沒有阻抗':'檔案要先校正到線的兩端；沒有校正時，再選一條同種、較短的線',...form);return}
  if(!(delta>0)){this.refuse('長度對不起來','較長的線要比較短的線長',...form);return}
  const calibrated=!b||this.ends==='line',guess=slopePermittivity(n,brief,delta),about=this.about?number(this.about):guess;
  form.push(this.input('等效介電常數約',this.about||(guess?show(guess,4):''),'',t=>{this.about=t.trim()}));
  if(!(about!>0)){this.refuse('輸入大約的等效介電常數',guess||this.about?'要大於 0':'相位沒有隨頻率落後，請確認檔案是一條線',...form);return}
  let result:LineResult;try{result=this.once([f.source.id,b?.source.id,L,S,about,calibrated].join('|'),()=>characterizeLine({longer:n,lengthM:L,...(brief?{shorter:{network:brief,lengthM:S}}:{}),calibratedEnds:calibrated,permittivity:about!}))}catch(e){this.refuse('算不出傳輸線參數',plain(e,'請檢查長度和檔案'),...form);return}
  const {rows,law}=result,good=rows.filter((r):r is Ok=>r.status==='ok'),sure=good.filter(q=>!q.weak),pool=sure.length?sure:good,middle=(get:(q:Ok)=>number)=>{const a=pool.map(get).sort((x,y)=>x-y);return a[a.length>>1]};
  if(!good.length){const r=rows[0];this.refuse('這些頻率都算不出來',reasonOf(r.status==='invalid'?r.diagnostic:''),...form);return}
  const views=(Object.keys(SHOWN) as View[]).filter(k=>law||!SHOWN[k][3]);if(!views.includes(this.view))this.view='eps';
  const marks=rows.map(r=>({hz:r.frequencyHz,r})),lost=stretches(marks,q=>q.r.status!=='ok'),weak=(['short','half-wave'] as const).map(k=>[WEAK[k],stretches(marks,q=>q.r.status==='ok'&&q.r.weak===k)] as const).filter(q=>q[1].length),[name,unit,get]=SHOWN[this.view],at=n.freqHz.at(this.at(n))!,near=good.reduce((x,y)=>Math.abs(y.frequencyHz-at)<Math.abs(x.frequencyHz-at)?y:x),file=shortName(f.source);
  // Below zero in the digits shown. A dielectric gives no energy back, so what is left is either of the two reasons named. Half of the third
  // decimal is our own limit: it decides about this note only (docs/DERIVATIONS.md).
  const negative=law&&law.rawLossTangent<-.0005;
  this.title((law?`特性阻抗 ${show(middle(SHOWN.z[2]),3)} Ω，`:'')+`等效介電常數 ${show(middle(SHOWN.eps[2]),3)}`,[lost.length?`${listed(inside(lost,n))} 沒有結果`:'',negative?`介質損耗量成負的（tan δ ${show(law.rawLossTangent,2)}）：接頭還在檔案裡，或校正誤差比介質損耗大`:'',...weak.map(([t,s])=>`${listed(inside(s,n))} ${t}，誤差較大`),was].filter(Boolean).join('；')||file,
   act('輸出數值',()=>this.csv(file+'_傳輸線.csv',[['頻率 (Hz)',...(law?['特性阻抗 實部 (Ω)','特性阻抗 虛部 (Ω)']:[]),'衰減 (Np/m)','相位常數 (rad/m)','等效介電常數',...(law?['R (Ω/m)','L (H/m)','G (S/m)','C (F/m)','只看這個頻率的阻抗 實部 (Ω)','只看這個頻率的阻抗 虛部 (Ω)']:[]),'和均勻線的差異','備註'],...rows.map(r=>r.status==='ok'?[r.frequencyHz,...(law?[r.line!.ohms.re,r.line!.ohms.im]:[]),r.gammaPerM.re,r.gammaPerM.im,r.effectivePermittivity,...(law?[r.line!.resistance,r.line!.inductance,r.line!.conductance,r.line!.capacitance,r.seenOhms?.re??'',r.seenOhms?.im??'']:[]),r.modelResidual,r.weak?WEAK[r.weak]:'']:[r.frequencyHz,...Array<string>(law?12:4).fill(''),'沒有結果'])]),'b-primary'));
  const how:Step[]=[...(b?[['兩條線相除，只留下長度差',v('T','長'),v('T','短','−1'),' = ',v('X'),v('L'),v('X','','−1'),' ,  ',v('λ'),' = ',exp('±γΔℓ')] as Step]:[['由 ABCD 得到傳播常數',v('A'),' = cosh ',v('γℓ'),' ,  ',v('B'),v('C'),' = sinh² ',v('γℓ')] as Step]),['相位給介電常數，幅度給損耗',v('γ'),' = ',v('α'),' + j',v('β'),' ,  ',v('ε','eff'),' = (',v('c'),v('β'),' / ',v('ω'),')²'],
   ...(law?[['所有頻率的並聯導納合成一條介電曲線',v('γ'),'√',frac([v('C')],[v('B')]),' → ',v('Y'),' = j',v('ω'),'[',v('a'),' − ',v('b'),' ln(j',v('ω'),'/',v('ω','0'),')]'] as Step,['阻抗由傳播常數除以它',v('Z','c'),' = ',frac([v('γ')],[v('Y')])] as Step]:[])];
  refill(this.form,...form,this.option('畫出',views.map(k=>[k,SHOWN[k][0]] as const),this.view,k=>{this.view=k}),this.frequency(n),...views.map(k=>this.row(SHOWN[k][0],show(SHOWN[k][2](near)),SHOWN[k][1])),...(law?[this.row('介質損耗 tan δ',show(law.lossTangent,3),''),this.row('各頻率讀值的起伏',show(law.misfit*100,2),'%')]:[]),steps(how));
  // What every frequency says by itself lies behind the line that was made of all of them.
  const each=this.view==='z'&&law?[{id:'e',name:'只看各頻率',color:GREY,axis:'left' as const,xLabel:'頻率 (GHz)',yLabel:'特性阻抗 (Ω)',points:rows.map(r=>({x:r.frequencyHz/1e9,y:r.status==='ok'&&!r.weak?r.seenOhms?.re??NaN:NaN}))}]:[];
  this.draw([...each,{id:'l',name,color:DARK,axis:'left',xLabel:'頻率 (GHz)',yLabel:name+(unit?` (${unit})`:''),points:rows.map(r=>({x:r.frequencyHz/1e9,y:r.status==='ok'?get(r):NaN}))}],[...lost.map(q=>({...q,color:'#c2352b',text:'沒有結果'})),...weak.flatMap(([,s])=>s.map(q=>({...q,color:'#e8a317',text:'誤差較大'})))],calm(pool.map(get)));
 }
}
