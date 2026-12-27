import {ownTurn} from './own-data';
import {decodeText} from '../../../packages/parsers/text';
import {readNoise,type NoiseRow} from '../../../packages/parsers/touchstone';
import {sampleScattering} from '../../../packages/rf-core/network-matrix';
import {availableGain,gainCircle,noiseCircle,noiseFactorAt,topGain,type C,type Circle} from '../../../packages/rf-tools/circles';
import type {Curve} from '../../../packages/chart/multi';
import {act,choice,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {BLUE,fixed,ghz,plain,show,ToolFrame,type NetFile} from './frame';
/** Which source impedance gives low noise, and what gain it costs. */
export class NoiseTool extends ToolFrame{
 protected get example(){return 2 as const}
 protected get noisy(){return true}
 private at=-1;private point:'noise'|'match'='noise';private readonly cache=new Map<string,NoiseRow[]|string>();
 private noise(f:NetFile):NoiseRow[]|string{const key=f.source.id+ownTurn();let r=this.cache.get(key);if(!r){try{r=readNoise(f.source.name,decodeText(f.source.bytes).text)}catch(e){r=plain(e,'雜訊資料讀不出來')}this.cache.set(key,r)}return r}
 private readonly why=(f:NetFile)=>{if(f.net.ports!==2)return '需要二埠檔';const n=this.noise(f);return typeof n==='string'?n:n.length?undefined:'檔案裡沒有雜訊資料'};
 protected render(){
  const f=this.file(this.why);if(!f){refill(this.form,...(this.files().length?[this.fileRow(this.why,f)]:[]));this.empty('需要含雜訊資料的 S2P 檔','電晶體原廠的檔案，雜訊資料通常接在 S 參數後面');return}
  const at=(hz:number)=>Array.from(f.net.freqHz).findIndex(x=>Math.abs(x-hz)<=hz*1e-9),rows=(this.noise(f) as NoiseRow[]).filter(r=>at(r.freqHz)>=0);
  if(!rows.length){refill(this.form,this.fileRow(this.why,f));this.title('頻率對不起來','S 參數和雜訊資料沒有相同的頻率');this.draw([]);return}
  if(this.at<0||this.at>=rows.length)this.at=rows.length>>1;const n=rows[this.at],s=sampleScattering(f.net,at(n.freqHz)).value,z0=f.net.z0[0].re;
  let top:ReturnType<typeof topGain>;try{top=topGain(s)}catch(e){refill(this.form,this.fileRow(this.why,f));this.title('算不出增益圓',plain(e,'請換一個檔案'));this.draw([]);return}
  const dB=(x:number)=>10*Math.log10(x),atNoise={nf:n.fminDb,gain:dB(availableGain(s,n.gopt))},zero={re:0,im:0},atMatch={nf:dB(noiseFactorAt(n,zero)),gain:dB(availableGain(s,zero))};
  const ring=(id:string,name:string,color:string,c:Circle|undefined):Curve[]=>c?[{id,name,color,axis:'left',points:Array.from({length:181},(_,k)=>{const a=k*Math.PI/90,x=c.center.re+c.radius*Math.cos(a),y=c.center.im+c.radius*Math.sin(a);return Math.hypot(x,y)<=1?{x,y}:{x:NaN,y:NaN}})}]:[];
  const nf=[.2,.5,1].map(d=>n.fminDb+d),gain=[1,2,3].map(d=>top.db-d),z=(g:C)=>{const d=(1-g.re)**2+g.im**2;return `${show(z0*(1-g.re**2-g.im**2)/d,3)} ${g.im<0?'−':'+'} j${show(Math.abs(z0*2*g.im/d),3)}`};
  const shades=['#1f5fa8','#5b97ea','#9cc0f3'],warm=['#d6453d','#eb8f66','#f3bda3'];
  this.draw([...nf.flatMap((x,k)=>ring('n'+k,`雜訊 ${fixed(x,2)} dB`,shades[k],noiseCircle(n,x))),...gain.flatMap((x,k)=>ring('g'+k,`增益 ${fixed(x)} dB`,warm[k],gainCircle(s,x))),{id:'o',name:'最低雜訊',color:BLUE,axis:'left',display:'points',points:[{x:n.gopt.re,y:n.gopt.im}]}],[],[undefined,undefined],[],'smith');
  this.title(`最低雜訊 ${fixed(n.fminDb,2)} dB，此時增益 ${fixed(atNoise.gain)} dB`,`${shortName(f.source)}　${ghz(n.freqHz)}`,act('輸出數值',()=>this.csv(shortName(f.source)+'_雜訊.csv',[['頻率 (GHz)','最低雜訊 (dB)','最佳源反射 幅度','角度 (°)','Rn (Ω)'],...rows.map(r=>[r.freqHz/1e9,r.fminDb,Math.hypot(r.gopt.re,r.gopt.im),Math.atan2(r.gopt.im,r.gopt.re)*180/Math.PI,r.rn*z0])]),'b-primary'));
  const w=this.point==='noise'?atNoise:atMatch;
  refill(this.form,this.fileRow(this.why,f,()=>{this.at=-1}),el('div','b-opt',el('span','','頻率'),choice('頻率',rows.map((r,k)=>[String(k),ghz(r.freqHz)] as const),String(this.at),k=>{this.at=Number(k);this.render()})),
   el('div','b-opt',el('span','','源阻抗'),choice('源阻抗',[['noise','最低雜訊'],['match',`${show(z0)} Ω`]] as const,this.point,p=>{this.point=p;this.render()})),
   this.row('阻抗',z(this.point==='noise'?n.gopt:zero),'Ω'),this.row('雜訊指數',fixed(w.nf,2),'dB'),this.row('可用增益',fixed(w.gain),'dB'),this.row(top.stable?'最大可用增益':'最大穩定增益',fixed(top.db),'dB'),this.row('穩定度 K',show(top.k,3),top.stable?'穩定':'有條件穩定'),
   steps([['離最佳點越遠，雜訊越大',v('F'),' = ',v('F','min'),' + ',frac(['4',v('r','n'),'|',v('Γ','s'),' − ',v('Γ','opt'),'|²'],['(1 − |',v('Γ','s'),'|²)|1 + ',v('Γ','opt'),'|²'])]],'同一圈上的源阻抗，雜訊或增益都相同'));
 }
}
