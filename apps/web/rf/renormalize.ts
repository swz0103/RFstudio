import {renormalizationSweep} from '../../../packages/analysis/network-sweep';
import {reasonOf} from '../../../packages/calibration/workflow';
import {act,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {number,plain,show} from './frame';
import {floor,impedance,netValues,NetworkTool,QUANTITIES,rowValues,sName,trace,type Quantity,type Row} from './network-tool';
export class RenormalizeTool extends NetworkTool{
 protected get example(){return 2 as const}
 private target='75';private reactance='0';private view:Quantity='db';private readonly shown=new Set(['1,0','0,0']);
 private readonly why=()=>undefined;
 protected render(){
  const f=this.file(this.why);if(!f){refill(this.form);this.empty('先匯入 S 參數檔','換成另一個參考阻抗，再存成新的檔案');return}
  const n=f.net,from=n.z0[0].re,to=number(this.target),x=number(this.reactance),head=[this.fileRow(this.why,f),this.input('換成',this.target,'Ω',t=>{this.target=t}),this.input('電抗',this.reactance,'Ω',t=>{this.reactance=t})];
  let rows:Row[];try{if(!(to>0&&Number.isFinite(to)))throw Error('阻抗要大於 0');if(!Number.isFinite(x))throw Error('電抗要填數字，沒有就填 0');rows=this.once(f.source.id+'|'+to+'|'+x,()=>Array.from(renormalizationSweep(n,to,x),r=>r.status==='ok'?{hz:r.frequencyHz,s:r.matrix}:{hz:r.frequencyHz,reason:reasonOf(r.diagnostic)}))}
  catch(e){this.refuse('換不了參考阻抗',plain(e,'請換一個檔案'),...head);return}
  const z=x?impedance({re:to,im:x}):show(to),name=`${shortName(f.source)}_${z}ohm.s${n.ports}p`;
  this.title(`${show(from)} Ω 換成 ${z} Ω`,this.lost(rows)||(x?'S 參數檔只能記錄實數參考阻抗，所以輸出成數值表':'只是換一種表示方式，不是重新校正'),...(x?[act('輸出數值',()=>this.csv(`${shortName(f.source)}_${show(to)}${x<0?'-':'+'}j${show(Math.abs(x))}ohm.csv`.replace('−','-'),this.table(rows,n.ports)),'b-primary')]:this.results(name,()=>this.touchstone(rows,n.ports,to,`參考阻抗由 ${show(from)} ohm 換成 ${z} ohm`),`S${n.ports}P`)));
  const chips=this.portChips(n.ports,this.shown);
  refill(this.form,...head,el('p','b-opt-head','顯示'),chips,this.views(QUANTITIES,this.view,q=>{this.view=q}),steps([['先由原本的阻抗得到 Z',v('Z'),' = ',v('Z','舊'),frac(['1 + ',v('S')],['1 − ',v('S')])],['再用新的阻抗表示',v('S','新'),' = ',frac([v('Z'),' − ',v('Z','新',x?'*':'')],[v('Z'),' + ',v('Z','新')])]],'多埠時，上式的每個量都是矩陣'));
  const curves=[...this.shown].flatMap(key=>{const [i,j]=key.split(',').map(Number),c=this.tint(this.shown,key),s=sName(i,j,n.ports);return [{...trace('o'+key,`${s} ${show(from)} Ω`,c,this.view,netValues(n,i,j)),dash:'5 3',width:1.2},trace('n'+key,`${s} ${z} Ω`,c,this.view,rowValues(rows,i,j))]});this.draw(curves,this.strip(rows),floor(curves,this.view),[],this.view==='smith'?'smith':'xy');
 }
 private table(rows:readonly Row[],ports:number):(string|number)[][]{
  const each=Array.from({length:ports*ports},(_,k)=>[Math.floor(k/ports),k%ports] as const);
  return [['頻率 (Hz)',...each.flatMap(([i,j]):string[]=>[sName(i,j,ports)+' 實部',sName(i,j,ports)+' 虛部'])],...rows.map(r=>[r.hz,...each.flatMap(([i,j]):(string|number)[]=>r.s?[r.s[i][j].re,r.s[i][j].im]:['',''])])];
 }
}
