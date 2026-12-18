import {restoreKitAssignments} from '../../packages/calibration/kit-restore';
import {kitSourceBand,validateKitBand} from '../../packages/calibration/kit-band';
import {searchReflectionOffset,refineReflectionOffset} from '../../packages/calibration/offset-search';
import {KitWorkspace} from '../../packages/calibration/kit-workspace';
import {kitFitPlot,type FitPlotMode} from '../../packages/chart/kit-fit-plot';
import {writeTouchstone} from '../../packages/project/touchstone-writer';
import type {ParsedView} from '../../packages/model/dataset';
import {type Source,sourceLabel} from '../../packages/model/source';
import {fitReflectionKit,fitThruKit,calibrationPlan,pnaEntryFields,kitModelNetwork,evaluateKitModel,kitFailureBands,restoreMatureKitFit,type KitKind} from '../../packages/calibration/kit-fit';
import {csvCell} from '../../packages/format/csv';
import {localJobSources,localJobEvidence} from '../../packages/project/local-calibration-job';
import {download} from './browser-export';
interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
export function initKitFit(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const source=get<HTMLSelectElement>('kitSource'),kind=get<HTMLSelectElement>('kitKind'),status=get('kitStatus'),result=get('kitResult'),button=get<HTMLButtonElement>('kitFit'),save=get<HTMLButtonElement>('kitExport'),comparison=get<HTMLButtonElement>('kitComparison'),model=get<HTMLButtonElement>('kitModelExport');
 const plot=get('kitPlot'),element=get<HTMLSelectElement>('kitPlotElement'),plotMode=get<HTMLSelectElement>('kitPlotMode');
 const bands=new Map<string,{min:string;max:string}>();
 const bandKey=()=>source.value+':'+kind.value;
 const bandInfo=document.createElement('p');bandInfo.id='kitBandInfo';status.before(bandInfo);
 const rememberBand=()=>{if(source.value)bands.set(bandKey(),{min:get<HTMLInputElement>('kitMin').value,max:get<HTMLInputElement>('kitMax').value});};
 const selectBand=()=>{const n=access.lookup(source.value)?.net;if(!n){bandInfo.textContent='';return;}const coverage=kitSourceBand(n),saved=bands.get(bandKey());get<HTMLInputElement>('kitMin').value=saved?.min??String(coverage.minHz/1e9);get<HTMLInputElement>('kitMax').value=saved?.max??String(coverage.maxHz/1e9);bandInfo.textContent='SnP data: '+coverage.minHz/1e9+'–'+coverage.maxHz/1e9+' GHz · '+coverage.points+' points. Fit band applies to this component only; no extrapolation.';};
 const slot=get<HTMLSelectElement>('kitSlot'),assign=get<HTMLButtonElement>('kitAssign'),workspaceExport=get<HTMLButtonElement>('kitWorkspaceExport'),workspaceStatus=get('kitWorkspaceStatus'),workspaceTable=get('kitWorkspaceTable');
 const workspaces={2:new KitWorkspace(2),4:new KitWorkspace(4)};
 const current=()=>workspaces[get<HTMLSelectElement>('kitPorts').value==='4'?4:2];
 const restoreInput=get<HTMLInputElement>('kitWorkspaceRestoreFile');
 const search=get<HTMLButtonElement>('kitSearchOffset'),searchStatus=get('kitSearchStatus');
 const externalLabel=document.createElement('label');externalLabel.textContent='匯入本機 SciPy / scikit-rf 擬合報告 (kit-fit.json / automatic-kit.json)';const externalFile=document.createElement('input');externalFile.type='file';externalFile.accept='.json,application/json';externalFile.id='kitMatureImport';externalLabel.append(externalFile);status.after(externalLabel);const externalStatus=document.createElement('p');externalStatus.id='kitMatureStatus';externalStatus.className='notice';externalLabel.after(externalStatus);
 const local=document.createElement('div');local.className='analysis-fields';
 const localField=(id:string,label:string)=>{const l=document.createElement('label'),q=document.createElement('input');q.id=id;q.maxLength=500;l.textContent=label;l.append(q);local.append(l);return q;};
 const charProof=localField('kitLocalCharacterization','已獨立校正／特性量測證據'),planeProof=localField('kitLocalPlane','標準件參考平面'),offsetProof=localField('kitLocalOffsetEvidence','固定 Offset 的獨立依據（反射件）');
 const autoPanel=document.createElement('fieldset');autoPanel.className='analysis-fields';
 const autoLegend=document.createElement('legend');autoLegend.textContent='自動 Cal Kit（免數值設定）';autoPanel.append(autoLegend);
 const autoNote=document.createElement('p');autoNote.textContent='選擇已獨立校正的原始標準件與類型即可，預設使用全部正頻率點，可明示選定上方元件頻帶；固定 0.01 複數誤差門檻，不會自動縮窄頻帶。結果僅為候選模型；不是正式儀器校正參數。';autoPanel.append(autoNote);
 const autoBand=document.createElement('input');autoBand.type='checkbox';autoBand.id='kitAutomaticSelectedBand';const autoBandLabel=document.createElement('label');autoBandLabel.textContent='使用選定元件頻帶（GHz）';autoBandLabel.append(autoBand);autoPanel.append(autoBandLabel);
 const autoMinimax=document.createElement('input');autoMinimax.type='checkbox';autoMinimax.id='kitAutomaticMinimax';const autoMinimaxLabel=document.createElement('label');autoMinimaxLabel.textContent='探索反射標準件 minimax（僅訓練資料，較慢）';autoMinimaxLabel.append(autoMinimax);autoPanel.append(autoMinimaxLabel);
 const autoButton=document.createElement('button');autoButton.type='button';autoButton.id='kitAutomaticJob';autoButton.textContent='匯出自動萃取工作檔';autoPanel.append(autoButton);
 const autoStatus=document.createElement('p');autoStatus.id='kitAutomaticStatus';autoStatus.className='notice';autoPanel.append(autoStatus);local.prepend(autoPanel);
 autoButton.onclick=()=>{try{
  const k=kind.value,p=k==='thru'?2:1,n=access.lookup(source.value)?.net;
  if(!['open','short','load','thru'].includes(k)||!n||n.ports!==p||!get<HTMLInputElement>('kitKnown').checked)throw Error('請選擇已獨立表徵的原始標準件並確認參考平面');
  const lo=autoBand.checked?num('kitMin')*1e9:undefined,hi=autoBand.checked?num('kitMax')*1e9:undefined;
  if(lo!==undefined&&hi!==undefined){validateKitBand(n,lo,hi);if(lo>=hi)throw Error('頻帶起訖值無效');}
  const points=Array.from(n.freqHz).filter(f=>f>0&&(lo===undefined||f>=lo)&&(hi===undefined||f<=hi));
  if(points.length<12)throw Error('至少需要 12 個正頻率點');
  const job={automatic_kit:true,kind:k,source:localJobSources(access.sources())(source.value,p),...(autoMinimax.checked?{reflection_minimax:true}:{}),...(lo===undefined?{}:{band_hz:[lo,hi]})};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'automatic-kit-job.json');
  autoStatus.textContent='已匯出。將原始 SnP 與 JSON 放在同一資料夾，執行 python tools/run_rf_job.py automatic-kit-job.json；候選結果 automatic-kit.json 不可當作正式校正值。';
 }catch(e){autoStatus.textContent=(e as Error).message;}};
 const batchPanel=document.createElement('fieldset');batchPanel.className='analysis-fields';autoPanel.after(batchPanel);
 const batchLegend=document.createElement('legend');batchLegend.textContent='整組 OSL／OSLT 自動萃取';batchPanel.append(batchLegend);
 const batchKinds=['open','short','load','thru'] as const;
 const batchFields=batchKinds.map(k=>{const label=document.createElement('label');label.textContent=k.toUpperCase()+(k==='thru'?'（OSL 可省略）':'');const field=document.createElement('select');field.id='kitBatch'+k;label.append(field);batchPanel.append(label);return field;});
 const batchKnown=document.createElement('input');batchKnown.type='checkbox';batchKnown.id='kitBatchKnown';const batchKnownLabel=document.createElement('label');batchKnownLabel.textContent='全部為獨立表徵的原始標準件，參考平面已確認';batchKnownLabel.append(batchKnown);batchPanel.append(batchKnownLabel);
 const batchBand=document.createElement('input');batchBand.type='checkbox';batchBand.id='kitBatchSelectedBand';const batchBandLabel=document.createElement('label');batchBandLabel.textContent='指定整組共同頻帶（GHz）';batchBandLabel.append(batchBand);batchPanel.append(batchBandLabel);
 const batchMin=document.createElement('input'),batchMax=document.createElement('input');for(const [field,key,label] of [[batchMin,'kitBatchMin','Start GHz'],[batchMax,'kitBatchMax','Stop GHz']] as const){field.type='number';field.step='any';field.id=key;field.disabled=true;const item=document.createElement('label');item.textContent=label;item.append(field);batchPanel.append(item);}
 batchBand.onchange=()=>{batchMin.disabled=batchMax.disabled=!batchBand.checked;};
 const batchMinimax=document.createElement('input');batchMinimax.type='checkbox';batchMinimax.id='kitBatchMinimax';const batchMinimaxLabel=document.createElement('label');batchMinimaxLabel.textContent='探索反射標準件 minimax（僅訓練資料，較慢）';batchMinimaxLabel.append(batchMinimax);batchPanel.append(batchMinimaxLabel);
 const batchButton=document.createElement('button');batchButton.type='button';batchButton.id='kitBatchJob';batchButton.textContent='匯出完整校正套件工作檔';batchPanel.append(batchButton);
 const batchStatus=document.createElement('p');batchStatus.id='kitBatchStatus';batchStatus.className='notice';batchPanel.append(batchStatus);
 let batchSignature='';
 const refreshBatch=()=>{const items=access.sources().filter(s=>{const p=access.lookup(s.id)?.net?.ports;return p===1||p===2;});const key=JSON.stringify(items.map(s=>[s.id,sourceLabel(s),access.lookup(s.id)?.net?.ports]));if(key===batchSignature)return;batchSignature=key;
  for(let i=0;i<batchKinds.length;i++){const field=batchFields[i],prior=field.value,available=items.filter(s=>access.lookup(s.id)?.net?.ports===(i===3?2:1));field.replaceChildren(new Option(i===3?'不包含 Thru':'請選擇',''));for(const s of available)field.append(new Option(sourceLabel(s),s.id));field.value=available.some(s=>s.id===prior)?prior:'';}batchKnown.checked=false;batchStatus.textContent='';};
 for(const f of batchFields)f.onchange=()=>{batchKnown.checked=false;batchStatus.textContent='';};
 batchButton.onclick=()=>{try{
  if(!batchKnown.checked)throw Error('請確認全部標準件的獨立表徵及參考平面');
  if(batchFields.slice(0,3).some(f=>!f.value))throw Error('Open、Short、Load 均須指定');
  const lo=batchBand.checked?Number(batchMin.value)*1e9:undefined,hi=batchBand.checked?Number(batchMax.value)*1e9:undefined;
  if(lo!==undefined&&hi!==undefined&&(!batchMin.value.trim()||!batchMax.value.trim()||!Number.isFinite(lo)||!Number.isFinite(hi)||lo<0||lo>=hi))throw Error('共同頻帶無效');
  const src=localJobSources(access.sources()),standards:Record<string,{path:string;sha256:string}>={},ids=new Set<string>();let common:Set<number>|undefined,reference:number|undefined;
  for(let i=0;i<batchKinds.length;i++){const id=batchFields[i].value,k=batchKinds[i];if(!id)continue;const p=k==='thru'?2:1,n=access.lookup(id)?.net;
   if(!n||n.ports!==p||ids.has(id))throw Error('請選擇不同且埠數正確的原始標準件');ids.add(id);
   const z=n.z0[0]?.re;if(!Number.isFinite(z)||z<=0||n.z0.some(v=>v.im!==0||v.re!==z)||reference!==undefined&&reference!==z)throw Error('標準件參考阻抗不一致');reference=z;
   if(lo!==undefined&&hi!==undefined)validateKitBand(n,lo,hi);
   const points=Array.from(n.freqHz).filter(f=>f>0&&(lo===undefined||f>=lo)&&(hi===undefined||f<=hi));if(points.length<12)throw Error('每個標準件至少需要 12 個正頻率點');
   const set=new Set(points);common=common===undefined?set:new Set<number>(Array.from(common).filter(f=>set.has(f)));standards[k]=src(id,p);
  }
  if(!common||common.size<12)throw Error('至少需要 12 個完全相同的原始頻點，不允許插值');
  const job={automatic_kit_batch:true,standards,...(batchMinimax.checked?{reflection_minimax:true}:{}),...(lo===undefined?{}:{band_hz:[lo,hi]})};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'automatic-oslt-job.json');
  batchStatus.textContent='已匯出；共同原始頻點 '+common.size+'。本機執行 python tools/run_rf_job.py automatic-oslt-job.json；候選套件不具正式物理資格。';
 }catch(e){batchStatus.textContent=(e as Error).message;}};
 const localJoint=document.createElement('input');localJoint.type='checkbox';localJoint.id='kitLocalJointOffset';const localJointLabel=document.createElement('label');localJointLabel.textContent='反射件：明示界限下聯合擬合 Offset 與末端參數（非物理唯一解）';localJointLabel.append(localJoint);local.append(localJointLabel);
 const boundsProof=localField('kitLocalBoundsEvidence','Offset 界限與固定參數的物理依據');
 const nativeSeed=document.createElement('select');nativeSeed.id='kitLocalInitialization';nativeSeed.append(new Option('原始固定初始值','explicit-default'),new Option('由訓練頻點去嵌入初始值（反射件，待完整驗證）','deembed-training'));const seedLabel=document.createElement('label');seedLabel.textContent='成熟求解器初始化';seedLabel.append(nativeSeed);local.append(seedLabel);
 const objective=document.createElement('select');objective.id='kitLocalObjective';objective.append(new Option('TRF 最小平方誤差（預設）','least-squares'),new Option('SLSQP 最小最大複數誤差（實驗驗證中）','minimax-training'));const objectiveLabel=document.createElement('label');objectiveLabel.textContent='本機擬合目標';objectiveLabel.append(objective);local.append(objectiveLabel);
 const localExport=document.createElement('button');localExport.id='kitLocalJob';localExport.type='button';localExport.textContent='匯出 SciPy 本機萃取工作檔';local.append(localExport);externalStatus.after(local);
 localExport.onclick=()=>{try{
  if(!source.value||!get<HTMLInputElement>('kitKnown').checked)throw Error('需要確認已知標準件');
  const k=kind.value;if(!['open','short','load','thru'].includes(k))throw Error('Invalid standard');
  const initial=[num('kitDelay'),num('kitLoss'),num('kitZ0')],band=[num('kitMin')*1e9,num('kitMax')*1e9];
  const network=access.lookup(source.value)?.net;if(!network)throw Error('Select original standard');validateKitBand(network,band[0],band[1]);rememberBand();
  const bounded=k!=='thru'&&localJoint.checked;
  const bounds=()=>[[num('kitDelayMin'),num('kitLossMin'),get<HTMLInputElement>('kitZ0Auto').checked?num('kitZ0Min'):initial[2]],[num('kitDelayMax'),num('kitLossMax'),get<HTMLInputElement>('kitZ0Auto').checked?num('kitZ0Max'):initial[2]]];
  const job={kind:k,source:localJobSources(access.sources())(source.value,k==='thru'?2:1),characterization_evidence:localJobEvidence(charProof.value,'independent characterization'),reference_plane_evidence:localJobEvidence(planeProof.value,'reference plane'),fixed_offset_evidence:k==='thru'||bounded?null:localJobEvidence(offsetProof.value,'fixed offset evidence'),offset_ps_loss_gohm_s_z0:initial,band_hz:band,max_abs_s_error:num('kitLimit'),order:num('kitOrder'),initialization:k==='thru'?'explicit-default':nativeSeed.value,fit_objective:objective.value,...(bounded?{reflection_offset_fit:{bounds:bounds(),bounds_evidence:localJobEvidence(boundsProof.value,'offset bounds evidence')},diagnose_parameter_stability:true}:{}),...(k==='thru'?{thru_bounds:[[num('kitDelayMin'),num('kitLossMin'),num('kitZ0Min')],[num('kitDelayMax'),num('kitLossMax'),num('kitZ0Max')]]}:{})};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'cal-kit-local-job.json');externalStatus.textContent='本機工作檔已匯出；Thru 與聯合擬合使用明示物理界限；未勾選聯合擬合的反射件固定 Offset。';
 }catch(e){externalStatus.textContent=e instanceof Error?e.message:String(e);}};
 let revision=0,externalEvidence:ReturnType<typeof restoreMatureKitFit>['evidence']|undefined;
 let requestedBand:{minHz:number;maxHz:number}|undefined;let report:ReturnType<typeof fitThruKit>|undefined,searchEvidence:Omit<ReturnType<typeof searchReflectionOffset>,'best'>&{refinement?:ReturnType<typeof refineReflectionOffset>['refinement']}|undefined,provenance='',signature='';
 let tuned:ReturnType<typeof evaluateKitModel>|undefined,tuneInvalid=false;
 const activeReport=()=>tuneInvalid?undefined:(tuned??report);
 const assignableReport=()=>report?.accepted&&get<HTMLInputElement>('kitKnown').checked?activeReport():undefined;
 const overlays=new Map<string,ReturnType<typeof evaluateKitModel>>();
 const draw=()=>{plot.replaceChildren();if(!report||tuneInvalid)return;const m=plotMode.value as FitPlotMode;if(!['db','smith','residual','phase'].includes(m))return;try{plot.innerHTML=kitFitPlot((tuned??report).rows,Number(element.value),element.selectedOptions[0].textContent??'S11',m,tuned?report.rows:undefined,Array.from(overlays,([id,q])=>({name:'模型 '+id,rows:q.rows})));}catch(e){status.textContent=(e as Error).message;}};
 plotMode.append(new Option('Phase (°)','phase'));
 element.onchange=plotMode.onchange=draw;
 const renderWorkspace=()=>{const w=current(),snap=w.snapshot(),prior=slot.value;slot.replaceChildren(...w.slots.filter(q=>q.kind===kind.value).map(q=>new Option(q.label,q.id)));if(Array.from(slot.options).some(o=>o.value===prior))slot.value=prior;assign.disabled=!assignableReport()?.accepted||!slot.value;workspaceExport.disabled=!snap.assignedSlots;workspaceStatus.textContent=snap.assignedSlots+' / '+snap.expectedSlots+' assignments | '+(snap.commonBand?'Common band: '+snap.commonBand.minHz/1e9+'–'+snap.commonBand.maxHz/1e9+' GHz':'No common band')+' | '+(snap.completeAssignment?'Assignment set complete; independent verification required':'Draft assignment');workspaceTable.replaceChildren();const t=document.createElement('table');for(const q of w.slots){const row=t.insertRow();row.insertCell().textContent=q.label;const a=snap.assignments.find(v=>v.slot.id===q.id);row.insertCell().textContent=a?'Max |ΔS| '+a.maxError.toPrecision(4):'Not assigned';row.insertCell().textContent=a?'Valid fit band: '+a.minHz/1e9+'–'+a.maxHz/1e9+' GHz':'No validated band';const cell=row.insertCell();if(a){const b=document.createElement('button');b.textContent='Remove';b.onclick=()=>{w.remove(q.id);renderWorkspace();};cell.append(b);}}workspaceTable.append(t);if(snap.commonBand){const check=w.validateBand(snap.commonBand.minHz,snap.commonBand.maxHz);const note=document.createElement('p');note.textContent=check.covered?'All assigned standards cover the common band; independent DUT verification remains required.':'Incomplete calibration kit: '+check.issues.map(v=>v.slotId+' ('+v.reason+')').join(', ');workspaceTable.append(note);}};
 assign.onclick=()=>{const active=assignableReport();if(!active?.accepted)return;try{current().assign(slot.value,provenance,active);renderWorkspace();}catch(e){workspaceStatus.textContent=(e as Error).message;}};
 workspaceExport.onclick=()=>{const q=current().snapshot();if(q.assignedSlots)download(new Blob([JSON.stringify(q,null,2)],{type:'application/json'}),'cal-kit-'+q.ports+'port-assignments.json');};
 restoreInput.onchange=()=>{const file=restoreInput.files?.[0];restoreInput.value='';if(!file)return;void access.run(async()=>{try{if(file.size>256*1024)throw Error('Cal Kit JSON exceeds 256 KiB');const w=restoreKitAssignments(JSON.parse(await file.text()),sha=>access.lookup(sha)?.net);workspaces[w.ports]=w;get<HTMLSelectElement>('kitPorts').value=String(w.ports);showPlan();renderWorkspace();workspaceStatus.textContent+=' | Restored and revalidated against original standards.';}catch(e){workspaceStatus.textContent=(e as Error).message;}});};
 const clear=()=>{revision++;requestedBand=undefined;externalEvidence=undefined;externalStatus.textContent='本機成熟求解器優先；瀏覽器原有擬合僅作工程診斷。';report=undefined;tuned=undefined;tuneInvalid=false;overlays.clear();searchEvidence=undefined;result.replaceChildren();plot.replaceChildren();element.disabled=plotMode.disabled=true;save.disabled=comparison.disabled=model.disabled=true;button.disabled=!source.value||!get<HTMLInputElement>('kitKnown').checked;syncDirect();localExport.disabled=autoButton.disabled=button.disabled;autoStatus.textContent="";search.disabled=button.disabled||kind.value==='thru';searchStatus.textContent='';renderWorkspace();};
 const refresh=()=>{refreshBatch();const ids=new Set(access.sources().map(s=>s.id));let removed=false;for(const w of Object.values(workspaces))if(w.retain(ids))removed=true;const p=kind.value==='thru'?2:1,items=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===p),next=JSON.stringify(items.map(s=>[s.id,sourceLabel(s)]));if(next!==signature){const prior=source.value;source.replaceChildren(new Option('請選擇',''));for(const s of items)source.append(new Option(sourceLabel(s),s.id));source.value=items.some(s=>s.id===prior)?prior:'';if(source.value!==prior)get<HTMLInputElement>('kitKnown').checked=false;signature=next;clear();}else if(removed)renderWorkspace();};
 kind.onchange=()=>{get<HTMLInputElement>('kitKnown').checked=false;signature='';refresh();selectBand();clear();};source.onchange=()=>{get<HTMLInputElement>('kitKnown').checked=false;selectBand();clear();};
 for(const id of ['kitDelay','kitLoss','kitZ0','kitMin','kitMax','kitOrder','kitLimit','kitKnown','kitDelayMin','kitDelayMax','kitLossMin','kitLossMax','kitZ0Auto','kitZ0Min','kitZ0Max','kitRefine'])get(id).onchange=clear;
 for(const id of ['kitMin','kitMax'])get(id).onchange=()=>{rememberBand();clear();};
 const num=(id:string)=>{const s=get<HTMLInputElement>(id).value;if(!s.trim()||!Number.isFinite(Number(s)))throw Error('Invalid '+id);return Number(s);};
 const renderReport=()=>{if(!report)return;requestedBand={minHz:num('kitMin')*1e9,maxHz:num('kitMax')*1e9};
 const initial=report;
 const table=document.createElement('table'),head=table.createTHead().insertRow();
 for(const label of ['參數','初始萃取值','手動調整值','單位','恢復']){const th=document.createElement('th');th.textContent=label;head.append(th);}
 const offsetKeys:Record<string,'delayPs'|'lossGohmPerS'|'offsetZ0'>={'Offset Delay':'delayPs','Offset Loss':'lossGohmPerS','Offset Z0':'offsetZ0'};
 const scales:Record<string,number>={C0:1e-15,C1:1e-27,C2:1e-36,C3:1e-45,L0:1e-12,L1:1e-24,L2:1e-33,L3:1e-42,loadRealOhm:1,loadImagOhm:1};
 const names=initial.kind==='open'?['C0','C1','C2','C3']:initial.kind==='short'?['L0','L1','L2','L3']:initial.kind==='load'?['loadRealOhm','loadImagOhm']:[];
 const baseParams=Object.fromEntries(names.map(k=>[k,initial.parametersSI[k]??0]));
 const fields=pnaEntryFields({...initial,parametersSI:baseParams}).filter(q=>q.field in offsetKeys||q.field in scales);
 const inputs=new Map<string,HTMLInputElement>();
 const compareTable=document.createElement('table');compareTable.id='kitCandidateComparison';const compareHead=compareTable.createTHead().insertRow();for(const name of ['模型','最大 |ΔS|','RMS |ΔS|','有效頻點','數值容許值']){const th=document.createElement('th');th.textContent=name;compareHead.append(th);}const compareBody=compareTable.createTBody();
 const updateCandidates=()=>{compareBody.replaceChildren();const candidates=[{name:'初始模型',q:initial},...(tuned&&!tuneInvalid?[{name:'手動模型',q:tuned}]:[]),...Array.from(overlays,([id,q])=>({name:'模型 '+id,q}))];for(const {name,q} of candidates){const row=compareBody.insertRow();for(const v of [name,q.maxError.toPrecision(6),q.rmsError.toPrecision(6),String(q.points),q.accepted?'範圍內':'超標'])row.insertCell().textContent=v;}if(tuneInvalid){const row=compareBody.insertRow();row.insertCell().textContent='手動模型無定義';const cell=row.insertCell();cell.colSpan=4;cell.textContent='請修正參數，不輸出無效模型';}};
 const tuningStatus=document.createElement('p');tuningStatus.id='kitTuneStatus';
 const tune=()=>{if(report!==initial)return;try{
  const n=access.lookup(source.value)?.net;if(!n||n.sourceId!==provenance)throw Error('原始量測已變更');
  const o={...initial.offset},p={...baseParams};
  for(const [key,input] of inputs){const value=input.valueAsNumber;if(!Number.isFinite(value))throw Error('請輸入有限數值：'+key);if(key in offsetKeys)o[offsetKeys[key]]=value;else p[key]=value*scales[key];}
  const q=evaluateKitModel(n,initial.kind,o,p,initial.minHz,initial.maxHz,initial.maxAllowedError);
  if(!Number.isFinite(q.maxError)||!Number.isFinite(q.rmsError)||q.rows.some(r=>r.modeled.some(v=>!Number.isFinite(v.re)||!Number.isFinite(v.im))))throw Error('模型結果無定義');
  tuned=q;tuneInvalid=false;model.disabled=comparison.disabled=false;updateResidualSummary();updateCandidates();tuningStatus.textContent='手動模型｜Max |ΔS| '+q.maxError.toPrecision(6)+'｜RMS '+q.rmsError.toPrecision(6)+(q.accepted?'':'｜誤差超出參考容許值');draw();
 }catch(e){tuned=undefined;tuneInvalid=true;model.disabled=comparison.disabled=true;updateResidualSummary();updateCandidates();tuningStatus.textContent=(e as Error).message;draw();}};
 for(const q of fields){const tr=table.insertRow();tr.insertCell().textContent=q.field;tr.insertCell().textContent=String(q.value);const input=document.createElement('input');input.type='number';input.step='any';input.value=String(q.value);input.dataset.kitTune=q.field;input.setAttribute('aria-label',q.field+' ('+q.unit+')');input.oninput=()=>{tune();deltaTable.replaceChildren();};tr.insertCell().append(input);tr.insertCell().textContent=q.unit;inputs.set(q.field,input);const restore=document.createElement('button');restore.type='button';restore.textContent='恢復';restore.setAttribute('aria-label','恢復 '+q.field);restore.onclick=()=>{input.value=String(q.value);tune();};tr.insertCell().append(restore);}
 result.append(table);
 const candidates=new Map<string,number[]>(),savedReports=new Map<string,ReturnType<typeof evaluateKitModel>>(),picker=document.createElement('select');picker.id='kitTuneCandidate';picker.setAttribute('aria-label','手動候選模型');picker.append(new Option('選擇已保留模型',''));
 const store=document.createElement('button');store.type='button';store.textContent='保留目前模型';store.id='kitTuneStore';
 let candidateIndex=0;
 store.onclick=()=>{if(report!==initial||tuneInvalid||!tuned)return;if(candidates.size>=12){tuningStatus.textContent='最多保留 12 組模型';return;}const id=String(++candidateIndex);candidates.set(id,fields.map(q=>inputs.get(q.field)!.valueAsNumber));savedReports.set(id,tuned);picker.append(new Option('模型 '+id+'｜Max '+tuned.maxError.toPrecision(4),id));picker.value=id;updateCandidates();};
 picker.onchange=()=>{const values=candidates.get(picker.value);if(!values)return;fields.forEach((q,i)=>inputs.get(q.field)!.value=String(values[i]));tune();};
 const toggleOverlay=document.createElement('button');toggleOverlay.type='button';toggleOverlay.id='kitTuneOverlay';toggleOverlay.textContent='加入／移除疊圖';
 toggleOverlay.onclick=()=>{try{const id=picker.value,values=candidates.get(id);if(!values)return;if(overlays.delete(id)){updateCandidates();draw();return;}if(overlays.size>=4)throw Error('最多同時比較四組保留模型');const n=access.lookup(source.value)?.net;if(!n||n.sourceId!==provenance||report!==initial)throw Error('原始量測已變更');const o={...initial.offset},p={...baseParams};fields.forEach((q,i)=>{if(q.field in offsetKeys)o[offsetKeys[q.field]]=values[i];else p[q.field]=values[i]*scales[q.field];});const model=evaluateKitModel(n,initial.kind,o,p,initial.minHz,initial.maxHz,initial.maxAllowedError);if(!Number.isFinite(model.maxError)||!Number.isFinite(model.rmsError)||model.rows.some(r=>r.modeled.some(v=>!Number.isFinite(v.re)||!Number.isFinite(v.im))))throw Error('模型結果無定義');overlays.set(id,model);updateCandidates();draw();}catch(e){tuningStatus.textContent=(e as Error).message;}};
 const removeCandidate=document.createElement('button');removeCandidate.type='button';removeCandidate.textContent='刪除所選模型';removeCandidate.onclick=()=>{const id=picker.value;if(candidates.delete(id))picker.selectedOptions[0]?.remove();savedReports.delete(id);overlays.delete(id);picker.value='';updateCandidates();draw();};
 const clearOverlays=document.createElement('button');clearOverlays.type='button';clearOverlays.textContent='清除疊圖';clearOverlays.onclick=()=>{overlays.clear();updateCandidates();draw();};
 const exportCandidates=document.createElement('button');exportCandidates.type='button';exportCandidates.id='kitCandidateExport';exportCandidates.textContent='匯出候選模型比較 CSV';exportCandidates.onclick=()=>{if(report!==initial)return;const entries=[{name:'初始模型',model:initial},...(tuned&&!tuneInvalid?[{name:'手動模型',model:tuned}]:[]),...Array.from(savedReports,([id,model])=>({name:'模型 '+id,model}))];const keys=fields.map(q=>q.field),lines=[['model','source_sha256','min_Hz','max_Hz','points','max_abs_error','rms_abs_error','within_tolerance','physical_qualification',...keys].map(csvCell).join(',')];for(const q of entries){const params=new Map(pnaEntryFields(q.model).map(p=>[p.field,p.value]));lines.push([q.name,provenance,q.model.minHz,q.model.maxHz,q.model.points,q.model.maxError,q.model.rmsError,String(q.model.accepted),'NOT_ESTABLISHED',...keys.map(k=>params.get(k)??'')].map(csvCell).join(','));}download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'cal-kit-candidate-comparison.csv');};result.append(store,picker,toggleOverlay,removeCandidate,clearOverlays,compareTable,exportCandidates);updateCandidates();
 const compareInitial=document.createElement('button');compareInitial.type='button';compareInitial.textContent='顯示參數變動量';const deltaTable=document.createElement('table');compareInitial.onclick=()=>{deltaTable.replaceChildren();const head=deltaTable.insertRow();for(const label of ['參數','初始值','目前值','差值','單位'])head.insertCell().textContent=label;for(const q of fields){const value=inputs.get(q.field)!.valueAsNumber,row=deltaTable.insertRow();for(const v of [q.field,String(q.value),Number.isFinite(value)?String(value):'無效',Number.isFinite(value)?(value-Number(q.value)).toPrecision(8):'無效',q.unit])row.insertCell().textContent=v;}};result.append(compareInitial,deltaTable);
 const reset=document.createElement('button');reset.type='button';reset.id='kitTuneReset';reset.textContent='恢復初始萃取值';reset.onclick=()=>{for(const q of fields)inputs.get(q.field)!.value=String(q.value);tuned=undefined;tuneInvalid=false;model.disabled=comparison.disabled=false;picker.value='';tuningStatus.textContent='已恢復初始模型';updateResidualSummary();updateCandidates();draw();};result.append(reset,tuningStatus);
 const metrics=document.createElement('p');metrics.textContent='Fit points: '+report.points+' | Max |ΔS|: '+report.maxError+' | RMS |ΔS|: '+report.rmsError;result.append(metrics);
 const failureHost=document.createElement('section');const diagnostic=document.createElement('table');diagnostic.id='kitResidualSummary';
 const header=diagnostic.createTHead().insertRow();
 for(const label of ['S 參數','最大複數誤差','RMS 複數誤差','最差頻率 (GHz)','數值容許值']){const th=document.createElement('th');th.textContent=label;header.append(th);}
 const updateResidualSummary=()=>{failureHost.replaceChildren();while(diagnostic.rows.length>1)diagnostic.deleteRow(1);const active=activeReport();save.disabled=!active;renderWorkspace();if(!active){metrics.textContent='目前模型無定義';return;}metrics.textContent='Fit points: '+active.points+' | Max |ΔS|: '+active.maxError+' | RMS |ΔS|: '+active.rmsError;
 const failures=kitFailureBands(active),note=document.createElement('p');note.textContent='原始頻點：'+failures.passed+'/'+failures.total+' 通過；'+failures.bands.length+' 段連續超標點。僅為數值門檻，未證明物理精度。';failureHost.append(note);if(failures.bands.length){const table=document.createElement('table'),h=table.createTHead().insertRow();for(const name of ['起點 GHz','終點 GHz','點數','最大 |ΔS|','最差 GHz','S 參數']){const th=document.createElement('th');th.textContent=name;h.append(th);}const body=table.createTBody();for(const b of failures.bands.slice(0,100)){const row=body.insertRow();for(const v of [b.firstHz/1e9,b.lastHz/1e9,b.points,b.peakError,b.peakHz/1e9,b.element])row.insertCell().textContent=typeof v==='number'?v.toPrecision(8):v;}const exportBands=document.createElement('button');exportBands.type='button';exportBands.textContent='匯出全部超標頻段 CSV';exportBands.onclick=()=>{const lines=[['first_Hz','last_Hz','points','max_abs_delta','peak_Hz','element'].join(','),...failures.bands.map(b=>[b.firstHz,b.lastHz,b.points,b.peakError,b.peakHz,b.element].map(csvCell).join(','))];download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'kit-failure-bands.csv');};failureHost.append(table,exportBands);if(failures.bands.length>100)note.textContent+=' 表格顯示前 100 段；CSV 全部輸出。';}const labels=active.kind==='thru'?['S11','S12','S21','S22']:['S11'];
 for(const [i,label] of labels.entries()){
  let peak=-1,sum=0,worst=0;
  for(const row of active.rows){const a=row.observed[i],b=row.modeled[i],error=Math.hypot(a.re-b.re,a.im-b.im);sum+=error*error;if(error>peak){peak=error;worst=row.frequencyHz;}}
  const tr=diagnostic.insertRow();for(const value of [label,peak.toPrecision(6),Math.sqrt(sum/active.rows.length).toPrecision(6),(worst/1e9).toPrecision(8),peak<=active.maxAllowedError?'範圍內':'超標'])tr.insertCell().textContent=value;
 }
 };
 updateResidualSummary();
 result.append(diagnostic,failureHost);



 status.textContent=report.accepted?'Fit within selected tolerance；仍需獨立 Verification Standard。':'擬合誤差超出參考容許值；可查看及調整候選模型。';save.disabled=!activeReport();model.disabled=comparison.disabled=false;
 element.replaceChildren(...(report.kind==='thru'?['S11','S12','S21','S22']:['S11']).map((v,i)=>new Option(v,String(i))));element.disabled=plotMode.disabled=false;draw();renderWorkspace();
 };
 externalFile.onchange=()=>{const file=externalFile.files?.[0];externalFile.value='';if(!file)return;void access.run(async()=>{clear();const token=revision;try{if(file.size>32*1024*1024)throw Error('Mature fit JSON exceeds 32 MiB');const n=access.lookup(source.value)?.net;if(!n||!get<HTMLInputElement>('kitKnown').checked)throw Error('先匯入並選擇原始已知校正件，確認參考平面');const raw=JSON.parse(await file.text());if(token!==revision)return;const q=restoreMatureKitFit(n,raw);if(q.report.kind!==kind.value)throw Error('校正件類型不一致');report=q.report;externalEvidence=q.evidence;provenance=n.sourceId;
 for(const [id,value] of [['kitDelay',report.offset.delayPs],['kitLoss',report.offset.lossGohmPerS],['kitZ0',report.offset.offsetZ0],['kitMin',report.minHz/1e9],['kitMax',report.maxHz/1e9],['kitLimit',report.maxAllowedError]] as const)get<HTMLInputElement>(id).value=String(value);
 objective.value=q.evidence.fitObjective;rememberBand();renderReport();externalStatus.textContent='本機 SciPy 報告（'+q.evidence.fitObjective+'）：原始 SHA、頻率網格及複數模型已重新核對；Jacobian rank '+q.evidence.rank+'/'+q.evidence.count+'；最大獨立重建差異 '+q.evidence.maxModelDelta+'；留頻誤差 '+q.evidence.holdoutMax+'；非物理資格認證。';
 const reasons:Record<string,string>={'solver-not-converged':'求解未收斂','rank-deficient':'參數秩不足','ill-conditioned-scaled-jacobian':'參數耦合／Jacobian 病態','complex-model-error-exceeds-tolerance':'複數 S 模型誤差超標','source-report-refused':'原始報告未接受'};
 if(q.evidence.automaticCandidate){externalStatus.textContent+=' 三段驗證：選模誤差 '+q.evidence.selectionMax+'；候選模型 '+(q.evidence.candidateFitAccepted?'數值通過':'未通過')+'。僅診斷，不允許指派或正式參數匯出。';status.textContent='自動候選模型已重新核對；非正式 VNA 參數。';}
 else if(q.evidence.rejectionReasons.length){externalStatus.textContent+=' 拒絕原因：'+q.evidence.rejectionReasons.map(k=>reasons[k]??k).join('；')+'。請保留原始已表徵 SnP；不應為通過而放寬門檻。';status.textContent='本機模型未通過：'+q.evidence.rejectionReasons.map(k=>reasons[k]??k).join('；');}
 }catch(e){if(token===revision)externalStatus.textContent=(e as Error).message;}});};
 const fit=async(auto:boolean)=>{try{clear();const n=access.lookup(source.value)?.net;if(!n||!get<HTMLInputElement>('kitKnown').checked)throw Error('Known standard and Reference Plane confirmation required');
 const k=kind.value as KitKind,o={delayPs:num('kitDelay'),lossGohmPerS:num('kitLoss'),offsetZ0:num('kitZ0')},min=num('kitMin')*1e9,max=num('kitMax')*1e9,limit=num('kitLimit');
 validateKitBand(n,min,max);rememberBand();
 if(!['open','short','load','thru'].includes(k))throw Error('Invalid standard kind');if(auto&&k!=='thru'){const q=(get<HTMLInputElement>('kitRefine').checked?refineReflectionOffset:searchReflectionOffset)(n,k,o,{minDelayPs:num('kitDelayMin'),maxDelayPs:num('kitDelayMax'),minLoss:num('kitLossMin'),maxLoss:num('kitLossMax'),offsetZ0:o.offsetZ0,...(get<HTMLInputElement>('kitZ0Auto').checked?{minZ0:num('kitZ0Min'),maxZ0:num('kitZ0Max')}:{})},num('kitOrder'),min,max,limit);const {best,...evidence}=q;report=best;searchEvidence=evidence;get<HTMLInputElement>('kitDelay').value=String(report.offset.delayPs);get<HTMLInputElement>('kitLoss').value=String(report.offset.lossGohmPerS);get<HTMLInputElement>('kitZ0').value=String(report.offset.offsetZ0);searchStatus.textContent=q.evaluated+' candidates / '+q.samplePoints+' search points; full-grid finalists: '+q.finalists.map(v=>'Delay '+v.offset.delayPs+' ps, Loss '+v.offset.lossGohmPerS+' GΩ/s, Z0 '+v.offset.offsetZ0+' Ω, max '+v.maxError.toPrecision(5)).join(' | ')+(q.acceptedZ0Range?' | Accepted tested Z0 range: '+q.acceptedZ0Range.min+'–'+q.acceptedZ0Range.max+' Ω':' | No accepted candidate')+(q.fixedBaseline?' | Fixed Z0 baseline max: '+q.fixedBaseline.maxError.toPrecision(5):'')+(get<HTMLInputElement>('kitRefine').checked?' | Local full-grid refinement; training residual only':'')+'; uniqueness not established.';}else report=k==='thru'?fitThruKit(n,o,min,max,limit):fitReflectionKit(n,k,o,num('kitOrder'),min,max,limit);provenance=n.sourceId;
 renderReport();
 }catch(e){status.textContent=(e as Error).message;}};
 button.onclick=()=>void access.run(()=>fit(false));search.onclick=()=>void access.run(()=>fit(true));
 // Direct browser candidate extraction: use the existing bounded solver,
 // not an additional optimizer or a mandatory instrument job.
 const direct=document.createElement('button');direct.type='button';direct.id='kitDirectFit';direct.textContent='直接萃取（瀏覽器）';button.before(direct);
 const syncDirect=()=>{direct.disabled=!source.value;};
 direct.onclick=()=>void access.run(async()=>{try{
  clear();const n=access.lookup(source.value)?.net;if(!n)throw Error('請先選擇校正件 SnP');
  const k=kind.value as KitKind,coverage=validateKitBand(n,num('kitMin')*1e9,num('kitMax')*1e9);
  const z=n.z0[0]?.re;if(!Number.isFinite(z)||z<=0||n.z0.some(v=>v.im!==0||v.re!==z))throw Error('需要一致的正實數參考阻抗');
  const seed={delayPs:0,lossGohmPerS:0,offsetZ0:z};
  get<HTMLInputElement>('kitDelay').value='0';get<HTMLInputElement>('kitLoss').value='0';get<HTMLInputElement>('kitZ0').value=String(z);
  rememberBand();const limit=num('kitLimit');
  if(k==='thru')report=fitThruKit(n,seed,coverage.minHz,coverage.maxHz,limit);
  else if(k==='open'||k==='short'||k==='load')report=searchReflectionOffset(n,k,seed,{minDelayPs:0,maxDelayPs:500,minLoss:0,maxLoss:20,offsetZ0:z},Math.min(3,Math.max(0,coverage.points-1)),coverage.minHz,coverage.maxHz,limit).best;
  else throw Error('無效校正件類型');
  provenance=n.sourceId;renderReport();
  status.textContent=(get<HTMLInputElement>('kitKnown').checked?'已確認標準件；':'未確認獨立表徵，僅供計算比較，不可指派至校正套件；')+'瀏覽器候選模型；使用指定頻帶，不外推。反射件搜尋 0–500 ps、0–20 GΩ/s，Offset Z0 固定參考阻抗；Thru 使用局部求解，可能有相位分支。可手動調整，非獨立實測驗收。';
 }catch(e){status.textContent=(e as Error).message;}});
 source.addEventListener('change',syncDirect);kind.addEventListener('change',syncDirect);syncDirect();

 save.onclick=()=>{const active=activeReport();if(!active)return;const {rows,...summary}=active;download(new Blob([JSON.stringify({modelType:'coaxial coefficient model',sourceSha256:provenance,parameterFields:pnaEntryFields(active),manual:!!tuned,searchEvidence:tuned?null:searchEvidence??null,...(!tuned&&externalEvidence?{matureSolverEvidence:externalEvidence}:{}),...summary,bandValidation:{sourceCoverage:kitSourceBand(access.lookup(provenance)!.net!),requestedFitBandHz:requestedBand??{minHz:active.minHz,maxHz:active.maxHz},characterizedStandardConfirmed:get<HTMLInputElement>('kitKnown').checked,modelValidBandHz:active.accepted&&get<HTMLInputElement>('kitKnown').checked?{minHz:active.minHz,maxHz:active.maxHz}:null,fitAccepted:active.accepted,maxAbsSError:active.maxError,tolerance:active.maxAllowedError,independentPhysicalValidation:'NOT_ESTABLISHED',extrapolationAllowed:false}},null,2)],{type:'application/json'}),'cal-kit-model-parameters.json');};
 comparison.onclick=()=>{const active=tuned??report;if(!active||tuneInvalid)return;const lines=['frequency_Hz,element,observed_real,observed_imag,modeled_real,modeled_imag,abs_error'];for(const q of active.rows)q.observed.forEach((v,i)=>{const m=q.modeled[i];lines.push([q.frequencyHz,active.kind==='thru'?['S11','S12','S21','S22'][i]:'S11',v.re,v.im,m.re,m.im,Math.hypot(v.re-m.re,v.im-m.im)].map(csvCell).join(','));});download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'cal-kit-fit-comparison.csv');};
 model.onclick=()=>{const active=tuned??report;if(!active||tuneInvalid)return;try{const n=kitModelNetwork(active),meta=JSON.stringify({sourceSha256:provenance,kind:active.kind,offset:active.offset,parametersSI:active.parametersSI,maxError:active.maxError,withinTolerance:active.accepted,manual:!!tuned});download(new Blob(['! Candidate Cal Kit model; not measured data: '+meta+'\n',writeTouchstone(n)],{type:'text/plain'}),'model-'+active.kind+'.s'+n.ports+'p');}catch(e){status.textContent=(e as Error).message;}};
 const ports=get<HTMLSelectElement>('kitPorts'),plan=get('kitPlan');const showPlan=()=>{const p=calibrationPlan(ports.value==='4'?4:2);plan.textContent=p.reflections.map(q=>'Port '+q.port+': O/S/L').join(' · ')+' | Thru pairs: '+p.pairs.map(q=>q.join('–')).join(', ')+' (measurement plan only)';};ports.onchange=()=>{showPlan();renderWorkspace();};showPlan();clear();return ()=>{refresh();syncDirect();};
}
