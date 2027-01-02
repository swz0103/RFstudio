import {order} from '../range';
import type {Complex} from '../../../packages/rf-core/complex';
import {finiteQMatchPower,finiteQTwoSectionReflection,losslessLimit,matchBandSummary,refineTwoSection,scanTwoSectionMatch,synthesizeLMatch,synthesizeTwoSectionMatch,tuneTwoSection,twoSectionReflection,twoSectionTolerance,type Element,type LMatch} from '../../../packages/rf-core/l-match';
import {sampleNetworkMatrix} from '../../../packages/rf-core/network-matrix';
import {act,el,refill} from '../dom';
import {matchWithParts,partValue,type MeasuredPart} from '../../../packages/rf-tools/measured-part';
import {mounting,type Mount} from '../../../packages/rf-core/component-model';
import {steps,v} from '../cal/formulas';
import type {BenchHost} from '../host';
import {DARK,fixed,ghz,inOhms,number,ohmNote,ORANGE,plain,show,type NetFile} from './frame';
import {kept} from './kept';
import type {MatchSettings} from '../../../packages/model/tool-settings';
import {GREY,impedance,NetworkTool} from './network-tool';
/** One or two L sections; a missing second section has no parts. */
type Ladder={first:LMatch;second:LMatch};type Sample={hz:number;z?:Complex};
export interface MatchLoad{readonly ohms:Complex;readonly hz:number;readonly z0:number}
const START:MatchSettings={from:'typed',r:'25',x:'0',f:'2.4',z0:'50',sections:'1',lo:'',hi:'',limit:'-10',mid:'',ql:'',qc:'',tol:''};
const box=kept('match','阻抗匹配的設定',START);
export function matchLoad(q:MatchLoad){Object.assign(box.value,{from:'typed',r:String(Number(q.ohms.re.toPrecision(7))),x:String(Number(q.ohms.im.toPrecision(7))),f:String(q.hz/1e9),z0:String(q.z0),lo:'',hi:'',mid:''});box.save()}
const NS='http://www.w3.org/2000/svg',PLACES=['第一段串聯','第一段並聯','第二段串聯','第二段並聯'] as const;
const parts=(q:Ladder):Element[]=>[q.first.series,q.first.shunt,q.second.series,q.second.shunt],scale=(e:Element)=>e.kind==='L'?1e9:1e12,unit=(e:Element)=>e.kind==='L'?'nH':'pF',label=(e:Element)=>`${show(e.value*scale(e),3)} ${unit(e)}`;
/** Parts in the order the signal meets them, from the 50 Ω side to the load. */
const chain=(q:Ladder)=>[q.first,q.second].flatMap((s,i)=>{const a={e:s.series,shunt:false,at:i*2},b={e:s.shunt,shunt:true,at:i*2+1};return s.order==='series-shunt'?[a,b]:[b,a]}).filter(p=>p.e.kind!=='none');
function circuit(q:Ladder):SVGSVGElement{
 const list=chain(q),svg=document.createElementNS(NS,'svg'),step=74,gap=list.at(-1)?.shunt?38:20,w=64+list.length*step+24+gap,y=34;svg.setAttribute('viewBox',`0 0 ${w} 122`);svg.setAttribute('role','img');svg.setAttribute('aria-label',list.map(p=>(p.shunt?'並聯 ':'串聯 ')+label(p.e)).join('，')||'不需要元件');
 let d=`M22 ${y}H40`,text=`<circle cx="18" cy="${y}" r="4"/>`,x=40;
 const coil=(x:number,y:number,down:boolean)=>[0,1,2].map(()=>down?'a5 5 0 0 1 0 10':'a5 5 0 0 1 10 0').join('').replace(/^/,`M${x} ${y}`),ground=(x:number,y:number)=>`M${x-9} ${y}h18M${x-5} ${y+4}h10M${x-2} ${y+8}h4`;
 for(const {e,shunt} of list){const c=x+step/2;
  if(shunt){d+=`M${x} ${y}H${x+step}M${c} ${y}V52`+(e.kind==='L'?coil(c,52,true)+`M${c} 82V94`:`M${c} 52V64M${c-9} 64h18M${c-9} 70h18M${c} 70V94`)+ground(c,94);text+=`<text x="${c+13}" y="71">${label(e)}</text>`}
  else{d+=e.kind==='L'?`M${x} ${y}H${c-15}${coil(c-15,y,false)}M${c+15} ${y}H${x+step}`:`M${x} ${y}H${c-3}M${c-3} ${y-9}v18M${c+3} ${y-9}v18M${c+3} ${y}H${x+step}`;text+=`<text x="${c}" y="${y-15}" text-anchor="middle">${label(e)}</text>`}
  x+=step}
 d+=`M${x} ${y}h${gap}V50M${x+gap-7} 50h14v26h-14zM${x+gap} 76V94`+ground(x+gap,94);
 svg.innerHTML=`<path d="${d}"/>${text}`;svg.classList.add('b-ladder');return svg;
}
export class MatchTool extends NetworkTool{
 private pick=0;private edited:number[]|undefined;private key='';private readonly mounts:Record<string,Mount>={};
 constructor(host:BenchHost,chart:()=>void){super(host,chart)}
 private readonly why=(f:NetFile)=>f.net.ports===1?undefined:'需要一埠檔';
 protected render(){
  const s=box.value,set=(k:keyof MatchSettings)=>(t:string)=>{(s as unknown as Record<string,string>)[k]=t.trim();box.save();this.hz=0},file=s.from==='file',f=file?this.file(this.why):undefined;
  const source=this.option('負載',[['typed','輸入阻抗'],['file','用量測檔']] as const,s.from,k=>{s.from=k;box.save()}),head:HTMLElement[]=[source,...(file?[this.fileRow(this.why,f),...(f?[this.frequency(f.net)]:[])]:[this.input('負載 R',s.r,'Ω',set('r')),this.input('負載 X',s.x,'Ω',set('x')),this.input('頻率',s.f,'GHz',set('f'))]),this.input('要匹配到',s.z0,'Ω',set('z0')),
   this.option('電路',[['1','一段'],['2','兩段，頻帶較寬']] as const,s.sections,k=>{s.sections=k;box.save()})];
  if(file&&!f){refill(this.form,...head);this.title('先選一個 S1P 檔','或改成直接輸入負載阻抗');this.draw([]);return}
  let work:ReturnType<MatchTool['solve']>;
  try{const key=JSON.stringify([s,f?.source.id,f&&this.at(f.net)]);if(key!==this.key){this.key=key;this.pick=0;this.edited=undefined}work=this.once(key,()=>this.solve(f))}
  catch(e){this.refuse('這組數值配不出來',plain(e,'請檢查阻抗和頻率'),...head);return}
  const {load,hz,z0,sweep,lo,hi,limit,answers,least}=work;this.pick=Math.min(this.pick,answers.length-1);
  const fits=(f:NetFile)=>f.net.ports>2?'需要一埠或二埠檔':undefined,base=answers[this.pick].q;let q=base;if(this.edited)try{q=tuneTwoSection(base,this.edited)}catch{this.edited=undefined}
  const ql=s.ql?number(s.ql):Infinity,qc=s.qc?number(s.qc):Infinity,tol=s.tol?number(s.tol):0,used=chain(q).flatMap(p=>{const key='p'+p.at+p.e.kind,f=this.other(key,fits);if(!f)return [];const net=inOhms(f.net);try{const part:MeasuredPart={net,...this.once(`mounting ${f.source.id} ${this.mounts[key]??''}`,()=>mounting(net,this.mounts[key]))};return [{...p,key,f,part}]}catch{return []}}),swapped:(MeasuredPart|undefined)[]=[undefined,undefined,undefined,undefined],real=(ql>0&&ql<Infinity)||(qc>0&&qc<Infinity),bad=!(ql>0)||!(qc>0)?'Q 要大於 0':!(tol>=0&&tol<100)?'容差要在 0 到 100% 之間':'';
  for(const u of used)swapped[u.at]=u.part;
  const response=sweep.map(p=>({hz:p.hz,reflection:p.z?used.length?bad?NaN:matchWithParts(q,swapped,p.z,p.hz,z0,ql,qc)?.reflection??NaN:real&&!bad?finiteQTwoSectionReflection(q,p.z,p.hz,z0,ql,qc):twoSectionReflection(q,p.z,p.hz,z0):NaN})),band=matchBandSummary(response,lo,hi,limit),at=response.reduce((a,b)=>Math.abs(b.hz-hz)<Math.abs(a.hz-hz)?b:a),db=(g:number)=>g>0?20*Math.log10(g):g===0?-120:NaN;
  let toLoad:number|undefined;try{if(!bad)toLoad=used.length?matchWithParts(q,swapped,load,hz,z0,ql,qc)?.toLoad:finiteQMatchPower([q.first,q.second],load,hz,z0,ql,qc).transducerGain}catch{/* The headline then only gives the reflection. */}
  const list=chain(q),worst=band.worstDb===null?'':band.worstDb===-Infinity?'完全匹配':`${fixed(band.worstDb)} dB`,csv=()=>this.csv('阻抗匹配.csv',[['位置','元件','數值','單位','實測檔'],...list.map(p=>[PLACES[p.at],p.e.kind==='L'?'電感':'電容',p.e.value*scale(p.e),unit(p.e),used.find(u=>u.at===p.at)?.f.source.name??'']),[],['頻率 (Hz)','S11 (dB)'],...response.map(r=>[r.hz,Number.isFinite(db(r.reflection))?db(r.reflection):''])]);
  const odd=used.filter(u=>{const m=partValue(u.part,u.shunt?'shunt':'series',hz);return m&&m.kind!==u.e.kind}).map(u=>`　${PLACES[u.at].slice(3)}${u.e.kind==='L'?'電感的檔案在這個頻率是電容':'電容的檔案在這個頻率是電感'}`).join('');
  this.title(`${impedance(load)} Ω 匹配到 ${show(z0)} Ω，用 ${list.length} 個元件`,bad||(least!==undefined&&least>limit?`這個頻帶不管用多少元件，S11 都不能全部低於 ${fixed(least)} dB；`:'')+`${ghz(lo)} 到 ${ghz(hi)} ${worst?'最差 '+worst:'沒有結果'}`+(toLoad===undefined?'':`，${ghz(hz)} 有 ${fixed(toLoad*100)}% 功率到負載`)+odd+ohmNote(...used.map(u=>u.f.net),...(f?[f.net]:[])),act('輸出數值',csv,'b-primary'));
  const choose=el('div','b-answers');answers.forEach((a,i)=>{const b=act('',()=>{this.pick=i;this.edited=undefined;this.render()},'b-answer'+(i===this.pick?' on':''));b.setAttribute('aria-pressed',String(i===this.pick));b.append(el('span','',chain(a.q).map(p=>(p.shunt?'並 ':'串 ')+label(p.e)).join(' → ')||'不需要元件'),el('b','',a.worst===null?'':a.worst===-Infinity?'完全匹配':fixed(a.worst)+' dB'));choose.append(b)});
  const now=parts(q),values=list.map(p=>this.input((s.sections==='1'?PLACES[p.at].slice(3):PLACES[p.at])+(p.e.kind==='L'?'電感':'電容'),show(p.e.value*scale(p.e),5),unit(p.e),t=>{const x=number(t);if(x>0){this.edited=now.map(e=>e.value);this.edited[p.at]=x/scale(p.e)}}));
  const named=(p:typeof list[number])=>(s.sections==='1'?PLACES[p.at].slice(3):PLACES[p.at])+(p.e.kind==='L'?'電感':'電容'),measured=list.flatMap(p=>{
   const key='p'+p.at+p.e.kind,u=used.find(u=>u.key===key),row=el('div','b-opt b-opt-file',el('span','',named(p)),this.otherRow(key,named(p)+'的量測檔',fits,true).lastElementChild as HTMLElement);if(!u)return [row];const m=partValue(u.part,p.shunt?'shunt':'series',hz);
   return [row,this.row(ghz(hz)+' 實測',m?`${show(m.value*scale(m),4)} ${unit(m)}`:'—'),this.row('實測 Q',m?show(m.q,3):'—'),...(u.f.net.ports===2?[this.option('量測時',[['series','串在兩埠之間'],['shunt','並到地'],['one','只用 S11']] as const,u.part.mount,k=>{this.mounts[key]=k})]:[])]});
  const middle=this.input('中間阻抗',s.mid,'Ω',set('mid'));middle.querySelector('input')!.placeholder='自動';middle.title='自動時，四個元件一起調到頻帶內最差的 S11 最小；填了數值時，中心頻率完全匹配';
  const back=this.edited?act('還原算出的數值',()=>{this.edited=undefined;this.render()},'b-link b-accent'):null;
  refill(this.form,circuit(q),...head,el('p','b-opt-head','解答'),choose,el('p','b-opt-head','元件數值'),...values,...(back?[back]:[]),el('p','b-opt-head','換成量測檔'),...measured,...([['電感 Q',s.ql,'ql'],['電容 Q',s.qc,'qc']] as const).map(([n,v,k])=>{const row=this.input(n,v,'',set(k));row.title=`${ghz(hz)} 的 Q。其他頻率：電感的電阻照頻率的平方根變，電容的電阻不變`;return row}),...(used.length?[]:[this.input('元件容差',s.tol,'%',set('tol'))]),el('p','b-opt-head','評估頻帶'),this.input('開始',s.lo||show(lo/1e9,5),'GHz',set('lo')),this.input('結束',s.hi||show(hi/1e9,5),'GHz',set('hi')),this.input('S11 要低於',s.limit,'dB',set('limit')),...(least!==undefined&&least>Math.min(-60,limit)?[this.row('無損耗電路的極限',`${fixed(least)} dB`)]:[]),...(s.sections==='2'?[middle]:[]),
   steps([['先用一個元件把實部調對',v('Q'),' = √',v('R','大'),' / ',v('R','小'),' − 1'],['再用另一個元件抵銷虛部',v('X'),' = ',v('Q'),v('R','小')]],used.length?'換成量測檔的元件用量到的 S 參數計算，其他元件視為理想或照 Q':'元件視為理想，填 Q 之後會算進損耗'));
  const line=(id:string,name:string,color:string,rows:readonly {hz:number;y:number}[],dash?:string)=>({id,name,color,axis:'left' as const,xLabel:'頻率 (GHz)',yLabel:'S11 (dB)',points:rows.map(r=>({x:r.hz/1e9,y:db(r.y)})),...(dash?{dash}:{})});
  const curves=[line('r',used.length?'用實測元件':this.edited?'改過的數值':real?'含損耗':'S11',DARK,response.map(r=>({hz:r.hz,y:r.reflection})))];
  if(this.edited||real||used.length)curves.unshift(line('i','算出的理想值',GREY,sweep.map(p=>({hz:p.hz,y:p.z?twoSectionReflection(base,p.z,p.hz,z0):NaN})),'5 3'));
  if(tol>0&&!bad&&!used.length)try{curves.push(line('t',`容差 ±${show(tol)}% 最差`,ORANGE,twoSectionTolerance(q,sweep,z0,tol).rows.map(r=>({hz:r.hz,y:r.worst})),'5 3'))}catch(e){this.host.report((e as Error).message)}
  this.draw(curves,[{from:lo/1e9,to:hi/1e9,...(band.pass===band.total?{}:{color:'#d9805f'}),text:band.pass===band.total?'頻帶內合格':`${band.pass} / ${band.total} 點合格`}],[Math.max(-60,Math.min(limit-10,Math.floor(((Number.isFinite(at.reflection)?db(at.reflection):0)-3)/10)*10)),0],[limit]);
 }
 private solve(f:NetFile|undefined){
  const s=box.value,z0=number(s.z0),limit=number(s.limit);let load:Complex,hz:number,sweep:Sample[];
  if(f){const n=inOhms(f.net),read=(k:number)=>sampleNetworkMatrix(n,k,'z').value[0][0],k=this.at(f.net);hz=f.net.freqHz.at(k)!;load=read(k);sweep=Array.from(f.net.freqHz,(hz,k)=>{try{return {hz,z:read(k)}}catch{return {hz}}})}
  else{hz=number(s.f)*1e9;load={re:number(s.r),im:number(s.x)};if(!(hz>0))throw Error('頻率要大於 0');if(!(load.re>0)||!Number.isFinite(load.im))throw Error('負載電阻要大於 0');/* No part keeps its reactance: above zero it is a coil, below a capacitor. */sweep=Array.from({length:401},(_,k)=>{const t=.5+k/400;return {hz:hz*t,z:{re:load.re,im:load.im>0?load.im*t:load.im/t}}})}
  if(!(z0>0))throw Error('要匹配到的阻抗要大於 0');if(!(limit<0))throw Error('S11 門檻要小於 0 dB');if(!(load.re>0))throw Error('量測到的電阻不是正的，不能用被動元件匹配');
  const [lo,hi]=order(s.lo?number(s.lo)*1e9:Math.max(sweep[0].hz,hz*.95),s.hi?number(s.hi)*1e9:Math.min(sweep.at(-1)!.hz,hz*1.05));if(!(lo<=hi))throw Error('評估頻帶的結束頻率要大於開始頻率');
  let found:Ladder[];
  if(s.sections==='2'){
   // A chosen impedance in between gives a perfect match at the centre; without one the four values are set for the whole band.
   if(s.mid){const mid=number(s.mid);if(!(mid>0))throw Error('中間阻抗要大於 0');found=synthesizeTwoSectionMatch(z0,load,hz,mid)}
   else{const a=Math.min(z0,load.re),b=Math.max(z0,load.re),{mid}=scanTwoSectionMatch(z0,load,hz,sweep,lo,hi,limit,a,Math.max(b,a*1.01));found=synthesizeTwoSectionMatch(z0,load,hz,mid).map(q=>refineTwoSection(q,sweep,z0,lo,hi))}
  }else found=synthesizeLMatch(z0,load,hz).map(first=>({first,second:{...first,series:{kind:'none',value:0},shunt:{kind:'none',value:0}}}));
  const answers=found.map(q=>{const m=matchBandSummary(sweep.map(p=>({hz:p.hz,reflection:p.z?twoSectionReflection(q,p.z,p.hz,z0):NaN})),lo,hi,limit);return {q,worst:m.worstDb,pass:m.pass}}).sort((a,b)=>b.pass-a.pass||(a.worst??Infinity)-(b.worst??Infinity)).slice(0,6);
  return {load,hz,z0,sweep,lo,hi,limit,answers,...(f||!load.im||!(hi>lo)?{}:{least:20*Math.log10(losslessLimit(load.re,load.im,hz,lo,hi))})};
 }
}
