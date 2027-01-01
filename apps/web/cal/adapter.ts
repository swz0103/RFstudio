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
export interface AdapterInput{/** State files in the project. */readonly states:readonly (readonly [string,string])[];readonly id:string;readonly name:string;readonly check:AdapterCheck;/** Files are corrected with it. */readonly on:boolean;readonly files:readonly Looked[];readonly use:(id:string)=>void}
export const picoseconds=(s:number)=>`${(Math.abs(s)*1e12).toFixed(1)} ps`;
const FATES:Readonly<Record<Fate,string>>={taken:'扣掉轉接頭',right:'原本就對，沒有動',free:'只量反射，不受影響',other:'頻率設定不同，沒有動'};
/** What the calibration of the analyzer left out, how that is known, and the files without it. */
export class AdapterView{
 readonly root=el('div','b-cal-design b-cal-adapter');private readonly head=el('div','b-result-head');private readonly tabs=el('div','b-params b-compare-tabs');private readonly figure:FigureView;private readonly table=el('div','b-compare-table');private readonly form=el('div','b-form');
 private input?:AdapterInput;private look:'gain'|'delay'='gain';private file='';
 constructor(private readonly host:BenchHost,private readonly back:()=>void,/** Opens the chapter that explains this. */private readonly theory:()=>void){this.figure=new FigureView(host);this.tabs.setAttribute('role','group');this.tabs.setAttribute('aria-label','圖上畫什麼');this.root.append(this.head,el('div','b-design-body',el('div','b-design-main',this.tabs,this.figure.root,this.table),this.form))}
 show(q:AdapterInput){this.input=q;this.render()}
 private save(list:readonly Looked[]){
  const q=this.input!,late=picoseconds(q.check.adapter.seconds),used=new Set<string>(),files=list.map(f=>{const stem=f.name.replace(/\.s2p$/i,'').replace(/[\\/:*?"<>|]/g,' ');let name=`${stem}_扣轉接頭.s2p`;for(let k=2;used.has(name.toLowerCase());k++)name=`${stem}_扣轉接頭 ${k}.s2p`;used.add(name.toLowerCase());
   return {name,text:`! 已扣掉校正時漏算的轉接頭（延遲 ${late}），由 ${q.name.replace(/[\r\n]+/g,' ')} 的誤差項算出\n! 原檔 ${f.name.replace(/[\r\n]+/g,' ')}　SHA-256 ${f.id}\n! ${UNPROVEN.adapter}\n`+writeTouchstone(f.judged.network as Network,madeBy)}});
  try{if(files.length===1)download(new Blob([files[0].text],{type:'text/plain'}),files[0].name);else download(new Blob([zipFiles(files.map(f=>({name:f.name,bytes:new TextEncoder().encode(f.text)}))) as BlobPart],{type:'application/zip'}),'扣轉接頭.zip');this.host.report(`已輸出 ${files.length} 個檔案`)}catch(e){this.host.report((e as Error).message)}
 }
 private render(){
  const q=this.input!,a=q.check.adapter,late=picoseconds(a.seconds),two=q.files.filter(f=>f.judged.fate!=='free'),taken=q.files.filter(f=>f.judged.fate==='taken'),usable=!a.none&&!a.odd,done=q.on&&taken.length;
  const [title,note]=a.none?['這份校正沒有漏算轉接頭','正向和反向的誤差項互相對得上，量測檔不用修正。']:a.odd?['這份校正的兩個方向對不上',`${a.odd}，不能當成轉接頭扣掉，所以沒有修正。請在儀器上重新校正。`]:!two.length?[`校正時漏算了 ${late} 的轉接頭`,'放進用這份校正量的二埠檔，需要扣的就會扣掉。']:!taken.length?['量測檔不用修正',`校正時漏算了 ${late} 的轉接頭，但專案裡沒有檔案要扣。`]:done?[`已扣掉漏算的轉接頭，${late}`,'校正做直通時中間接了轉接頭，儀器卻當作直接相接。延遲由校正檔算出，不用填數字；原檔不會改。']:[`漏算了 ${late} 的轉接頭，目前沒有扣掉`,'校正做直通時中間接了轉接頭，儀器卻當作直接相接，所以量測檔是錯的。'];
  refill(this.head,el('div','',el('h1','',title),el('p','b-note'+(a.odd||usable&&taken.length&&!q.on?' b-bad':''),note),el('p','b-note',UNPROVEN.adapter)),el('div','b-actions',act('回到設定',()=>this.back(),'b-link'),...(usable&&taken.length?[q.on?act('不要扣掉',()=>q.use(''),'b-link'):act('扣掉轉接頭',()=>q.use(q.id),'b-primary'),act(taken.length>1?`輸出修正後的 ${taken.length} 個檔`:'輸出修正後的檔案',()=>this.save(taken),q.on?'b-primary':'b-link')]:[])));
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
  const th=(t:string)=>{const h=el('th',t==='怎麼處理'?'b-compare-says':'',t);h.scope='col';return h},beyond=(v:number|undefined)=>v===undefined?'':v<5e-5?'沒有':`${Number((v*100).toPrecision(2))} %`,order:readonly Fate[]=['taken','right','other'];
  const table=el('table','b-methods',el('thead','',el('tr','',...['二埠檔案','原檔超出','扣掉後超出','怎麼處理'].map(th))),el('tbody','',...[...two].sort((x,y)=>order.indexOf(x.judged.fate)-order.indexOf(y.judged.fate)).map(f=>{
   const j=f.judged,name=el('th','',j.gains&&usable?act(f.name,()=>{this.file=f.id;this.look='gain';this.render()},'b-link'):f.name);name.scope='row';return el('tr',f===own&&look==='gain'?'best':'',name,el('td','',beyond(j.before)),el('td','',beyond(j.after)),el('td','b-compare-says',!usable?'不用修正':j.fate==='taken'&&!q.on?'要扣，但關掉了':FATES[j.fate]+(j.follows?'（和其他檔案一樣）':'')));
  })));table.setAttribute('aria-label','每個檔案的處理');
  refill(this.table,...(two.length?[table]:[]),el('p','b-note',two.length?'不會自己出力的元件，出來的能量不可能比進去的多。「超出」是超過 1 的部分，愈小愈對；每個檔案各自判斷，修正過的檔案不會再扣一次。只量反射的檔案不受影響。':'還沒有二埠的量測檔。只量反射的檔案不受影響。'));
  const fact=(name:string,value:string)=>el('div','b-opt',el('span','',name),el('span','',value)),top=q.check.hz.at(q.check.hz.length-1)!/1e9;
  refill(this.form,...(q.states.length>1?[el('div','b-opt',el('span','','校正檔'),choice('校正檔',q.states,q.id,v=>q.use(v)))]:[fact('校正檔',q.name)]),
   ...(a.assumed===undefined?[]:[fact('儀器把直通當作',picoseconds(Math.abs(a.assumed)<5e-14?0:a.assumed))]),...(usable?[fact('漏算的延遲',late),fact(`${Number(top.toPrecision(3))} GHz 的損耗`,`${a.lossDb.toFixed(2).replace('-','−')} dB`),fact('和固定延遲最多差',`${(a.bend*180/Math.PI).toFixed(2)}°`)]:[]),
   adapterSteps(),el('p','b-note','假設轉接頭自己沒有反射、兩個方向相同；它的反射量不到，會留在結果裡。修正後的檔案只用在校正、全部比較和扣焊墊；曲線圖和計算要用時，先輸出再匯入。'),act('完整推導',this.theory,'b-link b-accent'));
 }
}
