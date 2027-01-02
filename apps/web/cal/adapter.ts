import type {AdapterCheck,Fate,Judged} from '../../../packages/calibration/adapter';
import type {Network} from '../../../packages/model/network';
import {benchPalette} from '../../../packages/model/origin-style';
import {writeTouchstone} from '../../../packages/project/touchstone-writer';
import {zipFiles} from '../../../packages/chart/export';
import {download} from '../browser/export';
import {act,choice,el,refill} from '../dom';
import {UNPROVEN} from '../unproven';
import type {BenchHost} from '../host';
import {madeBy} from '../program';
import {FigureView} from './figure-view';
import {adapterSteps} from './formulas';
/** A file of the project with what the calibration of the analyzer says about it. */
export interface Looked{readonly id:string;readonly name:string;readonly judged:Judged}
export interface AdapterInput{/** State files in the project. */readonly states:readonly (readonly [string,string])[];readonly id:string;readonly name:string;readonly check:AdapterCheck;/** Files are corrected with it. */readonly on:boolean;readonly files:readonly Looked[];readonly use:(id:string)=>void;
 /** Where the switch terms come from: nowhere, two files, or another calibration, by its id. */readonly ends:{readonly from:string;/** Why they are not used. */readonly problem?:string|undefined;readonly others:readonly (readonly [string,string])[];readonly choose:(from:string)=>void;readonly fields:()=>HTMLElement[]}}
