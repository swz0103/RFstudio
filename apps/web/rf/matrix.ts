import {networkSweep,type SweepSample} from '../../../packages/analysis/network-sweep';
import type {Complex} from '../../../packages/rf-core/complex';
import {writeTouchstone} from '../../../packages/project/touchstone-writer';
import {act,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import type {BenchHost} from '../host';
import {BLUE,ghz,ORANGE,plain,show} from './frame';
import {floor,NetworkTool,rowValues,trace,type Row} from './network-tool';
type Kind='s'|'z'|'y'|'abcd';
const KINDS=[['s','S'],['z','Z'],['y','Y'],['abcd','ABCD']] as const,CHAIN=['A','B','C','D'];
export class MatrixTool extends NetworkTool{
 protected get example(){return 2 as const}
 private kind:Kind='s';private form2:'ri'|'ma'='ri';private cell=[0,0];private readonly table=el('div','b-matrix');
 constructor(host:BenchHost,chart:()=>void){super(host,chart);this.main.prepend(this.table)}
 private readonly why=()=>undefined;
 private unit(i:number,j:number){return this.kind==='z'?'Ω':this.kind==='y'?'S':this.kind==='abcd'?i===0&&j===1?'Ω':i===1&&j===0?'S':'':''}
 private name(i:number,j:number,ports:number){return this.kind==='abcd'?CHAIN[i*2+j]:`${this.kind.toUpperCase()}${i+1}${ports>9?',':''}${j+1}`}
 protected render(){
  const f=this.file(this.why);refill(this.table);if(!f){refill(this.form);this.empty('先匯入 S 參數檔','任一頻率的 S、Z、Y、ABCD 數值');return}
  const n=f.net,p=n.ports;if(this.kind==='abcd'&&p!==2)this.kind='s';if(this.cell.some(c=>c>=p))this.cell=[0,0];
  const kinds=this.views(p===2?KINDS:KINDS.slice(0,3),this.kind,k=>{this.kind=k}),k=this.at(n),head=[this.fileRow(this.why,f),kinds,...(n.freqHz.length>1?[this.frequency(n)]:[]),this.option('數值',[['ri','實部與虛部'],['ma','幅度與角度']] as const,this.form2,q=>{this.form2=q})];
  let rows:SweepSample[];try{rows=this.once([f.source.id,this.kind].join('|'),()=>Array.from(networkSweep(n,this.kind)))}catch(e){this.refuse('算不出來',plain(e,'請換一個檔案'),...head);return}
  const now=rows[k],m=now.status==='ok'?now.matrix:undefined,title=KINDS.find(q=>q[0]===this.kind)![1],file=shortName(f.source),[ci,cj]=this.cell;
  this.title(`${ghz(now.frequencyHz)} 的 ${title} 參數`,m?`${file}　${p} 埠　${show(n.z0[0].re)} Ω`:'這個頻率算不出來，矩陣接近奇異',act('輸出 S'+p+'P',()=>this.write(`${file}_整理.s${p}p`,()=>writeTouchstone(n)),'b-link'),
   act(rows.length>1?'輸出全部頻率':'輸出數值',()=>this.csv(`${file}_${title}.csv`,[['頻率 (Hz)',...Array.from({length:p*p},(_,q)=>{const i=Math.floor(q/p),j=q%p,u=this.unit(i,j);return [`${this.name(i,j,p)} 實部${u&&` (${u})`}`,`${this.name(i,j,p)} 虛部${u&&` (${u})`}`]}).flat()],...rows.map(r=>[r.frequencyHz,...Array.from({length:p*p},(_,q)=>r.status==='ok'?[r.matrix![Math.floor(q/p)][q%p].re,r.matrix![Math.floor(q/p)][q%p].im]:['','']).flat()])]),'b-primary'));
  const write=(z:Complex)=>this.form2==='ma'?`${show(Math.hypot(z.re,z.im),5)} ∠ ${show(Math.atan2(z.im,z.re)*180/Math.PI,4)}°`:`${show(z.re,5)} ${z.im<0?'−':'+'} j${show(Math.abs(z.im),5)}`;
  this.table.style.setProperty('--n',String(p));
  if(m)m.forEach((r,i)=>r.forEach((z,j)=>{const u=this.unit(i,j),b=act('',()=>{this.cell=[i,j];this.render()},'b-matrix-cell');b.setAttribute('aria-pressed',String(i===ci&&j===cj));b.setAttribute('aria-label',`${this.name(i,j,p)} ${write(z)}`);b.append(el('span','',this.name(i,j,p)),el('b','',write(z),u?el('i','',' '+u):null));this.table.append(b)}));
  const S:Record<Kind,HTMLElement>={s:steps([['出去的波除以進來的波，其他埠都接匹配',v('S','ij'),' = ',frac([v('b','i')],[v('a','j')])]]),z:steps([['由 S 換成阻抗',v('Z'),' = ',v('Z','0'),'(1 − ',v('S'),')',v('','','−1'),'(1 + ',v('S'),')']]),y:steps([['由 S 換成導納',v('Y'),' = ',frac(['1'],[v('Z','0')]),'(1 + ',v('S'),')',v('','','−1'),'(1 − ',v('S'),')']]),abcd:steps([['前後相接時，直接相乘',v('V','1'),' = ',v('A'),v('V','2'),' + ',v('B'),v('I','2')],['電流往外為正',v('I','1'),' = ',v('C'),v('V','2'),' + ',v('D'),v('I','2')]])};
  this.figure.root.hidden=rows.length<2;refill(this.form,...head,S[this.kind]);
  const list:Row[]=rows.map(r=>({hz:r.frequencyHz,s:r.status==='ok'?r.matrix:undefined})),values=rowValues(list,ci,cj),label=this.name(ci,cj,p),u=this.unit(ci,cj),part=(id:'re'|'im',text:string,color:string)=>({id,name:`${label} ${text}`,color,axis:'left' as const,xLabel:'頻率 (GHz)',yLabel:label+(u?` (${u})`:''),points:values.map(q=>({x:q.hz/1e9,y:q.v?q.v[id]:NaN}))});
  if(rows.length<2){this.draw([]);return}const db=[trace('s',label,BLUE,'db',values)];this.draw(this.kind==='s'?db:[part('re','實部',BLUE),part('im','虛部',ORANGE)],this.strip(list),this.kind==='s'?floor(db):[undefined,undefined]);
 }
}
