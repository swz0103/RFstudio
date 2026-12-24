import type {Source} from '../../packages/model/source';
import {sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {characterizeLineSweep,MEASURED_LINE_TOLERANCE} from '../../packages/analysis/line-sweep';
import {lineCsvHeader,lineCsvRow} from '../../packages/project/line-export';
import {lineMetricPoints,lineMetricLabels,lineMetrics,type LineMetric} from '../../packages/analysis/line-metrics';
import type {LineSweepRow} from '../../packages/analysis/line-sweep';
import {svg} from '../../packages/chart/xy';
import {download} from './browser-export';
interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
export function initLineCharacterization(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const mode=get<HTMLSelectElement>('lineMode'),long=get<HTMLSelectElement>('lineLong'),short=get<HTMLSelectElement>('lineShort'),ll=get<HTMLInputElement>('lineLongM'),sl=get<HTMLInputElement>('lineShortM'),min=get<HTMLInputElement>('lineVmin'),max=get<HTMLInputElement>('lineVmax'),plane=get<HTMLInputElement>('linePlane'),run=get<HTMLButtonElement>('lineRun'),status=get('lineStatus');
 const metric=get<HTMLSelectElement>('lineMetric'),plot=get('linePlot');
 for(const m of lineMetrics)metric.append(new Option(lineMetricLabels[m],m));
 let result:LineSweepRow[]|undefined,revision=0;
 function render(){plot.replaceChildren();metric.disabled=!result;if(result){const m=metric.value as LineMetric;plot.innerHTML=svg(lineMetricPoints(result,m),'line','頻率 (GHz)',1e9,lineMetricLabels[m],true);}}
 metric.onchange=render;
 let signature='';
 function controls(){revision++;result=undefined;render();const two=mode.value==='two';get('lineShortField').hidden=get('lineShortLengthField').hidden=!two;run.disabled=!plane.checked||!long.value||two&&(!short.value||short.value===long.value);status.textContent='Provide lengths, independent phase velocity bounds and calibrated reference planes.';}
 for(const q of [mode,long,short,plane])q.onchange=controls;
 for(const q of [ll,sl,min,max])q.oninput=controls;
 run.onclick=()=>void access.run(async()=>{try{
  const token=++revision;result=undefined;render();
  const two=mode.value==='two',a=access.lookup(long.value)?.net,b=two?access.lookup(short.value)?.net:undefined;
  if(!a||two&&(!b||a===b||short.value===long.value)||!plane.checked)throw Error('Select distinct calibrated line sources');
  const required=[ll,min,max,...(two?[sl]:[])];if(required.some(q=>!q.value.trim()))throw Error('Explicit lengths and velocity bounds required');
  const input={longer:a,lengthM:Number(ll.value)/1000,shorter:b?{network:b,lengthM:Number(sl.value)/1000}:undefined,referencePlane:'calibrated-line-ends' as const,phaseVelocityMin:Number(min.value),phaseVelocityMax:Number(max.value),modelTolerance:MEASURED_LINE_TOLERANCE};
  const rows=[lineCsvHeader()],samples:LineSweepRow[]=[];let invalid=0,count=0;
  for(const row of characterizeLineSweep(input)){rows.push(lineCsvRow(input,row));samples.push(row);if(row.status==='invalid')invalid++;if(++count%128===0){status.textContent=count+' / '+a.freqHz.length;await new Promise<void>(r=>setTimeout(r,0));if(token!==revision)return;}}
  if(token!==revision)throw Error('Inputs changed; discard stale result');
  result=samples;render();
  download(new Blob(['\ufeff',rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),'line-characterization.csv');
  const ok=samples.filter(q=>q.status==='ok'),near=ok.filter(q=>q.status==='ok'&&q.value.nearHalfWave).length,worst=ok.reduce((m,q)=>q.status==='ok'?Math.max(m,q.value.modelResidual):m,0);
  status.textContent=count+' points | '+invalid+' invalid | diagnostic CSV exported; no calibration certificate'+(near?' | '+near+' 點接近半波長，特性阻抗與 RLGC 較不可靠':'')+(worst>.03?' | 與均勻對稱線最大相差 '+worst.toPrecision(2):'');
 }catch(e){status.textContent=e instanceof Error?e.message:String(e);}});
 controls();
 return ()=>{const available=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===2),next=JSON.stringify(available.map(s=>[s.id,sourceLabel(s)]));if(next===signature)return;signature=next;for(const q of [long,short]){const old=q.value;q.replaceChildren(new Option('請選擇',''));for(const s of available)q.append(new Option(sourceLabel(s),s.id));q.value=available.some(s=>s.id===old)?old:'';}controls();};
}
