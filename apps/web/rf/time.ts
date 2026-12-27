import {order} from '../range';
import {bandpassTime,gateBandpass,lowpassTime,timeAt} from '../../../packages/analysis/time-domain';
import {index,type NetworkView} from '../../../packages/model/network';
import {act,choice,el,refill} from '../dom';
import {frac,steps,v} from '../cal/formulas';
import {shortName} from '../files';
import {BLUE,fixed,GREEN,number,ORANGE,plain,show,type NetFile} from './frame';
import {NetworkTool,sName,trace} from './network-tool';
type View='ohms'|'step'|'impulse'|'envelope'|'gate';
const TITLE:Record<View,string>={ohms:'沿線阻抗',step:'步階響應',impulse:'脈衝響應',envelope:'帶通包絡',gate:'時間閘'};
/** Low-pass needs every frequency to be a multiple of the step, starting with the first one or with DC. */
function grid(n:NetworkView):{even:boolean;harmonic:boolean;dc:boolean;step:number}{
 const N=n.freqHz.length,f0=n.freqHz.at(0)!,step=N>1?(n.freqHz.at(N-1)!-f0)/(N-1):0,near=(a:number,b:number)=>Math.abs(a-b)<=Math.min(step*1e-8,8*Number.EPSILON*Math.max(1,Math.abs(a),Math.abs(b)));
 const even=N>2&&step>0&&Array.from(n.freqHz).every((f,k)=>near(f,f0+k*step));return {even,harmonic:even&&(f0===0||near(f0,step)),dc:f0===0,step};
}
export class TimeTool extends NetworkTool{
 private wanted:View='ohms';private param='0,0';private smooth=false;private dc='';private from='';private to='';private start='';private stop='';private taper='';
 private readonly why=(f:NetFile)=>grid(f.net).even?undefined:'頻率間隔不相等';
 protected render(){
  const f=this.file(this.why);if(!f){refill(this.form,...(this.files().length?[this.fileRow(this.why,f)]:[]));this.empty('放一個等間隔頻率的 S 參數檔進來','看出阻抗在哪裡改變，或濾掉不要的反射');return}
  const n=f.net,p=n.ports,g=grid(n);if(this.param.split(',').some(v=>Number(v)>=p))this.param='0,0';const [i,j]=this.param.split(',').map(Number),reflect=i===j,s=sName(i,j,p);
  // A file without DC only allows two of the views; the wish is kept for the next file.
  const view:View=!g.harmonic&&this.wanted!=='gate'?'envelope':!reflect&&this.wanted==='ohms'?'step':this.wanted;
  const views=(Object.keys(TITLE) as View[]).filter(k=>g.harmonic?reflect||k!=='ohms':k==='envelope'||k==='gate').map(k=>[k,TITLE[k]] as const),low=view==='ohms'||view==='step'||view==='impulse';
  const clear=()=>{this.from=this.to=this.start=this.stop=this.taper=this.dc=''},head:HTMLElement[]=[this.fileRow(this.why,f,clear),this.option('看什麼',views,view,k=>{this.wanted=k;this.from=this.to=''}),el('div','b-opt',el('span','','參數'),choice('參數',Array.from({length:p*p},(_,k)=>[`${Math.floor(k/p)},${k%p}`,sName(Math.floor(k/p),k%p,p)] as const),this.param,k=>{this.param=k;clear();this.render()}))];
  // The first frequency is one step above DC; its real part is a visible, editable starting value.
  const first=n.data.at(index(n,0,i,j))!,dc=g.dc?undefined:this.dc?number(this.dc):Math.max(-1,Math.min(1,first)),name=shortName(f.source);
  if(view!=='gate')head.push(this.option('頻率窗',[['no','不加窗，解析度最高'],['yes','加窗，旁瓣較小']] as const,this.smooth?'yes':'no',k=>{this.smooth=k==='yes'}));
  if(low&&!g.dc)head.push(this.input('直流值 '+s,this.dc||show(dc,4),'',t=>{this.dc=t.trim()}));
  const need=g.harmonic?'':'這個檔案不是從直流開始的倍頻，只能看包絡和時間閘';
  try{
   if(low){
    const t=this.once(['low',f.source.id,this.param,this.smooth,dc].join('|'),()=>lowpassTime(n,i,j,this.smooth?'raised-cosine':'rectangular',dc)),y=view==='ohms'?t.apparentOhms:view==='step'?t.step:t.impulse,ns=t.timeSeconds.map(x=>x*1e9);
    // Show what happens: until the response has settled to within one percent of its largest value.
    const peak=Math.max(...t.impulse.map(Math.abs)),last=t.impulse.reduce((a,b,k)=>t.timeSeconds[k]>=0&&Math.abs(b)>peak*.01?k:a,0),auto=[-Math.max(4*t.timeStepSeconds*1e9,ns[last]*.08),Math.min(ns.at(-1)!,Math.max(ns[last]*1.25,20*t.timeStepSeconds*1e9))],[a,b]=order(this.from?number(this.from):auto[0],this.to?number(this.to):auto[1]);
    if(!(a<b))throw Error('結束時間要大於開始時間');
    const seen=ns.flatMap((x,k)=>x>=a&&x<=b?[{x,y:y[k]??NaN}]:[]),z=seen.map(q=>q.y).filter(Number.isFinite),lo=Math.min(...z),hi=Math.max(...z);
    this.title(view==='ohms'?`沿線阻抗 ${fixed(lo)} 到 ${fixed(hi)} Ω`:`${s} 的${TITLE[view]}`,view==='ohms'?'反射的時間是來回，距離要除以 2。前面有大的變化時，後面的數值只供參考':g.dc?name:`${name}　直流值用第一點估計，可以自行修改`,act('輸出數值',()=>this.csv(`${name}_${s}_時域.csv`,[['時間 (s)','脈衝','步階','阻抗 (Ω)'],...t.timeSeconds.map((x,k)=>[x,t.impulse[k],t.step[k],t.apparentOhms[k]??''])]),'b-primary'));
    refill(this.form,...head,this.input('時間從',this.from||show(a,3),'ns',x=>{this.from=x.trim()}),this.input('時間到',this.to||show(b,4),'ns',x=>{this.to=x.trim()}),this.row('時間解析度',show(.5e12/(n.freqHz.at(n.freqHz.length-1)!)),'ps'),
     steps([['把頻率響應換到時間',v('h'),'(',v('t'),') = IFFT ',v('S'),'(',v('f'),')'],['累加得到步階，再換成阻抗',v('Z'),'(',v('t'),') = ',v('Z','0'),frac(['1 + ',v('ρ'),'(',v('t'),')'],['1 − ',v('ρ'),'(',v('t'),')'])]],'最高頻率越高，看得越細；頻率間隔越小，看得越長'));
    this.draw([{id:'t',name:s,color:BLUE,axis:'left',xLabel:'時間 (ns)',yLabel:view==='ohms'?'阻抗 (Ω)':TITLE[view],points:seen}],[],[undefined,undefined],view==='ohms'?[n.z0[0].re]:[0]);return;
   }
   const t=this.once(['band',f.source.id,this.param,view==='gate'?false:this.smooth].join('|'),()=>bandpassTime(n,i,j,view!=='gate'&&this.smooth?'hann':'rectangular')),N=t.fftPoints,pts=Array.from({length:N},(_,q)=>{const k=(q+N/2)%N,h=t.impulse[k];return {x:timeAt(t,k)*1e9,y:Math.hypot(h.re,h.im)}}),top=pts.reduce((a,b)=>b.y>a.y?b:a),wide=1e9/(n.freqHz.at(n.freqHz.length-1)!-n.freqHz.at(0)!),half=t.periodSeconds*5e8;
   const gate=[this.start?number(this.start):Math.max(-half,top.x-4*wide),this.stop?number(this.stop):Math.min(half*.999,top.x+4*wide),this.taper?number(this.taper):wide];
   if(view==='envelope'){
    const strong=pts.filter(q=>q.y>top.y*.01),[a,b]=order(this.from?number(this.from):Math.max(-half,strong[0].x-2*wide),this.to?number(this.to):Math.min(half,strong.at(-1)!.x+2*wide));if(!(a<b))throw Error('結束時間要大於開始時間');
    this.title(`${s} 的主要路徑在 ${show(top.x,3)} ns`,need||name,act('輸出數值',()=>this.csv(`${name}_${s}_包絡.csv`,[['時間 (s)','實部','虛部','幅度'],...pts.map((q,m)=>{const h=t.impulse[(m+N/2)%N];return [q.x/1e9,h.re,h.im,q.y]})]),'b-primary'));
    refill(this.form,...head,this.input('時間從',this.from||show(a,3),'ns',x=>{this.from=x.trim()}),this.input('時間到',this.to||show(b,4),'ns',x=>{this.to=x.trim()}),this.row('時間解析度',show(wide*1e3),'ps'),this.row('最長時間',show(half),'ns'),steps([['帶內的資料直接換到時間',v('h'),'(',v('t'),') = IFFT ',v('S'),'(',v('f'),')'],['看幅度，就是每條路徑的強弱','|',v('h'),'(',v('t'),')|']],'沒有直流資料，所以不能換成阻抗'));
    this.draw([{id:'t',name:s,color:BLUE,axis:'left',xLabel:'時間 (ns)',yLabel:'幅度',points:pts.filter(q=>q.x>=a&&q.x<=b)}],[],[0,undefined]);return;
   }
   const [from,to,w]=gate,[a,b]=order(from,to),box=[this.input('保留從',this.start||show(a,4),'ns',x=>{this.start=x.trim()}),this.input('保留到',this.stop||show(b,4),'ns',x=>{this.stop=x.trim()}),this.input('邊緣漸變',this.taper||show(w,3),'ns',x=>{this.taper=x.trim()})],how=steps([['換到時間，只留下選定的一段',v('h','閘'),'(',v('t'),') = ',v('h'),'(',v('t'),') ',v('w'),'(',v('t'),')'],['再換回頻率',v('S','閘'),'(',v('f'),') = FFT ',v('h','閘'),'(',v('t'),')']],'頻帶兩端的誤差比中間大');
   if(!(a<b)||!(w>=0)||2*w>b-a){this.refuse('時間閘設定不對','結束要大於開始，漸變不能超過一半寬度',...head,...box,how);return}
   const out=gateBandpass(t,{startSeconds:a*1e-9,stopSeconds:b*1e-9,taperSeconds:w*1e-9}),before=Array.from(n.freqHz,(hz,k)=>{const q=index(n,k,i,j);return {hz,v:{re:n.data.at(q)!,im:n.data.at(q+1)!}}}),after=before.map((q,k)=>({hz:q.hz,v:out.value[k]}));
   this.title(`${s} 只保留 ${show(a,3)} 到 ${show(b,3)} ns`,`最強的路徑在 ${show(top.x,3)} ns　是計算結果，不是新的量測`,...(reflect?[this.keep(`${name}_${s}_時間閘.s1p`,()=>this.touchstone(after.map(q=>({hz:q.hz,s:[[q.v]]})),1,n.z0[i].re,`${s} 時間閘 ${show(a)} 到 ${show(b)} ns`))]:[]),act('輸出數值',()=>this.csv(`${name}_${s}_時間閘.csv`,[['頻率 (Hz)','原始實部','原始虛部','閘後實部','閘後虛部'],...before.map((q,k)=>[q.hz,q.v.re,q.v.im,out.value[k].re,out.value[k].im])]),'b-primary'));
   refill(this.form,...head,...box,how);this.draw([{...trace('o',s+' 原始',ORANGE,'db',before),width:1.2},trace('g',s+' 閘後',GREEN,'db',after)]);
  }catch(e){this.refuse('換不到時域',plain(e,'這個參數有缺少的資料，或檔案太大'),...head)}
 }
}
