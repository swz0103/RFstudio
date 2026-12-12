import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {prepareSolt,type SoltInputs} from '../../packages/calibration/solt-session';
import {calibrateSolt,type SoltRow} from '../../packages/calibration/solt-sweep';
import {soltComparisonCsv,soltDiagnosticCsv,soltTouchstone} from '../../packages/calibration/solt-export';
import {download} from './browser-export';
interface Access {sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
const measuredIds=['soltMeasuredShort','soltMeasuredLoad','soltMeasuredOpen','soltMeasuredThru','soltDut'];
const knownIds=['soltKnownShort','soltKnownLoad','soltKnownOpen','soltKnownThru'];
export function initSoltCalibration(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>{const e=document.getElementById(id);if(!e)throw Error('SOLT 介面不完整');return e as T;};
 const select=(id:string)=>get<HTMLSelectElement>(id);
 const mode=select('soltMode'),standard=select('soltStandardMode'),iso=select('soltIsolationMode'),status=get('soltStatus');
 const sources=[...measuredIds,...knownIds,'soltReverseDut','soltIsolation'].map(select);
 const buttons=['soltCsv','soltS2p','soltCompare'].map(id=>get<HTMLButtonElement>(id));
 let signature='';
 function ready(){
  const required=[...measuredIds,...(standard.value==='known'?knownIds:[]),...(mode.value==='one-path'?['soltReverseDut']:[]),...(iso.value==='measured'?['soltIsolation']:[])];
  for(const id of knownIds)get(id+'Field').hidden=standard.value!=='known';
  get('soltReverseDutField').hidden=mode.value!=='one-path';get('soltIsolationField').hidden=iso.value!=='measured';
  for(const b of buttons)b.disabled=!mode.value||!standard.value||!iso.value||required.some(id=>!select(id).value);
 }
 for(const s of [...sources,mode,standard,iso])s.onchange=()=>{status.textContent='設定已變更；匯出時重新校正';ready();};
 const net=(id:string)=>{const n=access.lookup(select(id).value)?.net;if(!n||n.ports!==2)throw Error('請選擇有效二埠來源：'+id);return n;};
 async function run(format:'csv'|'s2p'|'compare'){
  try{
   if(buttons.some(b=>b.disabled))throw Error('請完成 SOLT 設定');
   if(mode.value!=='two-port'&&mode.value!=='one-path'||standard.value!=='ideal'&&standard.value!=='known'||iso.value!=='measured'&&iso.value!=='explicit-zero')throw Error('SOLT 模式須明示');
   const input:SoltInputs={mode:mode.value,standardMode:standard.value,measured:measuredIds.slice(0,3).map(net),measuredThru:net(measuredIds[3]),dut:net(measuredIds[4]),reverseDut:mode.value==='one-path'?net('soltReverseDut'):undefined,known:standard.value==='known'?knownIds.slice(0,3).map(net):undefined,knownThru:standard.value==='known'?net(knownIds[3]):undefined,isolation:iso.value==='measured'?{kind:'measured',network:net('soltIsolation')}:{kind:'explicit-zero'}};
   const provenance=JSON.stringify({mode:input.mode,standardMode:input.standardMode,isolation:input.isolation.kind,isolationSource:input.isolation.kind==='measured'?input.isolation.network.sourceId:null,measured:input.measured.map(n=>n.sourceId),measuredThru:input.measuredThru.sourceId,dut:input.dut.sourceId,reverseDut:input.reverseDut?.sourceId??null,known:input.known?.map(n=>n.sourceId)??null,knownThru:input.knownThru?.sourceId??null});
   const s=prepareSolt(input),rows:SoltRow[]=[];let invalid=0,last=performance.now();
   for(const q of calibrateSolt(s)){rows.push(q);if(q.status==='invalid')invalid++;if(performance.now()-last>=16){status.textContent='SOLT '+rows.length+' / '+s.dut.freqHz.length;await new Promise<void>(resolve=>setTimeout(resolve,0));last=performance.now();}}
   const result=format==='s2p'?soltTouchstone(s.dut,rows,provenance):format==='csv'?soltDiagnosticCsv(s.dut,rows,provenance):soltComparisonCsv(s.dut,rows);
   download(new Blob([format==='s2p'?'':'\ufeff',result],{type:format==='s2p'?'text/plain':'text/csv;charset=utf-8'}),format==='s2p'?'solt-corrected.s2p':format==='csv'?'solt-diagnostics.csv':'solt-before-after.csv');
   status.textContent='SOLT 已匯出 '+rows.length+' 頻點；無效 '+invalid+'（未補值）';
  }catch(e){status.textContent=(e as Error).message;}
 }
 buttons[0].onclick=()=>void access.run(()=>run('csv'));buttons[1].onclick=()=>void access.run(()=>run('s2p'));buttons[2].onclick=()=>void access.run(()=>run('compare'));
 ready();
 return ()=>{
  const available=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===2),next=JSON.stringify(available.map(s=>[s.id,sourceLabel(s)]));
  if(signature!==next){for(const s of sources){const prior=s.value;s.replaceChildren(new Option('請選擇',''));for(const n of available)s.append(new Option(sourceLabel(n),n.id));s.value=available.some(n=>n.id===prior)?prior:'';}signature=next;ready();}
 };
}
