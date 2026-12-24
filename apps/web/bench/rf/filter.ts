import {levels} from '../../../../packages/rf-tools/curve';
import {filterMetrics} from '../../../../packages/rf-tools/filter-metrics';
import {act} from '../dom';
import {shortName} from '../files';
import {BLUE,fixed,ghz,ORANGE,plain,show,ToolFrame,type NetFile} from './frame';
const SHAPE={band:'帶通',low:'低通',high:'高通',stop:'帶拒',all:'整段都通'} as const;
/** The numbers of a filter data sheet, read from a two-port file. */
export class FilterTool extends ToolFrame{
 private readonly why=(f:NetFile)=>f.net.ports===2?undefined:'需要二埠檔';
 protected render(){
  const f=this.file(this.why);if(!f){this.form.replaceChildren(this.fileRow(this.why,f));this.empty('先匯入一個 S2P 檔','帶寬、損耗、漣波和帶外抑制會自動讀出');return}
  let m:ReturnType<typeof filterMetrics>;try{m=filterMetrics(f.net)}catch(e){this.form.replaceChildren(this.fileRow(this.why,f));this.title('讀不出濾波器指標',plain(e,'請換一個檔案'));this.draw([]);return}
  const wide=m.widthHz?`，帶寬 ${m.widthHz<1e9?show(m.widthHz/1e6)+' MHz':ghz(m.widthHz)}`:'',where=m.centerHz?` ${ghz(m.centerHz)}`:m.to?` 到 ${ghz(m.to)}`:m.from?` 從 ${ghz(m.from)} 起`:'';
  const list:[string,string,string][]=[['類型',SHAPE[m.shape],''],['最小插入損耗',fixed(m.lossDb,2),'dB'],['最低損耗頻率',show(m.peakHz/1e9),'GHz'],['−3 dB 下緣',m.from?show(m.from/1e9,5):'',m.from?'GHz':''],['−3 dB 上緣',m.to?show(m.to/1e9,5):'',m.to?'GHz':''],['相對帶寬',m.widthHz&&m.centerHz?fixed(m.widthHz/m.centerHz*100,1):'','%'],['通帶漣波',fixed(m.rippleDb,2),'dB'],['通帶回波損耗',fixed(m.returnLossDb),'dB'],['平均群延遲',m.delayS===undefined?'':show(m.delayS*1e9),'ns'],['最大帶外抑制',fixed(m.rejectionDb),'dB'],['抑制最大處',m.rejectionHz?show(m.rejectionHz/1e9):'','GHz'],['形狀因子 20/3 dB',show(m.shapeFactor,3),'']];
  const shown=list.filter(r=>r[1]);
  this.title(SHAPE[m.shape]+where+wide,'漣波、回波損耗與群延遲取通帶中間 80%',act('輸出數值',()=>this.csv(shortName(f.source)+'_濾波器指標.csv',[['項目','數值','單位'],...shown]),'b-primary'));
  this.form.replaceChildren(this.fileRow(this.why,f),...shown.map(r=>this.row(...r)));
  const line=(id:string,name:string,color:string,i:number,j:number)=>({id,name,color,axis:'left' as const,xLabel:'頻率 (GHz)',yLabel:'幅度 (dB)',points:levels(f.net,i,j).map(p=>({x:p.f/1e9,y:p.db}))}),end=f.net.freqHz.at(f.net.freqHz.length-1)!;
  this.draw([line('t','S21',BLUE,1,0),line('r','S11',ORANGE,0,0)],m.shape==='all'?[]:[{from:(m.from??f.net.freqHz.at(0)!)/1e9,to:(m.to??end)/1e9,color:m.shape==='stop'?'#d9805f':'#5b97ea',text:m.shape==='stop'?'阻帶':'通帶'}],[-m.lossDb-Math.min(100,Math.ceil(((m.rejectionDb??30)+15)/10)*10),undefined],[-m.lossDb-3]);
 }
}
