import {SolCoefficientCache} from '../../packages/calibration/coefficient-cache';
import {applySolCoefficients} from '../../packages/calibration/sol-coefficients';
import {comparisonCsv} from '../../packages/calibration/comparison';
import {modeledStandard} from '../../packages/calibration/standard-network';
import type {ReflectionStandard} from '../../packages/calibration/standards';
import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {correctedNetwork,type SolSelection} from '../../packages/calibration/session';
import type {OnePortRow} from '../../packages/calibration/one-port';
import {writeTouchstone} from '../../packages/project/touchstone-writer';
import {csvCell} from '../../packages/format/csv';
import {localJobSources,localJobEvidence} from '../../packages/project/local-calibration-job';
import {download} from './browser-export';
interface Access {sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
const ids=['solKnownShort','solKnownLoad','solKnownOpen','solMeasuredShort','solMeasuredLoad','solMeasuredOpen','solDut'];
export function initSolCalibration(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const selects=ids.map(id=>get<HTMLSelectElement>(id)),status=get('solStatus');
 const csv=get<HTMLButtonElement>('solCsv'),snp=get<HTMLButtonElement>('solTouchstone');
 const modelButton=get<HTMLButtonElement>('solModelExport'),modelKind=get<HTMLSelectElement>('solModelKind');
 const modelFields=['solModelC','solModelL','solModelR','solModelX','solModelDelay','solModelLoss'];
 const coefficientCache=new SolCoefficientCache();
 let signature='';
 const compare=get<HTMLButtonElement>('solCompare');
 const local=document.createElement('div');local.className='analysis-fields';
 const localField=(id:string,label:string)=>{const l=document.createElement('label'),q=document.createElement('input');q.id=id;q.maxLength=500;l.textContent=label;l.append(q);local.append(l);return q;};
 const knownProof=localField('solLocalKnownEvidence','已知標準件特性來源'),planeProof=localField('solLocalPlaneEvidence','校正參考平面');
 const grid=document.createElement('select');grid.id='solLocalGrid';grid.append(new Option('Exact full grid','exact'),new Option('Exact known subset','exact-subset'));const l=document.createElement('label');l.textContent='Known grid policy';l.append(grid);local.append(l);
 const native=document.createElement('button');native.type='button';native.id='solLocalJob';native.textContent='匯出 scikit-rf 本機 SOL 工作檔';local.append(native);status.after(local);
 native.onclick=()=>{try{if(selects.some(q=>!q.value))throw Error('Select all standards and DUT');const src=localJobSources(access.sources()),files=selects.map(q=>src(q.value,1));const job={method:'sol',known:files.slice(0,3),measured:files.slice(3,6),dut:files[6],known_grid:grid.value,known_standard_evidence:localJobEvidence(knownProof.value,'characterized standard evidence'),reference_plane_evidence:localJobEvidence(planeProof.value,'reference plane evidence')};download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'sol-local-job.json');status.textContent='本機 SOL 工作檔已匯出；求解前核對原始檔 SHA-256';}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};

 const ready=()=>{csv.disabled=snp.disabled=compare.disabled=native.disabled=selects.some(s=>!s.value);modelButton.disabled=!selects[6].value;};
 for(const [i,s] of selects.entries())s.onchange=()=>{if(i<6)coefficientCache.clear();status.textContent=i<6?'標準件已變更；下次匯出重新求解':'DUT 已變更；若標準未變則重用係數';ready();};
 function selection():SolSelection{
  const n=selects.map(s=>{const net=access.lookup(s.value)?.net;if(!net||net.ports!==1)throw Error('請選擇有效的一埠來源');return net;});
  return {known:n.slice(0,3),measured:n.slice(3,6),dut:n[6]};
 }
 async function exportResult(format:'csv'|'s1p'|'compare'){
  try{
   const s=selection(),rows:OnePortRow[]=[];let invalid=0;
   if(s.measured.some(n=>n.sourceId===s.dut.sourceId))throw Error('三個實測標準及獨立 DUT 必須為不同來源');
   const {coefficients,reused}=coefficientCache.resolve(s.known,s.measured);
   for(const q of applySolCoefficients(coefficients,s.dut)){
    rows.push(q);if(q.status==='invalid')invalid++;
    if(rows.length%128===0){status.textContent='SOL '+rows.length+' / '+s.dut.freqHz.length;await new Promise<void>(resolve=>setTimeout(resolve,0));}
   }
   if(format==='s1p'){
    const n=correctedNetwork(s,rows);
    const provenance='! SOL measured DUT SHA256: '+s.dut.sourceId+'\n! known standards: '+s.known.map(n=>n.sourceId).join(' ')+'\n! measured standards: '+s.measured.map(n=>n.sourceId).join(' ')+'\n';
    download(new Blob([provenance,writeTouchstone(n)],{type:'text/plain'}),'sol-corrected.s1p');
   }else if(format==='compare'){
    download(new Blob(['\ufeff',comparisonCsv(s.dut,rows)],{type:'text/csv;charset=utf-8'}),'sol-before-after.csv');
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
   status.textContent='SOL 已匯出 '+rows.length+' 頻點；無效 '+invalid+'（未補值）；'+(reused?'重用校正係數':'重新求解校正係數');
  }catch(e){status.textContent=(e as Error).message;}
 }
 modelButton.onclick=()=>void access.run(async()=>{
  try{
   const reference=access.lookup(selects[6].value)?.net;if(!reference)throw Error('請選擇 DUT 參考網格');
   const [c,l,r,x,delay,loss]=modelFields.map(id=>{const v=get<HTMLInputElement>(id).value;if(!v.trim()||!Number.isFinite(Number(v)))throw Error('請輸入有限模型參數');return Number(v);});
   const kind=modelKind.value;
   let standard:ReflectionStandard;
   if(kind==='open')standard={kind:'open',capacitanceF:c*1e-12};
   else if(kind==='short')standard={kind:'short',inductanceH:l*1e-9};
   else if(kind==='load')standard={kind:'load',impedance:{re:r,im:x}};
   else throw Error('標準模型種類錯誤');
   const offset={delaySeconds:delay*1e-12,oneWayLossDb:loss};
   const net=modeledStandard(reference,standard,offset);
   const meta='! SOL modeled standard (NOT measured): '+JSON.stringify({standard,offset,referenceGridSha256:reference.sourceId})+'\n';
   download(new Blob([meta,writeTouchstone(net)],{type:'text/plain'}),'sol-model-'+kind+'.s1p');
   status.textContent='已輸出模型標準 S1P；請重新匯入並選為已知標準';
  }catch(e){status.textContent=(e as Error).message;}
 });
 csv.onclick=()=>void access.run(()=>exportResult('csv'));
 snp.onclick=()=>void access.run(()=>exportResult('s1p'));
 compare.onclick=()=>void access.run(()=>exportResult('compare'));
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
  // Reconcile on every workspace refresh, even if IDs/labels did not change.
  coefficientCache.retain(selects.slice(0,6).map(s=>access.lookup(s.value)?.net));
 };
}
