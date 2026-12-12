import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {solRows,correctedNetwork,type SolSelection} from '../../packages/calibration/session';
import type {OnePortRow} from '../../packages/calibration/one-port';
import {writeTouchstone} from '../../packages/project/touchstone-writer';
import {csvCell} from '../../packages/chart/operations';
import {download} from './browser-export';
interface Access {sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
const ids=['solKnownShort','solKnownLoad','solKnownOpen','solMeasuredShort','solMeasuredLoad','solMeasuredOpen','solDut'];
export function initSolCalibration(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const selects=ids.map(id=>get<HTMLSelectElement>(id)),status=get('solStatus');
 const csv=get<HTMLButtonElement>('solCsv'),snp=get<HTMLButtonElement>('solTouchstone');
 let signature='';
 const ready=()=>{csv.disabled=snp.disabled=selects.some(s=>!s.value);};
 for(const s of selects)s.onchange=()=>{status.textContent='選擇已變更；匯出時重新計算';ready();};
 function selection():SolSelection{
  const n=selects.map(s=>{const net=access.lookup(s.value)?.net;if(!net||net.ports!==1)throw Error('請選擇有效的一埠來源');return net;});
  return {known:n.slice(0,3),measured:n.slice(3,6),dut:n[6]};
 }
 async function exportResult(format:'csv'|'s1p'){
  try{
   const s=selection(),rows:OnePortRow[]=[];let invalid=0;
   for(const q of solRows(s)){
    rows.push(q);if(q.status==='invalid')invalid++;
    if(rows.length%128===0){status.textContent='SOL '+rows.length+' / '+s.dut.freqHz.length;await new Promise<void>(resolve=>setTimeout(resolve,0));}
   }
   if(format==='s1p'){
    const n=correctedNetwork(s,rows);
    const provenance='! SOL measured DUT SHA256: '+s.dut.sourceId+'\n! known standards: '+s.known.map(n=>n.sourceId).join(' ')+'\n! measured standards: '+s.measured.map(n=>n.sourceId).join(' ')+'\n';
    download(new Blob([provenance,writeTouchstone(n)],{type:'text/plain'}),'sol-corrected.s1p');
   }else{
    const header=['dut_sha256','known_short_sha256','known_load_sha256','known_open_sha256','measured_short_sha256','measured_load_sha256','measured_open_sha256','index','frequency_Hz','z0_ohm','status','diagnostic','corrected_real','corrected_imag','directivity_real','directivity_imag','source_match_real','source_match_imag','reflection_tracking_real','reflection_tracking_imag','rcond','relative_residual'];
    const prefix=[s.dut.sourceId,...s.known.map(n=>n.sourceId),...s.measured.map(n=>n.sourceId)];
    const lines=[header.map(csvCell).join(',')];
    for(const q of rows){
     const common=[...prefix,q.index,q.frequencyHz,s.dut.z0[0].re,q.status];
     const fields=q.status==='invalid'?[...common,q.diagnostic,...Array(10).fill('')]:[...common,'',q.corrected.re,q.corrected.im,q.solution.terms.directivity.re,q.solution.terms.directivity.im,q.solution.terms.sourceMatch.re,q.solution.terms.sourceMatch.im,q.solution.terms.reflectionTracking.re,q.solution.terms.reflectionTracking.im,q.solution.reciprocalCondition,q.solution.relativeResidual];
     lines.push(fields.map(csvCell).join(','));
    }
    download(new Blob(['\ufeff',lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),'sol-diagnostics.csv');
   }
   status.textContent='SOL 已匯出 '+rows.length+' 頻點；無效 '+invalid+'（未補值）';
  }catch(e){status.textContent=(e as Error).message;}
 }
 csv.onclick=()=>void access.run(()=>exportResult('csv'));
 snp.onclick=()=>void access.run(()=>exportResult('s1p'));
 return ()=>{
  const sources=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===1);
  const next=JSON.stringify(sources.map(s=>[s.id,sourceLabel(s)]));
  if(signature!==next){
   for(const select of selects){
    const prior=select.value;select.replaceChildren(new Option('請選擇',''));
    for(const s of sources)select.append(new Option(sourceLabel(s),s.id));
    select.value=sources.some(s=>s.id===prior)?prior:'';
    select.disabled=!sources.length;
   }
   signature=next;status.textContent='選擇三個已知標準、三個實測標準與獨立 DUT；不插值';ready();
  }
 };
}
