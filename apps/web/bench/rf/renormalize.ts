import {renormalizationSweep} from '../../../../packages/analysis/network-sweep';
import {reasonOf} from '../../../../packages/calibration/workflow';
import {el} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {number,plain,show} from './frame';
import {floor,netValues,NetworkTool,QUANTITIES,rowValues,sName,trace,type Quantity,type Row} from './network-tool';
export class RenormalizeTool extends NetworkTool{
 private target='75';private view:Quantity='db';private readonly shown=new Set(['1,0','0,0']);
 private readonly why=()=>undefined;
 protected render(){
  const f=this.file(this.why);if(!f){this.form.replaceChildren();this.empty('先匯入 S 參數檔','換成另一個參考阻抗，再存成新的檔案');return}
  const n=f.net,from=n.z0[0].re,to=number(this.target),head=[this.fileRow(this.why,f),this.input('換成',this.target,'Ω',t=>{this.target=t})];
  let rows:Row[];try{if(!(to>0&&Number.isFinite(to)))throw Error('阻抗要大於 0');rows=this.once(f.source.id+'|'+to,()=>Array.from(renormalizationSweep(n,to),r=>r.status==='ok'?{hz:r.frequencyHz,s:r.matrix}:{hz:r.frequencyHz,reason:reasonOf(r.diagnostic)}))}
  catch(e){this.refuse('換不了參考阻抗',plain(e,'請換一個檔案'),...head);return}
  const z=show(to),name=`${shortName(f.source)}_${z}ohm.s${n.ports}p`;
  this.title(`${show(from)} Ω 換成 ${z} Ω`,this.lost(rows)||'只是換一種表示方式，不是重新校正',...this.results(name,()=>this.touchstone(rows,n.ports,to,`參考阻抗由 ${show(from)} ohm 換成 ${z} ohm`),`S${n.ports}P`));
  const chips=this.portChips(n.ports,this.shown);
  this.form.replaceChildren(...head,el('p','b-opt-head','顯示'),chips,this.views(QUANTITIES,this.view,q=>{this.view=q}),steps([['先由原本的阻抗得到 Z',v('Z'),' = ',v('Z','舊'),frac(['1 + ',v('S')],['1 − ',v('S')])],['再用新的阻抗表示',v('S','新'),' = ',frac([v('Z'),' − ',v('Z','新')],[v('Z'),' + ',v('Z','新')])]],'多埠時，上式的每個量都是矩陣'));
  const curves=[...this.shown].flatMap(key=>{const [i,j]=key.split(',').map(Number),c=this.tint(this.shown,key),s=sName(i,j,n.ports);return [{...trace('o'+key,`${s} ${show(from)} Ω`,c,this.view,netValues(n,i,j)),dash:'5 3',width:1.2},trace('n'+key,`${s} ${z} Ω`,c,this.view,rowValues(rows,i,j))]});this.draw(curves,this.strip(rows),floor(curves,this.view),[],this.view==='smith'?'smith':'xy');
 }
}