export const picoseconds=(s:number)=>{const v=Math.abs(s)*1e12;return `${v>=10||v<5e-4?v.toFixed(1):v.toPrecision(2)} ps`};
/** What was forgotten, in one number: its delay, or its loss when it has next to no delay. */
export const missing=(a:AdapterCheck['adapter'])=>Math.abs(a.seconds)<5e-14&&Math.abs(a.lossDb)>=.05?`${a.lossDb.toFixed(1).replace('-','−')} dB`:picoseconds(a.seconds);
/** A thru that was longer than the analyzer took it for was left out; a shorter one was counted too long. */
export const leftOut=(a:{readonly seconds:number})=>a.seconds<0?'多算':'漏算';
const FATES:Readonly<Record<Fate,string>>={taken:'扣掉轉接頭',right:'原本就對，沒有動',free:'只量反射，不受影響',unclear:'看不出來，沒有動',other:'頻率設定不同，沒有動'};
const share=(v:number)=>v<1e-6?'0%':`${Number((v*100).toPrecision(2))}%`,degrees=(v:number)=>{const d=v*180/Math.PI;return d<.01?'小於 0.01°':`${Number(d.toPrecision(d<100?2:3))}°`};
/** What the calibration of the analyzer left out, how that is known, and the files without it. */
export class AdapterView{
 readonly root=el('div','b-cal-design b-cal-adapter');private readonly head=el('div','b-result-head');private readonly tabs=el('div','b-params b-compare-tabs');private readonly figure:FigureView;private readonly table=el('div','b-compare-table');private readonly form=el('div','b-form');
 private input?:AdapterInput;private look:'gain'|'delay'='gain';private file='';
 constructor(private readonly host:BenchHost,private readonly back:()=>void,/** Opens the chapter that explains this. */private readonly theory:()=>void){this.figure=new FigureView(host);this.tabs.setAttribute('role','group');this.tabs.setAttribute('aria-label','圖上畫什麼');this.root.append(this.head,el('div','b-design-body',el('div','b-design-main',this.tabs,this.figure.root,this.table),this.form))}
 show(q:AdapterInput){this.input=q;this.render()}
 private save(list:readonly Looked[]){
  const q=this.input!,late=picoseconds(q.check.adapter.seconds),used=new Set<string>(),files=list.map(f=>{const stem=f.name.replace(/\.s2p$/i,'').replace(/[\\/:*?"<>|]/g,' ');let name=`${stem}_扣轉接頭.s2p`;for(let k=2;used.has(name.toLowerCase());k++)name=`${stem}_扣轉接頭 ${k}.s2p`;used.add(name.toLowerCase());
   return {name,text:`! 已扣掉校正時${leftOut(q.check.adapter)}的轉接頭（延遲 ${late}），由 ${q.name.replace(/[\r\n]+/g,' ')} 的誤差項${q.check.adapter.whole?'和切換項':''}算出${q.check.adapter.whole?`；轉接頭的反射也扣掉了，最大 ${share(Math.max(...q.check.adapter.whole.reflects))}`:'，當作轉接頭沒有反射'}\n! 原檔 ${f.name.replace(/[\r\n]+/g,' ')}　SHA-256 ${f.id}\n! ${UNPROVEN.adapter}\n`+writeTouchstone(f.judged.network as Network,madeBy)}});
  try{if(files.length===1)download(new Blob([files[0].text],{type:'text/plain'}),files[0].name);else download(new Blob([zipFiles(files.map(f=>({name:f.name,bytes:new TextEncoder().encode(f.text)}))) as BlobPart],{type:'application/zip'}),'扣轉接頭.zip');this.host.report(`已輸出 ${files.length} 個檔案`)}catch(e){this.host.report((e as Error).message)}
 }
 private render(){
  const q=this.input!,a=q.check.adapter,late=picoseconds(a.seconds),much=missing(a),two=q.files.filter(f=>f.judged.fate!=='free'),taken=q.files.filter(f=>f.judged.fate==='taken'),unclear=q.files.some(f=>f.judged.fate==='unclear'),usable=!a.none&&!a.odd,done=q.on&&taken.length;
  const word=leftOut(a),why=a.seconds<0?'校正做直通時，儀器把直通當得比實際長。':'校正做直通時中間接了轉接頭，儀器卻當作直接相接。';
  const [title,note]=a.odd?['這份校正算不出轉接頭',`${a.odd}，不能證明哪個對，所以沒有修正。`]:a.none?['這份校正沒有漏算轉接頭',`找不到漏算的延遲或損耗。正向和反向的誤差項最多差 ${share(a.apart)}；差很多時是校正本身有問題，要在儀器上重新校正。`]:!two.length?[`校正時${word}了 ${much} 的轉接頭`,'放進用這份校正量的二埠檔，需要扣的就會扣掉。']:unclear?[`正向和反向差 ${much}`,'從檔案看不出要不要扣，所以沒有動。很小的延遲可能只是校正件本身的誤差；確定做直通時多接了東西，才按「扣掉轉接頭」。']:!taken.length?['量測檔不用修正',`校正時${word}了 ${much} 的轉接頭，但專案裡沒有檔案要扣。`]:done?[`已扣掉${word}的轉接頭，${much}`,why+'延遲和損耗由校正檔算出，不用填數字；原檔不會改。']:[`${word}了 ${much} 的轉接頭，目前沒有扣掉`,why+'所以量測檔是錯的。'];
  refill(this.head,el('div','',el('h1','',title),el('p','b-note'+(a.odd||usable&&taken.length&&!q.on?' b-bad':''),note),el('p','b-note',UNPROVEN.adapter)),el('div','b-actions',act('回到設定',()=>this.back(),'b-link'),...(usable&&unclear?[act('扣掉轉接頭',()=>q.use(q.id),'b-link')]:[]),...(usable&&taken.length?[q.on?act('不要扣掉',()=>q.use(''),'b-link'):act('扣掉轉接頭',()=>q.use(q.id),'b-primary'),act(taken.length>1?`輸出修正後的 ${taken.length} 個檔`:'輸出修正後的檔案',()=>this.save(taken),q.on?'b-primary':'b-link')]:[])));
  const own=two.find(f=>f.id===this.file&&f.judged.gains)??two.find(f=>f.judged.gains),look=own?this.look:'delay';
  refill(this.tabs,...(own?([['gain','出來 ÷ 進去'],['delay','轉接頭的相位']] as const):[]).map(([k,t])=>{const b=act(t,()=>{this.look=k;this.render()},'b-param');b.setAttribute('aria-pressed',String(k===look));if(k===look)b.style.setProperty('--c',benchPalette[0]);return b}));
  if(look==='gain'&&own){
   const g=own.judged.gains!,line=(id:string,name:string,color:string,y:readonly number[])=>({id,name,color,xLabel:'頻率 (GHz)',yLabel:'出來 ÷ 進去（最大）',axis:'left' as const,points:g.hz.map((f,k)=>({x:f/1e9,y:y[k]}))});
   this.figure.show([line('a0','原檔　'+own.name,benchPalette[0],g.before),line('a1','扣掉轉接頭',benchPalette[1],g.after)],[],[undefined,undefined],[1]);
  }else{
   const hz=Array.from(q.check.hz),line=(id:string,name:string,color:string,y:(k:number)=>number,more={})=>({id,name,color,...more,xLabel:'頻率 (GHz)',yLabel:'相位 (°)',axis:'left' as const,points:hz.map((f,k)=>({x:f/1e9,y:y(k)}))}),pure=(k:number)=>-360*hz[k]*a.seconds;
   const real=(k:number)=>{const p=pure(k),d=Math.atan2(a.t[2*k+1],a.t[2*k])*180/Math.PI-p;return p+d-360*Math.round(d/360)};
   this.figure.show(usable?[line('d0','由校正檔算出',benchPalette[0],real),line('d1',`固定延遲 ${late}`,benchPalette[1],pure,{dash:'6 4'})]:[line('d0','由校正檔算出',benchPalette[0],real)]);
  }
  const th=(t:string)=>{const h=el('th',t==='怎麼處理'?'b-compare-says':'',t);h.scope='col';return h},beyond=(v:number|undefined)=>v===undefined?'':v<5e-5?'沒有':share(v),order:readonly Fate[]=['taken','unclear','right','other'];
  const table=el('table','b-methods',el('thead','',el('tr','',...['二埠檔案','原檔兩個方向差','扣掉後','原檔超出','扣掉後超出','扣掉前後最多差','怎麼處理'].map(th))),el('tbody','',...[...two].sort((x,y)=>order.indexOf(x.judged.fate)-order.indexOf(y.judged.fate)).map(f=>{
   const j=f.judged,name=el('th','',j.gains&&usable?act(f.name,()=>{this.file=f.id;this.look='gain';this.render()},'b-link'):f.name);name.scope='row';return el('tr',f===own&&look==='gain'?'best':'',name,...[0,1].map(i=>el('td','',j.uneven?share(j.uneven[i]):'')),el('td','',beyond(j.before)),el('td','',beyond(j.after)),el('td','',j.change===undefined?'':share(j.change)),el('td','b-compare-says',!usable?'不用修正':j.fate==='taken'&&!q.on?'要扣，但關掉了':FATES[j.fate]+(j.follows?'（和其他檔案一樣）':'')));
  })));table.setAttribute('aria-label','每個檔案的處理');
  refill(this.table,...(two.length?[table]:[]),el('p','b-note',two.length?'每個檔案各自判斷要不要扣。先看兩個方向：一般的元件 S21 和 S12 相同，扣對了會更接近，扣錯了會差更多。看不出來時再看能量：不會放大的元件，出來的不可能比進去的多，「超出」是超過 1 的部分，選超出較小的那個。兩種都看不出來的，跟其他檔案一樣處理。修正過的不會再扣一次。只量反射的檔案不受影響。':'還沒有二埠的量測檔。只量反射的檔案不受影響。'));
  const fact=(name:string,value:string)=>el('div','b-opt',el('span','',name),el('span','',value)),top=q.check.hz.at(q.check.hz.length-1)!/1e9;
  refill(this.form,...(q.states.length>1?[el('div','b-opt',el('span','','校正檔'),choice('校正檔',q.states,q.id,v=>q.use(v)))]:[fact('校正檔',q.name)]),
   ...(a.assumed===undefined?[]:[fact('儀器把直通當作',picoseconds(Math.abs(a.assumed)<5e-14?0:a.assumed))]),...(usable?[fact(word+'的延遲',late),fact(`${Number(top.toPrecision(3))} GHz 的損耗`,`${a.lossDb.toFixed(2).replace('-','−')} dB`),fact('和固定延遲最多差',degrees(a.bend)),fact('正負號相反時會差',degrees(a.flip)),...(a.whole?a.whole.reflects.map((v,p)=>fact(`轉接頭的反射，埠 ${p+1}`,`最大 ${share(v)}`)):[fact('另一個解要的負載反射',`${Number(a.other.toPrecision(2))}　（最多只能 1）`),fact('轉接頭每反射 1%',`穿透多差 ${share(a.reflect/100)}`)])]:[]),
   el('div','b-opt',el('span','','切換項'),choice('切換項',[['none','沒有'],['files','兩個量測檔'],...q.ends.others],q.ends.from,v=>q.ends.choose(v))),...(q.ends.from==='files'?[el('div','b-opt-files',...q.ends.fields())]:[]),...(q.ends.problem?[el('p','b-note b-bad',`${q.ends.problem}，切換項沒有用上`)]:[]),
   el('p','b-note',a.whole?'轉接頭的反射也算進去了，只假設它兩個方向相同。切換項要用同一台儀器、同樣的設定量；正向和反向放反，會比不選更差。':'轉接頭當作沒有反射，兩個方向相同。它實際反射多少，修正後的值大約就差多少：反射 5% 大約差 5%。有切換項的量測檔，或同一台儀器另一份沒有漏算的校正檔，在上面選進來，反射會一起算。'),
   adapterSteps(!!a.whole),el('p','b-note','找轉接頭的算法是本程式自行推導的，每一步寫在「完整推導」。修正後的檔案只用在校正、方法比較和扣焊墊；曲線圖和計算要用時，先輸出再匯入。'),act('完整推導',this.theory,'b-link b-accent'));
 }
}
