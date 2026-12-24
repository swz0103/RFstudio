import {chooseTrlLines,designTrlLines} from '../../../../packages/calibration/trl-line-design';
import type {Curve} from '../../../../packages/chart/multi';
import {benchPalette} from '../../../../packages/model/origin-style';
import {download} from '../../browser-export';
import {act,el,entry} from '../dom';
import {frequencyRange} from '../files';
import type {BenchHost} from '../host';
import {FigureView} from './figure-view';
/** From a frequency range to the lines a TRL board needs. */
export class DesignView {
 readonly root=el('div','b-cal-design');private readonly head=el('div','b-result-head');private readonly figure:FigureView;private readonly form=el('div','b-form');private readonly boards=el('div','b-design-boards');
 private readonly values={start:'1',stop:'20',permittivity:'2.9',thru:'0'};
 constructor(private readonly host:BenchHost,private readonly back:()=>void){this.figure=new FigureView(host);this.root.append(this.head,el('div','b-design-body',el('div','b-design-main',this.figure.root,this.boards),this.form))}
 render(){
  const v=this.values,num=(k:keyof typeof v)=>Number(v[k]),field=(k:keyof typeof v,name:string,unit:string)=>el('label','b-opt',el('span','',name),el('span','b-unit',entry(name,v[k],t=>{v[k]=t;this.render()},true),el('span','',unit)));
  const f=[field('start','最低頻率','GHz'),field('stop','最高頻率','GHz'),field('permittivity','等效介電常數',''),field('thru','直通長度','mm')];
  const back=act('回到校正',()=>this.back(),'b-link');
  try{
   const lo=num('start')*1e9,hi=num('stop')*1e9,eps=num('permittivity'),thru=num('thru')/1e3,lines=chooseTrlLines(eps,thru,lo,hi),q=designTrlLines({effectivePermittivity:eps,thruLengthM:thru,lineLengthsM:lines,startHz:lo,stopHz:hi}),mm=(m:number)=>(m*1e3).toFixed(2)+' mm';
   const rows=q.bands.map((b,i)=>({name:'傳輸線 '+(i+1),...b,lo:Math.max(lo,b.firstMinHz),hi:Math.min(hi,b.firstMaxHz)}));
   const save=()=>{download(new Blob(['\ufeffboard,length_mm,extra_length_mm,extra_delay_ps,from_GHz,to_GHz\r\n'+[`thru,${(thru*1e3).toFixed(4)},0,0,,`,...rows.map((b,i)=>[`line${i+1}`,(b.lengthM*1e3).toFixed(4),(b.deltaLengthM*1e3).toFixed(4),(b.deltaDelaySeconds*1e12).toFixed(3),(b.lo/1e9).toFixed(4),(b.hi/1e9).toFixed(4)].join())].join('\r\n')],{type:'text/csv'}),'TRL_線長.csv');this.host.report('已輸出 TRL_線長.csv')};
   this.head.replaceChildren(el('div','',el('h1','',`需要 ${rows.length} 條線`),el('p','b-note','整段頻率都有一條線落在 20° 到 160°，另外要一塊直通和一塊反射')),el('div','b-actions',back,act('輸出尺寸表',save,'b-primary')));
   const curves:Curve[]=rows.map((b,i)=>({id:'l'+i,name:b.name,color:benchPalette[i%benchPalette.length],xLabel:'頻率 (GHz)',yLabel:'相位差 (°)',axis:'left' as const,points:Array.from({length:201},(_,k)=>{const x=lo+(hi-lo)*k/200,y=360*x*b.deltaDelaySeconds;return {x:x/1e9,y:y<=180?y:NaN}})}));
   this.figure.show(curves,[],[0,180],[20,160]);const long=Math.max(...rows.map(b=>b.lengthM));
   const board=(name:string,m:number,color:string)=>{const bar=el('i');bar.style.width=34+66*m/long+'%';bar.style.setProperty('--c',color);return el('div','',el('span','',name),el('b','',mm(m)),el('div','',bar))};
   this.boards.replaceChildren(board('直通',thru,'#8b949d'),...rows.map((b,i)=>board(b.name,b.lengthM,benchPalette[i%benchPalette.length])));
   this.form.replaceChildren(...f,el('p','b-opt-head','每條線可用的範圍'),...rows.map(b=>el('div','b-opt',el('span','',b.name),el('span','',frequencyRange(b.lo,b.hi)))),el('div','b-steps',el('p','','相位差　Δφ = 360° × f × Δℓ × √ε / c'),el('p','b-steps-note','沒有算進損耗與製作公差，等效介電常數請用自己的疊構。')));
  }catch(e){this.head.replaceChildren(el('div','',el('h1','','這組數值算不出線長'),el('p','b-note',/[\u4e00-\u9fff]/.test((e as Error).message)?(e as Error).message:'最高頻率要大於最低頻率，等效介電常數至少 1')),el('div','b-actions',back));this.figure.show([]);this.boards.replaceChildren();this.form.replaceChildren(...f)}
 }
}
