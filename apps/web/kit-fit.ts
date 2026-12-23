import {refineReflectionLeastSquares,kitIdentifiability} from '../../packages/calibration/kit-identifiability';
import {refineReflectionCoefficients,phaseDelaySeed,fitAutomaticKit,fitAutomaticReflectionOrder,validateAutomaticKitHoldout,fitAutomaticKitBatch,fitAutomaticDualPortKit,prepareDualPortKit,planDualPortKitHybrid,prepareMixedSoltKit,exportDualPortKit,restoreDualPortKit} from '../../packages/calibration/automatic-kit-fit';
import {restoreKitAssignments} from '../../packages/calibration/kit-restore';
import {kitSourceBand,validateKitBand} from '../../packages/calibration/kit-band';
import {searchReflectionOffset,refineReflectionOffset} from '../../packages/calibration/offset-search';
import {KitWorkspace} from '../../packages/calibration/kit-workspace';
import {kitFitPlot,type FitPlotMode} from '../../packages/chart/kit-fit-plot';
import {writeTouchstone} from '../../packages/project/touchstone-writer';
import type {ParsedView} from '../../packages/model/dataset';
import {type Source,sourceLabel} from '../../packages/model/source';
import {fitReflectionKit,fitThruKit,calibrationPlan,pnaEntryFields,kitModelNetwork,evaluateKitModel,kitFailureBands,uniformThruResidualBound,verifyKitMeasurements,compareKitRepeatModels,restoreMatureKitFit,type KitKind} from '../../packages/calibration/kit-fit';
import {csvCell} from '../../packages/format/csv';
import {localJobSources,localJobEvidence} from '../../packages/project/local-calibration-job';
import {download} from './browser-export';
interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>;applyKit:(ids:readonly string[],files:readonly ({name:string;text:string}|null)[]|null,plane:string,mode?:"mixed")=>Promise<void>}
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
 const autoNote=document.createElement('p');autoNote.textContent='選擇已獨立校正的原始標準件與類型即可，預設使用全部正頻率點，可明示選定上方元件頻帶；固定 0.01 複數誤差門檻，不會自動縮窄頻帶。瀏覽器候選超標時自動執行有界 minimax Offset 及終端係數精修。結果僅為候選模型；不是正式儀器校正參數。';autoPanel.append(autoNote);
 const autoBand=document.createElement('input');autoBand.type='checkbox';autoBand.id='kitAutomaticSelectedBand';const autoBandLabel=document.createElement('label');autoBandLabel.textContent='使用選定元件頻帶（GHz）';autoBandLabel.append(autoBand);autoPanel.append(autoBandLabel);
 const autoMinimax=document.createElement('input');autoMinimax.type='checkbox';autoMinimax.id='kitAutomaticMinimax';const autoMinimaxLabel=document.createElement('label');autoMinimaxLabel.textContent='反射標準件全頻 minimax 精修（瀏覽器／本機，較慢）';autoMinimaxLabel.append(autoMinimax);autoPanel.append(autoMinimaxLabel);
 const autoOrder=document.createElement('input');autoOrder.type='checkbox';autoOrder.id='kitAutomaticOrder';const autoOrderLabel=document.createElement('label');autoOrderLabel.textContent='Open／Short 自動階數選擇（額外留出驗證）';autoOrderLabel.append(autoOrder);autoPanel.append(autoOrderLabel);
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
 const loadCompare=document.createElement('button');loadCompare.type='button';loadCompare.id='kitLoadModelComparison';loadCompare.textContent='匯出 Load 三模型比較（研究）';autoPanel.append(loadCompare);
 const loadCompareNote=document.createElement('p');loadCompareNote.textContent='原始已表徵 Load S1P：本機 SciPy 比較常數阻抗、串聯 R–L、並聯 R–C，以訓練 minimax 排序、原始留出驗證。不輸出 VNA 參數或校正 SnP。';autoPanel.append(loadCompareNote);
 loadCompare.onclick=()=>{try{
  const n=access.lookup(source.value)?.net;if(kind.value!=='load'||!n||n.ports!==1||!get<HTMLInputElement>('kitKnown').checked||access.sources().some(s=>s.id===source.value&&s.name.startsWith('CalKit-model-')))throw Error('請選擇已獨立表徵的原始 Load S1P');
  const lo=autoBand.checked?num('kitMin')*1e9:undefined,hi=autoBand.checked?num('kitMax')*1e9:undefined;
  if(lo!==undefined&&hi!==undefined){validateKitBand(n,lo,hi);if(lo>=hi)throw Error('頻帶起訖值無效');}
  const count=Array.from(n.freqHz).filter(f=>f>0&&(lo===undefined||f>=lo)&&(hi===undefined||f<=hi)).length;if(count<12||count>4096)throw Error('需要 12–4096 個原始正頻率點；不抽樣');
  const job={load_model_comparison:true,kind:'load',source:localJobSources(access.sources())(source.value,1),...(lo===undefined?{}:{band_hz:[lo,hi]})};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'load-model-comparison-job.json');
  autoStatus.textContent='已匯出 Load 研究比較；原始 S1P 與工作檔放同一資料夾，執行 python tools/run_rf_job.py load-model-comparison-job.json。只產生診斷 JSON。';
 }catch(e){autoStatus.textContent=(e as Error).message;}};
 const thruCompare=document.createElement('button');thruCompare.type='button';thruCompare.id='kitThruModelComparison';thruCompare.textContent='匯出 Thru 三模型比較（研究）';autoPanel.append(thruCompare);
 const thruCompareNote=document.createElement('p');thruCompareNote.textContent='原始已表徵 Thru S2P：本機 SciPy 比較匹配無損、均勻有損、非對稱兩段線路，以訓練 minimax 排序、原始留出驗證。不輸出 VNA 參數或校正 SnP。';autoPanel.append(thruCompareNote);
 thruCompare.onclick=()=>{try{
  const n=access.lookup(source.value)?.net;if(kind.value!=='thru'||!n||n.ports!==2||!get<HTMLInputElement>('kitKnown').checked||access.sources().some(s=>s.id===source.value&&s.name.startsWith('CalKit-model-')))throw Error('請選擇已獨立表徵的原始 Thru S2P');
  const lo=autoBand.checked?num('kitMin')*1e9:undefined,hi=autoBand.checked?num('kitMax')*1e9:undefined;
  if(lo!==undefined&&hi!==undefined){validateKitBand(n,lo,hi);if(lo>=hi)throw Error('頻帶起訖值無效');}
  const count=Array.from(n.freqHz).filter(f=>f>0&&(lo===undefined||f>=lo)&&(hi===undefined||f<=hi)).length;if(count<12||count>4096)throw Error('需要 12–4096 個原始正頻率點；不抽樣');
  const job={thru_model_comparison:true,kind:'thru',source:localJobSources(access.sources())(source.value,2),...(lo===undefined?{}:{band_hz:[lo,hi]})};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'thru-model-comparison-job.json');
  autoStatus.textContent='已匯出 Thru 研究比較；原始 S2P 與工作檔放同一資料夾，執行 python tools/run_rf_job.py thru-model-comparison-job.json。只產生診斷 JSON。';
 }catch(e){autoStatus.textContent=(e as Error).message;}};
 const shortCompare=document.createElement('button');shortCompare.type='button';shortCompare.id='kitShortModelComparison';shortCompare.textContent='匯出 Offset Short 五模型比較（研究）';autoPanel.append(shortCompare);
 const shortCompareNote=document.createElement('p');shortCompareNote.textContent='原始已表徵 Offset Short S1P：本機 SciPy 比較理想短路、常數電感、串聯 R–L、線性電感、兩段線串聯 R–L，以訓練 minimax 排序、原始留出驗證。不輸出 VNA 參數或校正 SnP。';autoPanel.append(shortCompareNote);
 shortCompare.onclick=()=>{try{
  const n=access.lookup(source.value)?.net;if(kind.value!=='short'||!n||n.ports!==1||!get<HTMLInputElement>('kitKnown').checked||access.sources().some(s=>s.id===source.value&&s.name.startsWith('CalKit-model-')))throw Error('請選擇已獨立表徵的原始 Offset Short S1P');
  const lo=autoBand.checked?num('kitMin')*1e9:undefined,hi=autoBand.checked?num('kitMax')*1e9:undefined;
  if(lo!==undefined&&hi!==undefined){validateKitBand(n,lo,hi);if(lo>=hi)throw Error('頻帶起訖值無效');}
  const count=Array.from(n.freqHz).filter(f=>f>0&&(lo===undefined||f>=lo)&&(hi===undefined||f<=hi)).length;if(count<12||count>4096)throw Error('需要 12–4096 個原始正頻率點；不抽樣');
  const job={short_model_comparison:true,kind:'short',source:localJobSources(access.sources())(source.value,1),...(lo===undefined?{}:{band_hz:[lo,hi]})};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'short-model-comparison-job.json');
  autoStatus.textContent='已匯出 Offset Short 研究比較；原始 S1P 與工作檔放同一資料夾，執行 python tools/run_rf_job.py short-model-comparison-job.json。只產生診斷 JSON。';
 }catch(e){autoStatus.textContent=(e as Error).message;}};
 const batchPanel=document.createElement('fieldset');batchPanel.className='analysis-fields';autoPanel.after(batchPanel);
 const batchLegend=document.createElement('legend');batchLegend.textContent='整組 OSL／OSLT 自動萃取';batchPanel.append(batchLegend);
 const batchKinds=['open','short','load','thru'] as const;
 const batchFields=batchKinds.map(k=>{const label=document.createElement('label');label.textContent=k.toUpperCase()+(k==='thru'?'（OSL 可省略）':'');const field=document.createElement('select');field.id='kitBatch'+k;label.append(field);batchPanel.append(label);return field;});
 const batchKnown=document.createElement('input');batchKnown.type='checkbox';batchKnown.id='kitBatchKnown';const batchKnownLabel=document.createElement('label');batchKnownLabel.textContent='全部為獨立表徵的原始標準件，參考平面已確認';batchKnownLabel.append(batchKnown);batchPanel.append(batchKnownLabel);
 const batchBand=document.createElement('input');batchBand.type='checkbox';batchBand.id='kitBatchSelectedBand';const batchBandLabel=document.createElement('label');batchBandLabel.textContent='指定整組共同頻帶（GHz）';batchBandLabel.append(batchBand);batchPanel.append(batchBandLabel);
 const batchMin=document.createElement('input'),batchMax=document.createElement('input');for(const [field,key,label] of [[batchMin,'kitBatchMin','Start GHz'],[batchMax,'kitBatchMax','Stop GHz']] as const){field.type='number';field.step='any';field.id=key;field.disabled=true;const item=document.createElement('label');item.textContent=label;item.append(field);batchPanel.append(item);}
 batchBand.onchange=()=>{batchMin.disabled=batchMax.disabled=!batchBand.checked;};
 const batchMinimax=document.createElement('input');batchMinimax.type='checkbox';batchMinimax.id='kitBatchMinimax';const batchMinimaxLabel=document.createElement('label');batchMinimaxLabel.textContent='反射標準件全頻 minimax 精修（瀏覽器／本機，較慢）';batchMinimaxLabel.append(batchMinimax);batchPanel.append(batchMinimaxLabel);
 const batchButton=document.createElement('button');batchButton.type='button';batchButton.id='kitBatchJob';batchButton.textContent='匯出完整校正套件工作檔';batchPanel.append(batchButton);
 const batchStatus=document.createElement('p');batchStatus.id='kitBatchStatus';batchStatus.className='notice';batchPanel.append(batchStatus);

 const batchDirect=document.createElement('button');batchDirect.type='button';batchDirect.id='kitBatchDirect';batchDirect.textContent='直接萃取整組（瀏覽器）';batchButton.before(batchDirect);
 const batchTable=document.createElement('div');batchTable.id='kitBatchResults';batchStatus.after(batchTable);
 const batchSave=document.createElement('button');batchSave.type='button';batchSave.id='kitBatchExport';batchSave.textContent='匯出整組候選 JSON';batchSave.disabled=true;batchTable.after(batchSave);
 const transferPanel=document.createElement('fieldset');transferPanel.className='analysis-fields';const transferTitle=document.createElement('legend');transferTitle.textContent='直接接續 SOLT（兩埠共用同一已表徵套件）';transferPanel.append(transferTitle);
 const reuse=document.createElement('input');reuse.type='checkbox';reuse.id='kitReuseBothPorts';const reuseLabel=document.createElement('label');reuseLabel.textContent='確認兩埠使用同一組標準件特性（不代表兩埠原始量測相同）';reuseLabel.append(reuse);transferPanel.append(reuseLabel);
 const plane=document.createElement('input');plane.id='kitTransferPlane';plane.maxLength=180;const planeLabel=document.createElement('label');planeLabel.textContent='已知標準件參考平面';planeLabel.append(plane);transferPanel.append(planeLabel);
 const rawTransfer=document.createElement('button'),modelTransfer=document.createElement('button'),mixedTransfer=document.createElement('button');rawTransfer.type=modelTransfer.type=mixedTransfer.type='button';rawTransfer.id='kitTransferRaw';modelTransfer.id='kitTransferModel';rawTransfer.textContent='以原始表徵 SnP 接續 SOLT';modelTransfer.textContent='以通過門檻的候選模型接續 SOLT';mixedTransfer.id='kitTransferMixed';mixedTransfer.textContent='以 OSL 候選模型＋原始 Thru 接續 SOLT';transferPanel.append(rawTransfer,modelTransfer,mixedTransfer);batchSave.after(transferPanel);
 const syncTransfer=()=>{const ok=batchKnown.checked&&reuse.checked&&!!plane.value.trim()&&batchFields.every(f=>!!f.value)&&new Set(batchFields.map(f=>f.value)).size===4;rawTransfer.disabled=!ok;modelTransfer.disabled=!ok||!batchResult?.accepted||!batchResult.frequencyValidationAccepted||batchResult.results.length!==4;
  const selected=batchFields.map(f=>f.value),rows=batchResult?.results;
  mixedTransfer.disabled=!ok||rows?.length!==4||rows.some((r,i)=>r.sourceId!==selected[i]||r.kind!==batchKinds[i]||(i<3&&(!r.fit?.best.accepted||!r.holdout?.accepted)));
 };
 reuse.onchange=plane.oninput=syncTransfer;
 const transfer=async(model:boolean)=>{try{
  syncTransfer();if(model?modelTransfer.disabled:rawTransfer.disabled)throw Error('請確認標準件、兩埠共用及參考平面，模型須全部通過數值及留出驗證門檻');
  const ids=batchFields.map(f=>f.value),q=batchResult,reference=plane.value.trim();let files:{name:string;text:string}[]|null=null;
  if(model){if(!q||!q.accepted||!q.frequencyValidationAccepted)throw Error('整組模型存在超標、留出驗證未通過或無解');files=batchKinds.map((kind,i)=>{const entry=q.results.find(r=>r.kind===kind&&r.sourceId===ids[i]),f=entry?.fit?.best;if(!f?.accepted)throw Error('模型與目前來源不一致');const n=kitModelNetwork(f),meta={kind,sourceSha256:entry!.sourceId,offset:f.offset,parametersSI:f.parametersSI,minHz:f.minHz,maxHz:f.maxHz,maxError:f.maxError,tolerance:f.maxAllowedError,physicalQualification:'NOT_ESTABLISHED'};return {name:'CalKit-model-'+kind+'-'+ids[i].slice(0,12)+'.s'+n.ports+'p',text:'! RF Studio candidate coefficient model; NOT measured data: '+JSON.stringify(meta)+'\n'+writeTouchstone(n)};});}
  await access.applyKit(ids,files,reference);batchStatus.textContent=model?'已匯入 4 個候選模型網路並指派 SOLT 7 個角色（同一套件，非原始量測）。':'已指派原始表徵 SnP 至 SOLT 7 個角色。';document.getElementById('soltStatus')?.scrollIntoView({block:'nearest'});
 }catch(e){batchStatus.textContent=String(e);}};
 rawTransfer.onclick=()=>void access.run(()=>transfer(false));modelTransfer.onclick=()=>void access.run(()=>transfer(true));
 mixedTransfer.onclick=()=>void access.run(async()=>{try{
  syncTransfer();if(mixedTransfer.disabled||!batchResult)throw Error('請確認參考平面及兩埠共用；OSL 須全部通過數值及留出驗證');
  const ids=batchFields.map(f=>f.value),networks=ids.map(id=>{const n=access.lookup(id)?.net;if(!n)throw Error('原始標準件不存在');return n;});
  const plan=prepareMixedSoltKit(networks,batchResult),files=plan.reflections.map(({kind,sourceId,fit,model})=>({
   name:'CalKit-model-'+kind+'-'+sourceId.slice(0,12)+'.s1p',
   text:'! RF Studio candidate coefficient model; NOT measured data: '+JSON.stringify({kind,sourceSha256:sourceId,offset:fit.offset,parametersSI:fit.parametersSI,minHz:fit.minHz,maxHz:fit.maxHz,maxError:fit.maxError,tolerance:fit.maxAllowedError,physicalQualification:plan.physicalQualification})+'\n'+writeTouchstone(model)
  }));
  await access.applyKit(ids,files,plane.value.trim(),'mixed');
  batchStatus.textContent='已指派 OSL 候選模型與完整原始 Thru；共通原始頻點 '+plan.commonPoints+'；非正式物理校正資格。';
  document.getElementById('soltStatus')?.scrollIntoView({block:'nearest'});
 }catch(e){batchStatus.textContent=String(e);}});
 let batchResult:ReturnType<typeof fitAutomaticKitBatch>|undefined;
 const clearBatch=()=>{batchResult=undefined;batchSave.disabled=true;batchTable.replaceChildren();batchStatus.textContent='';syncTransfer();};
 for(const f of [batchBand,batchMin,batchMax,batchMinimax])f.addEventListener('input',clearBatch);
 batchKnown.addEventListener('change',()=>{syncTransfer();});
 batchDirect.onclick=()=>void access.run(async()=>{clearBatch();try{
  const inputs=batchKinds.flatMap((kind,i)=>{const id=batchFields[i].value;if(!id)return [];const network=access.lookup(id)?.net;if(!network)throw Error('標準件不存在');return [{kind,network}];});
  const band=batchBand.checked?{minHz:Number(batchMin.value)*1e9,maxHz:Number(batchMax.value)*1e9}:undefined;
  if(batchBand.checked&&(!batchMin.value.trim()||!batchMax.value.trim()))throw Error('請輸入整組頻帶');
  const q=fitAutomaticKitBatch(inputs,band,batchMinimax.checked);batchResult=q;
  const table=document.createElement('table'),header=table.createTHead().insertRow();
  for(const label of ['標準件','Offset Delay (ps)','Loss (GΩ/s)','Z0 (Ω)','最大 |ΔS|','頻點','留出最大 |ΔS|','留出點數','結果','操作']){const th=document.createElement('th');th.textContent=label;header.append(th);}
  const body=table.createTBody();for(const entry of q.results){const row=body.insertRow(),f=entry.fit?.best;
   for(const value of [entry.kind.toUpperCase(),f?.offset.delayPs,f?.offset.lossGohmPerS,f?.offset.offsetZ0,f?.maxError,f?.points,entry.holdout?.validationMaxError,entry.holdout?.validationPoints,f?(f.accepted&&entry.holdout?.accepted?'數值／留出皆通過':!f.accepted?'超標':'留出不通過／無解'):entry.diagnostic])row.insertCell().textContent=typeof value==='number'?value.toPrecision(7):String(value??'—');
   const view=document.createElement('button');view.type='button';view.textContent='檢視／調整';view.disabled=!f;view.onclick=()=>{if(!f||!batchResult||!access.lookup(entry.sourceId)?.net)return;kind.value=entry.kind;kind.dispatchEvent(new Event('change'));source.value=entry.sourceId;source.dispatchEvent(new Event('change'));
    get<HTMLInputElement>('kitMin').value=String(q.minHz/1e9);get<HTMLInputElement>('kitMax').value=String(q.maxHz/1e9);get<HTMLInputElement>('kitLimit').value=String(q.tolerance);
    get<HTMLInputElement>('kitDelay').value=String(f.offset.delayPs);get<HTMLInputElement>('kitLoss').value=String(f.offset.lossGohmPerS);get<HTMLInputElement>('kitZ0').value=String(f.offset.offsetZ0);
    get<HTMLInputElement>('kitKnown').checked=batchKnown.checked;rememberBand();report=f;provenance=entry.sourceId;renderReport();status.textContent='整組萃取候選；參數不保證物理唯一性，仍可手動調整。';result.scrollIntoView({block:'nearest'});
   };row.insertCell().append(view);
  }batchTable.append(table);batchSave.disabled=false;syncTransfer();batchStatus.textContent=(q.accepted&&q.frequencyValidationAccepted?'所有模型通過數值及留出門檻':'部分模型超標、留出未通過或無解')+'；共同原始頻點 '+q.commonPoints+'；'+q.minHz/1e9+'–'+q.maxHz/1e9+' GHz。留出為同一標準件的原始頻點，候選結果不代表正式物理資格。';
 }catch(e){batchStatus.textContent=String(e);}});
 batchSave.onclick=()=>{const q=batchResult;if(!q)return;const rows=q.results.map(r=>{if(!r.fit)return {kind:r.kind,sourceId:r.sourceId,diagnostic:r.diagnostic};const {rows,...summary}=r.fit.best;return {kind:r.kind,sourceId:r.sourceId,summary,selected:r.fit.selected,baselineMaxError:r.fit.baseline.maxError,refinement:r.fit.refinement,coefficientRefinement:r.fit.coefficientRefinement,uniformThruBound:r.fit.best.kind==='thru'?uniformThruResidualBound(r.fit.best):null,holdout:r.holdout,holdoutDiagnostic:r.holdoutDiagnostic};});download(new Blob([JSON.stringify({modelType:'coaxial coefficient model batch',...q,results:rows,characterizedStandardConfirmed:batchKnown.checked,independentPhysicalValidation:'NOT_ESTABLISHED',extrapolationAllowed:false},null,2)],{type:'application/json'}),'cal-kit-batch-parameters.json');};

 // Port-specific OSL fits share the existing P1 selections and Thru, but
 // retain distinct P2 standard source identities all the way to SOLT.
 const dualPanel=document.createElement('fieldset');dualPanel.className='analysis-fields';const dualTitle=document.createElement('legend');dualTitle.textContent='雙埠不同 OSL 校正套件（共用 Thru）';dualPanel.append(dualTitle);transferPanel.after(dualPanel);
 const p2Fields=batchKinds.slice(0,3).map(k=>{const label=document.createElement('label');label.textContent='Port 2 '+k.toUpperCase();const f=document.createElement('select');f.id='kitBatchP2'+k;label.append(f);dualPanel.append(label);return f;});
 const dualKnown=document.createElement('input');dualKnown.type='checkbox';dualKnown.id='kitDualKnown';const dualLabel=document.createElement('label');dualLabel.textContent='確認兩埠各標準件的獨立表徵及實際參考平面（相同來源僅限同一種類）';dualLabel.append(dualKnown);dualPanel.append(dualLabel);
 const dualPlane=document.createElement('input');dualPlane.maxLength=180;dualPlane.id='kitDualPlane';const dualPlaneLabel=document.createElement('label');dualPlaneLabel.textContent='Port 1 / Port 2 參考平面';dualPlaneLabel.append(dualPlane);dualPanel.append(dualPlaneLabel);
 const dualFit=document.createElement('button'),dualSave=document.createElement('button'),dualRaw=document.createElement('button'),dualModel=document.createElement('button'),dualHybrid=document.createElement('button');for(const [b,id,label] of [[dualFit,'kitDualFit','萃取七角色候選模型'],[dualSave,'kitDualExport','匯出雙埠萃取結果'],[dualRaw,'kitDualRaw','以雙埠原始表徵 SnP 接續 SOLT'],[dualModel,'kitDualModel','以雙埠通過模型接續 SOLT'],[dualHybrid,'kitDualHybrid','以混合標準件接續 SOLT']] as const){b.type='button';b.id=id;b.textContent=label;dualPanel.append(b);}
 const dualRestore=document.createElement('input');dualRestore.type='file';dualRestore.accept='.json,application/json';dualRestore.id='kitDualRestore';const dualRestoreLabel=document.createElement('label');dualRestoreLabel.textContent='重新開啟雙埠候選模型（先匯入原始 SnP）';dualRestoreLabel.append(dualRestore);dualPanel.append(dualRestoreLabel);
 const dualStatus=document.createElement('p'),dualTable=document.createElement('div');dualStatus.id='kitDualStatus';dualTable.id='kitDualResults';dualPanel.append(dualStatus,dualTable);
 let dualResult:ReturnType<typeof fitAutomaticDualPortKit>|undefined;
 const dualIds=()=>[batchFields[1].value,p2Fields[1].value,batchFields[2].value,p2Fields[2].value,batchFields[0].value,p2Fields[0].value,batchFields[3].value];
 const dualBand=()=>{if(!batchBand.checked)return undefined;if(!batchMin.value.trim()||!batchMax.value.trim())throw Error('請輸入整組頻帶');return {minHz:batchMin.valueAsNumber*1e9,maxHz:batchMax.valueAsNumber*1e9};};
 const dualNetworks=()=>dualIds().map(id=>{const n=access.lookup(id)?.net;if(!n)throw Error('需選妥兩埠 OSL 及 Thru');return n;});
 const syncDual=()=>{const complete=dualIds().every(Boolean),confirmed=complete&&dualKnown.checked&&!!dualPlane.value.trim();dualFit.disabled=!complete;dualSave.disabled=!dualResult;dualRaw.disabled=!confirmed;dualModel.disabled=!confirmed||!dualResult?.accepted||!dualResult.frequencyValidationAccepted;const eligible=dualResult?.results.filter(r=>r.fit?.best.accepted&&r.holdout?.accepted&&!r.diagnostic).length??0;dualHybrid.disabled=!confirmed||eligible===0||eligible===7;};
 const resetDual=(clearProof=false)=>{dualResult=undefined;dualTable.replaceChildren();dualStatus.textContent='';if(clearProof){dualKnown.checked=false;dualPlane.value='';}syncDual();};
 dualKnown.onchange=dualPlane.oninput=syncDual;for(const f of p2Fields)f.onchange=()=>resetDual(true);
 for(const f of batchFields)f.addEventListener('change',()=>resetDual(true));
 for(const f of [batchBand,batchMin,batchMax,batchMinimax])f.addEventListener('input',()=>resetDual());
 const renderDual=(q:ReturnType<typeof fitAutomaticDualPortKit>)=>{dualResult=q;dualTable.replaceChildren();
  const table=document.createElement('table'),head=table.createTHead().insertRow();
  for(const label of ['角色','最大 |ΔS|','留出最大 |ΔS|','結果','混合標準件']){const th=document.createElement('th');th.textContent=label;head.append(th);}
  const body=table.createTBody();for(const r of q.results){const row=body.insertRow();for(const v of [r.slot,r.fit?.best.maxError,r.holdout?.validationMaxError,r.fit?.best.accepted&&r.holdout?.accepted?'通過':r.diagnostic??'未通過',r.fit?.best.accepted&&r.holdout?.accepted&&!r.diagnostic?'候選模型':'原始表徵 SnP'])row.insertCell().textContent=typeof v==='number'?v.toPrecision(7):String(v??'—');}
  dualTable.append(table);dualStatus.textContent='七角色／'+q.distinctSources+' 個來源；共同精確頻點 '+q.commonPoints+'；'+(q.accepted&&q.frequencyValidationAccepted?'數值及留出皆通過':'未通過')+'，非獨立物理資格。';syncDual();
 };
 dualFit.onclick=()=>void access.run(async()=>{resetDual();try{renderDual(fitAutomaticDualPortKit(dualNetworks(),dualBand(),batchMinimax.checked));}catch(e){dualStatus.textContent=String(e);}});
 dualSave.onclick=()=>{if(!dualResult)return;download(new Blob([JSON.stringify(exportDualPortKit(dualResult),null,2)],{type:'application/json'}),'dual-port-cal-kit.json');};
 dualRestore.onchange=()=>{const file=dualRestore.files?.[0];dualRestore.value='';if(!file)return;void access.run(async()=>{resetDual(true);try{
  if(file.size>2_000_000)throw Error('雙埠候選模型檔案過大');
  const q=restoreDualPortKit(JSON.parse(await file.text()),id=>access.lookup(id)?.net);
  const fields=[batchFields[1],p2Fields[1],batchFields[2],p2Fields[2],batchFields[0],p2Fields[0],batchFields[3]];
  if(fields.some((f,i)=>!Array.from(f.options).some(o=>o.value===q.results[i].sourceId)))throw Error('候選模型原始來源尚未載入選單');
  clearBatch();batchKnown.checked=false;reuse.checked=false;plane.value='';fields.forEach((f,i)=>f.value=q.results[i].sourceId);
  batchBand.checked=true;batchMin.disabled=batchMax.disabled=false;batchMin.value=String(q.minHz/1e9);batchMax.value=String(q.maxHz/1e9);
  syncTransfer();renderDual(q);dualStatus.textContent='已重新計算原始 SnP 與留出誤差。請重新確認參考平面。 '+dualStatus.textContent;
 }catch(e){dualStatus.textContent=String(e);}});};

 const transferDual=async(model:boolean|'hybrid')=>{try{
  syncDual();if(model==='hybrid'?dualHybrid.disabled:model?dualModel.disabled:dualRaw.disabled)throw Error('請確認兩埠標準件及參考平面；候選模型須全部通過');
  const ids=dualIds();prepareDualPortKit(dualNetworks(),dualBand());let files:null|({name:string;text:string}|null)[]=null;
  if(model==='hybrid'){if(ids.some(id=>access.sources().find(s=>s.id===id)?.name.startsWith('CalKit-model-')))throw Error('混合模式原始來源不可為先前產生的候選模型');const plan=planDualPortKitHybrid(dualResult!,dualNetworks());files=plan.entries.map(r=>{if(r.mode==='characterized')return null;const f=r.fit!,n=kitModelNetwork(f);return {name:'CalKit-model-'+r.slot+'-'+r.sourceId.slice(0,12)+'.s'+n.ports+'p',text:'! RF Studio candidate model; NOT measurement: '+JSON.stringify({slot:r.slot,sourceSha256:r.sourceId,minHz:plan.minHz,maxHz:plan.maxHz,physicalQualification:plan.physicalQualification})+'\n'+writeTouchstone(n)};});}
  else if(model){const q=dualResult;if(!q?.accepted||!q.frequencyValidationAccepted)throw Error('雙埠候選模型尚未通過');
   files=q.results.map((r,i)=>{const f=r.fit?.best;if(!f||r.sourceId!==ids[i])throw Error('候選來源不一致');const n=kitModelNetwork(f);return {name:'CalKit-model-'+r.slot+'-'+r.sourceId.slice(0,12)+'.s'+n.ports+'p',text:'! RF Studio candidate model; NOT measurement: '+JSON.stringify({slot:r.slot,sourceSha256:r.sourceId,physicalQualification:'NOT_ESTABLISHED'})+'\n'+writeTouchstone(n)};});
  }
  await access.applyKit(ids,files,dualPlane.value.trim());dualStatus.textContent='已套用七個獨立角色'+(model==='hybrid'?'（混合：'+files!.filter(Boolean).length+' 個候選、'+files!.filter(v=>v===null).length+' 個原始表徵）':'')+'；請另外選擇兩埠原始量測、DUT 與 Isolation。';document.getElementById('soltStatus')?.scrollIntoView({block:'nearest'});
 }catch(e){dualStatus.textContent=String(e);}};
 dualRaw.onclick=()=>void access.run(()=>transferDual(false));dualModel.onclick=()=>void access.run(()=>transferDual(true));dualHybrid.onclick=()=>void access.run(()=>transferDual('hybrid'));syncDual();
 syncTransfer();let batchSignature='';
 const refreshBatch=()=>{const items=access.sources().filter(s=>{const p=access.lookup(s.id)?.net?.ports;return p===1||p===2;});const key=JSON.stringify(items.map(s=>[s.id,sourceLabel(s),access.lookup(s.id)?.net?.ports]));if(key===batchSignature)return;batchSignature=key;const previousIds=batchFields.map(f=>f.value);
  for(let i=0;i<batchKinds.length;i++){const field=batchFields[i],prior=field.value,available=items.filter(s=>access.lookup(s.id)?.net?.ports===(i===3?2:1));field.replaceChildren(new Option(i===3?'不包含 Thru':'請選擇',''));for(const s of available)field.append(new Option(sourceLabel(s),s.id));field.value=available.some(s=>s.id===prior)?prior:'';}const previousP2=p2Fields.map(f=>f.value);for(const f of p2Fields){const prior=f.value,available=items.filter(s=>access.lookup(s.id)?.net?.ports===1);f.replaceChildren(new Option('請選擇',''));for(const s of available)f.append(new Option(sourceLabel(s),s.id));f.value=available.some(s=>s.id===prior)?prior:'';}
  if(batchFields.some((f,i)=>f.value!==previousIds[i])){batchKnown.checked=false;reuse.checked=false;plane.value='';clearBatch();resetDual(true);}else{syncTransfer();if(p2Fields.some((f,i)=>f.value!==previousP2[i]))resetDual(true);else syncDual();}};
 for(const f of batchFields)f.onchange=()=>{batchKnown.checked=false;reuse.checked=false;plane.value='';clearBatch();};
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
 let directOrder:ReturnType<typeof fitAutomaticReflectionOrder>['selection']|undefined;let directHoldout:{evidence:ReturnType<typeof validateAutomaticKitHoldout>|null;diagnostic:string|null}|undefined;let requestedBand:{minHz:number;maxHz:number}|undefined;let report:ReturnType<typeof fitThruKit>|undefined,searchEvidence:(Omit<ReturnType<typeof searchReflectionOffset>,'best'>&{refinement?:ReturnType<typeof refineReflectionOffset>['refinement']})|{refinement?:ReturnType<typeof refineReflectionOffset>['refinement'];coefficientRefinement?:NonNullable<ReturnType<typeof fitAutomaticKit>['coefficientRefinement']>}|undefined,provenance='',signature='';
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
 const clear=()=>{revision++;directOrder=undefined;directHoldout=undefined;requestedBand=undefined;externalEvidence=undefined;externalStatus.textContent='本機成熟求解器優先；瀏覽器原有擬合僅作工程診斷。';report=undefined;tuned=undefined;tuneInvalid=false;overlays.clear();searchEvidence=undefined;result.replaceChildren();plot.replaceChildren();element.disabled=plotMode.disabled=true;save.disabled=comparison.disabled=model.disabled=true;button.disabled=!source.value||!get<HTMLInputElement>('kitKnown').checked;syncDirect();localExport.disabled=autoButton.disabled=button.disabled;autoStatus.textContent="";search.disabled=button.disabled||kind.value==='thru';searchStatus.textContent='';renderWorkspace();};
 const refresh=()=>{refreshBatch();const ids=new Set(access.sources().map(s=>s.id));let removed=false;for(const w of Object.values(workspaces))if(w.retain(ids))removed=true;const p=kind.value==='thru'?2:1,items=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===p),next=JSON.stringify(items.map(s=>[s.id,sourceLabel(s)]));if(next!==signature){const prior=source.value;source.replaceChildren(new Option('請選擇',''));for(const s of items)source.append(new Option(sourceLabel(s),s.id));source.value=items.some(s=>s.id===prior)?prior:'';if(source.value!==prior)get<HTMLInputElement>('kitKnown').checked=false;signature=next;clear();}else if(removed)renderWorkspace();};
 kind.onchange=()=>{get<HTMLInputElement>('kitKnown').checked=false;signature='';refresh();selectBand();clear();};source.onchange=()=>{get<HTMLInputElement>('kitKnown').checked=false;selectBand();clear();};
 for(const id of ['kitDelay','kitLoss','kitZ0','kitMin','kitMax','kitOrder','kitLimit','kitDelayMin','kitDelayMax','kitLossMin','kitLossMax','kitZ0Auto','kitZ0Min','kitZ0Max','kitRefine'])get(id).onchange=clear;
 get<HTMLInputElement>('kitKnown').onchange=()=>{revision++;button.disabled=!source.value||!get<HTMLInputElement>('kitKnown').checked;localExport.disabled=autoButton.disabled=button.disabled;search.disabled=button.disabled||kind.value==='thru';syncDirect();renderWorkspace();if(report)status.textContent=get<HTMLInputElement>('kitKnown').checked?'已確認標準件；候選結果保留，正式物理驗收仍未建立。':'未確認獨立表徵；候選結果保留，不可指派至校正套件。';};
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
 store.onclick=()=>{if(report!==initial||tuneInvalid||!tuned)return;if(candidates.size>=12){tuningStatus.textContent='最多保留 12 組模型';return;}const id=String(++candidateIndex);candidates.set(id,fields.map(q=>inputs.get(q.field)!.valueAsNumber));savedReports.set(id,tuned);picker.append(new Option('模型 '+id+'｜Max '+tuned.maxError.toPrecision(4),id));picker.value=id;updateCandidates();document.getElementById('kitRepeatOutput')?.replaceChildren();};
 picker.onchange=()=>{const values=candidates.get(picker.value);if(!values)return;fields.forEach((q,i)=>inputs.get(q.field)!.value=String(values[i]));tune();};
 const toggleOverlay=document.createElement('button');toggleOverlay.type='button';toggleOverlay.id='kitTuneOverlay';toggleOverlay.textContent='加入／移除疊圖';
 toggleOverlay.onclick=()=>{try{const id=picker.value,values=candidates.get(id);if(!values)return;if(overlays.delete(id)){updateCandidates();draw();return;}if(overlays.size>=4)throw Error('最多同時比較四組保留模型');const n=access.lookup(source.value)?.net;if(!n||n.sourceId!==provenance||report!==initial)throw Error('原始量測已變更');const o={...initial.offset},p={...baseParams};fields.forEach((q,i)=>{if(q.field in offsetKeys)o[offsetKeys[q.field]]=values[i];else p[q.field]=values[i]*scales[q.field];});const model=evaluateKitModel(n,initial.kind,o,p,initial.minHz,initial.maxHz,initial.maxAllowedError);if(!Number.isFinite(model.maxError)||!Number.isFinite(model.rmsError)||model.rows.some(r=>r.modeled.some(v=>!Number.isFinite(v.re)||!Number.isFinite(v.im))))throw Error('模型結果無定義');overlays.set(id,model);updateCandidates();draw();}catch(e){tuningStatus.textContent=(e as Error).message;}};
 const removeCandidate=document.createElement('button');removeCandidate.type='button';removeCandidate.textContent='刪除所選模型';removeCandidate.onclick=()=>{const id=picker.value;if(candidates.delete(id))picker.selectedOptions[0]?.remove();savedReports.delete(id);overlays.delete(id);picker.value='';updateCandidates();document.getElementById('kitRepeatOutput')?.replaceChildren();draw();};
 const clearOverlays=document.createElement('button');clearOverlays.type='button';clearOverlays.textContent='清除疊圖';clearOverlays.onclick=()=>{overlays.clear();updateCandidates();draw();};
 const exportCandidates=document.createElement('button');exportCandidates.type='button';exportCandidates.id='kitCandidateExport';exportCandidates.textContent='匯出候選模型比較 CSV';exportCandidates.onclick=()=>{if(report!==initial)return;const entries=[{name:'初始模型',model:initial},...(tuned&&!tuneInvalid?[{name:'手動模型',model:tuned}]:[]),...Array.from(savedReports,([id,model])=>({name:'模型 '+id,model}))];const keys=fields.map(q=>q.field),lines=[['model','source_sha256','min_Hz','max_Hz','points','max_abs_error','rms_abs_error','within_tolerance','physical_qualification',...keys].map(csvCell).join(',')];for(const q of entries){const params=new Map(pnaEntryFields(q.model).map(p=>[p.field,p.value]));lines.push([q.name,provenance,q.model.minHz,q.model.maxHz,q.model.points,q.model.maxError,q.model.rmsError,String(q.model.accepted),'NOT_ESTABLISHED',...keys.map(k=>params.get(k)??'')].map(csvCell).join(','));}download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'cal-kit-candidate-comparison.csv');};result.append(store,picker,toggleOverlay,removeCandidate,clearOverlays,compareTable,exportCandidates);updateCandidates();
 const compareInitial=document.createElement('button');compareInitial.type='button';compareInitial.textContent='顯示參數變動量';const deltaTable=document.createElement('table');compareInitial.onclick=()=>{deltaTable.replaceChildren();const head=deltaTable.insertRow();for(const label of ['參數','初始值','目前值','差值','單位'])head.insertCell().textContent=label;for(const q of fields){const value=inputs.get(q.field)!.valueAsNumber,row=deltaTable.insertRow();for(const v of [q.field,String(q.value),Number.isFinite(value)?String(value):'無效',Number.isFinite(value)?(value-Number(q.value)).toPrecision(8):'無效',q.unit])row.insertCell().textContent=v;}};result.append(compareInitial,deltaTable);
 const reset=document.createElement('button');reset.type='button';reset.id='kitTuneReset';reset.textContent='恢復初始萃取值';reset.onclick=()=>{for(const q of fields)inputs.get(q.field)!.value=String(q.value);tuned=undefined;tuneInvalid=false;model.disabled=comparison.disabled=false;picker.value='';tuningStatus.textContent='已恢復初始模型';updateResidualSummary();updateCandidates();draw();};result.append(reset,tuningStatus);
 const metrics=document.createElement('p');metrics.textContent='Fit points: '+report.points+' | Max |ΔS|: '+report.maxError+' | RMS |ΔS|: '+report.rmsError;result.append(metrics);
 const verifyPanel=document.createElement('fieldset'),verifyOutput=document.createElement('div'),verifySource=document.createElement('select'),verifyEvidence=document.createElement('input'),verifyLimit=document.createElement('input'),verifyRun=document.createElement('button');
 const legend=document.createElement('legend');legend.textContent='獨立標準件批次重測驗證（固定模型）';verifyPanel.append(legend);
 verifySource.id='kitRepeatSources';verifySource.multiple=true;verifySource.size=4;
 for(const s of access.sources().filter(s=>s.id!==provenance&&access.lookup(s.id)?.net?.ports===(initial.kind==='thru'?2:1)))verifySource.append(new Option(sourceLabel(s),s.id));
 verifyEvidence.id='kitRepeatEvidence';verifyEvidence.maxLength=500;verifyLimit.id='kitRepeatTolerance';verifyLimit.type='number';verifyLimit.step='any';verifyLimit.value=String(initial.maxAllowedError);
 for(const [name,el] of [['獨立已表徵量測（選擇 1–16 份）',verifySource],['所有重測皆為相同標準件、參考面及獨立量測的證據',verifyEvidence],['最大 |ΔS| 容許值',verifyLimit]] as const){const l=document.createElement('label');l.textContent=name;l.append(el);verifyPanel.append(l);}
 verifyRun.type='button';verifyRun.id='kitRepeatRun';verifyRun.textContent='驗證目前固定模型';verifyOutput.id='kitRepeatOutput';verifyPanel.append(verifyRun,verifyOutput);
 verifySource.onchange=verifyEvidence.oninput=verifyLimit.oninput=()=>verifyOutput.replaceChildren();
 verifyRun.onclick=()=>{verifyOutput.replaceChildren();try{
  const active=activeReport(),ids=Array.from(verifySource.selectedOptions,o=>o.value),refs=ids.map(id=>access.lookup(id)?.net);
  if(!active||report!==initial||refs.some(r=>!r))throw Error('請確認模型與獨立量測均已載入');
  const q=verifyKitMeasurements(active,provenance,refs.map(r=>r!),verifyLimit.valueAsNumber,verifyEvidence.value);
  const note=document.createElement('p');note.textContent=(q.accepted?'所有重測全頻數值通過':'存在超標、拒絕或覆蓋不足')+'；'+q.passed+'/'+q.results.length+' 份通過；非物理精度認證。';verifyOutput.append(note);
  const table=document.createElement('table'),head=table.createTHead().insertRow();for(const name of ['來源','原始頻點覆蓋','最大 |ΔS|','RMS |ΔS|','結果']){const th=document.createElement('th');th.textContent=name;head.append(th);}
  const body=table.createTBody(),pick=document.createElement('select'),chart=document.createElement('div');pick.setAttribute('aria-label','重測殘差圖來源');
  const names=new Map(access.sources().map(s=>[s.id,sourceLabel(s)]));
  for(const r of q.results){const c=r.comparison,row=body.insertRow();for(const v of [names.get(r.sourceId)??r.sourceId,c?c.matched+'/'+c.required:'—',c?.evaluated.maxError.toPrecision(8)??'—',c?.evaluated.rmsError.toPrecision(8)??'—',c?(c.accepted?'全頻通過':c.evaluated.accepted?'覆蓋不足':'數值超標'):'拒絕：'+r.diagnostic])row.insertCell().textContent=v;if(c)pick.append(new Option(names.get(r.sourceId)??r.sourceId,r.sourceId));}
  const drawRepeat=()=>{const c=q.results.find(r=>r.sourceId===pick.value)?.comparison;chart.innerHTML=c?kitFitPlot(c.evaluated.rows,0,'S11','residual'):'';};pick.onchange=drawRepeat;drawRepeat();verifyOutput.append(table,pick,chart);
  const csv=document.createElement('button');csv.type='button';csv.textContent='匯出獨立驗證 CSV';csv.onclick=()=>{
   const lines=[['fit_source','reference_source','evidence','status','band_endpoints_covered','all_original_knots_covered','matched_original_knots','required_original_knots','frequency_Hz','element','observed_re','observed_im','model_re','model_im','abs_delta','tolerance'].map(csvCell).join(',')];
   for(const r of q.results){const c=r.comparison;if(!c){lines.push([provenance,r.sourceId,verifyEvidence.value,'refused: '+r.diagnostic,'','','','','','','','','','','',verifyLimit.valueAsNumber].map(csvCell).join(','));continue;}
    for(const row of c.evaluated.rows)for(const [i,v] of row.observed.entries()){const m=row.modeled[i];lines.push([provenance,c.sourceId,c.evidence,c.accepted?'pass':c.evaluated.accepted?'incomplete':'fail',String(c.coverage),String(c.exactCoverage),c.matched,c.required,row.frequencyHz,['S11','S12','S21','S22'][i],v.re,v.im,m.re,m.im,Math.hypot(v.re-m.re,v.im-m.im),c.evaluated.maxAllowedError].map(csvCell).join(','));}
   }download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'kit-independent-verification.csv');
  };verifyOutput.append(csv);
 }catch(e){verifyOutput.textContent=String(e);}};
 const compareRepeats=document.createElement('button');compareRepeats.type='button';compareRepeats.id='kitRepeatCompareModels';compareRepeats.textContent='以同批重測比較所有候選模型';verifyRun.after(compareRepeats);
 compareRepeats.onclick=()=>{verifyOutput.replaceChildren();try{
  const ids=Array.from(verifySource.selectedOptions,o=>o.value),refs=ids.map(id=>access.lookup(id)?.net);
  if(report!==initial||tuneInvalid||refs.some(r=>!r))throw Error('請確認固定候選模型與重測來源');
  const models=[{id:'初始模型',fit:initial},...(tuned?[{id:'目前手動模型',fit:tuned}]:[]),...Array.from(savedReports,([id,fit])=>({id:'保留模型 '+id,fit}))];
  const q=compareKitRepeatModels(models,provenance,refs.map(r=>r!),verifyLimit.valueAsNumber,verifyEvidence.value);
  const note=document.createElement('p');note.textContent=q.ranking.length?'同批重測數值排名：'+q.ranking.join(' → ')+'；不代表物理精度認證。':'存在拒絕或原始頻點覆蓋不足，暫不排名；不代表物理精度認證。';verifyOutput.append(note);
  const table=document.createElement('table'),head=table.createTHead().insertRow();for(const label of ['候選模型','擬合最大 |ΔS|','重測最大 |ΔS|','重測 RMS','完整覆蓋','通過重測']){const th=document.createElement('th');th.textContent=label;head.append(th);}
  const body=table.createTBody();for(const r of q.results){const row=body.insertRow();for(const v of [r.id,r.fitMaxError.toPrecision(8),r.maxError?.toPrecision(8)??'—',r.rmsError?.toPrecision(8)??'—',r.complete?'完整':'不完整',r.batch.passed+'/'+r.batch.results.length])row.insertCell().textContent=v;}verifyOutput.append(table);
  const select=document.createElement('select');select.setAttribute('aria-label','候選模型重測明細');for(const r of q.results)select.append(new Option(r.id,r.id));
  const detail=document.createElement('table'),update=()=>{detail.replaceChildren();const h=detail.createTHead().insertRow();for(const label of ['重測來源','頻點覆蓋','最大 |ΔS|','結果']){const th=document.createElement('th');th.textContent=label;h.append(th);}const rows=detail.createTBody();const chosen=q.results.find(r=>r.id===select.value)!;for(const r of chosen.batch.results){const c=r.comparison,row=rows.insertRow();for(const v of [access.sources().find(s=>s.id===r.sourceId)?.name??r.sourceId,c?c.matched+'/'+c.required:'—',c?.evaluated.maxError.toPrecision(8)??'—',c?(c.accepted?'通過':c.exactCoverage?'數值超標':'覆蓋不足'):'拒絕 '+r.diagnostic])row.insertCell().textContent=v;}};select.onchange=update;update();verifyOutput.append(select,detail);
  const csv=document.createElement('button');csv.type='button';csv.textContent='匯出候選重測比較 CSV';csv.onclick=()=>{const lines=[['model','fit_source','reference_source','evidence','fit_max_error','reference_max_error','reference_rms_error','matched_knots','required_knots','status','tolerance','qualification'].map(csvCell).join(',')];for(const m of q.results)for(const r of m.batch.results){const c=r.comparison;lines.push([m.id,provenance,r.sourceId,verifyEvidence.value,m.fitMaxError,c?.evaluated.maxError??'',c?.evaluated.rmsError??'',c?.matched??'',c?.required??'',c?(c.accepted?'pass':c.exactCoverage?'fail':'incomplete'):'refused: '+r.diagnostic,verifyLimit.valueAsNumber,'NOT_ESTABLISHED'].map(csvCell).join(','));}download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'kit-candidate-repeat-comparison.csv');};verifyOutput.append(csv);
 }catch(e){verifyOutput.textContent=String(e);}};
 const failureHost=document.createElement('section');const diagnostic=document.createElement('table');diagnostic.id='kitResidualSummary';
 const header=diagnostic.createTHead().insertRow();
 for(const label of ['S 參數','最大複數誤差','RMS 複數誤差','最差頻率 (GHz)','數值容許值']){const th=document.createElement('th');th.textContent=label;header.append(th);}
 const updateResidualSummary=()=>{verifyOutput.replaceChildren();failureHost.replaceChildren();while(diagnostic.rows.length>1)diagnostic.deleteRow(1);const active=activeReport();save.disabled=!active;renderWorkspace();if(!active){metrics.textContent='目前模型無定義';return;}metrics.textContent='Fit points: '+active.points+' | Max |ΔS|: '+active.maxError+' | RMS |ΔS|: '+active.rmsError;
 const failures=kitFailureBands(active),note=document.createElement('p');note.textContent='原始頻點：'+failures.passed+'/'+failures.total+' 通過；'+failures.bands.length+' 段連續超標點。僅為數值門檻，未證明物理精度。';failureHost.append(note);if(active.kind==='thru'){const bound=uniformThruResidualBound(active),p=document.createElement('p');p.id='kitThruStructuralBound';p.textContent='均勻互易 Thru 模型誤差下限 '+bound.maximum.toPrecision(7)+'；反射不對稱 '+bound.reflection.bound.toPrecision(7)+'（'+(bound.reflection.frequencyHz/1e9).toPrecision(7)+' GHz）；傳輸不互易 '+bound.transmission.bound.toPrecision(7)+'（'+(bound.transmission.frequencyHz/1e9).toPrecision(7)+' GHz）。'+(bound.modelIncompatible?' '+bound.impossiblePoints+' 個原始點證明此模型無法滿足指定門檻，應保留原始已表徵 SnP，改評估資料型標準件。':' 下限未超標不代表模型必定可擬合。');failureHost.append(p);}if(failures.bands.length){const table=document.createElement('table'),h=table.createTHead().insertRow();for(const name of ['起點 GHz','終點 GHz','點數','最大 |ΔS|','最差 GHz','S 參數']){const th=document.createElement('th');th.textContent=name;h.append(th);}const body=table.createTBody();for(const b of failures.bands.slice(0,100)){const row=body.insertRow();for(const v of [b.firstHz/1e9,b.lastHz/1e9,b.points,b.peakError,b.peakHz/1e9,b.element])row.insertCell().textContent=typeof v==='number'?v.toPrecision(8):v;}const exportBands=document.createElement('button');exportBands.type='button';exportBands.textContent='匯出全部超標頻段 CSV';exportBands.onclick=()=>{const lines=[['first_Hz','last_Hz','points','max_abs_delta','peak_Hz','element'].join(','),...failures.bands.map(b=>[b.firstHz,b.lastHz,b.points,b.peakError,b.peakHz,b.element].map(csvCell).join(','))];download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'kit-failure-bands.csv');};failureHost.append(table,exportBands);if(failures.bands.length>100)note.textContent+=' 表格顯示前 100 段；CSV 全部輸出。';}const labels=active.kind==='thru'?['S11','S12','S21','S22']:['S11'];
 for(const [i,label] of labels.entries()){
  let peak=-1,sum=0,worst=0;
  for(const row of active.rows){const a=row.observed[i],b=row.modeled[i],error=Math.hypot(a.re-b.re,a.im-b.im);sum+=error*error;if(error>peak){peak=error;worst=row.frequencyHz;}}
  const tr=diagnostic.insertRow();for(const value of [label,peak.toPrecision(6),Math.sqrt(sum/active.rows.length).toPrecision(6),(worst/1e9).toPrecision(8),peak<=active.maxAllowedError?'範圍內':'超標'])tr.insertCell().textContent=value;
 }
 };
 updateResidualSummary();
 result.append(diagnostic,failureHost,verifyPanel);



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
  if(k!=='open'&&k!=='short'&&k!=='load'&&k!=='thru')throw Error('無效校正件類型');
  rememberBand();const limit=num('kitLimit');
  const chosen=autoOrder.checked&&(k==='open'||k==='short')?fitAutomaticReflectionOrder(n,k,coverage.minHz,coverage.maxHz,limit,autoMinimax.checked):undefined;
  const fit=chosen?.fit??fitAutomaticKit(n,k,Math.min(3,Math.max(0,coverage.points-1)),coverage.minHz,coverage.maxHz,limit,autoMinimax.checked);
  report=fit.best;const order=chosen?.selection.selectedOrder??Math.min(3,Math.max(0,coverage.points-1)),hint=k==='open'||k==='short'?phaseDelaySeed(n,k,coverage.minHz,coverage.maxHz):null;
  const squares=(k==='open'||k==='short')&&hint!==null?refineReflectionLeastSquares(n,k,order,hint,coverage.minHz,coverage.maxHz,limit):null;
  // Asking for the smallest largest error must never end above the plain least-squares fit, so it also starts from there.
  const polished=squares&&autoMinimax.checked&&(k==='open'||k==='short')?refineReflectionCoefficients(n,k,order,squares,coverage.minHz,coverage.maxHz,limit):null;
  const useSquares=polished?polished.best.maxError<report.maxError:!!squares?.accepted&&squares.rmsError<=report.rmsError;
  if(useSquares)report=polished?.best??squares!;
  const apart=kitIdentifiability(n,report,order);
  searchEvidence=useSquares?polished?{...(fit.refinement?{refinement:fit.refinement}:{}),coefficientRefinement:polished.refinement}:undefined:fit.refinement||fit.coefficientRefinement?{...(fit.refinement?{refinement:fit.refinement}:{}),...(fit.coefficientRefinement?{coefficientRefinement:fit.coefficientRefinement}:{})}:undefined;directOrder=chosen?.selection;if(chosen)get<HTMLInputElement>('kitOrder').value=String(chosen.selection.selectedOrder);
  // Preserve a genuinely reserved frequency validation set after selection.
  if(chosen)directHoldout={evidence:chosen.holdout,diagnostic:null};
  else try{directHoldout={evidence:validateAutomaticKitHoldout(n,k,coverage.minHz,coverage.maxHz,limit,autoMinimax.checked),diagnostic:null};}
  catch(e){directHoldout={evidence:null,diagnostic:String(e)};}
  get<HTMLInputElement>('kitDelay').value=String(report.offset.delayPs);get<HTMLInputElement>('kitLoss').value=String(report.offset.lossGohmPerS);get<HTMLInputElement>('kitZ0').value=String(report.offset.offsetZ0);
  provenance=n.sourceId;renderReport();
  status.textContent=(get<HTMLInputElement>('kitKnown').checked?'已確認標準件；':'未確認獨立表徵，僅供計算比較，不可指派至校正套件；')+'瀏覽器候選模型；'+(useSquares?polished?'採用最小平方解再做全頻 minimax 精修':'採用複數最小平方解':fit.selected==='minimax-refined'?'採用全頻 minimax 精修解':fit.selected==='baseline'?'保留原始搜尋解':'採用額外初值搜尋解')+(!useSquares&&fit.coefficientRefinement?.acceptedSteps?'（含終端係數精修）':'')+'，以指定頻帶原始點最大複數誤差比較，不外推。參數不保證唯一；可手動調整。';
  if(apart&&!apart.separable)status.textContent='這段頻率分不開延遲與 '+apart.leading.name+'：兩者一起改變，曲線幾乎不變，所以個別數值不可信。請固定其中一個（例如填入廠商提供的延遲，再按「'+button.textContent+'」），或量到更高的頻率。　'+status.textContent;
  const h=directHoldout.evidence;
  autoStatus.textContent=h?'留出頻點驗證：'+h.trainingPoints+' 訓練 / '+h.validationPoints+' 留出；最大複數誤差 '+h.validationMaxError.toPrecision(6)+'（'+(h.accepted?'通過':'未通過')+'）。另行訓練的模型，並非獨立實體校正驗收。':'無法執行留出驗證：'+directHoldout.diagnostic;
  if(directOrder){const details=document.createElement('table');details.id='kitOrderEvidence';const head=details.createTHead().insertRow();for(const label of ['階數','選模最大 |ΔS|','結果']){const th=document.createElement('th');th.textContent=label;head.append(th);}const body=details.createTBody();for(const c of directOrder.candidates){const row=body.insertRow();for(const v of [String(c.order),c.validation?.validationMaxError.toPrecision(7)??'—',c.order===directOrder.selectedOrder?'採用':c.diagnostic??'候選'])row.insertCell().textContent=v;}result.append(details);}
 }catch(e){status.textContent=(e as Error).message;}});
 source.addEventListener('change',syncDirect);kind.addEventListener('change',syncDirect);syncDirect();

 save.onclick=()=>{const active=activeReport();if(!active)return;const {rows,...summary}=active;download(new Blob([JSON.stringify({modelType:'coaxial coefficient model',sourceSha256:provenance,parameterFields:pnaEntryFields(active),manual:!!tuned,uniformThruBound:active.kind==='thru'?uniformThruResidualBound(active):null,searchEvidence:tuned?null:searchEvidence??null,frequencyHoldout:tuned?null:directHoldout??null,orderSelection:tuned?null:directOrder??null,...(!tuned&&externalEvidence?{matureSolverEvidence:externalEvidence}:{}),...summary,bandValidation:{sourceCoverage:kitSourceBand(access.lookup(provenance)!.net!),requestedFitBandHz:requestedBand??{minHz:active.minHz,maxHz:active.maxHz},characterizedStandardConfirmed:get<HTMLInputElement>('kitKnown').checked,modelValidBandHz:active.accepted&&get<HTMLInputElement>('kitKnown').checked?{minHz:active.minHz,maxHz:active.maxHz}:null,fitAccepted:active.accepted,maxAbsSError:active.maxError,tolerance:active.maxAllowedError,independentPhysicalValidation:'NOT_ESTABLISHED',extrapolationAllowed:false}},null,2)],{type:'application/json'}),'cal-kit-model-parameters.json');};
 comparison.onclick=()=>{const active=tuned??report;if(!active||tuneInvalid)return;const lines=['frequency_Hz,element,observed_real,observed_imag,modeled_real,modeled_imag,abs_error'];for(const q of active.rows)q.observed.forEach((v,i)=>{const m=q.modeled[i];lines.push([q.frequencyHz,active.kind==='thru'?['S11','S12','S21','S22'][i]:'S11',v.re,v.im,m.re,m.im,Math.hypot(v.re-m.re,v.im-m.im)].map(csvCell).join(','));});download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'cal-kit-fit-comparison.csv');};
 model.onclick=()=>{const active=tuned??report;if(!active||tuneInvalid)return;try{const n=kitModelNetwork(active),meta=JSON.stringify({sourceSha256:provenance,kind:active.kind,offset:active.offset,parametersSI:active.parametersSI,maxError:active.maxError,withinTolerance:active.accepted,manual:!!tuned});download(new Blob(['! Candidate Cal Kit model; not measured data: '+meta+'\n',writeTouchstone(n)],{type:'text/plain'}),'model-'+active.kind+'.s'+n.ports+'p');}catch(e){status.textContent=(e as Error).message;}};
 const ports=get<HTMLSelectElement>('kitPorts'),plan=get('kitPlan');const showPlan=()=>{const p=calibrationPlan(ports.value==='4'?4:2);plan.textContent=p.reflections.map(q=>'Port '+q.port+': O/S/L').join(' · ')+' | Thru pairs: '+p.pairs.map(q=>q.join('–')).join(', ')+' (measurement plan only)';};ports.onchange=()=>{showPlan();renderWorkspace();};showPlan();clear();return ()=>{refresh();syncDirect();};
}



