import type {NetworkView} from '../../packages/model/network';
import {bandpassTime,gateBandpass,timeAt,lowpassTime,type LowpassResult,type LowpassWindow,type BandpassTimeResult,type TimeWindow} from '../../packages/analysis/time-domain';
import {svg} from '../../packages/chart/xy';
import {csvCell} from '../../packages/format/csv';
import {download} from './browser-export';

interface Access{network:()=>NetworkView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
export function initTimeDomain(anchor:HTMLElement,access:Access):()=>void{
 const panel=document.createElement('section');panel.setAttribute('aria-label','時域分析');
 const title=document.createElement('h3');title.textContent='時域分析 / Time Gating';
 const note=document.createElement('p');note.className='notice';note.textContent='複數帶通包絡，非低通 TDR 阻抗。等距量測頻率才可使用；零填充只增加取樣密度。Gate 修改原頻帶資料，非新量測或校正。';
 const fields=document.createElement('div');fields.className='analysis-fields';
 function label(name:string,el:HTMLElement){const l=document.createElement('label');l.textContent=name;l.append(el);fields.append(l);}
 const trace=document.createElement('select');trace.id='tdTrace';label('S 參數',trace);
 const window=document.createElement('select');window.id='tdWindow';window.append(new Option('Rectangular','rectangular'),new Option('Hann','hann'));label('頻域窗',window);
 function number(name:string,id:string,value:string){const q=document.createElement('input');q.type='number';q.step='any';q.id=id;q.value=value;label(name,q);return q;}
 const start=number('Gate 起點 (ns)','tdStart',''),stop=number('Gate 終點 (ns)','tdStop',''),taper=number('Gate 漸變 (ns)','tdTaper','0');
 function button(id:string,name:string){const q=document.createElement('button');q.id=id;q.type='button';q.textContent=name;fields.append(q);return q;}
 const lowWindow=document.createElement('select');lowWindow.id='tdLowWindow';lowWindow.append(new Option('Rectangular','rectangular'),new Option('Raised cosine','raised-cosine'));label('低通頻域窗',lowWindow);
 const dc=number('缺少 DC 時的實數值（檔案有 DC 時留空）','tdDc','');
 const lowRun=button('tdLowRun','計算低通時域'),lowCsv=button('tdLowCsv','匯出低通 CSV');
 const metric=document.createElement('select');metric.id='tdLowMetric';metric.append(new Option('Step response','step'),new Option('Impulse','impulse'),new Option('表觀阻抗 (Ω)','ohms'));label('低通圖表',metric);
 const run=button('tdRun','計算時域'),csv=button('tdCsv','匯出時域 CSV'),gate=button('tdGate','匯出 Gate 頻域 CSV');
 const status=document.createElement('p');status.id='tdStatus';status.className='notice';status.setAttribute('role','status');
 const plot=document.createElement('div');plot.id='tdPlot';plot.setAttribute('aria-label','時域幅度圖');
 panel.append(title,note,fields,status,plot);anchor.after(panel);
 let low:{n:NetworkView;row:number;column:number;time:LowpassResult}|undefined;
 let result:{n:NetworkView;row:number;column:number;time:BandpassTimeResult}|undefined,signature='';
 function readiness(){const n=access.network();run.disabled=!n||!trace.value||n.freqHz.length<3||n.freqHz.length>50000;lowRun.disabled=!n||!trace.value||n.freqHz.length<3||n.freqHz.length>32768;lowCsv.disabled=metric.disabled=!low;csv.disabled=!result;gate.disabled=!result||result.time.window!=='rectangular'||[start,stop,taper].some(q=>!q.value.trim());}
 function reset(){low=undefined;result=undefined;plot.replaceChildren();status.textContent='請選擇有效 RF 來源與 S 參數。';readiness();}
 function refresh(){const n=access.network(),next=JSON.stringify([n?.sourceId,n?.ports,n?.freqHz.length]);if(next===signature)return;signature=next;const prior=trace.value;trace.replaceChildren();if(n)for(let i=0;i<n.ports;i++)for(let j=0;j<n.ports;j++)trace.append(new Option('S'+(i+1)+','+(j+1),i+':'+j));if(Array.from(trace.options).some(o=>o.value===prior))trace.value=prior;reset();}
 trace.onchange=window.onchange=lowWindow.onchange=reset;dc.oninput=reset;for(const q of [start,stop,taper])q.oninput=readiness;
 const guard=()=>{if(!result||access.network()!==result.n)throw Error('來源已變更；請重新計算');return result;};
 const exportCsv=(rows:string[],name:string)=>download(new Blob(['\ufeff',rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),name);
 run.onclick=()=>void access.run(async()=>{try{
  reset();const n=access.network();if(!n||run.disabled)throw Error('請選擇有效來源');const [row,column]=trace.value.split(':').map(Number),time=bandpassTime(n,row,column,window.value as TimeWindow);
  result={n,row,column,time};const points=Array.from({length:time.fftPoints},(_,j)=>{const i=(j+time.fftPoints/2)%time.fftPoints,v=time.impulse[i];return {x:timeAt(time,i),y:Math.hypot(v.re,v.im)};});
  plot.innerHTML=svg(points,'mag','時間 (ns)',1e-9,'帶通包絡幅度',true);
  status.textContent=time.inputPoints+' measured points / '+time.fftPoints+' FFT points；Δt='+Number((time.timeStepSeconds*1e12).toPrecision(6))+' ps；週期 '+Number((time.periodSeconds*1e9).toPrecision(6))+' ns';
  readiness();
 }catch(e){reset();status.textContent=e instanceof Error?e.message:String(e);}});
 csv.onclick=()=>{try{const {n,row,column,time}=guard(),rows=['source_sha256,row,column,frequency_start_Hz,frequency_step_Hz,input_points,fft_points,window,time_s,real,imag,magnitude'];for(let j=0;j<time.fftPoints;j++){const i=(j+time.fftPoints/2)%time.fftPoints,v=time.impulse[i];rows.push([n.sourceId,row+1,column+1,time.frequencyStartHz,time.frequencyStepHz,time.inputPoints,time.fftPoints,time.window,timeAt(time,i),v.re,v.im,Math.hypot(v.re,v.im)].map(csvCell).join(','));}exportCsv(rows,'rf-bandpass-time.csv');}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 gate.onclick=()=>{try{const {n,row,column,time}=guard();if([start,stop,taper].some(q=>!q.value.trim()))throw Error('Gate parameters required');const g={startSeconds:Number(start.value)*1e-9,stopSeconds:Number(stop.value)*1e-9,taperSeconds:Number(taper.value)*1e-9},out=gateBandpass(time,g),rows=['source_sha256,row,column,gate_start_s,gate_stop_s,gate_taper_s,fft_points,retained_time_samples,frequency_Hz,original_real,original_imag,gated_real,gated_imag'];out.value.forEach((v,i)=>{const j=2*(i*n.ports*n.ports+row*n.ports+column);rows.push([n.sourceId,row+1,column+1,g.startSeconds,g.stopSeconds,g.taperSeconds,time.fftPoints,out.retainedTimeSamples,n.freqHz.at(i)!,n.data.at(j)!,n.data.at(j+1)!,v.re,v.im].map(csvCell).join(','));});exportCsv(rows,'rf-time-gated-trace.csv');status.textContent='已匯出 '+out.value.length+' 原頻帶點；非原始量測、非校正結果。';}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};

 function plotLow(){if(!low)return;const q=low.time,key=metric.value;const values=key==='ohms'?q.apparentOhms:key==='impulse'?q.impulse:q.step;
 plot.innerHTML=svg(q.timeSeconds.map((x,i)=>({x,y:values[i]??NaN})),'mag','時間 (ns)',1e-9,key==='ohms'?'表觀阻抗 (Ω)':key==='impulse'?'離散 impulse':'Step response',true);}
 metric.onchange=plotLow;
 lowRun.onclick=()=>void access.run(async()=>{try{reset();const n=access.network();if(!n||lowRun.disabled)throw Error('請選擇有效來源');const [row,column]=trace.value.split(':').map(Number),time=lowpassTime(n,row,column,lowWindow.value as LowpassWindow,dc.value.trim()?Number(dc.value):undefined);low={n,row,column,time};metric.value='step';metric.options[2].disabled=!time.reflection;plotLow();status.textContent=time.inputPoints+' measured points / '+time.fftPoints+' lowpass FFT points；DC '+time.dc+' ('+time.dcSource+')；表觀阻抗非 TDR peeling';readiness();}catch(e){reset();status.textContent=e instanceof Error?e.message:String(e);}});
 lowCsv.onclick=()=>{try{if(!low||access.network()!==low.n)throw Error('來源已變更');const {n,row,column,time:q}=low,rows=['source_sha256,row,column,dc_source,dc_real,dc_imaginary_residual,window,reference_ohm,frequency_step_Hz,fft_points,time_s,impulse_discrete,step,apparent_ohm'];q.timeSeconds.forEach((t,i)=>rows.push([n.sourceId,row+1,column+1,q.dcSource,q.dc,q.dcImaginaryResidual,q.window,q.referenceOhms,q.frequencyStepHz,q.fftPoints,t,q.impulse[i],q.step[i],q.apparentOhms[i]??''].map(csvCell).join(',')));exportCsv(rows,'rf-lowpass-time.csv');}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 refresh();return refresh;
}
