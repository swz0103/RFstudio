import {networkSweep,renormalizationSweep,type SweepSample} from '../../../packages/analysis/network-sweep';
import {reasonOf} from '../../../packages/calibration/workflow';
import type {Complex} from '../../../packages/rf-core/complex';
import {writeTouchstone} from '../../../packages/project/touchstone-writer';
import {madeBy} from '../program';
import {act,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import type {BenchHost} from '../host';
import {BLUE,ghz,number,ORANGE,plain,show} from './frame';
import {floor,impedance,netValues,NetworkTool,QUANTITIES,rowValues,trace,type Quantity,type Row} from './network-tool';
type Kind='s'|'z'|'y'|'abcd';
const KINDS=[['s','S'],['z','Z'],['y','Y'],['abcd','ABCD']] as const,CHAIN=['A','B','C','D'];
/** The numbers of a network as S, Z, Y or ABCD. S can be seen from another reference impedance and written out that way. */
export class MatrixTool extends NetworkTool{
 protected get example(){return 2 as const}
 private kind:Kind='s';private form2:'ri'|'ma'='ri';private cell=[0,0];private target='';private reactance='0';private view:Quantity='db';private readonly shown=new Set(['1,0','0,0']);private readonly table=el('div','b-matrix');
 constructor(host:BenchHost,chart:()=>void){super(host,chart);this.main.prepend(this.table)}
 private readonly why=()=>undefined;
 private unit(i:number,j:number){return this.kind==='z'?'Ω':this.kind==='y'?'S':this.kind==='abcd'?i===0&&j===1?'Ω':i===1&&j===0?'S':'':''}
 private name(i:number,j:number,ports:number){return this.kind==='abcd'?CHAIN[i*2+j]:`${this.kind.toUpperCase()}${i+1}${ports>9?',':''}${j+1}`}
 protected render(){
  const f=this.file(this.why);refill(this.table);if(!f){this.empty('先匯入 S 參數檔','任一頻率的 S、Z、Y、ABCD 數值，也能換參考阻抗');return}
  const n=f.net,p=n.ports;if(this.kind==='abcd'&&p!==2)this.kind='s';if(this.cell.some(c=>c>=p))this.cell=[0,0];
  const kinds=this.views(p===2?KINDS:KINDS.slice(0,3),this.kind,k=>{this.kind=k}),k=this.at(n),head=[this.fileRow(this.why,f),kinds,...(n.freqHz.length>1?[this.frequency(n)]:[]),this.option('數值',[['ri','實部與虛部'],['ma','幅度與角度']] as const,this.form2,q=>{this.form2=q}),
   ...(this.kind==='s'?[el('p','b-opt-head','參考阻抗'),this.input('換成',this.target||show(n.z0[0].re),'Ω',t=>{this.target=t.trim()}),this.input('電抗',this.reactance,'Ω',t=>{this.reactance=t.trim()||'0'})]:[])];
  const from=n.z0[0].re,to=this.target?number(this.target):from,x=number(this.reactance),other=this.kind==='s'&&(to!==from||x!==0),z=x?impedance({re:to,im:x}):show(to);
  let rows:SweepSample[];try{if(other&&!(to>0&&Number.isFinite(to)))throw Error('阻抗要大於 0');if(other&&!Number.isFinite(x))throw Error('電抗要填數字，沒有就填 0');rows=this.once([f.source.id,this.kind,other?z:''].join('|'),()=>Array.from(other?renormalizationSweep(n,to,x):networkSweep(n,this.kind)))}
  catch(e){this.refuse(other?'換不了參考阻抗':'算不出來',plain(e,'請換一個檔案'),...head);return}
  const now=rows[k],m=now.status==='ok'?now.matrix:undefined,title=KINDS.find(q=>q[0]===this.kind)![1],file=shortName(f.source)+(other?`_${show(to)}${x?(x<0?'-':'+')+'j'+show(Math.abs(x)):''}ohm`:''),[ci,cj]=this.cell;
  const list:Row[]=rows.map(r=>r.status==='ok'?{hz:r.frequencyHz,s:r.matrix}:{hz:r.frequencyHz,reason:reasonOf(r.diagnostic)}),text=()=>this.touchstone(list,p,to,`參考阻抗由 ${show(from)} ohm 換成 ${show(to)} ohm`);
  this.title(`${ghz(now.frequencyHz)} 的 ${title} 參數`,other&&this.lost(list)||(m?`${shortName(f.source)}　${p} 埠　${show(from)} Ω${other?` 換成 ${z} Ω`:''}`:'這個頻率算不出來，矩陣接近奇異'),...(!other?[act('輸出 S'+p+'P',()=>this.write(`${file}_整理.s${p}p`,()=>writeTouchstone(n,madeBy)),'b-link')]:x?[]:[this.keep(`${file}.s${p}p`,text),act('輸出 S'+p+'P',()=>this.write(`${file}.s${p}p`,text),'b-link')]),
   act(rows.length>1?'輸出全部頻率':'輸出數值',()=>this.csv(`${file}_${title}.csv`,[['頻率 (Hz)',...Array.from({length:p*p},(_,q)=>{const i=Math.floor(q/p),j=q%p,u=this.unit(i,j);return [`${this.name(i,j,p)} 實部${u&&` (${u})`}`,`${this.name(i,j,p)} 虛部${u&&` (${u})`}`]}).flat()],...rows.map(r=>[r.frequencyHz,...Array.from({length:p*p},(_,q)=>r.status==='ok'?[r.matrix![Math.floor(q/p)][q%p].re,r.matrix![Math.floor(q/p)][q%p].im]:['','']).flat()])]),'b-primary'));
  const write=(z:Complex)=>this.form2==='ma'?`${show(Math.hypot(z.re,z.im),5)} ∠ ${show(Math.atan2(z.im,z.re)*180/Math.PI,4)}°`:`${show(z.re,5)} ${z.im<0?'−':'+'} j${show(Math.abs(z.im),5)}`;
  this.table.style.setProperty('--n',String(p));
  const many=this.kind==='s'&&rows.length>1;for(const q of [...this.shown])if(q.split(',').some(v=>Number(v)>=p))this.shown.delete(q);if(!this.shown.size)this.shown.add(p>1?'1,0':'0,0');
  if(m)m.forEach((r,i)=>r.forEach((z,j)=>{const u=this.unit(i,j),key=i+','+j,on=many?this.shown.has(key):i===ci&&j===cj,b=act('',()=>{if(!many)this.cell=[i,j];else if(!on)this.shown.add(key);else if(this.shown.size>1)this.shown.delete(key);this.render()},'b-matrix-cell');b.setAttribute('aria-pressed',String(on));if(many&&on)b.style.setProperty('--c',this.tint(this.shown,key));b.setAttribute('aria-label',`${this.name(i,j,p)} ${write(z)}`);b.append(el('span','',this.name(i,j,p)),el('b','',write(z),u?el('i','',' '+u):null));this.table.append(b)}));
  const S:Record<Kind,HTMLElement>={s:steps([['出去的波除以進來的波，其他埠都接匹配',v('S','ij'),' = ',frac([v('b','i')],[v('a','j')])]]),z:steps([['由 S 換成阻抗',v('Z'),' = ',v('Z','0'),'(1 − ',v('S'),')',v('','','−1'),'(1 + ',v('S'),')']]),y:steps([['由 S 換成導納',v('Y'),' = ',frac(['1'],[v('Z','0')]),'(1 + ',v('S'),')',v('','','−1'),'(1 − ',v('S'),')']]),abcd:steps([['前後相接時，直接相乘',v('V','1'),' = ',v('A'),v('V','2'),' + ',v('B'),v('I','2')],['電流往外為正',v('I','1'),' = ',v('C'),v('V','2'),' + ',v('D'),v('I','2')]])};
  const seen=steps([['先由原本的阻抗得到 Z',v('Z'),' = ',v('Z','舊'),frac(['1 + ',v('S')],['1 − ',v('S')])],['再用新的阻抗表示',v('S','新'),' = ',frac([v('Z'),' − ',v('Z','新',x?'*':'')],[v('Z'),' + ',v('Z','新')])]],'多埠時，上式的每個量都是矩陣');
  this.figure.root.hidden=rows.length<2;refill(this.form,...head,...(many?[el('p','b-opt-head','圖'),this.views(QUANTITIES,this.view,q=>{this.view=q})]:[]),other?seen:S[this.kind]);
  if(many){ // Every parameter that is pressed in the table; the file as it is stays dashed beside the changed one.
   const curves=[...this.shown].flatMap(key=>{const [i,j]=key.split(',').map(Number),c=this.tint(this.shown,key),s=this.name(i,j,p),now=trace('n'+key,other?`${s} ${z} Ω`:s,c,this.view,rowValues(list,i,j));return other?[{...trace('o'+key,`${s} ${show(from)} Ω`,c,this.view,netValues(n,i,j)),dash:'5 3',width:1.2},now]:[now]});
   this.draw(curves,this.strip(list),floor(curves,this.view),[],this.view==='smith'?'smith':'xy');return}
  const values=rowValues(list,ci,cj),label=this.name(ci,cj,p),u=this.unit(ci,cj),part=(id:'re'|'im',text:string,color:string)=>({id,name:`${label} ${text}`,color,axis:'left' as const,xLabel:'頻率 (GHz)',yLabel:label+(u?` (${u})`:''),points:values.map(q=>({x:q.hz/1e9,y:q.v?q.v[id]:NaN}))});
  this.draw(rows.length<2?[]:[part('re','實部',BLUE),part('im','虛部',ORANGE)],this.strip(list));
 }
}
