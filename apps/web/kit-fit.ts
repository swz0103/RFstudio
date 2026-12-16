import {restoreKitAssignments} from '../../packages/calibration/kit-restore';
import {kitSourceBand,validateKitBand} from '../../packages/calibration/kit-band';
import {kitAssignmentCsv} from '../../packages/project/kit-assignment-export';
import {searchReflectionOffset,refineReflectionOffset} from '../../packages/calibration/offset-search';
import {KitWorkspace} from '../../packages/calibration/kit-workspace';
import {kitFitPlot,type FitPlotMode} from '../../packages/chart/kit-fit-plot';
import {writeTouchstone} from '../../packages/project/touchstone-writer';
import type {ParsedView} from '../../packages/model/dataset';
import {type Source,sourceLabel} from '../../packages/model/source';
import {fitReflectionKit,fitThruKit,calibrationPlan,pnaEntryFields,kitModelNetwork,restoreMatureKitFit,type KitKind} from '../../packages/calibration/kit-fit';
import {csvCell} from '../../packages/format/csv';
import {localJobSources,localJobEvidence} from '../../packages/project/local-calibration-job';
import {download} from './browser-export';
import {restoreEnteredKit} from '../../packages/calibration/entry-verification-restore';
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
 const slot=get<HTMLSelectElement>('kitSlot'),assign=get<HTMLButtonElement>('kitAssign'),workspaceExport=get<HTMLButtonElement>('kitWorkspaceExport'),workspaceCsv=get<HTMLButtonElement>('kitWorkspaceCsv'),workspaceStatus=get('kitWorkspaceStatus'),workspaceTable=get('kitWorkspaceTable');
 const workspaces={2:new KitWorkspace(2),4:new KitWorkspace(4)};
 const current=()=>workspaces[get<HTMLSelectElement>('kitPorts').value==='4'?4:2];
 const restoreInput=get<HTMLInputElement>('kitWorkspaceRestoreFile');
 const search=get<HTMLButtonElement>('kitSearchOffset'),searchStatus=get('kitSearchStatus'),searchExport=get<HTMLButtonElement>('kitSearchExport');
 const externalLabel=document.createElement('label');externalLabel.textContent='匯入本機 SciPy / scikit-rf 擬合報告 (kit-fit.json / automatic-kit.json)';const externalFile=document.createElement('input');externalFile.type='file';externalFile.accept='.json,application/json';externalFile.id='kitMatureImport';externalLabel.append(externalFile);status.after(externalLabel);const externalStatus=document.createElement('p');externalStatus.id='kitMatureStatus';externalStatus.className='notice';externalLabel.after(externalStatus);
 const local=document.createElement('div');local.className='analysis-fields';
 const localField=(id:string,label:string)=>{const l=document.createElement('label'),q=document.createElement('input');q.id=id;q.maxLength=500;l.textContent=label;l.append(q);local.append(l);return q;};
 const charProof=localField('kitLocalCharacterization','已獨立校正／特性量測證據'),planeProof=localField('kitLocalPlane','標準件參考平面'),offsetProof=localField('kitLocalOffsetEvidence','固定 Offset 的獨立依據（反射件）');
 const dataPanel=document.createElement('fieldset');dataPanel.className='analysis-fields';const dataTitle=document.createElement('legend');dataTitle.textContent='Keysight PXIe Data-Based Response（本機 CITI）';dataPanel.append(dataTitle);
 const dataNote=document.createElement('p');dataNote.textContent='完整原始 50 Ω S1P／S2P 特性資料，不擬合、不插值。僅輸出 Response .cti；不產生不確定度或完整原廠 Cal Kit。儀器及韌體相容性須實機確認。';dataPanel.append(dataNote);
 const dataField=(id:string,label:string)=>{const l=document.createElement('label'),q=document.createElement('input');q.id=id;q.maxLength=500;l.textContent=label;l.append(q);dataPanel.append(l);return q;};
 const dataModel=dataField('kitDataBasedInstrument','VNA 型號'),dataFirmware=dataField('kitDataBasedFirmware','VNA 韌體版本');
 const readbackCheck=dataField('kitDataBasedReadbackVerify','核對實際儀器讀回的標準件 SnP');readbackCheck.type='checkbox';
 const readbackSelect=document.createElement('select');readbackSelect.id='kitDataBasedReadback';const readbackLabel=document.createElement('label');readbackLabel.textContent='讀回標準件 SnP（非一般 DUT 量測）';readbackLabel.append(readbackSelect);dataPanel.append(readbackLabel);
 const readbackTol=dataField('kitDataBasedReadbackTolerance','讀回最大複數 |ΔS|'),readbackProof=dataField('kitDataBasedReadbackEvidence','實際讀回方法及量測條件證據');readbackTol.type='number';readbackTol.step='any';
 const readbackReady=()=>{for(const q of [readbackSelect,readbackTol,readbackProof])q.disabled=!readbackCheck.checked;};
 const refreshReadback=()=>{const p=kind.value==='thru'?2:1,prior=readbackSelect.value,available=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===p);readbackSelect.replaceChildren(new Option('請選擇',''));for(const s of available)readbackSelect.append(new Option(sourceLabel(s),s.id));readbackSelect.value=available.some(s=>s.id===prior)?prior:'';};
 const resetReadback=()=>{readbackCheck.checked=false;readbackSelect.value='';readbackTol.value=readbackProof.value='';readbackReady();dataStatus.textContent='';};
 readbackCheck.onchange=readbackReady;readbackReady();
 const dataButton=document.createElement('button');dataButton.type='button';dataButton.id='kitDataBasedResponseJob';dataButton.textContent='匯出 Data-Based Response 工作檔';dataPanel.append(dataButton);
 const dataStatus=document.createElement('p');dataStatus.id='kitDataBasedResponseStatus';dataStatus.className='notice';dataPanel.append(dataStatus);local.append(dataPanel);
 dataButton.onclick=()=>{try{
  const k=kind.value,n=access.lookup(source.value)?.net,p=k==='thru'?2:1;
  if(!['open','short','load','thru'].includes(k)||!n||n.ports!==p||!get<HTMLInputElement>('kitKnown').checked)throw Error('選擇獨立表徵標準件並確認來源');
  if(n.z0.some(z=>z.re!==50||z.im!==0))throw Error('Response-only profile requires existing 50 ohm reference');
  const src=localJobSources(access.sources()),tol=Number(readbackTol.value);
  if(readbackCheck.checked&&(!readbackSelect.value||access.lookup(readbackSelect.value)?.net?.ports!==p||!readbackTol.value.trim()||!Number.isFinite(tol)||tol<=0))throw Error('Explicit readback source and positive tolerance required');
  const readback=readbackCheck.checked?{readback_verification:{source:src(readbackSelect.value,p),max_abs_error:tol,acquisition_evidence:localJobEvidence(readbackProof.value,'instrument readback acquisition evidence')}}:{};
  const job={...readback,profile:'keysight-pxie-data-based-cti-response',kind:k,source:src(source.value,p),
   characterization_evidence:localJobEvidence(charProof.value,'independent characterization evidence'),reference_plane_evidence:localJobEvidence(planeProof.value,'reference plane evidence'),
   instrument_model:localJobEvidence(dataModel.value,'instrument model'),firmware:localJobEvidence(dataFirmware.value,'firmware version')};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'data-based-response-job.json');dataStatus.textContent='已匯出工作檔；本機執行 python tools/run_rf_job.py data-based-response-job.json。尚未驗證儀器相容性。';
 }catch(e){dataStatus.textContent=(e as Error).message;}};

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
 // Enter actual instrument display values without re-fitting. Native
 // verification consumes original source bytes locally; no upload or VNA I/O.
 const entryPanel=document.createElement('section');entryPanel.className='analysis-fields';
 const entryTitle=document.createElement('h3');entryTitle.textContent='VNA 輸入值驗證（本機成熟引擎）';entryPanel.append(entryTitle);
 const profileLabel=document.createElement('label');profileLabel.textContent='儀器標準件欄位模式';
 const entryProfile=document.createElement('select');entryProfile.id='kitEntryProfile';profileLabel.append(entryProfile);entryPanel.append(profileLabel);
 const entryNote=document.createElement('p');entryNote.textContent='請先核對實際儀器型號、韌體及欄位單位。E8362C 不應假定支援新版 PXIe 複數 Load。此處只匯出工作檔，不連線儀器，也不重新擬合。';entryPanel.append(entryNote);
 const entryFields=document.createElement('div');entryFields.className='analysis-fields';entryPanel.append(entryFields);
 const entryProof=(id:string,label:string)=>{const l=document.createElement('label'),q=document.createElement('input');q.id=id;q.maxLength=500;l.textContent=label;l.append(q);entryPanel.append(l);return q;};
 const entryFirmware=entryProof('kitEntryFirmware','儀器型號／韌體與欄位確認依據');
 const entryEvidence=entryProof('kitEntryEvidence','實際讀回／手動輸入值或明示測試依據');
 const entrySeed=document.createElement('button');entrySeed.id='kitEntrySeed';entrySeed.type='button';entrySeed.textContent='帶入目前合格擬合候選值';entryPanel.append(entrySeed);
 const entryExport=document.createElement('button');entryExport.id='kitEntryJob';entryExport.type='button';entryExport.textContent='匯出 VNA 輸入值驗證工作檔';entryPanel.append(entryExport);
 const entryStatus=document.createElement('p');entryStatus.id='kitEntryStatus';entryStatus.className='notice';entryPanel.append(entryStatus);local.after(entryPanel);
 const entryInputs=new Map<string,HTMLInputElement>();
 const entryImportLabel=document.createElement('label');entryImportLabel.textContent='回匯本機 instrument-entry-verification.json';
 const entryImport=document.createElement('input');entryImport.type='file';entryImport.id='kitEntryImport';entryImport.accept='.json,application/json';entryImportLabel.append(entryImport);entryPanel.append(entryImportLabel);
 const entryResult=document.createElement('div');entryResult.id='kitEntryResult';entryPanel.append(entryResult);
 const entryPlot=document.createElement('div');entryPlot.id='kitEntryPlot';entryPanel.append(entryPlot);
 const entryElement=document.createElement('select');entryElement.id='kitEntryElement';entryElement.disabled=true;entryPanel.append(entryElement);
 const entrySave=document.createElement('button');entrySave.id='kitEntryModel';entrySave.type='button';entrySave.textContent='匯出重新驗證的輸入值模型 SnP';entrySave.disabled=true;entryPanel.append(entrySave);
 let checkedEntry:ReturnType<typeof restoreEnteredKit>|undefined,entryRevision=0;
 const invalidateEntry=()=>{entryRevision++;checkedEntry=undefined;entryResult.replaceChildren();entryPlot.replaceChildren();entrySave.disabled=entryElement.disabled=true;};
 const drawEntry=()=>{entryPlot.replaceChildren();if(checkedEntry)entryPlot.innerHTML=kitFitPlot(checkedEntry.report.rows,Number(entryElement.value),entryElement.selectedOptions[0]?.textContent??'S11','residual');};
 entryElement.onchange=drawEntry;
 entrySave.onclick=()=>{if(!checkedEntry?.report.accepted)return;try{const n=kitModelNetwork(checkedEntry.report);download(new Blob(['! Reconstructed entered coefficients; not measured data\n',writeTouchstone(n)],{type:'text/plain'}),'entered-verified.s'+n.ports+'p');}catch(e){entryStatus.textContent=(e as Error).message;}};
 for(const input of [entryFirmware,entryEvidence,charProof,planeProof])input.addEventListener('input',invalidateEntry);
 const resetEntryFields=()=>{
  invalidateEntry();entryInputs.clear();entryFields.replaceChildren();entryStatus.textContent='';
  const names=['Offset Delay','Offset Loss','Offset Z0'];
  const units=['ps','GΩ/s','Ω'];
  if(kind.value==='open'||kind.value==='short'){const prefix=kind.value==='open'?'C':'L';const scales=kind.value==='open'?['10^-15 F','10^-27 F/Hz','10^-36 F/Hz²','10^-45 F/Hz³']:['10^-12 H','10^-24 H/Hz','10^-33 H/Hz²','10^-42 H/Hz³'];for(let i=0;i<4;i++){names.push(prefix+i);units.push(scales[i]);}}
  if(kind.value==='load'&&entryProfile.value==='keysight-pxie-complex-arbitrary-impedance'){names.push('loadRealOhm','loadImagOhm');units.push('Ω','Ω');}
  for(let i=0;i<names.length;i++){const label=document.createElement('label'),q=document.createElement('input');q.type='text';q.inputMode='decimal';q.id='kitEntryValue'+i;q.maxLength=64;q.dataset.entryField=names[i];q.oninput=invalidateEntry;label.textContent=names[i]+' ('+units[i]+')';label.append(q);entryFields.append(label);entryInputs.set(names[i],q);}
  entrySeed.disabled=!report?.accepted||entryProfile.value==='keysight-pxie-ideal-fixed-load';
  entryExport.disabled=!source.value||!get<HTMLInputElement>('kitKnown').checked;
 };
 const resetEntry=()=>{entryProfile.replaceChildren(...(kind.value==='load'?[new Option('請明示 Load 模式',''),new Option('預設理想 Fixed Load（零 Offset）','keysight-pxie-ideal-fixed-load'),new Option('複數 Arbitrary Impedance（須確認韌體）','keysight-pxie-complex-arbitrary-impedance')]:[new Option('Keysight 係數顯示欄位（須核對韌體）','keysight-pxie-coefficients')]));entryFirmware.value='';entryEvidence.value='';resetEntryFields();};
 entryProfile.onchange=resetEntryFields;
 entrySeed.onclick=()=>{invalidateEntry();try{if(!report?.accepted||report.kind!==kind.value||!entryProfile.value||entryProfile.value==='keysight-pxie-ideal-fixed-load')throw Error('請選擇相容欄位模式及合格模型');const values=new Map(pnaEntryFields(report).map(q=>[q.field,q.value]));for(const [field,input] of entryInputs){const value=values.get(field);if(value===undefined||!Number.isFinite(value))throw Error('Missing '+field);input.value=String(value);}entryEvidence.value='';entryStatus.textContent='已帶入候選值；請修改為實際儀器輸入／讀回值，並填寫依據。';}catch(e){entryStatus.textContent=(e as Error).message;}};
 const currentEntryJob=()=>{
  if(!source.value||!get<HTMLInputElement>('kitKnown').checked||!entryProfile.value)throw Error('請選原始已知標準件及明示欄位模式');
  const k=kind.value,network=access.lookup(source.value)?.net;if(!network)throw Error('Select original standard');
  const band=[num('kitMin')*1e9,num('kitMax')*1e9];validateKitBand(network,band[0],band[1]);
  const entries:Record<string,number>={};for(const [field,input] of entryInputs){const v=input.value.trim();if(!v||!Number.isFinite(Number(v)))throw Error('Invalid '+field);entries[field]=Number(v);}
  const limit=num('kitLimit');if(!(limit>0&&limit<1))throw Error('Invalid complex S tolerance');
  if(entries['Offset Delay']<0||entries['Offset Loss']<0||entries['Offset Z0']<=0)throw Error('Invalid offset');
  if(k==='load'&&entryProfile.value==='keysight-pxie-complex-arbitrary-impedance'&&entries.loadRealOhm<0)throw Error('Invalid passive Load resistance');
  return {kind:k,source:localJobSources(access.sources())(source.value,k==='thru'?2:1),band_hz:band,max_abs_s_error:limit,characterization_evidence:localJobEvidence(charProof.value,'independent characterization'),reference_plane_evidence:localJobEvidence(planeProof.value,'reference plane'),instrument_profile:entryProfile.value,instrument_profile_evidence:localJobEvidence(entryFirmware.value,'instrument model/firmware and field availability'),entry_evidence:localJobEvidence(entryEvidence.value,'entered values evidence'),entries};
 };
 entryExport.onclick=()=>{try{const job=currentEntryJob();
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'vna-entry-local-job.json');entryStatus.textContent='已匯出。與原始 SnP 放在同一資料夾，執行 tools/verify_instrument_entries.py；尚未驗收。';
 }catch(e){entryStatus.textContent=(e as Error).message;}};
 entryImport.onchange=()=>{const file=entryImport.files?.[0];entryImport.value='';if(!file)return;void access.run(async()=>{invalidateEntry();const token=entryRevision;try{
  if(file.size>32*1024*1024)throw Error('Entry verification JSON exceeds 32 MiB');
  const job=currentEntryJob(),n=access.lookup(source.value)?.net;if(!n)throw Error('Select original standard');
  const raw=JSON.parse(await file.text());if(token!==entryRevision)return;
  if(JSON.stringify(job)!==JSON.stringify(currentEntryJob()))throw Error('Entry settings changed during import');
  const checked=restoreEnteredKit(n,raw,job);checkedEntry=checked;
  const r=checked.report;const summary=document.createElement('p');summary.textContent='重新核對 '+checked.passed+'/'+r.points+' 點｜Max |ΔS| '+r.maxError.toPrecision(6)+'｜RMS '+r.rmsError.toPrecision(6);entryResult.append(summary);
  const t=document.createElement('table');const h=t.createTHead().insertRow();for(const name of ['Field','Entered value','Unit']){const th=document.createElement('th');th.textContent=name;h.append(th);}for(const field of checked.fields){const row=t.insertRow();for(const v of [field.field,job.entries[field.field],field.unit])row.insertCell().textContent=String(v);}entryResult.append(t);
  entryElement.replaceChildren(...(kind.value==='thru'?['S11','S12','S21','S22']:['S11']).map((v,i)=>new Option(v,String(i))));entryElement.disabled=false;entrySave.disabled=!r.accepted;drawEntry();
  entryStatus.textContent=(r.accepted?'輸入值驗收通過':'輸入值驗收未通過')+'；原始 SHA、頻率、係數及複數模型已重新核對。非實體 VNA 讀回或物理資格認證。';
 }catch(e){if(token===entryRevision){invalidateEntry();entryStatus.textContent=(e as Error).message;}}});};
 let revision=0,externalEvidence:ReturnType<typeof restoreMatureKitFit>['evidence']|undefined;
 let report:ReturnType<typeof fitThruKit>|undefined,searchEvidence:Omit<ReturnType<typeof searchReflectionOffset>,'best'>&{refinement?:ReturnType<typeof refineReflectionOffset>['refinement']}|undefined,provenance='',signature='';
 const draw=()=>{plot.replaceChildren();if(!report)return;const m=plotMode.value as FitPlotMode;if(!['db','smith','residual'].includes(m))return;try{plot.innerHTML=kitFitPlot(report.rows,Number(element.value),element.selectedOptions[0].textContent??'S11',m);}catch(e){status.textContent=(e as Error).message;}};
 element.onchange=plotMode.onchange=draw;
 const renderWorkspace=()=>{const w=current(),snap=w.snapshot(),prior=slot.value;slot.replaceChildren(...w.slots.filter(q=>q.kind===kind.value).map(q=>new Option(q.label,q.id)));if(Array.from(slot.options).some(o=>o.value===prior))slot.value=prior;assign.disabled=!report?.accepted||!slot.value;workspaceExport.disabled=workspaceCsv.disabled=!snap.assignedSlots;workspaceStatus.textContent=snap.assignedSlots+' / '+snap.expectedSlots+' assignments | '+(snap.commonBand?'Common band: '+snap.commonBand.minHz/1e9+'–'+snap.commonBand.maxHz/1e9+' GHz':'No common band')+' | '+(snap.completeAssignment?'Assignment set complete; independent verification required':'Draft assignment');workspaceTable.replaceChildren();const t=document.createElement('table');for(const q of w.slots){const row=t.insertRow();row.insertCell().textContent=q.label;const a=snap.assignments.find(v=>v.slot.id===q.id);row.insertCell().textContent=a?'Max |ΔS| '+a.maxError.toPrecision(4):'Not assigned';row.insertCell().textContent=a?'Valid fit band: '+a.minHz/1e9+'–'+a.maxHz/1e9+' GHz':'No validated band';const cell=row.insertCell();if(a){const b=document.createElement('button');b.textContent='Remove';b.onclick=()=>{w.remove(q.id);renderWorkspace();};cell.append(b);}}workspaceTable.append(t);if(snap.commonBand){const check=w.validateBand(snap.commonBand.minHz,snap.commonBand.maxHz);const note=document.createElement('p');note.textContent=check.covered?'All assigned standards cover the common band; independent DUT verification remains required.':'Incomplete calibration kit: '+check.issues.map(v=>v.slotId+' ('+v.reason+')').join(', ');workspaceTable.append(note);}};
 assign.onclick=()=>{if(!report?.accepted)return;try{current().assign(slot.value,provenance,report);renderWorkspace();}catch(e){workspaceStatus.textContent=(e as Error).message;}};
 workspaceExport.onclick=()=>{const q=current().snapshot();if(q.assignedSlots)download(new Blob([JSON.stringify(q,null,2)],{type:'application/json'}),'vna-cal-kit-'+q.ports+'port-assignments.json');};
 workspaceCsv.onclick=()=>{const q=current().snapshot();if(q.assignedSlots)download(new Blob(['\ufeff',kitAssignmentCsv(q)],{type:'text/csv;charset=utf-8'}),'vna-cal-kit-'+q.ports+'port-entry-table.csv');};
 restoreInput.onchange=()=>{const file=restoreInput.files?.[0];restoreInput.value='';if(!file)return;void access.run(async()=>{try{if(file.size>256*1024)throw Error('Cal Kit JSON exceeds 256 KiB');const w=restoreKitAssignments(JSON.parse(await file.text()),sha=>access.lookup(sha)?.net);workspaces[w.ports]=w;get<HTMLSelectElement>('kitPorts').value=String(w.ports);showPlan();renderWorkspace();workspaceStatus.textContent+=' | Restored and revalidated against original standards.';}catch(e){workspaceStatus.textContent=(e as Error).message;}});};
 const clear=()=>{revision++;externalEvidence=undefined;externalStatus.textContent='本機成熟求解器優先；瀏覽器原有擬合僅作工程診斷。';report=undefined;searchEvidence=undefined;searchExport.disabled=true;result.replaceChildren();plot.replaceChildren();element.disabled=plotMode.disabled=true;save.disabled=comparison.disabled=model.disabled=true;button.disabled=!source.value||!get<HTMLInputElement>('kitKnown').checked;localExport.disabled=autoButton.disabled=button.disabled;autoStatus.textContent="";search.disabled=button.disabled||kind.value==='thru';searchStatus.textContent='';resetEntry();resetReadback();renderWorkspace();};
 const refresh=()=>{refreshBatch();refreshReadback();const ids=new Set(access.sources().map(s=>s.id));let removed=false;for(const w of Object.values(workspaces))if(w.retain(ids))removed=true;const p=kind.value==='thru'?2:1,items=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===p),next=JSON.stringify(items.map(s=>[s.id,sourceLabel(s)]));if(next!==signature){const prior=source.value;source.replaceChildren(new Option('請選擇',''));for(const s of items)source.append(new Option(sourceLabel(s),s.id));source.value=items.some(s=>s.id===prior)?prior:'';signature=next;clear();}else if(removed)renderWorkspace();};
 kind.onchange=()=>{signature='';refresh();selectBand();clear();};source.onchange=()=>{selectBand();clear();};
 for(const id of ['kitDelay','kitLoss','kitZ0','kitMin','kitMax','kitOrder','kitLimit','kitKnown','kitDelayMin','kitDelayMax','kitLossMin','kitLossMax','kitZ0Auto','kitZ0Min','kitZ0Max','kitRefine'])get(id).onchange=clear;
 for(const id of ['kitMin','kitMax'])get(id).onchange=()=>{rememberBand();clear();};
 const num=(id:string)=>{const s=get<HTMLInputElement>(id).value;if(!s.trim()||!Number.isFinite(Number(s)))throw Error('Invalid '+id);return Number(s);};
 const renderReport=()=>{if(!report)return;
 const table=document.createElement('table'),head=table.createTHead().insertRow();
 for(const label of ['PNA Field','Entry Value','Display Unit','SI Value']){const th=document.createElement('th');th.textContent=label;head.append(th);}
 for(const q of pnaEntryFields(report)){const tr=table.insertRow();for(const v of [q.field,q.value,q.unit,q.si])tr.insertCell().textContent=String(v);}result.append(table);
 const metrics=document.createElement('p');metrics.textContent='Fit points: '+report.points+' | Max |ΔS|: '+report.maxError+' | RMS |ΔS|: '+report.rmsError;result.append(metrics);
 const diagnostic=document.createElement('table');diagnostic.id='kitResidualSummary';
 const header=diagnostic.createTHead().insertRow();
 for(const label of ['S 參數','最大複數誤差','RMS 複數誤差','最差頻率 (GHz)','數值容許值']){const th=document.createElement('th');th.textContent=label;header.append(th);}
 const labels=report.kind==='thru'?['S11','S12','S21','S22']:['S11'];
 for(const [i,label] of labels.entries()){
  let peak=-1,sum=0,worst=0;
  for(const row of report.rows){const a=row.observed[i],b=row.modeled[i],error=Math.hypot(a.re-b.re,a.im-b.im);sum+=error*error;if(error>peak){peak=error;worst=row.frequencyHz;}}
  const tr=diagnostic.insertRow();for(const value of [label,peak.toPrecision(6),Math.sqrt(sum/report.rows.length).toPrecision(6),(worst/1e9).toPrecision(8),peak<=report.maxAllowedError?'範圍內':'超標'])tr.insertCell().textContent=value;
 }
 result.append(diagnostic);
 const diagnosticExport=document.createElement('button');diagnosticExport.type='button';diagnosticExport.textContent='匯出 S 參數誤差摘要 CSV';
 diagnosticExport.onclick=()=>{const lines=Array.from(diagnostic.rows).map(row=>Array.from(row.cells).map(cell=>csvCell(cell.textContent??'')).join(','));download(new Blob(['\uFEFF',lines.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}),'cal-kit-residual-summary.csv');};
 result.append(diagnosticExport);


 status.textContent=report.accepted?'Fit within selected tolerance；仍需獨立 Verification Standard。':'Fit exceeds tolerance；不建議填入 VNA，僅允許診斷匯出。';save.disabled=model.disabled=!report.accepted;comparison.disabled=false;
 element.replaceChildren(...(report.kind==='thru'?['S11','S12','S21','S22']:['S11']).map((v,i)=>new Option(v,String(i))));element.disabled=plotMode.disabled=false;entrySeed.disabled=!report.accepted||entryProfile.value==='keysight-pxie-ideal-fixed-load';draw();renderWorkspace();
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
 if(!['open','short','load','thru'].includes(k))throw Error('Invalid standard kind');if(auto&&k!=='thru'){const q=(get<HTMLInputElement>('kitRefine').checked?refineReflectionOffset:searchReflectionOffset)(n,k,o,{minDelayPs:num('kitDelayMin'),maxDelayPs:num('kitDelayMax'),minLoss:num('kitLossMin'),maxLoss:num('kitLossMax'),offsetZ0:o.offsetZ0,...(get<HTMLInputElement>('kitZ0Auto').checked?{minZ0:num('kitZ0Min'),maxZ0:num('kitZ0Max')}:{})},num('kitOrder'),min,max,limit);const {best,...evidence}=q;report=best;searchEvidence=evidence;searchExport.disabled=false;get<HTMLInputElement>('kitDelay').value=String(report.offset.delayPs);get<HTMLInputElement>('kitLoss').value=String(report.offset.lossGohmPerS);get<HTMLInputElement>('kitZ0').value=String(report.offset.offsetZ0);searchStatus.textContent=q.evaluated+' candidates / '+q.samplePoints+' search points; full-grid finalists: '+q.finalists.map(v=>'Delay '+v.offset.delayPs+' ps, Loss '+v.offset.lossGohmPerS+' GΩ/s, Z0 '+v.offset.offsetZ0+' Ω, max '+v.maxError.toPrecision(5)).join(' | ')+(q.acceptedZ0Range?' | Accepted tested Z0 range: '+q.acceptedZ0Range.min+'–'+q.acceptedZ0Range.max+' Ω':' | No accepted candidate')+(q.fixedBaseline?' | Fixed Z0 baseline max: '+q.fixedBaseline.maxError.toPrecision(5):'')+(get<HTMLInputElement>('kitRefine').checked?' | Local full-grid refinement; training residual only':'')+'; uniqueness not established.';}else report=k==='thru'?fitThruKit(n,o,min,max,limit):fitReflectionKit(n,k,o,num('kitOrder'),min,max,limit);provenance=n.sourceId;
 renderReport();
 }catch(e){status.textContent=(e as Error).message;}};
 button.onclick=()=>void access.run(()=>fit(false));search.onclick=()=>void access.run(()=>fit(true));
 searchExport.onclick=()=>{if(!report||!searchEvidence)return;const {rows,...fit}=report;download(new Blob([JSON.stringify({scope:'Diagnostic candidate search; not certified instrument parameters',sourceSha256:provenance,fit,searchEvidence},null,2)],{type:'application/json'}),'offset-search-diagnostics.json');};
 save.onclick=()=>{if(!report?.accepted)return;const {rows,...summary}=report;download(new Blob([JSON.stringify({profile:'Keysight coaxial coefficient model; verify actual firmware field units',sourceSha256:provenance,pnaEntryFields:pnaEntryFields(report),searchEvidence:searchEvidence??null,...(externalEvidence?{matureSolverEvidence:externalEvidence}:{}),...summary,bandValidation:{sourceCoverage:kitSourceBand(access.lookup(provenance)!.net!),requestedFitBandHz:{minHz:Number(get<HTMLInputElement>('kitMin').value)*1e9,maxHz:Number(get<HTMLInputElement>('kitMax').value)*1e9},modelValidBandHz:report.accepted?{minHz:report.minHz,maxHz:report.maxHz}:null,fitAccepted:report.accepted,maxAbsSError:report.maxError,tolerance:report.maxAllowedError,independentPhysicalValidation:'NOT_ESTABLISHED',extrapolationAllowed:false}},null,2)],{type:'application/json'}),'vna-cal-kit-parameters.json');};
 comparison.onclick=()=>{if(!report)return;const lines=['frequency_Hz,element,observed_real,observed_imag,modeled_real,modeled_imag,abs_error'];for(const q of report.rows)q.observed.forEach((v,i)=>{const m=q.modeled[i];lines.push([q.frequencyHz,report!.kind==='thru'?['S11','S12','S21','S22'][i]:'S11',v.re,v.im,m.re,m.im,Math.hypot(v.re-m.re,v.im-m.im)].map(csvCell).join(','));});download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'cal-kit-fit-comparison.csv');};
 model.onclick=()=>{if(!report?.accepted)return;try{const n=kitModelNetwork(report),meta=JSON.stringify({sourceSha256:provenance,kind:report.kind,offset:report.offset,parametersSI:report.parametersSI,maxError:report.maxError,...(externalEvidence?{engine:externalEvidence.engine}:{})});download(new Blob(['! Fitted Cal Kit model; not measured data: '+meta+'\n',writeTouchstone(n)],{type:'text/plain'}),'fitted-'+report.kind+'.s'+n.ports+'p');}catch(e){status.textContent=(e as Error).message;}};
 const ports=get<HTMLSelectElement>('kitPorts'),plan=get('kitPlan');const showPlan=()=>{const p=calibrationPlan(ports.value==='4'?4:2);plan.textContent=p.reflections.map(q=>'Port '+q.port+': O/S/L').join(' · ')+' | Thru pairs: '+p.pairs.map(q=>q.join('–')).join(', ')+' (measurement plan only)';};ports.onchange=()=>{showPlan();renderWorkspace();};showPlan();clear();return refresh;
}
