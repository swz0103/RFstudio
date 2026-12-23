import {synthesizeLMatch,lMatchInput,lMatchReflection,matchBandSummary,synthesizeTwoSectionMatch,twoSectionInput,twoSectionReflection,tuneTwoSection,scanTwoSectionMatch,twoSectionTolerance,finiteQTwoSectionReflection,finiteQMatchPower,finiteQPowerSweep,type LMatch} from '../../packages/rf-core/l-match';
import {renderPlot,type Plot,type Curve} from '../../packages/chart/multi';
import {initTimeDomain} from './time-domain';
import {initNativeReport} from './native-calibration-report';
import {initMultiportCalibration} from './multiport-calibration';
import {initMultiportLine} from './multiport-line';
import {initTrlResearch} from './trl-research';
import {initTrlDesigner} from './trl-designer';
import {initLineCharacterization} from './line-characterization';
import {initTwoPortWorkspace} from './two-port-workspace';
import {initKitFit} from './kit-fit';
import {initPcbStandards} from './pcb-standards';
import {initSoltCalibration} from './solt-calibration';
import {initSolCalibration} from './sol-calibration';
import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {sampleScattering,sampleNetworkMatrix,mixedModeFourPort,reorderFourPort} from '../../packages/rf-core/network-matrix';
import {twoPortStability} from '../../packages/rf-core/stability';
import {twoPortGain,stabilityBoundary,transducerGain,conjugateTermination,terminationImpedance,simultaneousConjugateMatch} from '../../packages/rf-core/gain';
import {stabilityChart} from '../../packages/chart/stability-chart';
import {scatteringToAbcd} from '../../packages/rf-core/two-port';
import {csvCell} from '../../packages/format/csv';
import {download} from './browser-export';
import {networkSweep,renormalizationSweep,type SweepKind,type SweepSample} from '../../packages/analysis/network-sweep';
import {writeTouchstone} from '../../packages/project/touchstone-writer';

interface AnalysisAccess {
 sources:()=>readonly Source[];active:()=>string;
 lookup:(id:string)=>ParsedView|undefined;
 run:(task:()=>Promise<void>)=>Promise<void>;
 importKitModels:(files:readonly {name:string;text:string}[])=>Promise<string[]>;
 plotMetrics:(id:string,kind:'gain'|'stability')=>boolean;
}
const fmt=(n:number|null)=>n===null?'—':Number(n.toPrecision(8)).toString();
/** Transient read-only inspector. Committed source snapshots remain authoritative.
 * Only one sample is calculated; export reruns validation on the current controls. */
