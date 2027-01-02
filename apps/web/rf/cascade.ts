import {alike,connectionRows} from '../../../packages/analysis/two-port-workspace';
import {reasonOf} from '../../../packages/calibration/workflow';
import type {NetworkView} from '../../../packages/model/network';
import {reorderFourPort} from '../../../packages/rf-core/network-matrix';
import {act,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {DARK,GREEN,number,ORANGE,plain,RED,show,type NetFile} from './frame';
import {asNetwork,floor,GREY,netValues,NetworkTool,PURPLE,QUANTITIES,rowValues,sName,trace,type Quantity,type Row} from './network-tool';
const same=(a:NetworkView,b:NetworkView)=>a.ports!==b.ports?'埠數不同':undefined;
/** What was done to files with another reference or other frequencies before they were put together. */
export const changed=(q:ReturnType<typeof alike>,name:(k:number)=>string)=>[...q.from.flatMap((z,k)=>z===undefined?[]:[`${name(k)}由 ${show(z)} Ω 換成 ${show(q.ohms)} Ω`]),...(q.dropped?[`只用共同的 ${q.nets[0].freqHz.length} 個頻率`]:[])].join('，');
/** Networks one after another. */
export class CascadeTool extends NetworkTool{
 protected get single(){return true}
 private count=2;private order:'12'|'13'='12';private view:Quantity='db';private readonly shown=new Set(['1,0','0,0']);
 private readonly why=(f:NetFile)=>f.net.ports===2||f.net.ports===4?undefined:'需要二埠或四埠檔';
 protected render(){
  const f=this.file(this.why);if(!f){this.empty('放要串接的 S2P 進來','依序接起來，算出整條的特性');return}
  const n=f.net,p=n.ports,fits=(g:NetFile)=>this.why(g)??same(n,g.net),keys=Array.from({length:this.count-1},(_,i)=>'n'+(i+2)),others=keys.map(k=>this.other(k,fits));
  const first=this.fileRow(this.why,f);first.querySelector('.b-slot-label')!.textContent='第 1 段';
  const form:HTMLElement[]=[first,...keys.map((k,i)=>this.otherRow(k,`第 ${i+2} 段`,fits)),el('div','b-form-links',this.count<8?act('加一段',()=>{this.count++;this.render()},'b-link b-accent'):null,this.count>2?act('拿掉最後一段',()=>{this.put('n'+this.count,'');this.count--;this.render()},'b-link'):null),...(p===4?[this.option('四埠接法',[['12','1、2 左，3、4 右'],['13','1、3 左，2、4 右']] as const,this.order,o=>{this.order=o})]:[])];
  const chain=[f,...others.flatMap(o=>o?[o]:[])];
  if(chain.length<this.count){this.refuse(`還差 ${this.count-chain.length} 個檔案`,'每一段的埠數要相同',...form);return}
  let rows:Row[],q:ReturnType<typeof alike>;
  try{[q,rows]=this.once([...chain.map(c=>c.source.id),this.order].join('|'),():[ReturnType<typeof alike>,Row[]]=>{const q=alike(chain.map(c=>c.net));return [q,this.join(q.nets)]})}catch(e){this.refuse('接不起來',plain(e,'請檢查每一段的檔案'),...form);return}
  const names=chain.map(c=>shortName(c.source)),z0=n.z0[0].re,colors=[DARK,GREEN,PURPLE,GREY];
  this.title(names.length>3?`${names.length} 段串接`:names.join(' → '),[changed(q,k=>`第 ${k+1} 段`),this.lost(rows)].filter(Boolean).join('。')||'左邊的第 2 埠接右邊的第 1 埠'.replace('第 2 埠',p===4?'右側':'第 2 埠').replace('第 1 埠',p===4?'左側':'第 1 埠'),...this.results(`串接_${names.length}段.s${p}p`,()=>this.touchstone(rows,p,z0,`串接：${names.join(' > ')}`),`S${p}P`));
  refill(this.form,...form,el('p','b-opt-head','顯示'),this.portChips(p,this.shown),this.views(QUANTITIES,this.view,q=>{this.view=q}),steps([['接合處的波來回反射，全部加起來',v('S','21'),' = ',frac([v('S','21,左'),v('S','21,右')],['1 − ',v('S','22,左'),v('S','11,右')])]],'其他參數也是這樣，一次接一段'));
  const key=[...this.shown];
  const curves=[...key.map(k=>{const [i,j]=k.split(',').map(Number);return trace('r'+k,`${sName(i,j)} 串接後`,key.length>1?this.tint(this.shown,k):ORANGE,this.view,rowValues(rows,i,j))}),...(key.length===1?chain.slice(0,4).map((c,q)=>{const [i,j]=key[0].split(',').map(Number);return {...trace('c'+q,names[q],colors[q],this.view,netValues(c.net,i,j)),width:1.2}}):[])];this.draw(curves,this.strip(rows),floor(curves,this.view),[],this.view==='smith'?'smith':'xy');
 }
 private join(nets:readonly NetworkView[]):Row[]{
  // Swapping ports 2 and 3 is its own inverse, so the same step puts the answer back into the order of the files.
  const swap=nets[0].ports===4&&this.order==='13',turn=(n:NetworkView)=>{if(!swap)return n;const w=16,rows:Row[]=Array.from(n.freqHz,(hz,k)=>{let ok=true;const s=Array.from({length:4},(_,i)=>Array.from({length:4},(_,j)=>{const a=k*w+i*4+j;if(!n.mask.at(a))ok=false;return {re:n.data.at(2*a)!,im:n.data.at(2*a+1)!}}));return ok?{hz,s:reorderFourPort(s,[0,2,1,3])}:{hz}});return {...asNetwork(rows,4,n.z0[0].re),sourceId:n.sourceId}};
  let all=turn(nets[0]),rows:Row[]=[];
  for(const next of nets.slice(1)){rows=Array.from(connectionRows('cascade',[all,turn(next)]),r=>r.status==='ok'?{hz:r.frequencyHz,s:r.value}:{hz:r.frequencyHz,reason:reasonOf(r.diagnostic)});all=asNetwork(rows,all.ports,all.z0[0].re)}
  return swap?rows.map(r=>r.s?{...r,s:reorderFourPort(r.s,[0,2,1,3])}:r):rows;
 }
}
/** Two files that should be the same: how far apart are they? */
export class CompareTool extends NetworkTool{
 protected get single(){return true}
 private limit='0.05';private readonly shown=new Set(['1,0','0,0']);
 private readonly why=(f:NetFile)=>[1,2,4].includes(f.net.ports)?undefined:'需要一、二或四埠檔';
 protected render(){
  const f=this.file(this.why);if(!f){this.empty('放兩個 S 參數檔進來','量測和已知答案，或兩次量測');return}
  const n=f.net,p=n.ports,fits=(g:NetFile)=>this.why(g)??(g.source.id===f.source.id?'就是左邊的檔案':same(n,g.net)),o=this.other('ref',fits),limit=number(this.limit),form=[this.fileRow(this.why,f),this.otherRow('ref','對照檔',fits),this.input('允許差異',this.limit,'',t=>{this.limit=t})];
  if(!o){this.refuse('再選一個對照檔','兩個檔案的埠數要相同',...form);return}
  let rows:{hz:number;s:Row['s'];max:number|undefined;rms:number|undefined}[],q:ReturnType<typeof alike>;try{[q,rows]=this.once(f.source.id+'|'+o.source.id,()=>{const q=alike([n,o.net]);return [q,Array.from(connectionRows('verify',q.nets),r=>r.status==='ok'?{hz:r.frequencyHz,s:r.value,max:r.maxError,rms:r.rmsError}:{hz:r.frequencyHz,s:undefined,max:undefined,rms:undefined})]})}catch(e){this.refuse('不能比較',plain(e,'請換一個檔案'),...form);return}
  const good=rows.filter(r=>r.max!==undefined),worst=good.reduce((a,b)=>b.max!>a.max!?b:a,good[0]??{hz:0,s:undefined,max:NaN,rms:NaN}),rms=Math.sqrt(good.reduce((t,r)=>t+r.rms!**2,0)/Math.max(1,good.length)),fine=good.length===rows.length&&worst.max!<=limit,known=limit>0;
  this.title(good.length?`最多差 ${show(worst.max,3)}`+(known?fine?'，在允許範圍內':'，超過允許範圍':''):'沒有可以比較的頻率',[this.lost(rows)||`${shortName(f.source)} 對 ${shortName(o.source)}　最大差在 ${show(worst.hz/1e9)} GHz`,changed(q,()=>'對照檔')].filter(Boolean).join('。'),
   act('輸出報告',()=>this.csv('比較報告.csv',[['檔案',f.source.name],['對照檔',o.source.name],['最大差異',worst.max??''],['平均差異',rms],['允許差異',known?limit:''],['結果',known?fine?'合格':'不合格':'沒有設定允許差異'],['不能比較的頻率',rows.length-good.length],[],['頻率 (Hz)','最大差異','平均差異'],...rows.map(r=>[r.hz,r.max??'',r.rms??''])]),'b-primary'));
  refill(this.form,...form,this.row('最大差異',show(worst.max,3)),this.row('平均差異',show(rms,3)),el('p','b-opt-head','顯示'),this.portChips(p,this.shown),steps([['兩個複數相減，再取長度','Δ = |',v('S','量測'),' − ',v('S','對照'),'|']],'同時包含幅度和相位的差別'));
  this.draw([{id:'max',name:'所有參數的最大差',color:RED,width:4,axis:'left',xLabel:'頻率 (GHz)',yLabel:'差異',points:rows.map(r=>({x:r.hz/1e9,y:r.max??NaN}))},...[...this.shown].map(k=>{const [i,j]=k.split(',').map(Number);return {id:k,name:sName(i,j,p),color:this.tint(this.shown,k),axis:'left' as const,width:1.2,points:rows.map(r=>({x:r.hz/1e9,y:r.s?Math.hypot(r.s[i][j].re,r.s[i][j].im):NaN}))}})],this.strip(rows),[0,undefined],known?[limit]:[]);
 }
}
