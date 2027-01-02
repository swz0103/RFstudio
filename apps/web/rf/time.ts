import {order} from '../range';
import {atFile,bandpassTime,beyondBand,evenTrace,gateBandpass,lowpassTime,reachesZero,timeAt,TIME_WINDOWS,unmasked,type TimeWindow} from '../../../packages/analysis/time-domain';
import {index} from '../../../packages/model/network';
import {act,choice,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {DARK,fixed,GREEN,number,ORANGE,plain,show,type NetFile} from './frame';
import {NetworkTool,sName,trace} from './network-tool';
type View='ohms'|'step'|'impulse'|'envelope'|'gate';
const TITLE:Record<View,string>={ohms:'沿線阻抗',step:'步階響應',impulse:'脈衝響應',envelope:'帶通包絡',gate:'時間閘'};
const WINDOWS=[['none','不加窗，解析度最高'],['some','加窗，旁瓣 −44 dB'],['strong','加強，旁瓣 −98 dB']] as const;
export class TimeTool extends NetworkTool{
 private wanted:View='ohms';private param='0,0';private window:TimeWindow='none';private masked=true;private dc='';private from='';private to='';private start='';private stop='';private taper='';
 private readonly why=(f:NetFile)=>f.net.freqHz.length<4?'頻率點太少':undefined;
 protected render(){
  const f=this.file(this.why);if(!f){this.empty('放一個 S 參數檔進來','看出阻抗在哪裡改變，或濾掉不要的反射');return}
  const n=f.net,p=n.ports,N=n.freqHz.length,top=n.freqHz.at(N-1)!,lowest=n.freqHz.at(0)!;if(this.param.split(',').some(v=>Number(v)>=p))this.param='0,0';const [i,j]=this.param.split(',').map(Number),reflect=i===j,s=sName(i,j,p),name=shortName(f.source),key=f.source.id+'|'+this.param;
  const clear=()=>{this.from=this.to=this.start=this.stop=this.taper=this.dc=''},head:HTMLElement[]=[this.fileRow(this.why,f,clear)],which=el('div','b-opt',el('span','','參數'),choice('參數',Array.from({length:p*p},(_,k)=>[`${Math.floor(k/p)},${k%p}`,sName(Math.floor(k/p),k%p,p)] as const),this.param,k=>{this.param=k;clear();this.render()}));
  try{
   const even=this.once('even|'+key,()=>evenTrace(n,i,j,true)),zero=reachesZero(even);
   // A file that starts too high allows only two of the views; the wish is kept for the next file.
   const view:View=!zero&&this.wanted!=='gate'?'envelope':!reflect&&this.wanted==='ohms'?'step':this.wanted,low=view==='ohms'||view==='step'||view==='impulse';
   const views=(Object.keys(TITLE) as View[]).filter(k=>zero?reflect||k!=='ohms':k==='envelope'||k==='gate').map(k=>[k,TITLE[k]] as const);
   head.push(this.option('看什麼',views,view,k=>{this.wanted=k;this.from=this.to=''}),which);
   if(view!=='gate')head.push(this.option('頻率窗',WINDOWS,this.window,k=>{this.window=k}));
   const moved=(reach:number|undefined)=>reach===undefined?[]:[`頻率點不是等間隔，已用曲線補成等間隔；${show(reach*1e9,3)} ns 以後不可信`],{width,lobes}=TIME_WINDOWS[this.window];
   if(low){
    const typed=this.dc?number(this.dc):undefined,t=this.once(['low',key,this.window,typed].join('|'),()=>lowpassTime(even,reflect,n.z0[i].re,this.window,typed)),y=view==='ohms'?t.apparentOhms:view==='step'?t.step:t.impulse,ns=t.timeSeconds.map(x=>x*1e9);
    if(t.dcSource!=='file')head.push(this.input('直流值 '+s,this.dc||show(t.dc,4),'',x=>{this.dc=x.trim()}));
    // Show what happens: until the response has settled to within one percent of its largest value.
    const peak=Math.max(...t.impulse.map(Math.abs)),last=t.impulse.reduce((a,b,k)=>t.timeSeconds[k]>=0&&Math.abs(b)>peak*.01?k:a,0),auto=[-Math.max(4*t.timeStepSeconds*1e9,ns[last]*.08),Math.min(ns.at(-1)!,Math.max(ns[last]*1.25,20*t.timeStepSeconds*1e9))],[a,b]=order(this.from?number(this.from):auto[0],this.to?number(this.to):auto[1]);
    if(!(a<b))throw Error('結束時間要大於開始時間');
    const inside=(x:readonly number[],y:readonly (number|null)[])=>x.flatMap((q,k)=>q>=a&&q<=b?[{x:q,y:y[k]??NaN}]:[]),seen=inside(ns,y),off=view==='ohms'&&t.peeled?inside(t.peeled.timeSeconds.map(x=>x*1e9),t.peeled.ohms):undefined,z=(off??seen).map(q=>q.y).filter(Number.isFinite),lo=Math.min(...z),hi=Math.max(...z);
    const guessed=t.dcSource==='file'?[]:[t.measuredFromHz>1.5*even.stepHz?`${show(t.measuredFromHz/1e6)} MHz 以下沒有量，由其他頻率推算`:t.dcSource==='typed'?'直流值是填的':'直流值由其他頻率推算，可以自行修改'],rows=t.timeSeconds.map((x,k)=>[x,t.impulse[k],t.step[k],t.apparentOhms[k]??'',...(t.peeled?[t.peeled.timeSeconds[k]??'',t.peeled.ohms[k]??'']:[])]);
    this.title(view==='ohms'?`沿線阻抗 ${fixed(lo)} 到 ${fixed(hi)} Ω`:`${s} 的${TITLE[view]}`,[...(view==='ohms'?['反射的時間是來回，距離要除以 2。損耗會被當成反射，越後面越不準']:guessed.length?[]:[name]),...guessed,...moved(t.reachSeconds)].join('　'),act('輸出數值',()=>this.csv(`${name}_${s}_時域.csv`,[['時間 (s)','脈衝','步階','沒有扣掉前面反射的阻抗 (Ω)',...(t.peeled?['時間 (s)','沿線阻抗 (Ω)']:[])],...rows]),'b-primary'));
    refill(this.form,...head,this.input('時間從',this.from||show(a,3),'ns',x=>{this.from=x.trim()}),this.input('時間到',this.to||show(b,4),'ns',x=>{this.to=x.trim()}),this.row('時間解析度',show(width*.5e12/top),'ps'),
     steps([['把頻率響應換到時間',v('h'),'(',v('t'),') = IFFT ',v('S'),'(',v('f'),')'],['累加得到步階，再換成阻抗',v('Z'),'(',v('t'),') = ',v('Z','0'),frac(['1 + ',v('ρ'),'(',v('t'),')'],['1 − ',v('ρ'),'(',v('t'),')'])],...(off?[['從第一段開始，一段一段扣掉前面反射的影響',v('Z','k+1'),' = ',v('Z','k'),frac(['1 + ',v('r','k')],['1 − ',v('r','k')])] as const]:[])],'最高頻率越高，看得越細；頻率間隔越小，看得越長'));
    const [main,other]=off?[off,seen]:[seen,undefined];
    this.draw([...(other?[{id:'u',name:'沒有扣掉前面的反射',color:ORANGE,axis:'left' as const,width:1.2,xLabel:'時間 (ns)',yLabel:'阻抗 (Ω)',points:other}]:[]),{id:'t',name:off?'沿線阻抗':s,color:DARK,axis:'left',xLabel:'時間 (ns)',yLabel:view==='ohms'?'阻抗 (Ω)':TITLE[view],points:main}],[],[undefined,undefined],view==='ohms'?[n.z0[0].re]:[0]);return;
   }
   const need=zero?'':`這個檔案從 ${show(lowest/1e6)} MHz 開始，離 0 Hz 太遠，只能看包絡和時間閘`,band=this.once('band|'+key,()=>evenTrace(n,i,j,false)),t=this.once(['time',key,view==='gate'?'none':this.window].join('|'),()=>bandpassTime(band,view==='gate'?'none':this.window)),M=t.fftPoints,pts=Array.from({length:M},(_,q)=>{const k=(q+M/2)%M,h=t.impulse[k];return {x:timeAt(t,k)*1e9,y:Math.hypot(h.re,h.im)}}),high=pts.reduce((a,b)=>b.y>a.y?b:a),wide=1e9/(top-lowest),half=t.periodSeconds*5e8;
   const gate=[this.start?number(this.start):Math.max(-half,high.x-4*wide),this.stop?number(this.stop):Math.min(half*.999,high.x+4*wide),this.taper?number(this.taper):wide];
   if(view==='envelope'){
    const strong=pts.filter(q=>q.y>high.y*.01),[a,b]=order(this.from?number(this.from):Math.max(-half,strong[0].x-2*wide),this.to?number(this.to):Math.min(half,strong.at(-1)!.x+2*wide));if(!(a<b))throw Error('結束時間要大於開始時間');
    this.title(`${s} 的主要路徑在 ${show(high.x,3)} ns，強度 ${show(high.y,3)}`,[need||name,...moved(t.reachSeconds)].join('　'),act('輸出數值',()=>this.csv(`${name}_${s}_包絡.csv`,[['時間 (s)','實部','虛部','幅度'],...pts.map((q,m)=>{const h=t.impulse[(m+M/2)%M];return [q.x/1e9,h.re,h.im,q.y]})]),'b-primary'));
    refill(this.form,...head,this.input('時間從',this.from||show(a,3),'ns',x=>{this.from=x.trim()}),this.input('時間到',this.to||show(b,4),'ns',x=>{this.to=x.trim()}),this.row('時間解析度',show(width*wide*1e3),'ps'),this.row('旁瓣比主峰低',show(-lobes),'dB'),this.row('最長時間',show(half),'ns'),steps([['帶內的資料直接換到時間，除以窗的總和',v('h'),'(',v('t'),') = Σ ',v('w'),v('S'),'e',el('sup','','j2π',v('f'),v('t')),' ÷ Σ ',v('w')],['看幅度，就是每條路徑的強弱','|',v('h'),'(',v('t'),')|']],'只看幅度，所以不能換成阻抗'));
    this.draw([{id:'t',name:s,color:DARK,axis:'left',xLabel:'時間 (ns)',yLabel:'幅度',points:pts.filter(q=>q.x>=a&&q.x<=b)}],[],[0,undefined]);return;
   }
   const [from,to,w]=gate,[a,b]=order(from,to),box=[this.input('保留從',this.start||show(a,4),'ns',x=>{this.start=x.trim()}),this.input('保留到',this.stop||show(b,4),'ns',x=>{this.stop=x.trim()}),this.input('邊緣漸變',this.taper||show(w,3),'ns',x=>{this.taper=x.trim()}),...(reflect?[this.option('前面的反射',[['yes','照量到的'],['no','補回它擋掉的部分']] as const,this.masked?'yes':'no',k=>{this.masked=k==='yes'})]:[])];
   const how=steps([['頻帶兩端先往外推算，再換到時間，只留下選定的一段',v('h','閘'),'(',v('t'),') = ',v('h'),'(',v('t'),') ',v('w'),'(',v('t'),')'],['再換回頻率，只留下量過的頻率',v('S','閘'),'(',v('f'),') = FFT ',v('h','閘'),'(',v('t'),')'],...(reflect&&!this.masked?[['前面的反射讓通過的變少，除回來',v('S','閘'),' ÷ (1 − |',v('S','前'),'|²)'] as const]:[])],reflect&&!this.masked?'當作前面那一段沒有損耗；有損耗時補得不夠':'頻帶兩端的誤差比中間大');
   if(!(a<b)||!(w>=0)||2*w>b-a){this.refuse('時間閘設定不對','結束要大於開始，漸變不能超過一半寬度',...head,...box,how);return}
   const far=this.once('far|'+key,()=>beyondBand(band)),cut=(x:number,y:number,e:number)=>gateBandpass(band,far,{startSeconds:x*1e-9,stopSeconds:y*1e-9,taperSeconds:e*1e-9}).value,kept=cut(a,b,w),start=Math.max(-half,Math.min(0,a)-2*wide),shown=atFile(n,band,reflect&&!this.masked&&a>start?unmasked(kept,cut(start,a,Math.min(w,(a-start)/2))):kept);
   const before=Array.from(n.freqHz,(hz,k)=>{const q=index(n,k,i,j);return {hz,v:{re:n.data.at(q)!,im:n.data.at(q+1)!}}}),after=before.map((q,k)=>({hz:q.hz,v:shown[k]}));
   this.title(`${s} 只保留 ${show(a,3)} 到 ${show(b,3)} ns`,[`最強的路徑在 ${show(high.x,3)} ns`,'是計算結果，不是新的量測',...moved(band.reachSeconds)].join('　'),...(reflect?[this.keep(`${name}_${s}_時間閘.s1p`,()=>this.touchstone(after.map(q=>({hz:q.hz,s:[[q.v]]})),1,n.z0[i].re,`${s} 時間閘 ${show(a)} 到 ${show(b)} ns`))]:[]),act('輸出數值',()=>this.csv(`${name}_${s}_時間閘.csv`,[['頻率 (Hz)','原始實部','原始虛部','閘後實部','閘後虛部'],...before.map((q,k)=>[q.hz,q.v.re,q.v.im,shown[k].re,shown[k].im])]),'b-primary'));
   refill(this.form,...head,...box,how);this.draw([{...trace('o',s+' 原始',ORANGE,'db',before),width:1.2},trace('g',s+' 閘後',GREEN,'db',after)]);
  }catch(e){this.refuse('換不到時域',plain(e,'這個參數有缺少的資料，或檔案太大'),...head,...(head.includes(which)?[]:[which]))}
 }
}
