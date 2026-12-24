import {reasonOf} from '../../../../packages/calibration/workflow';
import {csvCell} from '../../../../packages/format/csv';
import {mixedModeFourPort,reorderFourPort,sampleScattering} from '../../../../packages/rf-core/network-matrix';
import {act,el} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {plain,show,type NetFile} from './frame';
import {floor,NetworkTool,rowValues,trace,type Row} from './network-tool';
const MODES=['d1','d2','c1','c2'] as const,PLACES=['左 ＋','左 −','右 ＋','右 −'] as const;
/** Sdc21: the wave out is differential on side 2, the wave in is common on side 1. */
const name=(i:number,j:number)=>`S${MODES[i][0]}${MODES[j][0]}${MODES[i][1]}${MODES[j][1]}`;
export class MixedModeTool extends NetworkTool{
 private order=[0,1,2,3];private readonly shown=new Set(['1,0','0,0']);
 private readonly why=(f:NetFile)=>f.net.ports===4?undefined:'需要四埠檔';
 protected render(){
  const f=this.file(this.why);if(!f){this.form.replaceChildren(...(this.files().length?[this.fileRow(this.why,f)]:[]));this.empty('先匯入 S4P 檔','單端的量測換成差模與共模');return}
  const n=f.net,z0=n.z0[0].re,base=shortName(f.source),ports=this.order.map(p=>p+1),text=`左 ＋${ports[0]} −${ports[1]}，右 ＋${ports[2]} −${ports[3]}`;
  // Choosing a port that is already used swaps the two, so every port is always used once.
  const pairs=PLACES.map((p,i)=>this.option(p,[0,1,2,3].map(k=>[String(k),`埠 ${k+1}`] as const),String(this.order[i]),k=>{const at=this.order.indexOf(Number(k));[this.order[at],this.order[i]]=[this.order[i],this.order[at]]}));
  let mixed:Row[],single:Row[];
  try{({mixed,single}=this.once(f.source.id+'|'+this.order.join(),()=>{const mixed:Row[]=[],single:Row[]=[];for(let k=0;k<n.freqHz.length;k++){const hz=n.freqHz.at(k)!;try{const s=sampleScattering(n,k).value;mixed.push({hz,s:mixedModeFourPort(s,z0,this.order).value});single.push({hz,s:reorderFourPort(s,this.order)})}catch(e){mixed.push({hz,reason:reasonOf(e)});single.push({hz})}}return {mixed,single}}))}
  catch(e){this.refuse('換不成差模與共模',plain(e,'請換一個檔案'),this.fileRow(this.why,f));return}
  // The file for the project holds what a chart needs; the exported one keeps the exact complex values.
  const all=MODES.flatMap((_,i)=>MODES.map((_,j)=>[i,j] as const)),table=()=>([['頻率 (GHz)',...all.map(([i,j])=>name(i,j)+' (dB)')],...mixed.map(r=>[r.hz/1e9,...all.map(([i,j])=>r.s?20*Math.log10(Math.max(Math.hypot(r.s[i][j].re,r.s[i][j].im),1e-15)):'')])] as (string|number)[][]).map(r=>r.map(csvCell).join(',')).join('\r\n');
  this.title('差模與共模',this.lost(mixed)||`${text}　差模 ${show(2*z0)} Ω，共模 ${show(z0/2)} Ω`,this.keep(base+'_差模共模.csv',table),act('輸出重排的 S4P',()=>this.write(base+'_重排.s4p',()=>this.touchstone(single,4,z0,`埠序 ${ports.join(':')}`)),'b-link'),
   act('輸出數值',()=>this.csv(base+'_差模共模.csv',[['頻率 (Hz)',...all.flatMap(([i,j])=>[name(i,j)+' 實部',name(i,j)+' 虛部'])],...mixed.map(r=>[r.hz,...all.flatMap(([i,j]):(string|number)[]=>r.s?[r.s[i][j].re,r.s[i][j].im]:['',''])])]),'b-primary'));
  this.form.replaceChildren(this.fileRow(this.why,f),el('p','b-opt-head','實際接線'),...pairs,el('p','b-opt-head','顯示'),this.chips(all.map(([i,j])=>[`${i},${j}`,name(i,j)] as const),this.shown,4),
   steps([['兩條線相減是差模，相加是共模',v('a','d'),' = ',frac([v('a','+'),' − ',v('a','−')],['√2']),' ,  ',v('a','c'),' = ',frac([v('a','+'),' + ',v('a','−')],['√2'])],['整個矩陣一起換',v('S','差共模'),' = ',v('M'),v('S'),v('M','','T')]],'d 是差模，c 是共模；1 在左，2 在右'));
  const curves=[...this.shown].map(key=>{const [i,j]=key.split(',').map(Number);return trace(key,name(i,j),this.tint(this.shown,key),'db',rowValues(mixed,i,j))});this.draw(curves,this.strip(mixed),floor(curves));
 }
}
