import {ownTurn} from './own-data';
import {decodeText} from '../../../packages/parsers/text';
import {readNoise,type NoiseRow} from '../../../packages/parsers/touchstone';
import {scatteringAt} from '../../../packages/analysis/termination';
import type {ComplexMatrix} from '../../../packages/rf-core/matrix';
import {availableGain,gainCircle,inputMismatch,noiseCircle,noiseFactorAt,possibleNoise,quietestAt,topGain,type C,type Circle} from '../../../packages/rf-tools/circles';
import type {Curve} from '../../../packages/chart/multi';
import {act,choice,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {DARK,fixed,ghz,GREEN,number,plain,show,ToolFrame,type NetFile} from './frame';
/** Which source impedance gives low noise, and what gain it costs. */
export class NoiseTool extends ToolFrame{
 protected get example(){return 2 as const}
 protected get noisy(){return true}
 private at=-1;private point:'noise'|'gain'|'match'='noise';private gain='';private readonly cache=new Map<string,NoiseRow[]|string>();
 private noise(f:NetFile):NoiseRow[]|string{const key=f.source.id+ownTurn();let r=this.cache.get(key);if(!r){try{r=readNoise(f.source.name,decodeText(f.source.bytes).text)}catch(e){r=plain(e,'雜訊資料讀不出來')}this.cache.set(key,r)}return r}
 private readonly why=(f:NetFile)=>{if(f.net.ports!==2)return '需要二埠檔';const n=this.noise(f);return typeof n==='string'?n:n.length?undefined:'檔案裡沒有雜訊資料'};
 protected render(){
  const f=this.file(this.why);if(!f){this.empty('需要含雜訊資料的 S2P 檔','電晶體原廠的檔案，雜訊資料通常接在 S 參數後面');return}
  const all=this.noise(f) as NoiseRow[],hz=f.net.freqHz,low=hz.at(0)!*(1-1e-9),high=hz.at(hz.length-1)!*(1+1e-9),rows=all.filter(r=>r.freqHz>=low&&r.freqHz<=high);
  if(!rows.length){refill(this.form,this.fileRow(this.why,f));this.title('頻率對不起來','雜訊資料的頻率都在 S 參數的範圍外');this.draw([]);return}
  if(this.at<0||this.at>=rows.length)this.at=rows.length>>1;const n=rows[this.at],z0=f.net.z0[0].re,own=Array.from(hz).some(x=>Math.abs(x-n.freqHz)<=n.freqHz*1e-9);
  let s:ComplexMatrix,top:ReturnType<typeof topGain>;try{s=scatteringAt(f.net,n.freqHz);top=topGain(s)}catch(e){refill(this.form,this.fileRow(this.why,f));this.title('算不出增益',plain(e,'請換一個檔案'));this.draw([]);return}
  const dB=(x:number)=>10*Math.log10(x),zero={re:0,im:0},of=(g:C)=>{const gain=dB(availableGain(s,g));return {g,nf:dB(noiseFactorAt(n,g)),gain,back:-20*Math.log10(inputMismatch(s,gain))}},quiet=of(n.gopt);
  const wanted=this.gain.trim()?number(this.gain):Math.round(((Number.isFinite(quiet.gain)?quiet.gain:dB(availableGain(s,zero)))+1)*10)/10,found=this.point==='gain'&&Number.isFinite(wanted)?quietestAt(n,s,wanted):undefined,w=this.point==='match'?of(zero):this.point==='noise'?quiet:found&&of(found);
  const ring=(id:string,name:string,color:string,c:Circle|undefined):Curve[]=>c?[{id,name,color,axis:'left',points:Array.from({length:181},(_,k)=>{const a=k*Math.PI/90,x=c.center.re+c.radius*Math.cos(a),y=c.center.im+c.radius*Math.sin(a);return Math.hypot(x,y)<=1?{x,y}:{x:NaN,y:NaN}})}]:[];
  const nf=[.2,.5,1].map(d=>n.fminDb+d),gain=top.circles===undefined?[]:[1,2,3].map(d=>top.circles!-d),z=(g:C)=>{const d=(1-g.re)**2+g.im**2;return `${show(z0*(1-g.re**2-g.im**2)/d,3)} ${g.im<0?'−':'+'} j${show(Math.abs(z0*2*g.im/d),3)}`};
  const shades=['#2b3035','#7c8389','#b9bec3'],warm=['#d6453d','#eb8f66','#f3bda3'],dot=(id:string,name:string,color:string,g:C):Curve=>({id,name,color,axis:'left',display:'points',points:[{x:g.re,y:g.im}]});
  this.draw([...nf.flatMap((x,k)=>ring('n'+k,`雜訊 ${fixed(x,2)} dB`,shades[k],noiseCircle(n,x))),...gain.flatMap((x,k)=>ring('g'+k,`增益 ${fixed(x)} dB`,warm[k],gainCircle(s,x))),dot('o','最低雜訊',DARK,n.gopt),...(w&&this.point!=='noise'?[dot('p','選的源阻抗',GREEN,w.g)]:[])],[],[undefined,undefined],[],'smith');
  const text=`${shortName(f.source)}　${ghz(n.freqHz)}${own?'':'，S 參數由相鄰兩個頻率內插'}`;
  this.title(`最低雜訊 ${fixed(n.fminDb,2)} dB，此時${Number.isFinite(quiet.gain)?`增益 ${fixed(quiet.gain)} dB`:'輸出端會振盪'}`,possibleNoise(n)?text:{bad:`${text}。這列雜訊資料不合物理：Rn 太小，請檢查單位`},act('輸出數值',()=>this.csv(shortName(f.source)+'_雜訊.csv',[['頻率 (GHz)','最低雜訊 (dB)','最佳源反射 幅度','角度 (°)','Rn (Ω)'],...rows.map(r=>[r.freqHz/1e9,r.fminDb,Math.hypot(r.gopt.re,r.gopt.im),Math.atan2(r.gopt.im,r.gopt.re)*180/Math.PI,r.rn*z0])]),'b-primary'));
  const limit=top.stable?['最大可用增益',top.mag]as const:top.msg!==undefined?['最大穩定增益',top.msg]as const:undefined,lost=all.length-rows.length;
  refill(this.form,this.fileRow(this.why,f,()=>{this.at=-1}),el('div','b-opt',el('span','','頻率'),choice('頻率',rows.map((r,k)=>[String(k),ghz(r.freqHz)] as const),String(this.at),k=>{this.at=Number(k);this.render()})),
   el('div','b-opt',el('span','','源阻抗'),choice('源阻抗',[['noise','最低雜訊'],['gain','指定增益'],['match',`${show(z0)} Ω`]] as const,this.point,p=>{this.point=p;this.render()})),...(this.point==='gain'?[this.input('要的增益',this.gain||String(wanted),'dB',t=>{this.gain=t})]:[]),
   this.row('阻抗',w?z(w.g):'達不到',w?'Ω':''),this.row('雜訊指數',fixed(w?.nf,2),w?'dB':''),this.row('可用增益',fixed(w?.gain),w?'dB':''),this.row('輸入回波損耗',w?w.back>0?w.back<100?fixed(w.back):'完全匹配':'反射大於 1':'',w&&w.back>0&&w.back<100?'dB':''),...(limit?[this.row(limit[0],fixed(limit[1]),'dB')]:[]),this.row('穩定度 K',show(top.k??undefined,3),top.stable?'無條件穩定':'有條件穩定'),
   ...(w&&!(w.back>0)&&top.circles!==undefined?[el('p','b-note',`輸入端反射回來的比送進去的多。有條件穩定的元件，增益不要超過 ${fixed(top.circles)} dB`)]:[]),...(top.circles===undefined&&top.k!==null&&!top.stable?[el('p','b-note','這個頻率不管源阻抗是多少，輸入端反射回來的都比送進去的多，所以沒有畫增益圓')]:[]),...(lost?[el('p','b-note',`${lost} 列雜訊資料在 S 參數的頻率範圍外，沒有使用`)]:[]),
   steps([['離最佳點越遠，雜訊越大',v('F'),' = ',v('F','min'),' + ',frac(['4',v('r','n'),'|',v('Γ','s'),' − ',v('Γ','opt'),'|²'],['(1 − |',v('Γ','s'),'|²)|1 + ',v('Γ','opt'),'|²'])]],'同一圈上的源阻抗，雜訊或增益都相同。可用增益和輸入回波損耗，都當作輸出端已經匹配'));
 }
}
