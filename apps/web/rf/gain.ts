import {networkSweep} from '../../../packages/analysis/network-sweep';
import type {Curve} from '../../../packages/chart/multi';
import type {Complex} from '../../../packages/rf-core/complex';
import {conjugateTermination,simultaneousConjugateMatch,terminationImpedance,transducerGain} from '../../../packages/rf-core/gain';
import {sampleScattering} from '../../../packages/rf-core/network-matrix';
import {act,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import type {BenchHost} from '../host';
import {BLUE,fixed,ghz,GREEN,number,ORANGE,plain,show,type NetFile} from './frame';
import type {MatchLoad} from './match';
import {GREY,impedance,NetworkTool} from './network-tool';
type Ends='none'|'both'|'source'|'load'|'own';
const dB=(x:number|null|undefined)=>x==null||!(x>=0)?undefined:10*Math.log10(x),conj=(a:Complex):Complex=>({re:a.re,im:-a.im});
export class GainTool extends NetworkTool{
 private ends:Ends='both';private own={source:{re:'50',im:'0'},load:{re:'50',im:'0'}};
 constructor(host:BenchHost,chart:()=>void,private readonly design:(load:MatchLoad)=>void){super(host,chart)}
 private readonly why=(f:NetFile)=>f.net.ports===2?undefined:'需要二埠檔';
 protected get draws(){return true}
 protected render(){
  const f=this.file(this.why);if(!f){refill(this.form,...(this.files().length?[this.fileRow(this.why,f)]:[]));this.empty('先匯入放大器的 S2P 檔','最大增益和需要的匹配阻抗會自動算出來');return}
  let rows:{hz:number;g:{matched:number;mag:number|null;msg:number|null}|undefined}[];try{rows=this.once(f.source.id,()=>Array.from(networkSweep(f.net,'gain'),r=>({hz:r.frequencyHz,g:r.status==='ok'?r.gain:undefined})))}catch(e){this.refuse('算不出增益',plain(e,'請換一個檔案'),this.fileRow(this.why,f));return}
  const k=this.at(f.net),hz=f.net.freqHz.at(k)!,z0=f.net.z0[0].re,g=rows[k].g;let ends:{source:Complex;load:Complex}|undefined,trouble='',gain:number|undefined;
  try{const s=sampleScattering(f.net,k).value;ends=this.terminations(s,z0);gain=dB(transducerGain(s,ends.source,ends.load))}catch(e){trouble=plain(e,'這個頻率算不出來')}
  const names:Record<Ends,string>={none:`兩端都是 ${show(z0)} Ω`,both:'兩端都匹配',source:'只匹配源端',load:'只匹配負載端',own:'自己輸入阻抗'},file=shortName(f.source);
  this.title(gain!==undefined&&Number.isFinite(gain)?`${ghz(hz)} 增益 ${fixed(gain)} dB，${names[this.ends]}`:g&&this.ends==='both'&&/無條件穩定/.test(trouble)?`${ghz(hz)} 最多只能用到 ${fixed(dB(g.msg))} dB`:`${ghz(hz)} 不能這樣匹配`,trouble?/無條件穩定/.test(trouble)?'這個頻率不是無條件穩定，兩端同時匹配會振盪。可以只匹配一端':trouble:file,
   act('畫成圖表',()=>this.plot(f,'gain'),'b-link'),act('輸出數值',()=>this.csv(file+'_增益.csv',[['頻率 (Hz)',`${show(z0)} Ω 增益 (dB)`,'最大可用增益 (dB)','最大穩定增益 (dB)',...(ends?['所選阻抗的增益 (dB)']:[])],...rows.map((r,i)=>[r.hz,dB(r.g?.matched)??'',dB(r.g?.mag)??'',dB(r.g?.msg)??'',...(ends?[this.with(f,i,ends)??'']:[])])]),'b-primary'));
  const z=(e:Complex|undefined)=>{try{return e?impedance(terminationImpedance(e,z0)):''}catch{return ''}},field=(side:'source'|'load',name:string)=>[this.input(name+' R',this.own[side].re,'Ω',t=>{this.own[side].re=t}),this.input(name+' X',this.own[side].im,'Ω',t=>{this.own[side].im=t})];
  // A matching network sees the conjugate of the impedance it has to present to the transistor.
  const circuit=(side:'source'|'load')=>{const e=ends?.[side];if(!e||!(Math.hypot(e.re,e.im)>1e-6))return null;const q=conj(terminationImpedance(e,z0));return act(side==='source'?'設計源端匹配電路':'設計負載端匹配電路',()=>this.design({ohms:q,hz,z0}),'b-link b-blue')};
  refill(this.form,this.fileRow(this.why,f),this.frequency(f.net),this.option('源與負載',Object.entries(names) as [Ends,string][],this.ends,e=>{this.ends=e}),...(this.ends==='own'?[...field('source','源端'),...field('load','負載')]:[this.row('源阻抗',z(ends?.source),ends?'Ω':''),this.row('負載阻抗',z(ends?.load),ends?'Ω':'')]),
   this.row(g?.mag!=null?'最大可用增益':'最大穩定增益',fixed(dB(g?.mag??g?.msg)),'dB'),this.row(`${show(z0)} Ω 增益`,fixed(dB(g?.matched)),'dB'),el('div','b-form-links',circuit('source'),circuit('load')),
   steps([['最大可用增益，兩端都匹配時',v('G','max'),' = ',frac(['|',v('S','21'),'|'],['|',v('S','12'),'|']),'(',v('K'),' − √',v('K','','2'),' − 1)'],['源端要看到輸入反射的共軛',v('Γ','S'),' = ',v('Γ','in','*'),' ,  ',v('Γ','L'),' = ',v('Γ','out','*')]],'不穩定的頻率只能用到最大穩定增益'));
  const line=(id:string,name:string,color:string,get:(r:typeof rows[number],i:number)=>number|undefined,extra:Partial<Curve>={}):Curve=>({id,name,color,axis:'left',xLabel:'頻率 (GHz)',yLabel:'增益 (dB)',points:rows.map((r,i)=>{const y=get(r,i);return {x:r.hz/1e9,y:y===undefined||!Number.isFinite(y)?NaN:y}}),...extra});
  this.draw([line('p','兩埠 '+show(z0)+' Ω',BLUE,r=>dB(r.g?.matched)),line('m','最大可用增益',GREEN,r=>dB(r.g?.mag)),line('s','最大穩定增益',GREY,r=>r.g?.mag==null?dB(r.g?.msg):undefined,{dash:'5 3'}),...(ends&&this.ends!=='none'?[line('c',`固定用 ${show(hz/1e9)} GHz 的匹配`,ORANGE,(_,i)=>this.with(f,i,ends))]:[])].filter(c=>c.points.some(p=>Number.isFinite(p.y))));
 }
 private with(f:NetFile,i:number,e:{source:Complex;load:Complex}){try{return dB(transducerGain(sampleScattering(f.net,i).value,e.source,e.load))}catch{return undefined}}
 private terminations(s:readonly (readonly Complex[])[],z0:number):{source:Complex;load:Complex}{
  const zero={re:0,im:0};if(this.ends==='none')return {source:zero,load:zero};if(this.ends==='both')return simultaneousConjugateMatch(s);
  if(this.ends==='source')return {source:conjugateTermination(s,'source',zero),load:zero};if(this.ends==='load')return {source:zero,load:conjugateTermination(s,'load',zero)};
  const gamma=(q:{re:string;im:string},name:string):Complex=>{const r=number(q.re),x=number(q.im);if(!(r>0)||!Number.isFinite(x))throw Error(name+'的電阻要大於 0');const d=(r+z0)**2+x*x;return {re:(r*r-z0*z0+x*x)/d,im:2*x*z0/d}};
  return {source:gamma(this.own.source,'源端'),load:gamma(this.own.load,'負載')};
 }
}