export function initNetworkAnalysis(access:AnalysisAccess):()=>void{
 const get=<T extends HTMLElement>(id:string)=>{const el=document.getElementById(id);if(!el)throw Error('RF 分析介面不完整');return el as T;};
 const source=get<HTMLSelectElement>('analysisSource'),sample=get<HTMLInputElement>('analysisIndex'),kind=get<HTMLSelectElement>('analysisKind');
 const meta=get('analysisMeta'),matrix=get('analysisMatrix'),diagnostics=get('analysisDiagnostics'),stability=get('analysisStability'),exportButton=get<HTMLButtonElement>('analysisExport');
 const sweepButton=get<HTMLButtonElement>('analysisSweep'),stableButton=get<HTMLButtonElement>('analysisStabilitySweep'),touchstone=get<HTMLButtonElement>('analysisTouchstone');
 const plotButton=get<HTMLButtonElement>('analysisPlotStability'),gainSweep=get<HTMLButtonElement>('analysisGainSweep'),gainPlot=get<HTMLButtonElement>('analysisPlotGain');
 const gain=get('analysisGain'),circles=get('analysisCircles');
 const renormZ=get<HTMLInputElement>('analysisRenormZ'),renormCsv=get<HTMLButtonElement>('analysisRenormCsv'),renormSnp=get<HTMLButtonElement>('analysisRenormSnp'),renormStatus=get('analysisRenormStatus');
 const matching=document.createElement('section');matching.id='rfMatching';matching.hidden=true;
 const matchTitle=document.createElement('h3');matchTitle.textContent='源／負載匹配與轉換功率增益 GT';
 const matchFields=document.createElement('div');matchFields.className='analysis-fields';
 const matchNumber=(label:string,value:string)=>{const l=document.createElement('label'),q=document.createElement('input');q.type='number';q.step='any';q.value=value;l.textContent=label;l.append(q);matchFields.append(l);return q;};
 const gsR=matchNumber('ΓS 實部','0'),gsI=matchNumber('ΓS 虛部','0'),glR=matchNumber('ΓL 實部','0'),glI=matchNumber('ΓL 虛部','0');
 const matchRun=document.createElement('button');matchRun.type='button';matchRun.textContent='計算全頻 GT';const matchReset=document.createElement('button');matchReset.type='button';matchReset.textContent='恢復匹配終端 Γ=0';
 const matchStatus=document.createElement('p'),matchChart=document.createElement('div');matching.append(matchTitle,matchFields,matchRun,matchReset,matchStatus,matchChart);circles.after(matching);
 let matchRevision=0;
 const clearMatching=()=>{matchRevision++;matchChart.replaceChildren();const n=access.lookup(source.value)?.net;matching.hidden=n?.ports!==2;matchRun.disabled=n?.ports!==2;matchStatus.textContent='輸入相對於來源共同實數 Z0 的被動終端反射係數；GT 為小訊號代數結果，不保證穩定操作。';};
 for(const q of [gsR,gsI,glR,glI])q.oninput=clearMatching;
 matchReset.onclick=()=>{for(const q of [gsR,gsI,glR,glI])q.value='0';clearMatching();};
 matchRun.onclick=()=>void access.run(async()=>{clearMatching();const token=matchRevision;try{
  const n=access.lookup(source.value)?.net;if(!n||n.ports!==2)throw Error('請選擇二埠來源');
  const gS={re:gsR.valueAsNumber,im:gsI.valueAsNumber},gL={re:glR.valueAsNumber,im:glI.valueAsNumber};
  if(![gS.re,gS.im,gL.re,gL.im].every(Number.isFinite)||Math.hypot(gS.re,gS.im)>=1||Math.hypot(gL.re,gL.im)>=1)throw Error('ΓS、ΓL 必須位於開放單位圓內');
  const curve=(id:string,name:string,color:string):Curve=>({id,name,color,xLabel:'Frequency (GHz)',yLabel:'Gain (dB)',points:[]});
  const matched=curve('matched','50 Ω/來源 Z0 匹配','#315d89'),tuned=curve('gt','指定終端 GT','#b45309');
  let invalid=0,unconditional=0,valid=0,last=performance.now();const db=(x:number)=>x>0?10*Math.log10(x):NaN;
  for(const q of networkSweep(n,'s')){let a=NaN,b=NaN;try{if(q.status!=='ok'||!q.matrix)throw Error('無效頻點');a=db(twoPortGain(q.matrix).matched);b=db(transducerGain(q.matrix,gS,gL));if(twoPortStability(q.matrix).verdict==='criteria-met')unconditional++;valid++;}catch{invalid++;}
   matched.points.push({x:q.frequencyHz/1e9,y:a});tuned.points.push({x:q.frequencyHz/1e9,y:b});
   if(performance.now()-last>=16){matchStatus.textContent=matched.points.length+' / '+n.freqHz.length;await new Promise<void>(r=>setTimeout(r,0));if(token!==matchRevision)return;last=performance.now();}}
  if(token!==matchRevision)return;matched.name=n.z0[0].re+' Ω 匹配 GT';const p:Plot={id:'matching-gt',title:'Transducer Gain',kind:'xy',grid:'z',traces:[],markers:[]};matchChart.innerHTML=renderPlot(p,[matched,tuned]);matchStatus.textContent='有效 '+valid+' / '+n.freqHz.length+' 點；無效 '+invalid+'；無條件穩定判據符合 '+unconditional+' 點。零增益（−∞ dB）留空，不補值。';
 }catch(e){if(token===matchRevision)matchStatus.textContent=String(e);}});
 const matchAt=document.createElement('p'),suggestSource=document.createElement('button'),suggestLoad=document.createElement('button');suggestSource.type=suggestLoad.type='button';suggestSource.textContent='依目前頻點共軛匹配源端';suggestLoad.textContent='依目前頻點共軛匹配負載端';matchFields.after(suggestSource,suggestLoad,matchAt);
 const suggest=(side:'source'|'load')=>{try{
  const n=access.lookup(source.value)?.net,index=Number(sample.value);if(!n||n.ports!==2||!Number.isInteger(index)||index<0||index>=n.freqHz.length)throw Error('請選擇有效二埠頻點');
  const q=sampleScattering(n,index),fixed=side==='source'?{re:glR.valueAsNumber,im:glI.valueAsNumber}:{re:gsR.valueAsNumber,im:gsI.valueAsNumber};
  const gamma=conjugateTermination(q.value,side,fixed),imp=terminationImpedance(gamma,q.z0),gs=side==='source'?gamma:fixed,gl=side==='load'?gamma:fixed,gt=transducerGain(q.value,gs,gl),criteria=twoPortStability(q.value).verdict;
  const [re,im]=side==='source'?[gsR,gsI]:[glR,glI];re.value=String(gamma.re);im.value=String(gamma.im);clearMatching();matchAt.textContent=(n.freqHz.at(index)!/1e9)+' GHz；目標 Z = '+imp.re.toPrecision(6)+(imp.im<0?' − j':' + j')+Math.abs(imp.im).toPrecision(6)+' Ω；GT = '+(gt>0?(10*Math.log10(gt)).toPrecision(6)+' dB':'−∞ dB')+'；'+(criteria==='criteria-met'?'此頻點符合無條件穩定判據':'穩定性未確立')+'。固定另一端，非同時共軛匹配。按計算全頻 GT 比較。';
 }catch(e){matchAt.textContent=String(e);}};
 suggestSource.onclick=()=>suggest('source');suggestLoad.onclick=()=>suggest('load');
 const suggestBoth=document.createElement('button');suggestBoth.type='button';suggestBoth.textContent='同時共軛匹配（設計頻點）';suggestLoad.after(suggestBoth);
 suggestBoth.onclick=()=>{try{const n=access.lookup(source.value)?.net,index=Number(sample.value);if(!n||n.ports!==2)throw Error('請選擇二埠來源');const q=sampleScattering(n,index),fit=simultaneousConjugateMatch(q.value),zs=terminationImpedance(fit.source,q.z0),zl=terminationImpedance(fit.load,q.z0);
 gsR.value=String(fit.source.re);gsI.value=String(fit.source.im);glR.value=String(fit.load.re);glI.value=String(fit.load.im);clearMatching();
 const z=(v:{re:number;im:number})=>v.re.toPrecision(6)+(v.im<0?' − j':' + j')+Math.abs(v.im).toPrecision(6)+' Ω';
 matchAt.textContent=(q.frequencyHz/1e9)+' GHz；ZS = '+z(zs)+'；ZL = '+z(zl)+'；GT = '+(fit.gain>0?(10*Math.log10(fit.gain)).toPrecision(6)+' dB':'−∞ dB')+'。單頻理想終端，非實體匹配網路；可計算全頻 GT。';}catch(e){matchAt.textContent=String(e);}};

 for(const q of [gsR,gsI,glR,glI])q.addEventListener('input',()=>{matchAt.textContent='';});source.addEventListener('change',()=>{matchAt.textContent='';});sample.addEventListener('input',()=>{matchAt.textContent='';});matchReset.addEventListener('click',()=>{matchAt.textContent='';});
 const lPanel=document.createElement('details');const lTitle=document.createElement('summary');lTitle.textContent='L 型匹配網路設計';lPanel.append(lTitle);matching.after(lPanel);
 const lf=document.createElement('div');lf.className='analysis-fields';
 const lField=(label:string,value:string)=>{const l=document.createElement('label'),q=document.createElement('input');q.type='number';q.step='any';q.value=value;l.textContent=label;l.append(q);lf.append(l);return q;};
 const lRef=lField('輸入參考阻抗 Ω','50'),lR=lField('負載 R Ω','200'),lX=lField('負載 X Ω','0'),lFrequency=lField('設計頻率 GHz','1');
 const lMin=lField('評估頻帶起點 GHz（留空自動）',''),lMax=lField('評估頻帶終點 GHz（留空自動）',''),lThreshold=lField('S11 門檻 dB','-10');
 const lMid=lField('兩段 L 中間阻抗 Ω（留空幾何平均）',''),lScanMin=lField('中間阻抗搜尋下限 Ω','25'),lScanMax=lField('中間阻抗搜尋上限 Ω','250');
 const lMeasured=document.createElement('input');lMeasured.type='checkbox';const lUse=document.createElement('label');lUse.append(lMeasured,'使用目前 S1P 量測負載及取樣頻點');lf.append(lUse);
 const lRun=document.createElement('button');lRun.type='button';lRun.textContent='求解全部理想 L 型匹配';const lResults=document.createElement('div'),lChart=document.createElement('div'),lNote=document.createElement('p');
 lNote.textContent='理想集中 L/C 元件，固定複數負載；不包含寄生、傳輸線、耐流及功率限制。頻率掃描僅示意固定負載近似。';lPanel.append(lf,lRun,lNote,lResults,lChart);
 const twoResults=document.createElement('div'),twoChart=document.createElement('div'),twoRun=document.createElement('button');twoRun.type='button';twoRun.textContent='求解兩段 L 串接';const scanRun=document.createElement('button');scanRun.type='button';scanRun.textContent='搜尋較佳中間阻抗';const scanNote=document.createElement('p');lPanel.append(twoRun,scanRun,scanNote,twoResults,twoChart);
 const clearTwo=()=>{twoResults.replaceChildren();twoChart.replaceChildren();scanNote.textContent='';};for(const q of [lScanMin,lScanMax])q.oninput=()=>{scanNote.textContent='';};
 const clearL=()=>{lResults.replaceChildren();lChart.replaceChildren();clearTwo();lMin.onchange=lMax.onchange=lThreshold.onchange=null;};lMid.oninput=clearTwo;for(const q of [lMin,lMax,lThreshold])q.addEventListener('input',clearTwo);
 const syncL=()=>{clearL();for(const q of [lR,lX,lFrequency])q.disabled=lMeasured.checked;lNote.textContent=lMeasured.checked?'使用目前 RF 分析來源的 S1P 原始頻率網格，採選定頻點求解，其他頻點使用各自量測阻抗；無效或非正電阻留空。不插值。理想集中 L/C，不含寄生及 PCB。':'理想集中 L/C 元件，固定複數負載；不包含寄生、傳輸線、耐流及功率限制。頻率掃描僅示意固定負載近似。';};
 lMeasured.onchange=syncL;source.addEventListener('change',clearL);sample.addEventListener('input',clearL);for(const q of [lRef,lR,lX,lFrequency])q.oninput=clearL;
 lRun.onclick=()=>{clearL();try{const z0=lRef.valueAsNumber,net=lMeasured.checked?access.lookup(source.value)?.net:undefined,index=Number(sample.value);
 if(lMeasured.checked&&(!net||net.ports!==1))throw Error('請在 RF 分析選擇有效 S1P 來源');
 const f=net?sampleScattering(net,index).frequencyHz:lFrequency.valueAsNumber*1e9,load=net?sampleNetworkMatrix(net,index,'z').value[0][0]:{re:lR.valueAsNumber,im:lX.valueAsNumber},solutions=synthesizeLMatch(z0,load,f);
 const sweep=net?Array.from({length:net.freqHz.length},(_,k)=>{const hz=net.freqHz.at(k)!;try{return {hz,z:sampleNetworkMatrix(net,k,'z').value[0][0]};}catch{return {hz,z:undefined};}}):Array.from({length:201},(_,k)=>({hz:f*(.5+k/200),z:load}));
 lNote.textContent=(net?'量測負載：':'固定負載：')+load.re.toPrecision(6)+' + j'+load.im.toPrecision(6)+' Ω @ '+(f/1e9).toPrecision(8)+' GHz；理想 L/C，零反射 dB 留空，無效資料不補值。';
 const table=document.createElement('table'),h=table.createTHead().insertRow();for(const t of ['方案／順序（輸入→負載）','串聯元件','並聯元件','設計點 Zin (Ω)','頻帶內最差 S11 / 通過點數','還原']){const th=document.createElement('th');th.textContent=t;h.append(th);}const body=table.createTBody(),fmt=(v:number)=>Number.isFinite(v)?v.toPrecision(6):v===-Infinity?'−∞':'—';
 const colors=['#315d89','#b45309','#16835d','#8967b6'];
 const editors=solutions.map((q,i)=>{const row=body.insertRow();row.insertCell().textContent='方案 '+(i+1)+' · '+(q.order==='series-shunt'?'串聯 → 並聯':'並聯 → 串聯');
  const component=(v:LMatch['series'],label:string)=>{const cell=row.insertCell(),input=document.createElement('input'),scale=v.kind==='L'?1e9:1e12;input.type='number';input.step='any';input.min='0';input.value=String(v.value*scale);input.disabled=v.kind==='none';input.setAttribute('aria-label','方案 '+(i+1)+' '+label);if(v.kind==='none')cell.textContent='不需元件';else cell.append(input,v.kind==='L'?' nH':' pF');return {input,read:()=>{const value=input.valueAsNumber/scale;if(v.kind!=='none'&&(!Number.isFinite(value)||value<=0))throw Error('元件值必須為正數');return {...v,value:v.kind==='none'?0:value};},reset:()=>{input.value=String(v.value*scale);}};};
  const series=component(q.series,'串聯元件'),shunt=component(q.shunt,'並聯元件'),zin=row.insertCell(),stats=row.insertCell(),reset=document.createElement('button');reset.type='button';reset.textContent='還原';row.insertCell().append(reset);
  return {q,series,shunt,zin,stats,reset};});
 const draw=()=>{try{const min=lMin.value.trim()?lMin.valueAsNumber*1e9:sweep[0].hz,max=lMax.value.trim()?lMax.valueAsNumber*1e9:sweep[sweep.length-1].hz,threshold=lThreshold.valueAsNumber;matchBandSummary([],min,max,threshold);
 const curves:Curve[]=editors.map(({q,series,shunt,zin,stats},i)=>{const curve:Curve={id:'match-'+i,name:'方案 '+(i+1),color:colors[i%colors.length],xLabel:'Frequency (GHz)',yLabel:'S11 (dB)',points:[]};try{const candidate={...q,series:series.read(),shunt:shunt.read()},z=lMatchInput(candidate,load,f);zin.textContent=fmt(z.re)+' + j'+fmt(z.im);
  const samples=sweep.map(({hz,z})=>({hz,reflection:z?lMatchReflection(candidate,z,hz,z0):NaN}));const m=matchBandSummary(samples,min,max,threshold);stats.textContent=(m.worstDb===null?'—':fmt(m.worstDb)+' dB')+'；'+m.pass+'/'+m.total+' 通過（'+(m.total-m.valid)+' 無效）';curve.points=samples.map(({hz,reflection:g})=>({x:hz/1e9,y:g>0?20*Math.log10(g):NaN}));}catch(e){zin.textContent='—';stats.textContent=String(e);}return curve;});
 const plot:Plot={id:'ideal-l-match',title:net?'理想匹配 S11（量測負載）':'理想匹配 S11（固定負載近似）',kind:'xy',grid:'z',traces:[],markers:[]};lChart.innerHTML=renderPlot(plot,curves);
 }catch(e){lChart.textContent=String(e);for(const q of editors){q.stats.textContent='—';q.zin.textContent='—';}}};
 for(const e of editors){e.series.input.onchange=e.shunt.input.onchange=draw;e.reset.onclick=()=>{e.series.reset();e.shunt.reset();draw();};}
 lResults.append(table);lMin.onchange=lMax.onchange=lThreshold.onchange=draw;draw();
 }catch(e){lResults.textContent=String(e);}};
 const solveTwo=(scan:boolean)=>{clearTwo();try{
 const z0=lRef.valueAsNumber,net=lMeasured.checked?access.lookup(source.value)?.net:undefined,index=Number(sample.value);
 if(lMeasured.checked&&(!net||net.ports!==1))throw Error('請選擇有效 S1P 來源');
 const f=net?sampleScattering(net,index).frequencyHz:lFrequency.valueAsNumber*1e9,load=net?sampleNetworkMatrix(net,index,'z').value[0][0]:{re:lR.valueAsNumber,im:lX.valueAsNumber};
 let mid=lMid.value.trim()?lMid.valueAsNumber:Math.sqrt(z0)*Math.sqrt(load.re);
 const sweep=net?Array.from({length:net.freqHz.length},(_,k)=>{const hz=net.freqHz.at(k)!;try{return {hz,z:sampleNetworkMatrix(net,k,'z').value[0][0]};}catch{return {hz,z:undefined};}}):Array.from({length:201},(_,k)=>({hz:f*(.5+k/200),z:load}));
 const min=lMin.value.trim()?lMin.valueAsNumber*1e9:sweep[0].hz,max=lMax.value.trim()?lMax.valueAsNumber*1e9:sweep[sweep.length-1].hz,threshold=lThreshold.valueAsNumber;
 if(scan){const found=scanTwoSectionMatch(z0,load,f,sweep,min,max,threshold,lScanMin.valueAsNumber,lScanMax.valueAsNumber);mid=found.mid;lMid.value=String(mid);scanNote.textContent='搜尋 '+found.gridPoints+' 個中間阻抗、'+found.evaluated+' 組拓撲；'+found.rejected+' 個阻抗無解。最佳取樣候選 '+mid.toPrecision(6)+' Ω，'+found.band.pass+'/'+found.band.total+' 通過；非連續頻帶或全域最佳化。';}
 const candidates=synthesizeTwoSectionMatch(z0,load,f,mid);
 const results=candidates.map((q,i)=>{const samples=sweep.map(({hz,z})=>({hz,reflection:z?twoSectionReflection(q,z,hz,z0):NaN}));return {q,i,samples,band:matchBandSummary(samples,min,max,threshold)};});
 results.sort((a,b)=>b.band.pass-a.band.pass||b.band.valid-a.band.valid||(a.band.worstDb??Infinity)-(b.band.worstDb??Infinity)||a.i-b.i);
 const table=document.createElement('table'),head=table.createTHead().insertRow();for(const t of ['候選','第一段（輸入側）','第二段（負載側）','頻帶最差 S11／通過點','設計點 Zin']){const th=document.createElement('th');th.textContent=t;head.append(th);}
 const body=table.createTBody(),colors=['#315d89','#b45309','#16835d','#8967b6','#b95d78','#508fa1'],fmt=(n:number)=>n===-Infinity?'−∞':n.toPrecision(6);
 const elem=(v:LMatch['series'])=>v.kind==='none'?'略過':fmt(v.value*(v.kind==='L'?1e9:1e12))+(v.kind==='L'?' nH':' pF');
 const section=(q:LMatch)=>{const a='串 '+elem(q.series),b='並 '+elem(q.shunt);return q.order==='series-shunt'?a+' → '+b:b+' → '+a;};
 const pick=document.createElement('select');pick.setAttribute('aria-label','兩段 L 候選曲線');pick.multiple=true;pick.size=Math.min(6,results.length);
 for(const [rank,r] of results.entries()){const row=body.insertRow(),z=twoSectionInput(r.q,load,f);for(const t of ['方案 '+(r.i+1),section(r.q.first),section(r.q.second),(r.band.worstDb===null?'—':fmt(r.band.worstDb)+' dB')+'；'+r.band.pass+'/'+r.band.total+'（'+(r.band.total-r.band.valid)+' 無效）',fmt(z.re)+' + j'+fmt(z.im)])row.insertCell().textContent=t;const o=new Option('方案 '+(r.i+1),String(rank));o.selected=rank<4;pick.append(o);}
 const note=document.createElement('p');note.textContent='中間阻抗 '+fmt(mid)+' Ω；依指定頻帶的通過點數排序，不代表全域最佳化。兩段可能有相鄰元件可合併；理想 L/C，不含實體寄生。';twoResults.append(note,table,pick);
 const draw=()=>{const cs:Curve[]=Array.from(pick.selectedOptions).map(o=>{const r=results[Number(o.value)];return {id:'two-'+r.i,name:'方案 '+(r.i+1),color:colors[r.i%colors.length],xLabel:'Frequency (GHz)',yLabel:'S11 (dB)',points:r.samples.map(({hz,reflection:g})=>({x:hz/1e9,y:g>0?20*Math.log10(g):NaN}))};});const p:Plot={id:'two-section-match',title:'兩段 L 理想匹配候選',kind:'xy',grid:'z',traces:[],markers:[]};twoChart.innerHTML=renderPlot(p,cs);};pick.onchange=draw;draw();
 const tuning=document.createElement('section'),title=document.createElement('h4');title.textContent='兩段匹配元件調整';
 const choose=document.createElement('select');choose.setAttribute('aria-label','手動調整兩段匹配方案');for(const [rank,r] of results.entries())choose.append(new Option('方案 '+(r.i+1),String(rank)));
 const values=document.createElement('div'),metrics=document.createElement('p'),comparison=document.createElement('div'),restore=document.createElement('button');restore.type='button';restore.textContent='還原兩段初始值';
 const tolerance=document.createElement('input');tolerance.type='number';tolerance.min='0';tolerance.max='99';tolerance.step='any';tolerance.value='5';tolerance.setAttribute('aria-label','兩段匹配元件容差百分比');const tolLabel=document.createElement('label');tolLabel.append('各元件 ± 容差 (%)',tolerance);const tolRun=document.createElement('button');tolRun.type='button';tolRun.textContent='分析容差角點';const tolStatus=document.createElement('p'),tolChart=document.createElement('div');const qL=document.createElement('input'),qC=document.createElement('input'),qlabel=document.createElement('label'),qclabel=document.createElement('label');for(const [q,label,value] of [[qL,qlabel,'50'],[qC,qclabel,'200']] as const){q.type='number';q.min='0';q.step='any';q.value=value;label.append(q);}qlabel.prepend('電感 Q（固定）');qclabel.prepend('電容 Q（固定）');const qRun=document.createElement('button');qRun.type='button';qRun.textContent='比較有限 Q 響應';const qStatus=document.createElement('p'),qChart=document.createElement('div');tuning.append(title,choose,values,restore,metrics,comparison,tolLabel,tolRun,tolStatus,tolChart,qlabel,qclabel,qRun,qStatus,qChart);twoResults.append(tuning);
 let revision=0;
 const clearQ=()=>{qStatus.textContent='';qChart.replaceChildren();};qL.oninput=qC.oninput=clearQ;const clearTol=()=>{tolStatus.textContent='';tolChart.replaceChildren();clearQ();};tolerance.oninput=clearTol;
 const setup=()=>{revision++;values.replaceChildren();clearTol();const r=results[Number(choose.value)],parts=[r.q.first.series,r.q.first.shunt,r.q.second.series,r.q.second.shunt];
 const controls=parts.map((v,i)=>{const label=document.createElement('label'),q=document.createElement('input'),scale=v.kind==='L'?1e9:1e12;label.textContent=['第一段串聯','第一段並聯','第二段串聯','第二段並聯'][i]+(v.kind==='L'?' (nH)':v.kind==='C'?' (pF)':'（略過）');q.type='number';q.step='any';q.min='0';q.value=String(v.value*scale);q.disabled=v.kind==='none';label.append(q);values.append(label);return {q,scale,initial:v.value*scale,kind:v.kind};});
 const preview=()=>{clearTol();const token=++revision;comparison.replaceChildren();metrics.textContent='';try{const candidate=tuneTwoSection(r.q,controls.map(v=>v.kind==='none'?0:v.q.valueAsNumber/v.scale)),z=twoSectionInput(candidate,load,f),adjusted=sweep.map(({hz,z})=>({hz,reflection:z?twoSectionReflection(candidate,z,hz,z0):NaN})),band=matchBandSummary(adjusted,min,max,threshold);
 const make=(id:string,name:string,color:string,samples:typeof adjusted):Curve=>({id,name,color,xLabel:'Frequency (GHz)',yLabel:'S11 (dB)',points:samples.map(({hz,reflection:g})=>({x:hz/1e9,y:g>0?20*Math.log10(g):NaN}))});
 if(token!==revision)return;metrics.textContent='設計點 Zin = '+fmt(z.re)+' + j'+fmt(z.im)+' Ω；頻帶最差 '+(band.worstDb===null?'—':fmt(band.worstDb)+' dB')+'；'+band.pass+'/'+band.total+' 通過（'+(band.total-band.valid)+' 無效）';
 const p:Plot={id:'two-match-tune',title:'兩段匹配：初始與手動調整',kind:'xy',grid:'z',traces:[],markers:[]};comparison.innerHTML=renderPlot(p,[make('initial','初始','#8995a5',r.samples),make('adjusted','手動調整','#b45309',adjusted)]);
 }catch(e){metrics.textContent=String(e);}};
 tolRun.onclick=()=>{clearTol();try{const candidate=tuneTwoSection(r.q,controls.map(v=>v.kind==='none'?0:v.q.valueAsNumber/v.scale)),t=twoSectionTolerance(candidate,sweep,z0,tolerance.valueAsNumber),band=matchBandSummary(t.rows.map(q=>({hz:q.hz,reflection:q.worst})),min,max,threshold);
 const curve=(key:'nominal'|'best'|'worst',name:string,color:string):Curve=>({id:key,name,color,xLabel:'Frequency (GHz)',yLabel:'S11 (dB)',points:t.rows.map(q=>({x:q.hz/1e9,y:q[key]>0?20*Math.log10(q[key]):NaN}))});
 const p:Plot={id:'two-match-tolerance',title:'名目與容差角點範圍',kind:'xy',grid:'z',traces:[],markers:[]};tolChart.innerHTML=renderPlot(p,[curve('nominal','名目','#315d89'),curve('best','角點最佳','#16835d'),curve('worst','角點最差','#b45309')]);
 tolStatus.textContent=t.scenarios+' 組名目／角點；所有角點均符合門檻 '+band.pass+'/'+band.total+' 點；無效 '+(band.total-band.valid)+'；最差 '+(band.worstDb===null?'—':fmt(band.worstDb)+' dB')+'。只評估理想元件角點，非良率或連續容差域保證。';
 }catch(e){tolStatus.textContent=String(e);}};
 qRun.onclick=()=>{clearQ();try{const L=qL.valueAsNumber,C=qC.valueAsNumber;if(![L,C].every(v=>Number.isFinite(v)&&v>0))throw Error('Q 必須為正數');const candidate=tuneTwoSection(r.q,controls.map(v=>v.kind==='none'?0:v.q.valueAsNumber/v.scale)),ideal=sweep.map(({hz,z})=>({hz,reflection:z?twoSectionReflection(candidate,z,hz,z0):NaN})),lossy=sweep.map(({hz,z})=>({hz,reflection:z?finiteQTwoSectionReflection(candidate,z,hz,z0,L,C):NaN})),m=matchBandSummary(lossy,min,max,threshold);
 const make=(id:string,name:string,color:string,samples:typeof ideal):Curve=>({id,name,color,xLabel:'Frequency (GHz)',yLabel:'S11 (dB)',points:samples.map(({hz,reflection:g})=>({x:hz/1e9,y:g>0?20*Math.log10(g):NaN}))});
 const p:Plot={id:'two-match-finite-q',title:'理想／有限 Q 匹配比較',kind:'xy',grid:'z',traces:[],markers:[]};qChart.innerHTML=renderPlot(p,[make('ideal','理想','#315d89',ideal),make('finite','有限 Q','#b45309',lossy)]);
 qStatus.textContent='固定 Q 串聯 ESR 近似；最差 S11 '+(m.worstDb===null?'—':fmt(m.worstDb)+' dB')+'；'+m.pass+'/'+m.total+' 通過（'+(m.total-m.valid)+' 無效）。不含自諧振或廠商實測寄生；低 S11 不等於低插入損耗。';
 const power=finiteQPowerSweep([candidate.first,candidate.second],sweep,z0,L,C),powerPlot:Plot={id:'two-match-power',title:'有限 Q 全頻功率分配',kind:'xy',grid:'z',traces:[],markers:[]};
 const powerCurve=(key:'reflected'|'delivered'|'dissipated',name:string,color:string):Curve=>({id:key,name,color,xLabel:'Frequency (GHz)',yLabel:'Power (%)',points:power.map(q=>({x:q.hz/1e9,y:100*q[key]}))});
 const powerHost=document.createElement('div');powerHost.innerHTML=renderPlot(powerPlot,[powerCurve('reflected','反射','#315d89'),powerCurve('delivered','負載取得','#16835d'),powerCurve('dissipated','元件耗散','#b45309')]);qChart.append(powerHost);
 const validPower=power.filter(q=>q.hz>=min&&q.hz<=max&&Number.isFinite(q.delivered));if(validPower.length){const worst=validPower.reduce((a,b)=>a.delivered<=b.delivered?a:b);qStatus.textContent+=' 頻帶最低負載取得 '+fmt(100*worst.delivered)+'% @ '+fmt(worst.hz/1e9)+' GHz；有效 '+validPower.length+' 點。';}
 const budget=finiteQMatchPower([candidate.first,candidate.second],load,f,z0,L,C);qStatus.textContent+=' 設計頻率功率分配：反射 '+fmt(100*budget.reflection**2)+'%；負載 '+fmt(100*budget.transducerGain)+'%；元件耗散 '+fmt(100*budget.dissipatedFraction)+'%（各級 '+budget.sectionLossFractions.map(v=>fmt(100*v)+'%').join(' / ')+'）。';
 }catch(e){qStatus.textContent=String(e);}};
 for(const v of controls)v.q.onchange=preview;restore.onclick=()=>{for(const v of controls)v.q.value=String(v.initial);preview();};preview();
 };choose.onchange=setup;setup();
 }catch(e){twoResults.textContent=String(e);}};twoRun.onclick=()=>solveTwo(false);scanRun.onclick=()=>solveTwo(true);
 const renormPanel=document.createElement('section'),renormPreview=document.createElement('button');renormPreview.type='button';renormPreview.textContent='計算並比較阻抗正規化結果';renormPanel.append(renormPreview);
 const renormElement=document.createElement('select');renormElement.setAttribute('aria-label','阻抗正規化 S 參數');
 const renormMode=document.createElement('select');renormMode.setAttribute('aria-label','阻抗正規化圖表');for(const [v,label] of [['db','Magnitude (dB)'],['phase','Phase (°)'],['smith','Smith Chart']])renormMode.append(new Option(label,v));
 const renormChart=document.createElement('div'),renormNote=document.createElement('p');renormPanel.append(renormElement,renormMode,renormNote,renormChart);renormStatus.before(renormPanel);
 let renormRevision=0,renormResult:{n:NonNullable<ParsedView['net']>;target:number;rows:SweepSample[]}|undefined;
 const invalidateRenorm=()=>{renormRevision++;renormResult=undefined;renormChart.replaceChildren();renormElement.disabled=renormMode.disabled=true;renormNote.textContent='僅改變參考阻抗，並非重新校正。';};invalidateRenorm();
 const drawRenorm=()=>{if(!renormResult)return;const {n,target,rows}=renormResult,p=n.ports,j=Number(renormElement.value),i=Math.floor(j/p),k=j%p,m=renormMode.value;
  const point=(frequencyHz:number,re:number,im:number)=>{const ok=Number.isFinite(re)&&Number.isFinite(im);return m==='smith'?{x:ok?re:NaN,y:ok?im:NaN}:{x:frequencyHz/1e9,y:!ok?NaN:m==='phase'?Math.atan2(im,re)*180/Math.PI:20*Math.log10(Math.hypot(re,im))};};
  const common={xLabel:'Frequency (GHz)',yLabel:m==='phase'?'Phase (°)':'Magnitude (dB)'};
  const curves:Curve[]=[{...common,id:'original',name:'原始 '+n.z0[0].re+' Ω',color:'#315d89',points:rows.map(q=>{const a=q.index*p*p+j;return point(q.frequencyHz,n.mask.at(a)?n.data.at(2*a)!:NaN,n.mask.at(a)?n.data.at(2*a+1)!:NaN);})},{...common,id:'target',name:'目標 '+target+' Ω',color:'#b45309',points:rows.map(q=>{const v=q.status==='ok'?q.matrix?.[i]?.[k]:undefined;return point(q.frequencyHz,v?.re??NaN,v?.im??NaN);})}];
  const plot:Plot={id:'renorm-compare',title:'S'+(i+1)+(k+1)+' · 參考阻抗轉換',kind:m==='smith'?'smith':'xy',grid:'z',traces:[],markers:[]};renormChart.innerHTML=renderPlot(plot,curves);
 };
 renormElement.onchange=renormMode.onchange=()=>{try{drawRenorm();}catch(e){renormChart.textContent=String(e);}};
 renormPreview.onclick=()=>void access.run(async()=>{invalidateRenorm();const token=renormRevision;try{const n=access.lookup(source.value)?.net,target=renormZ.valueAsNumber;if(!n||!Number.isFinite(target)||target<=0)throw Error('請選擇來源與正實數參考阻抗');const rows:SweepSample[]=[];let last=performance.now();for(const q of renormalizationSweep(n,target)){rows.push(q);if(performance.now()-last>=16){renormNote.textContent=rows.length+' / '+n.freqHz.length;await new Promise<void>(r=>setTimeout(r,0));if(token!==renormRevision)return;last=performance.now();}}if(token!==renormRevision)return;renormResult={n,target,rows};renormElement.replaceChildren(...Array.from({length:n.ports*n.ports},(_,j)=>new Option('S'+(Math.floor(j/n.ports)+1)+(j%n.ports+1),String(j))));renormElement.disabled=renormMode.disabled=false;drawRenorm();renormNote.textContent='無效頻點 '+rows.filter(q=>q.status==='invalid').length+' / '+rows.length+'；原始資料不變。';}catch(e){if(token===renormRevision)renormNote.textContent=String(e);}});
 const renormReady=()=>{const n=access.lookup(source.value)?.net,z=Number(renormZ.value);renormPreview.disabled=renormCsv.disabled=renormSnp.disabled=!n||!renormZ.value.trim()||!Number.isFinite(z)||z<=0;renormStatus.textContent=n?'來源參考阻抗 '+n.z0[0]?.re+' Ω；匯出時重新驗證':'請選擇來源';};
 renormZ.oninput=()=>{invalidateRenorm();renormReady();};
 const modalPanel=document.createElement('section');modalPanel.setAttribute('aria-label','四埠差模共模分析');
 const title=document.createElement('h3');title.textContent='四埠埠序與差模／共模';
 const notice=document.createElement('p');notice.className='notice';notice.textContent='依實際接線指定 L+、L−、R+、R−；輸出為差模／共模 CSV 或單端重排 S4P，不將混合阻抗資料當作共同阻抗 S4P。';
 const fields=document.createElement('div');fields.className='analysis-fields';
 const pairs=['L+','L−','R+','R−'].map((name,i)=>{const label=document.createElement('label'),select=document.createElement('select');label.textContent=name;for(let j=0;j<4;j++)select.append(new Option('Port '+(j+1),String(j)));select.value=String(i);label.append(select);fields.append(label);return select;});
 const confirm=document.createElement('input');confirm.type='checkbox';const confirmLabel=document.createElement('label');confirmLabel.append(confirm,document.createTextNode('確認實際埠序與極性'));
 const mixedCsv=document.createElement('button'),reorderedSnp=document.createElement('button'),mixedStatus=document.createElement('p');mixedCsv.textContent='匯出 Mixed-mode CSV';reorderedSnp.textContent='匯出重排單端 S4P';mixedStatus.className='notice';mixedStatus.setAttribute('role','status');
 fields.append(confirmLabel,mixedCsv,reorderedSnp);modalPanel.append(title,notice,fields,mixedStatus);
 renormStatus.after(modalPanel);
 const refreshTime=initTimeDomain(modalPanel,{network:()=>access.lookup(source.value)?.net,run:access.run});
 let modalRevision=0;
 const readOrder=()=>pairs.map(q=>Number(q.value));
 function modalReady(reset=true){modalRevision++;if(reset)confirm.checked=false;const n=access.lookup(source.value)?.net,p=readOrder();modalPanel.hidden=n?.ports!==4;mixedCsv.disabled=reorderedSnp.disabled=n?.ports!==4||!confirm.checked||new Set(p).size!==4;mixedStatus.textContent=new Set(p).size!==4?'四個埠不得重複':'請確認實際接線；來源不修改。';}
 for(const select of pairs)select.onchange=()=>modalReady();confirm.onchange=()=>modalReady(false);
 async function exportModal(kind:'mixed'|'single'){
  const n=access.lookup(source.value)?.net,order=readOrder(),token=modalRevision;
  if(!n||n.ports!==4||!confirm.checked||new Set(order).size!==4||!n.freqHz.length||n.freqHz.length>12500)throw Error('需要確認四埠及極性，最多 12500 點');
  const data=kind==='single'?new Float64Array(n.freqHz.length*32):undefined,mask=kind==='single'?new Uint8Array(n.freqHz.length*16):undefined;
  const rows=['source_sha256,port_order,index,frequency_Hz,status,diagnostic,row_mode,column_mode,row_reference_ohm,column_reference_ohm,real,imag'];
  const portOrder=order.map(i=>i+1).join(':'),push=(v:(string|number)[])=>rows.push(v.map(csvCell).join(','));
  let invalid=0,last=performance.now();
  for(let i=0;i<n.freqHz.length;i++){const common=[n.sourceId,portOrder,i,n.freqHz.at(i)!];try{
   const q=sampleScattering(n,i);
   if(kind==='mixed'){const m=mixedModeFourPort(q.value,q.z0,order);m.value.forEach((r,j)=>r.forEach((v,k)=>push([...common,'ok','',m.modes[j],m.modes[k],m.modalOhms[j],m.modalOhms[k],v.re,v.im])));}
   else reorderFourPort(q.value,order).forEach((r,j)=>r.forEach((v,k)=>{const idx=i*16+j*4+k;data![2*idx]=v.re;data![2*idx+1]=v.im;mask![idx]=1;}));
  }catch(e){invalid++;if(kind==='mixed')push([...common,'invalid',e instanceof Error?e.message:String(e),'','','','','','']);}
   if(performance.now()-last>=16){mixedStatus.textContent=(i+1)+' / '+n.freqHz.length;await new Promise<void>(r=>setTimeout(r,0));if(token!==modalRevision)return;last=performance.now();}
  }
  if(token!==modalRevision)return;
  if(kind==='single'){if(invalid)throw Error('存在無效頻點，不可匯出 S4P');const text='! '+JSON.stringify({source_sha256:n.sourceId,portOrder,operation:'single-ended-port-permutation'})+'\n'+writeTouchstone({ports:4,sourceId:'',waveDef:'power',z0:n.z0.map(v=>({...v})),freqHz:Float64Array.from(n.freqHz),data:data!,mask:mask!});download(new Blob([text],{type:'text/plain'}),'rf-reordered.s4p');}
  else download(new Blob(['\ufeff',rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),'rf-mixed-mode.csv');
  mixedStatus.textContent='已匯出 '+n.freqHz.length+' 點；無效 '+invalid+'；來源未修改。';
 }
 const runModal=(kind:'mixed'|'single')=>void access.run(async()=>{try{await exportModal(kind);}catch(e){mixedStatus.textContent=e instanceof Error?e.message:String(e);}});
 mixedCsv.onclick=()=>runModal('mixed');reorderedSnp.onclick=()=>runModal('single');

 const refreshSol=initSolCalibration(access),refreshSolt=initSoltCalibration(access),refreshPcb=initPcbStandards(access),refreshKit=initKitFit({...access,async applyKit(ids,files,plane,mode){
  if(mode==='mixed'&&(ids.length!==4||files?.length!==3||files.some(f=>f===null)))throw Error('Invalid mixed SOLT sources');
  let picked=ids;
  if(files){
   if(!mode&&files.length!==ids.length)throw Error('候選套件角色數不一致');
   const defined=files.filter((f):f is {name:string;text:string}=>f!==null),imported=await access.importKitModels(defined);
   if(imported.length!==defined.length)throw Error('候選模型匯入不完整');
   let cursor=0;picked=mode==='mixed'?[...imported,ids[3]]:files.map((f,i)=>f===null?ids[i]:imported[cursor++]);
  }
  const actual=mode??(files?(files.some(f=>f===null)?'hybrid':'model'):'original');
  refreshSolt();refreshSolt.assignKit(picked,plane,actual,actual==='mixed'||actual==='hybrid'?ids:undefined);
 }}),refreshConnection=initTwoPortWorkspace(access);
 const refreshLine=initLineCharacterization(access);initTrlDesigner();const refreshTrl=initTrlResearch(access);
 const refreshNative=initNativeReport(get('analysisDiagnostics'),access);
 const refreshMultiport=initMultiportCalibration(get('nativeCalibrationReport'),access);
 const refreshMultiportLine=initMultiportLine(get('multiportSoltPanel'),access);
 let signature='';
 function calculate(){
  const n=access.lookup(source.value)?.net;
  if(!n)throw Error('請選擇 RF 資料來源');
  if(!sample.value.trim())throw Error('請輸入取樣索引');
  const k=Number(sample.value),s=sampleScattering(n,k),mode=kind.value;
  if(mode!=='s'&&mode!=='z'&&mode!=='y'&&mode!=='abcd')throw Error('矩陣形式錯誤');
  const result=mode==='z'||mode==='y'?sampleNetworkMatrix(n,k,mode):undefined;
  return {n,k,s,mode,result,value:mode==='abcd'?scatteringToAbcd(s.value,s.z0):result?.value??s.value};
 }
 function render(){
  matrix.replaceChildren();stability.replaceChildren();gain.replaceChildren();circles.replaceChildren();diagnostics.textContent='';exportButton.disabled=true;
  const n=source.value?access.lookup(source.value)?.net:undefined;
  renormReady();
  sample.max=String(Math.max(0,(n?.freqHz.length??1)-1));
  sample.disabled=!n;kind.disabled=!n;sweepButton.disabled=!n;stableButton.disabled=n?.ports!==2;plotButton.disabled=gainSweep.disabled=gainPlot.disabled=n?.ports!==2;touchstone.disabled=!n;
  try{
   const {n,k,s,mode,result,value}=calculate();
   meta.textContent=`${n.ports} 埠 · Z₀ ${s.z0} Ω · ${fmt(s.frequencyHz/1e9)} GHz (${s.frequencyHz} Hz) · 索引 ${k} / ${n.freqHz.length-1}`;
   const table=document.createElement('table');table.setAttribute('aria-label','分析複數矩陣');
   const head=table.createTHead().insertRow();
   const heading=(row:HTMLTableRowElement,label:string,scope:string)=>{const th=document.createElement('th');th.scope=scope;th.textContent=label;row.append(th);};
   heading(head,mode.toUpperCase(),'col');
   for(let j=0;j<n.ports;j++)heading(head,'埠 '+(j+1),'col');
   const body=table.createTBody();
   value.forEach((row,i)=>{
    const tr=body.insertRow();heading(tr,'埠 '+(i+1),'row');
    row.forEach((z,j)=>{const td=tr.insertCell();const prefix=mode==='abcd'?[['A · ','B (Ω) · '],['C (S) · ','D · ']][i][j]:'';td.textContent=prefix+`${fmt(z.re)} ${z.im<0?'−':'+'} j${fmt(Math.abs(z.im))}`;});
   });
   matrix.append(table);
   diagnostics.textContent=result?`rcond = ${fmt(result.reciprocalCondition)} · relative residual = ${fmt(result.relativeResidual)}`:mode==='abcd'?'[V1,I1] = ABCD [V2,−I2]；B：Ω，C：S；已檢查 S 往返殘差':'原始 S 矩陣 · 無矩陣求逆';
   if(n.ports===2){
    try{
     const q=twoPortStability(s.value);
     const verdict=document.createElement('p');verdict.className='analysis-verdict';verdict.dataset.verdict=q.verdict;
     verdict.textContent=q.verdict==='criteria-met'?'此取樣點符合判據':q.verdict==='criteria-not-met'?'此取樣點未符合判據':'無法可靠判定';
     const grid=document.createElement('div');grid.className='analysis-metrics';
     for(const [label,v] of [['K',q.k],['|Δ|',q.absDelta],['μ',q.mu],['μ′',q.muPrime]] as const){
      const metric=document.createElement('div'),name=document.createElement('span'),number=document.createElement('strong');
      name.textContent=label;number.textContent=fmt(v);metric.append(name,number);grid.append(metric);
     }
     stability.append(verdict,grid);
    }catch(e){stability.textContent='無法計算穩定度：'+(e as Error).message;}
    try{
     const q=twoPortGain(s.value),db=(v:number|null)=>v===null?'—':v===0?'−∞ dB':fmt(10*Math.log10(v))+' dB';
     for(const [label,v] of [['Matched GT',q.matched],['MAG',q.mag],['MSG ratio',q.msg]] as const){const row=document.createElement('p');row.textContent=label+'：'+db(v);gain.append(row);}
    }catch(e){gain.textContent='無法計算增益：'+(e as Error).message;}
    for(const port of ['source','load'] as const){const row=document.createElement('p');let boundary:ReturnType<typeof stabilityBoundary>|undefined;try{const q=boundary=stabilityBoundary(s.value,port);const prefix=port==='source'?'Source ΓS':'Load ΓL';row.textContent=q.kind==='circle'?prefix+'：C = '+fmt(q.center.re)+' + j('+fmt(q.center.im)+')，r = '+fmt(q.radius)+'；|Γother| < 1 區域：'+(q.stableInside?'圓內':'圓外'):q.kind==='line'?prefix+'：直線 '+fmt(q.normal.re)+' Re Γ + '+fmt(q.normal.im)+' Im Γ = '+fmt(q.offset):prefix+'：退化邊界，請檢查原始 S 矩陣';}catch(e){row.textContent=port+'：'+(e as Error).message;}circles.append(row);try{const q=boundary??stabilityBoundary(s.value,port);const chart=document.createElement('div');chart.innerHTML=stabilityChart(q,port);circles.append(chart);}catch(e){const notice=document.createElement('p');notice.textContent='邊界無法繪製：'+(e as Error).message;circles.append(notice);}}
   }else stability.textContent='二埠穩定度判據不適用於此埠數。';
   exportButton.disabled=false;
  }catch(e){meta.textContent=(e as Error).message;}
 }
 source.onchange=()=>{sample.value='0';invalidateRenorm();clearMatching();modalReady();refreshTime();render();};
 sample.oninput=render;kind.onchange=render;
 exportButton.onclick=()=>{
  try{
   const {n,k,s,mode,result,value}=calculate();
   const rows:(string|number)[][]=[['source_sha256','sample_index','frequency_Hz','z0_ohm','kind','unit','row','column','real','imag','rcond','relative_residual']];
   value.forEach((row,i)=>row.forEach((z,j)=>rows.push([n.sourceId,k,s.frequencyHz,s.z0,mode.toUpperCase(),mode==='abcd'?(i===0&&j===1?'ohm':i===1&&j===0?'siemens':'ratio'):mode==='z'?'ohm':mode==='y'?'siemens':'ratio',i+1,j+1,z.re,z.im,result?.reciprocalCondition??'',result?.relativeResidual??''])));
   download(new Blob(['\ufeff',rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),'rf-matrix-sample.csv');
  }catch(e){meta.textContent=(e as Error).message;exportButton.disabled=true;}
 };
 async function exportSweep(mode:SweepKind){
  const n=access.lookup(source.value)?.net;if(!n)throw Error('請選擇 RF 資料來源');
  const id=source.value,rows:string[]=[];
  const header=mode==='stability'?['source_sha256','index','frequency_Hz','z0_ohm','status','diagnostic','K','abs_delta','mu','mu_prime','verdict']:mode==='gain'?['source_sha256','index','frequency_Hz','z0_ohm','status','diagnostic','matched_GT_ratio','MAG_ratio','MSG_ratio']:['source_sha256','index','frequency_Hz','z0_ohm','status','diagnostic','kind','row','column','unit','real','imag','rcond','relative_residual'];
  rows.push(header.map(csvCell).join(','));
  let invalid=0,count=0;
  const push=(v:(string|number)[])=>rows.push(v.map(csvCell).join(','));
  for(const q of networkSweep(n,mode)){
   const common=[id,q.index,q.frequencyHz,n.z0[0].re,q.status];
   if(q.status==='invalid'){invalid++;push([...common,q.diagnostic,...Array(header.length-6).fill('')]);}
   else if(q.stability){const v=q.stability;push([...common,'',v.k??'',v.absDelta,v.mu??'',v.muPrime??'',v.verdict]);}
   else if(q.gain)push([...common,'',q.gain.matched,q.gain.mag??'',q.gain.msg??'']);
   else q.matrix!.forEach((row,i)=>row.forEach((v,j)=>push([...common,'',mode,i+1,j+1,mode==='abcd'?(i===0&&j===1?'ohm':i===1&&j===0?'siemens':'ratio'):mode==='z'?'ohm':mode==='y'?'siemens':'ratio',v.re,v.im,q.rcond??'',q.residual??''])));
   count++;
   if(count%128===0){meta.textContent='掃頻 '+count+' / '+n.freqHz.length;await new Promise<void>(resolve=>setTimeout(resolve,0));}
  }
  download(new Blob(['\ufeff',rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),'rf-'+mode+'-sweep.csv');
  meta.textContent='已匯出 '+count+' 頻點；無效頻點 '+invalid+'（未補值）';
 }
 const run=(task:()=>Promise<void>)=>void access.run(async()=>{try{await task()}catch(e){meta.textContent=(e as Error).message;}});
 sweepButton.onclick=()=>run(()=>exportSweep(kind.value as SweepKind));
 stableButton.onclick=()=>run(()=>exportSweep('stability'));
 plotButton.onclick=()=>{if(!access.plotMetrics(source.value,'stability'))meta.textContent='無法建立穩定度圖表，請檢查工作區狀態與數值診斷';};
 gainSweep.onclick=()=>run(()=>exportSweep('gain'));
 gainPlot.onclick=()=>{if(!access.plotMetrics(source.value,'gain'))meta.textContent='無法建立增益圖表，請檢查工作區狀態與數值診斷';};
 async function exportRenorm(format:'csv'|'snp'){
  const n=access.lookup(source.value)?.net,target=Number(renormZ.value);if(!n||!renormZ.value.trim())throw Error('請選擇來源與目標阻抗');
  const p=n.ports,points=n.freqHz.length;
  // Validate sweep capacity before allocating output buffers.
  const iterator=renormalizationSweep(n,target),first=iterator.next();
  if(first.done)throw Error('No frequency samples');
  const rows=['source_sha256,index,frequency_Hz,old_reference_ohm,target_reference_ohm,status,diagnostic,row,column,real,imag,rcond,relative_residual'];
  const data=format==='snp'?new Float64Array(points*p*p*2):undefined,mask=format==='snp'?new Uint8Array(points*p*p):undefined;
  let invalid=0,count=0,last=performance.now();
  function append(q:SweepSample){
   const common=[n!.sourceId,q.index,q.frequencyHz,n!.z0[0].re,target,q.status];
   if(q.status==='invalid'){invalid++;if(format==='csv')rows.push([...common,q.diagnostic,...Array(6).fill('')].map(csvCell).join(','));}
   else q.matrix!.forEach((row,i)=>row.forEach((v,j)=>{if(data&&mask){const k=q.index*p*p+i*p+j;data[2*k]=v.re;data[2*k+1]=v.im;mask[k]=1;}else rows.push([...common,'',i+1,j+1,v.re,v.im,q.rcond??'',q.residual??''].map(csvCell).join(','));}));
   count++;
  }
  append(first.value);for(const q of iterator){append(q);if(performance.now()-last>=16){renormStatus.textContent=count+' / '+points;await new Promise<void>(r=>setTimeout(r,0));last=performance.now();}}
  if(format==='snp'){
   if(invalid)throw Error('存在 '+invalid+' 個無效頻點；請匯出診斷 CSV');
   const provenance=JSON.stringify({operation:'common-real-renormalization',source_sha256:n.sourceId,oldOhms:n.z0[0].re,targetOhms:target,scope:'reference transformation only; not calibration'});
   const text='! '+provenance+'\n'+writeTouchstone({ports:p,waveDef:'power',sourceId:'',z0:Array.from({length:p},()=>({re:target,im:0})),freqHz:Float64Array.from(n.freqHz),data:data!,mask:mask!});
   download(new Blob([text],{type:'text/plain'}),'rf-renormalized.s'+p+'p');
  }else download(new Blob(['\ufeff',rows.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),'rf-renormalization.csv');
  renormStatus.textContent='已匯出 '+count+' 頻點；無效 '+invalid+'；來源未修改';
 }
 const runRenorm=(format:'csv'|'snp')=>void access.run(async()=>{try{await exportRenorm(format);}catch(e){renormStatus.textContent=e instanceof Error?e.message:String(e);}});
 renormCsv.onclick=()=>runRenorm('csv');renormSnp.onclick=()=>runRenorm('snp');
 touchstone.onclick=()=>run(async()=>{const n=access.lookup(source.value)?.net;if(!n)throw Error('請選擇 RF 資料來源');download(new Blob([writeTouchstone(n)],{type:'text/plain'}),'rf-export.s'+n.ports+'p');meta.textContent='已匯出 S RI；非原始檔案位元組';});
 return ()=>{
  refreshSol();refreshSolt();refreshPcb();refreshKit();refreshConnection();refreshLine();refreshTrl();refreshNative();refreshMultiport();refreshMultiportLine();
  const sources=access.sources().filter(s=>!!access.lookup(s.id)?.net);
  const next=JSON.stringify(sources.map(s=>[s.id,sourceLabel(s)]));
  if(signature!==next){
   const prior=source.value;source.replaceChildren();
   for(const s of sources){const o=document.createElement('option');o.value=s.id;o.textContent=sourceLabel(s);source.append(o);}
   source.value=sources.some(s=>s.id===prior)?prior:sources.some(s=>s.id===access.active())?access.active():sources[0]?.id??'';
   source.disabled=!sources.length;
   if(source.value!==prior)sample.value='0';
   signature=next;clearL();invalidateRenorm();clearMatching();modalReady();refreshTime();render();
  }
 };
}
