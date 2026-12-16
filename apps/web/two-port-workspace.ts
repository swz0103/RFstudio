import {renderPlot,type Curve,type Plot} from '../../packages/chart/multi';
import {connectionCsv} from '../../packages/project/connection-export';
import type {ParsedView} from '../../packages/model/dataset';
import {type Source,sourceLabel} from '../../packages/model/source';
import {connectionRows,connectionNetwork,verificationSummary,equalFixtureRows,type EqualFixtureInput,type EqualFixtureRow,type Operation,type ConnectionRow} from '../../packages/analysis/two-port-workspace';
import {writeTouchstone} from '../../packages/project/touchstone-writer';
import {csvCell} from '../../packages/format/csv';
import {download} from './browser-export';
interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
export function initTwoPortWorkspace(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const mode=get<HTMLSelectElement>('connMode'),a=get<HTMLSelectElement>('connA'),b=get<HTMLSelectElement>('connB'),c=get<HTMLSelectElement>('connC'),limit=get<HTMLInputElement>('connLimit'),status=get('connStatus'),run=get<HTMLButtonElement>('connRun'),snp=get<HTMLButtonElement>('connSnp'),csv=get<HTMLButtonElement>('connCsv'),summary=get<HTMLButtonElement>('connSummary');
 const portOrder=document.createElement('label'),order=document.createElement('input');order.type='checkbox';portOrder.append(order,document.createTextNode(' Confirm S4P port order: 1,2 left / 3,4 right (research only)'));run.before(portOrder);
 let result:{mode:Operation;ref:NonNullable<ParsedView['net']>;rows:ConnectionRow[];provenance:string;verification?:ReturnType<typeof verificationSummary>}|undefined,signature='',revision=0;
 const preview=document.createElement('section');preview.hidden=true;preview.id='connPreview';
 const element=document.createElement('select');element.setAttribute('aria-label','網路運算 S 參數');
 const display=document.createElement('select');display.setAttribute('aria-label','網路運算圖表');for(const [v,label] of [['db','Magnitude (dB)'],['phase','Phase (°)'],['smith','Smith Chart'],['mag','Magnitude']])display.append(new Option(label,v));
 const chart=document.createElement('div'),note=document.createElement('p');preview.append(element,display,note,chart);status.after(preview);
 let operands:NonNullable<ParsedView['net']>[]=[];
 const redraw=()=>{if(!result)return;const {ref,rows,mode}=result,j=Number(element.value),p=ref.ports,m=display.value,ix=Math.floor(j/p),iy=j%p;
  const point=(f:number,re:number,im:number)=>{const ok=Number.isFinite(re)&&Number.isFinite(im),abs=Math.hypot(re,im);return m==='smith'?{x:ok?re:NaN,y:ok?im:NaN}:{x:f/1e9,y:!ok?NaN:m==='phase'?Math.atan2(im,re)*180/Math.PI:m==='mag'?abs:20*Math.log10(abs)};};
  const base={xLabel:'Frequency (GHz)',yLabel:m==='phase'?'Phase (°)':m==='mag'?'Magnitude':'Magnitude (dB)'};
  const fromNet=(net:NonNullable<ParsedView['net']>,name:string,id:string,color:string):Curve=>({...base,name,id,color,points:rows.map(r=>{const k=r.index*p*p+j;return point(r.frequencyHz,net.mask.at(k)?net.data.at(2*k)!:NaN,net.mask.at(k)?net.data.at(2*k+1)!:NaN);})});
  const curves:Curve[]=mode==='verify'?[fromNet(operands[0],'量測 DUT','a','#315d89'),fromNet(operands[1],'參考 DUT','b','#16835d')]:[fromNet(ref,mode==='cascade'?'左側網路':'原始量測','a','#315d89'),...(mode==='cascade'?[fromNet(operands[1],'右側網路','b','#16835d')]:[]),{...base,id:'result',name:mode==='cascade'?'級聯結果':'去嵌入 DUT',color:'#b45309',points:rows.map(r=>{const v=r.status==='ok'?r.value[ix][iy]:undefined;return point(r.frequencyHz,v?.re??NaN,v?.im??NaN);})}];
  const plot:Plot={id:'connection-preview',title:'S'+(ix+1)+(iy+1)+' · '+mode,kind:m==='smith'?'smith':'xy',grid:'z',traces:[],markers:[]};chart.innerHTML=renderPlot(plot,curves);
 };
 const refreshPreview=()=>{if(!result)return;const p=result.ref.ports;element.replaceChildren(...Array.from({length:p*p},(_,j)=>new Option('S'+(Math.floor(j/p)+1)+(j%p+1),String(j))));element.value=String(p>1?p:0);preview.hidden=false;note.textContent='原始頻點；無效值不補值。';redraw();};
 element.onchange=display.onchange=()=>{try{redraw();}catch(e){chart.textContent=String(e);}};
 function clear(resetOrder=true){revision++;result=undefined;operands=[];preview.hidden=true;chart.replaceChildren();if(resetOrder)order.checked=false;const four=mode.value!=='verify'&&[a,b,...(mode.value==='deembed'?[c]:[])].some(q=>access.lookup(q.value)?.net?.ports===4);portOrder.hidden=!four;snp.textContent=four?'Export Result S4P':'Export Result S2P';get('connCField').hidden=mode.value!=='deembed';get('connLimitField').hidden=mode.value!=='verify';get('connALabel').textContent=mode.value==='deembed'?'Measured Fixture-DUT-Fixture':mode.value==='verify'?'Measured DUT':'Left Network';get('connBLabel').textContent=mode.value==='deembed'?'Left Fixture':mode.value==='verify'?'Independent Reference DUT':'Right Network';run.disabled=!a.value||!b.value||mode.value==='deembed'&&!c.value||four&&!order.checked;snp.disabled=csv.disabled=summary.disabled=true;status.textContent=mode.value==='verify'?'Select two distinct S1P, S2P or S4P sources with identical port count / Frequency Grid / Z0.':'Select full S2P or S4P data on identical Frequency Grid / Z0. Four-port requires explicit port-order confirmation.';}
 for(const q of [a,b,c,limit])q.onchange=()=>clear();order.onchange=()=>clear(false);
 mode.onchange=()=>{signature='';refresh();};
 run.onclick=()=>void access.run(async()=>{try{clear(false);const token=revision;if(run.disabled)throw Error('Required sources or port order confirmation missing');const m=mode.value as Operation,nets=(m==='deembed'?[a,b,c]:[a,b]).map(s=>{const n=access.lookup(s.value)?.net;if(!n)throw Error('Select source');return n;});if(m==='verify'&&!limit.value.trim())throw Error('Explicit tolerance required');const threshold=Number(limit.value),rows:ConnectionRow[]=[];let last=performance.now();for(const q of connectionRows(m,nets)){rows.push(q);if(performance.now()-last>=16){status.textContent=rows.length+' / '+nets[0].freqHz.length;await new Promise<void>(r=>setTimeout(r,0));if(token!==revision)return;last=performance.now();}}if(token!==revision)return;const verification=m==='verify'?verificationSummary(rows,threshold):undefined;result={mode:m,ref:nets[0],rows,provenance:JSON.stringify(nets.map(n=>n.sourceId)),verification};const invalid=rows.filter(q=>q.status==='invalid').length;status.textContent=rows.length+' points | '+invalid+' invalid'+(m!=='verify'&&nets[0].ports===4?' | Research only':'')+(verification?' | '+(verification.accepted?'PASS':'FAIL')+' | Max |ΔS| '+verification.maxError+' | RMS '+verification.rmsError:'');csv.disabled=false;snp.disabled=m==='verify'||invalid!==0;summary.disabled=!verification;operands=nets;refreshPreview();}catch(e){status.textContent=(e as Error).message;}});
 snp.onclick=()=>{if(!result)return;try{const q=result;download(new Blob(['! '+q.mode+' source SHA-256: '+q.provenance+'\n',q.ref.ports===4?'! RESEARCH ONLY; port order 1,2 left / 3,4 right; physical qualification absent\n':'',writeTouchstone(connectionNetwork(q.mode,q.ref,q.rows))],{type:'text/plain'}),q.mode+'-result.s'+q.ref.ports+'p');}catch(e){status.textContent=(e as Error).message;}};
 csv.onclick=()=>{if(result)download(new Blob(['\ufeff',connectionCsv(result.mode,result.ref,result.rows,result.provenance)],{type:'text/csv'}),result.mode+'-diagnostics.csv');};
 summary.onclick=()=>{if(result?.verification)download(new Blob([JSON.stringify({sources:JSON.parse(result.provenance),...result.verification,scope:'comparison to selected reference, not calibration uncertainty'},null,2)],{type:'application/json'}),'verification-report.json');};
 function refresh(){const available=access.sources().filter(s=>{const p=access.lookup(s.id)?.net?.ports;return mode.value==='verify'?(p===1||p===2||p===4):(p===2||p===4);}),next=JSON.stringify([mode.value,available.map(s=>[s.id,sourceLabel(s)])]);if(next!==signature){for(const select of [a,b,c]){const old=select.value;select.replaceChildren(new Option('請選擇',''));for(const s of available)select.append(new Option(sourceLabel(s),s.id));select.value=available.some(s=>s.id===old)?old:'';}signature=next;clear();}}
 const refreshEqual=initEqualFixture(access);
 clear();return ()=>{refresh();refreshEqual();};
}

