import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {localJobSources,localJobEvidence} from '../../packages/project/local-calibration-job';
import {download} from './browser-export';

interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined}
export function initMultiportCalibration(parent:HTMLElement,access:Access):()=>void{
 const panel=document.createElement('section');panel.className='analysis-fields';panel.id='multiportSoltPanel';
 const heading=document.createElement('h3');heading.textContent='四埠 SOLT（本機 scikit-rf MultiportCal）';panel.append(heading);
 const note=document.createElement('p');note.textContent='探索性共用 Port 1 星狀校正：1–2、1–3、1–4。各 S2P 必須依照實際埠序排列，所有原始頻點與參考阻抗完全一致。此流程尚未通過獨立四埠實體校正驗證。';panel.append(note);
 const fields:{select:HTMLSelectElement;ports:2|4}[]=[];
 const select=(id:string,label:string,ports:2|4)=>{const l=document.createElement('label'),q=document.createElement('select');q.id=id;l.textContent=label;l.append(q);panel.append(l);fields.push({select:q,ports});return q;};
 const input=(id:string,label:string,type='text')=>{const l=document.createElement('label'),q=document.createElement('input');q.id=id;q.type=type;if(type==='number')q.step='any';q.maxLength=500;l.textContent=label;l.append(q);panel.append(l);return q;};
 const dut=select('multiportSoltDut','原始 DUT S4P',4);
 const measuredMode=document.createElement('select');measuredMode.id='multiportSoltMeasuredPorts';measuredMode.append(new Option('各埠對原始 S2P','2'),new Option('原始 S4P（依實體埠序萃取）','4'));const ml=document.createElement('label');ml.textContent='實測標準件格式';ml.append(measuredMode);panel.append(ml);
 const pairs=['1-2','1-3','1-4'].map(pair=>{const h=document.createElement('h4');h.textContent='Port '+pair;panel.append(h);return {pair,known:Object.fromEntries(['open','short','load','thru'].map(k=>[k,select('multiportSoltKnown'+pair+k,'已知 '+k+' S2P',2)])),measured:Object.fromEntries(['open','short','load','thru'].map(k=>[k,select('multiportSoltMeasured'+pair+k,'實測 '+k+' S2P',2)]))};});
 const closureEnabled=input('multiportSoltClosureVerify','額外三埠對獨立閉合驗證','checkbox');
 const closurePanel=document.createElement('fieldset');closurePanel.id='multiportSoltClosurePanel';const legend=document.createElement('legend');legend.textContent='非星狀埠對驗證（不參與求解）';closurePanel.append(legend);panel.append(closurePanel);
 const closurePairs=['2-3','2-4','3-4'].map(pair=>{const h=document.createElement('h4');h.textContent='Port '+pair;closurePanel.append(h);
  const fieldsFor=(family:'Known'|'Measured')=>Object.fromEntries(['open','short','load','thru'].map(k=>{const q=select('multiportSoltClosure'+family+pair+k,(family==='Known'?'已知 ':'實測 ')+k+' SnP',2);closurePanel.append(q.parentElement!);return [k,q];}));
  return {pair,known:fieldsFor('Known'),measured:fieldsFor('Measured')};});
 const closureLimit=input('multiportSoltClosureLimit','閉合係數最大複數差異','number'),closureProof=input('multiportSoltClosureEvidence','獨立非星狀埠對量測證據');
 closurePanel.append(closureLimit.parentElement!,closureProof.parentElement!);
 const iso=document.createElement('select');iso.id='multiportSoltIsolationMode';iso.append(new Option('請明示',''),new Option('明示零假設','explicit-zero'),new Option('實測四埠 isolation','measured'));const il=document.createElement('label');il.textContent='Isolation 模式';il.append(iso);panel.append(il);
 const isolation=select('multiportSoltIsolation','Isolation S4P',4);
 const plane=input('multiportSoltPlane','參考平面證據'),rcond=input('multiportSoltRcond','最小反射 reciprocal condition（選填）','number');
 const commonLimit=input('multiportSoltCommonLimit','共用埠係數最大複數差異（選填）','number');
 const verify=input('multiportSoltVerify','要求獨立 DUT 全頻通過才輸出','checkbox');verify.checked=true;
 const ref=select('multiportSoltReference','獨立表徵 DUT S4P',4),limit=input('multiportSoltTolerance','最大複數 S 誤差','number'),proof=input('multiportSoltEvidence','獨立 DUT 特性量測證據'),refPlane=input('multiportSoltReferencePlane','獨立 DUT 參考平面一致證據');
 const attest=input('multiportSoltAttest','確認各 S2P／S4P 實際埠序、未使用埠終端與量測條件','checkbox');
 const button=document.createElement('button');button.type='button';button.id='multiportSoltJob';button.textContent='匯出四埠 SOLT 工作檔';panel.append(button);
 const status=document.createElement('p');status.id='multiportSoltStatus';status.className='notice';panel.append(status);parent.after(panel);
 const ready=()=>{closurePanel.hidden=!closureEnabled.checked;for(const p of closurePairs)for(const q of [...Object.values(p.known),...Object.values(p.measured)])q.disabled=!closureEnabled.checked;closureLimit.disabled=closureProof.disabled=!closureEnabled.checked;isolation.disabled=iso.value!=='measured';for(const q of [ref,limit,proof,refPlane])q.disabled=!verify.checked;};
 const invalidate=()=>{attest.checked=false;status.textContent='量測條件已變更，請重新確認';ready();};
 for(const {select:q} of fields)q.onchange=invalidate;iso.onchange=verify.onchange=closureEnabled.onchange=invalidate;closureLimit.oninput=closureProof.oninput=invalidate;plane.oninput=rcond.oninput=commonLimit.oninput=invalidate;
 button.onclick=()=>{try{
  if(!attest.checked)throw Error('請確認實際埠序與量測條件');
  if(!['explicit-zero','measured'].includes(iso.value))throw Error('Explicit isolation state required');
  const src=localJobSources(access.sources()),file=(q:HTMLSelectElement,p:2|4)=>{if(access.lookup(q.value)?.net?.ports!==p)throw Error('Select valid '+q.id);return src(q.value,p);};
  const number=(q:HTMLInputElement)=>{const v=Number(q.value);if(!q.value.trim()||!Number.isFinite(v)||v<=0)throw Error('Invalid '+q.id);return v;};
  const minimum=rcond.value.trim()?number(rcond):undefined;if(minimum!==undefined&&minimum>=1)throw Error('Reflection rcond must be below one');
  const measuredPorts=measuredMode.value==='4'?4:2,common=commonLimit.value.trim()?number(commonLimit):undefined;
  const original=file(dut,4);
  const knownPairs=Object.fromEntries(pairs.map(p=>[p.pair,{known:Object.fromEntries(Object.entries(p.known).map(([k,q])=>[k,file(q,2)])),measured:Object.fromEntries(Object.entries(p.measured).map(([k,q])=>[k,file(q,measuredPorts)]))}]));
  const closure=closureEnabled.checked?{pair_closure_verification:{pairs:Object.fromEntries(closurePairs.map(p=>[p.pair,{known:Object.fromEntries(Object.entries(p.known).map(([k,q])=>[k,file(q,2)])),measured:Object.fromEntries(Object.entries(p.measured).map(([k,q])=>[k,file(q,measuredPorts)]))}])),maximum_coefficient_delta:number(closureLimit),acquisition_evidence:localJobEvidence(closureProof.value,'independent non-star pair acquisitions')}}:{};
  const verification=verify.checked?{verification:{reference:file(ref,4),grid_policy:'exact',max_abs_s_error:number(limit),characterization_evidence:localJobEvidence(proof.value,'independent DUT characterization'),reference_plane_evidence:localJobEvidence(refPlane.value,'matching DUT plane')}}:{};
  if(verification.verification?.reference.sha256===original.sha256)throw Error('Independent DUT reference must differ from raw DUT');
  const job={dut:original,pairs:knownPairs,measured_standard_ports:measuredPorts,...(common===undefined?{}:{maximum_common_port_delta:common}),isolation:iso.value==='measured'?{state:'measured',source:file(isolation,4)}:{state:'explicit-zero'},reference_plane_evidence:localJobEvidence(plane.value,'calibration reference plane'),...(minimum===undefined?{}:{minimum_reflection_rcond:minimum}),...verification,...closure};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'multiport-solt-local-job.json');status.textContent='已匯出；以 python tools/run_rf_job.py 執行。尚未驗收，非物理精度認證。';
 }catch(e){status.textContent=(e as Error).message;}};
 let signature='';
 ready();
 const refresh=()=>{const available=access.sources().filter(s=>[2,4].includes(access.lookup(s.id)?.net?.ports??0));const next=JSON.stringify([measuredMode.value,available.map(s=>[s.id,sourceLabel(s),access.lookup(s.id)?.net?.ports])]);if(next===signature)return;signature=next;for(const {select:q,ports} of fields){const prior=q.value,eligible=available.filter(s=>access.lookup(s.id)?.net?.ports===((q.id.startsWith('multiportSoltMeasured')||q.id.startsWith('multiportSoltClosureMeasured'))?Number(measuredMode.value):ports));q.replaceChildren(new Option('請選擇',''));for(const s of eligible)q.append(new Option(sourceLabel(s),s.id));q.value=eligible.some(s=>s.id===prior)?prior:'';}invalidate();};
 measuredMode.onchange=refresh;return refresh;
}