function initEqualFixture(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const thru=get<HTMLSelectElement>('eqThru'),measured=get<HTMLSelectElement>('eqMeasured'),tol=get<HTMLInputElement>('eqTolerance'),delay=get<HTMLInputElement>('eqDelay'),attest=get<HTMLInputElement>('eqAttest'),run=get<HTMLButtonElement>('eqRun'),csv=get<HTMLButtonElement>('eqCsv'),fixture=get<HTMLButtonElement>('eqFixture'),dut=get<HTMLButtonElement>('eqDut'),status=get('eqStatus');
 let signature='',revision=0,result:{input:EqualFixtureInput;rows:EqualFixtureRow[];provenance:string}|undefined;
 function reset(clear=true){revision++;result=undefined;if(clear)attest.checked=false;csv.disabled=fixture.disabled=dut.disabled=true;run.disabled=!thru.value||!tol.value.trim()||!delay.value.trim()||!attest.checked;status.textContent='Research only — identical-oriented half assumption, no physical accuracy certificate.';}
 for(const q of [thru,measured])q.onchange=()=>reset();
 for(const q of [tol,delay])q.oninput=()=>reset();
 attest.onchange=()=>reset(false);
 run.onclick=()=>void access.run(async()=>{reset(false);const token=revision;try{
  if(run.disabled)throw Error('Explicit model confirmation required');
  const a=access.lookup(thru.value)?.net,b=measured.value?access.lookup(measured.value)?.net:undefined;
  if(!a||measured.value&&!b)throw Error('Missing source');
  const input:EqualFixtureInput={thru:a,measured:b,model:'identical-oriented-halves',symmetryTolerance:Number(tol.value),maxTotalDelayPs:Number(delay.value)};
  const rows:EqualFixtureRow[]=[];let last=performance.now();
  for(const q of equalFixtureRows(input)){rows.push(q);if(performance.now()-last>=16){status.textContent=rows.length+' / '+a.freqHz.length;await new Promise<void>(r=>setTimeout(r,0));if(token!==revision)return;last=performance.now();}}
  if(token!==revision)return;const invalid=rows.filter(q=>q.status==='invalid').length;
  const provenance=JSON.stringify({algorithm:'equal-oriented-fixture-root-v1',qualification:'UNQUALIFIED',model:input.model,thru:a.sourceId,measured:b?.sourceId??null,symmetryTolerance:input.symmetryTolerance,maxTotalDelayPs:input.maxTotalDelayPs});
  result={input,rows,provenance};csv.disabled=false;fixture.disabled=invalid!==0;dut.disabled=!b||invalid!==0;
  status.textContent=rows.length+' points | '+invalid+' invalid | Research only';
 }catch(e){if(token===revision)status.textContent=e instanceof Error?e.message:String(e);}});
 csv.onclick=()=>{if(!result)return;const {rows,provenance}=result,labels=['S11','S12','S21','S22'];
 const h=['provenance','index','frequency_Hz','status','diagnostic','split_residual','symmetry','reciprocity','phase_alignment','reembed_residual',...labels.flatMap(x=>[x+'_real',x+'_imag']),...labels.flatMap(x=>['fixture_'+x+'_real','fixture_'+x+'_imag'])];
 const lines=[h.map(csvCell).join(','),...rows.map(q=>[provenance,q.index,q.frequencyHz,q.status,...(q.status==='invalid'?[q.diagnostic,...Array(21).fill('')]:['',q.splitResidual??'',q.symmetry??'',q.reciprocity??'',q.phaseAlignment??'',q.reembedResidual??'',...q.value.flat().flatMap(v=>[v.re,v.im]),...q.fixture!.flat().flatMap(v=>[v.re,v.im])])].map(csvCell).join(','))];
 download(new Blob(['\ufeff',lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),'equal-fixture-diagnostics.csv');};
 const exportS=(kind:'fixture'|'dut')=>{if(!result)return;try{const {input,rows,provenance}=result;
 if(kind==='dut'&&!input.measured)throw Error('No measured DUT');
 const out=kind==='fixture'?rows.map(q=>q.status==='ok'?{...q,value:q.fixture!}:q):rows;
 download(new Blob(['! RESEARCH ONLY; not IEEE 370 qualified\n! '+provenance+'\n',writeTouchstone(connectionNetwork('cascade',input.thru,out))],{type:'text/plain'}),'equal-'+kind+'.s2p');
 }catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 fixture.onclick=()=>exportS('fixture');dut.onclick=()=>exportS('dut');
 reset();return ()=>{const available=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===2),next=JSON.stringify(available.map(s=>[s.id,sourceLabel(s)]));if(next===signature)return;signature=next;for(const q of [thru,measured]){const old=q.value;q.replaceChildren(new Option(q===measured?'僅萃取半段':'請選擇',''));for(const s of available)q.append(new Option(sourceLabel(s),s.id));q.value=available.some(s=>s.id===old)?old:'';}reset();};
}
