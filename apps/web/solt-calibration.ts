import {screenSoltEvidence} from '../../packages/project/solt-evidence';
import {parseResidualBands,residualBands} from '../../packages/project/residual-bands';
import {renderPlot,type Curve,type Plot} from '../../packages/chart/multi';
import {createDataBasedKit,restoreDataBasedKit} from '../../packages/calibration/data-based-kit';
import {SoltResultCache} from '../../packages/calibration/solt-result-cache';
import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {prepareSolt,planSoltExactCoverage,copySoltCoverageDut,type SoltInputs} from '../../packages/calibration/solt-session';
import {calibrateSolt,calibrateSoltBatch,calibrateSeparateSoltBatch,type SoltRow,type SeparateSoltSelection} from '../../packages/calibration/solt-sweep';
import {verifySoltBatch,soltComparisonCsv,soltDiagnosticCsv,soltTouchstone,soltVerificationCsv} from '../../packages/calibration/solt-export';
import {localJobSources,localJobEvidence} from '../../packages/project/local-calibration-job';
import {download} from './browser-export';
import {writeTouchstone} from '../../packages/project/touchstone-writer';
import {createStandardImpactFields} from './standard-impact-fields';
import {initIndirectSwitchFields} from './indirect-switch-fields';
interface Access {sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>;importKitModels:(files:readonly {name:string;text:string}[])=>Promise<string[]>}
const measuredIds=['soltMeasuredShort','soltMeasuredLoad','soltMeasuredOpen','soltMeasuredThru','soltDut'];
const separateIds=(kind:'Measured'|'Known')=>['Short','Load','Open'].map(k=>[1,2].map(p=>'solt'+kind+k+'P'+p) as [string,string]);
const knownIds=['soltKnownShort','soltKnownLoad','soltKnownOpen','soltKnownThru'];
export function initSoltCalibration(access:Access):(()=>void)&{assignKit:(ids:readonly string[],plane:string,mode:"original"|"model"|"mixed"|"hybrid",originalIds?:readonly string[])=>void}{
 const get=<T extends HTMLElement>(id:string)=>{const e=document.getElementById(id);if(!e)throw Error('SOLT 介面不完整');return e as T;};
 const select=(id:string)=>get<HTMLSelectElement>(id);
 const reflect=select('soltReflectMode'),knownGrid=select('soltKnownGrid'),standard=select('soltStandardMode'),iso=select('soltIsolationMode'),status=get('soltStatus');
 const measuredGrid=document.createElement('select');measuredGrid.id='soltMeasuredGrid';measuredGrid.append(new Option('實測與 DUT 完全相同頻點','exact'),new Option('實測涵蓋 DUT 原始精確頻點（不插值）','exact-subset'));const measuredGridLabel=document.createElement('label');measuredGridLabel.textContent='瀏覽器 SOLT 實測頻率網格';measuredGridLabel.append(measuredGrid);get('soltKnownGridField').after(measuredGridLabel);
 const measuredPolicy=()=>measuredGrid.value as 'exact'|'exact-subset';
 const pairs=separateIds('Measured'),knownPairs=separateIds('Known'),oneIds=[...pairs.flat(),...knownPairs.flat()];
 const sources=[...measuredIds,...knownIds,'soltIsolation',...oneIds].map(select);
 const buttons=['soltCsv','soltS2p','soltCompare'].map(id=>get<HTMLButtonElement>(id));
 const calculate=document.createElement('button');calculate.type='button';calculate.id='soltCalculate';calculate.textContent='計算並顯示校正結果';buttons[0].before(calculate);
 const preview=document.createElement('section');preview.id='soltPreview';preview.hidden=true;
 const controls=document.createElement('div');controls.className='analysis-fields';
 const sij=document.createElement('select');sij.setAttribute('aria-label','SOLT 比較 S 參數');for(const [i,name] of ['S11','S12','S21','S22'].entries())sij.append(new Option(name,String(i)));sij.value='2';
 const plotMode=document.createElement('select');plotMode.setAttribute('aria-label','SOLT 比較圖表');for(const [v,name] of [['db','Magnitude (dB)'],['phase','Phase (°)'],['smith','Smith Chart']])plotMode.append(new Option(name,v));
 const summary=document.createElement('p'),chart=document.createElement('div');controls.append(sij,plotMode);preview.append(controls,summary,chart);status.after(preview);
 const batch=document.createElement('fieldset');batch.className='analysis-fields';const batchLegend=document.createElement('legend');batchLegend.textContent='批次 SOLT（共用校正標準）';const batchLabel=document.createElement('label');batchLabel.textContent='額外 DUT（多選，共 2–16 組）';const batchSources=document.createElement('select');batchSources.id='soltBatchDuts';batchSources.multiple=true;batchSources.size=5;batchLabel.append(batchSources);const batchRun=document.createElement('button');batchRun.type='button';batchRun.id='soltBatchRun';batchRun.textContent='批次校正';const batchResults=document.createElement('div');batchResults.id='soltBatchResults';batch.append(batchLegend,batchLabel,batchRun,batchResults);preview.after(batch);
 let shown:{dut:NonNullable<ParsedView['net']>;rows:readonly SoltRow[]}|undefined;
 const invalidatePreview=()=>{shown=undefined;preview.hidden=true;chart.replaceChildren();verificationView.replaceChildren();batchResults.replaceChildren();};
 const drawPreview=()=>{if(!shown)return;const {dut,rows}=shown,j=Number(sij.value),mode=plotMode.value;
  const point=(frequencyHz:number,re:number,im:number)=>{const valid=Number.isFinite(re)&&Number.isFinite(im);return mode==='smith'?{x:valid?re:NaN,y:valid?im:NaN}:{x:frequencyHz/1e9,y:!valid?NaN:mode==='phase'?Math.atan2(im,re)*180/Math.PI:20*Math.log10(Math.hypot(re,im))};};
  const label=sij.selectedOptions[0].textContent??'S21';
  const base={xLabel:'Frequency (GHz)',yLabel:mode==='phase'?'Phase (°)':'Magnitude (dB)'};
  const curves:Curve[]=[{...base,id:'raw',name:'原始 DUT',color:'#315d89',points:rows.map((r,i)=>point(r.frequencyHz,dut.mask.at(i*4+j)?dut.data.at(i*8+2*j)!:NaN,dut.mask.at(i*4+j)?dut.data.at(i*8+2*j+1)!:NaN))},{...base,id:'corrected',name:'校正後 DUT',color:'#b45309',points:rows.map(r=>{const v=r.status==='ok'?r.corrected[Math.floor(j/2)][j%2]:undefined;return point(r.frequencyHz,v?.re??NaN,v?.im??NaN);})}];
  const p:Plot={id:'solt-preview',title:label+' 校正前後比較',kind:mode==='smith'?'smith':'xy',grid:'z',traces:[],markers:[]};
  chart.innerHTML=renderPlot(p,curves);
 };
 sij.onchange=plotMode.onchange=()=>{try{drawPreview();}catch(e){chart.replaceChildren();summary.textContent=String(e);}};
 const showResult=(dut:NonNullable<ParsedView['net']>,rows:readonly SoltRow[])=>{shown={dut,rows};preview.hidden=false;summary.textContent='有效 '+rows.filter(r=>r.status==='ok').length+' / '+rows.length+' 頻點；無效頻點留空，不跨點補值。';drawPreview();};
 const kitIds=[...knownPairs.flat(),knownIds[3]],kitPanel=get('soltDataKitPanel'),kitPlane=get<HTMLInputElement>('soltKitPlane'),kitSave=get<HTMLButtonElement>('soltKitSave'),kitRestore=get<HTMLInputElement>('soltKitRestore'),kitStatus=get('soltKitStatus');
 const coveragePanel=document.createElement('fieldset');coveragePanel.className='analysis-fields';const coverageLegend=document.createElement('legend');coverageLegend.textContent='DUT 原始精確頻點涵蓋';coveragePanel.append(coverageLegend);
 const coverageCheck=document.createElement('button'),coverageCreate=document.createElement('button');coverageCheck.type=coverageCreate.type='button';coverageCheck.id='soltCoverageCheck';coverageCreate.id='soltCoverageCreate';coverageCheck.textContent='檢查共同精確頻點';coverageCreate.textContent='建立共同頻點 DUT 並選取';coverageCreate.disabled=true;
 const coverageNote=document.createElement('p');coverageNote.textContent='只選取所有已知及實測標準（含實測 Isolation）共有的 DUT 原始頻率。部分擷取須主動確認，不插值、不補值；原始 DUT 保留。涵蓋不代表校正精度通過。';
 const coverageStatus=document.createElement('p');coverageStatus.id='soltCoverageStatus';coveragePanel.append(coverageNote,coverageCheck,coverageCreate,coverageStatus);kitPanel.after(coveragePanel);
 const verifyFields=document.createElement('div');verifyFields.className='analysis-fields';
 const verifySource=document.createElement('select');verifySource.id='soltVerifyReference';
 const verifyGrid=document.createElement('select');verifyGrid.id='soltVerifyGrid';verifyGrid.append(new Option('Exact full grid','exact'),new Option('Exact overlap only (partial coverage)','exact-overlap'));
 const verifyLimit=document.createElement('input');verifyLimit.type='number';verifyLimit.step='any';verifyLimit.id='soltVerifyTolerance';
 const verifyButton=document.createElement('button');verifyButton.type='button';verifyButton.id='soltVerifyRun';verifyButton.textContent='Verify corrected DUT against independent reference';
 for(const [name,el] of [['Characterized DUT reference S2P',verifySource],['Reference grid policy',verifyGrid],['Max |ΔS| tolerance (explicit)',verifyLimit]] as const){const l=document.createElement('label');l.textContent=name;l.append(el);verifyFields.append(l);}
 const verificationView=document.createElement('section');verifyFields.append(verifyButton,verificationView);status.after(verifyFields);
 const local=document.createElement('div');local.className='analysis-fields';
 const localField=(id:string,label:string)=>{const a=document.createElement('label'),q=document.createElement('input');q.id=id;q.maxLength=500;a.textContent=label;a.append(q);local.append(a);return q;};
 const knownProof=localField('soltLocalKnownEvidence','已知標準件特性來源'),planeProof=localField('soltLocalPlaneEvidence','校正參考平面'),rawProof=localField('soltLocalRawEvidence','VNA 原始方向量測證據');
 const localVerify=document.createElement('input');localVerify.type='checkbox';localVerify.id='soltLocalVerify';const localVerifyLabel=document.createElement('label');localVerifyLabel.textContent='本機求解後要求獨立 DUT 全頻通過才輸出';localVerifyLabel.append(localVerify);local.append(localVerifyLabel);
 const verifyProof=localField('soltLocalVerifyEvidence','獨立 DUT 特性量測證據'),verifyPlaneProof=localField('soltLocalVerifyPlane','DUT 參考平面一致證據');
 const localExport=document.createElement('button');localExport.id='soltLocalJob';localExport.type='button';localExport.textContent='匯出 scikit-rf 本機 SOLT 工作檔';local.append(localExport);
 const localNote=document.createElement('p');localNote.textContent='將 JSON 與原始量測檔放同一資料夾，以本機成熟求解器運算；不會上傳量測檔。';local.append(localNote);verifyFields.after(local);
 const bandStart=localField('soltLocalBandStartGHz','本機選定頻帶起點 (GHz；選填)'),bandStop=localField('soltLocalBandStopGHz','本機選定頻帶終點 (GHz；選填)');for(const q of [bandStart,bandStop]){q.type='number';q.step='any';}
 const solrPanel=document.createElement('section');solrPanel.className='analysis-fields';
 const solrTitle=document.createElement('h3');solrTitle.textContent='SOLR / Unknown Thru（本機成熟求解器）';solrPanel.append(solrTitle);
 const solrNote=document.createElement('p');solrNote.textContent='使用上方六個獨立 S1P 已知／實測反射件、實測 Thru 及 DUT；不使用已知 Thru 欄位。相位近似僅用於分支判定，零 Switch Terms 僅為明示研究假設。';solrPanel.append(solrNote);
 const solrField=(id:string,label:string)=>{const l=document.createElement('label'),q=document.createElement('input');q.id=id;q.maxLength=500;l.textContent=label;l.append(q);solrPanel.append(l);return q;};
 const solrSelect=(id:string,label:string)=>{const l=document.createElement('label'),q=document.createElement('select');q.id=id;l.textContent=label;l.append(q);solrPanel.append(l);return q;};
 const phase=solrSelect('solrPhaseEstimate','互易 Thru 相位近似 S2P');
 const swState=solrSelect('solrSwitchState','Switch Terms 狀態');swState.append(new Option('請明示',''),new Option('實測','measured'),new Option('互易元件間接估算','indirect-reciprocal'),new Option('匯入前已處理','resolved-before-import'),new Option('研究假設為零','explicit-zero'));
 const forward=solrSelect('solrSwitchForward','Forward Switch Term S1P'),reverse=solrSelect('solrSwitchReverse','Reverse Switch Term S1P');
 const solrIsolation=solrSelect('solrIsolationState','Isolation 狀態');solrIsolation.append(new Option('請明示',''),new Option('明示為零','explicit-zero'),new Option('匯入前已處理','resolved-before-import'));
 const reciprocalProof=solrField('solrReciprocalEvidence','實體 Thru 互易性依據'),phaseProof=solrField('solrPhaseEvidence','獨立相位近似依據'),switchProof=solrField('solrSwitchEvidence','Switch Terms 量測或處理依據');
 const phaseLimit=solrField('solrPhaseLimit','最大相位近似誤差 (度，0–90 不含端點)'),reciprocityLimit=solrField('solrReciprocityLimit','最大互易性複數 S 誤差');
 for(const q of [phaseLimit,reciprocityLimit]){q.type='number';q.step='any';}
 const solrExport=document.createElement('button');solrExport.id='solrLocalJob';solrExport.type='button';solrExport.textContent='匯出 scikit-rf SOLR 工作檔';solrPanel.append(solrExport);
 const solrStatus=document.createElement('p');solrStatus.id='solrLocalStatus';solrStatus.className='notice';solrPanel.append(solrStatus);local.after(solrPanel);
 const indirect=initIndirectSwitchFields(solrPanel,'solr',access,()=>{solrStatus.textContent='間接估算設定已變更，須重新匯出工作檔';});
 const solrReady=()=>{solrPanel.hidden=reflect.value!=='separate'||standard.value!=='known';forward.disabled=reverse.disabled=swState.value!=='measured';indirect.show(swState.value==='indirect-reciprocal');};
 swState.onchange=solrReady;
 solrExport.onclick=()=>{try{
  if(reflect.value!=='separate'||standard.value!=='known')throw Error('SOLR 需要獨立已知 S1P 反射標準');
  const src=localJobSources(access.sources()),file=(id:string)=>src(select(id).value,oneIds.includes(id)?1:2);
  const number=(q:HTMLInputElement)=>{const v=Number(q.value);if(!q.value.trim()||!Number.isFinite(v)||v<=0)throw Error('Invalid '+q.id);return v;};
  const margin=number(phaseLimit);if(margin>=90)throw Error('SOLR phase limit must be below 90 degrees');
  const state=swState.value,isoState=solrIsolation.value;if(!['measured','indirect-reciprocal','resolved-before-import','explicit-zero'].includes(state)||!['explicit-zero','resolved-before-import'].includes(isoState)||['explicit-zero','indirect-reciprocal'].includes(state)&&isoState!=='explicit-zero')throw Error('Explicit compatible switch and isolation states required');
  if(!!bandStart.value.trim()!==!!bandStop.value.trim())throw Error('頻帶須同時提供起訖值');
  const band=bandStart.value.trim()?{band_hz:[Number(bandStart.value)*1e9,Number(bandStop.value)*1e9]}:{};
  if(band.band_hz&&(!band.band_hz.every(Number.isFinite)||band.band_hz[0]<0||band.band_hz[0]>band.band_hz[1]))throw Error('頻帶起訖值無效');
  if(!['exact','exact-subset'].includes(knownGrid.value))throw Error('Invalid known grid');
  const phaseFile=src(phase.value,2),measuredThru=file('soltMeasuredThru');if(phaseFile.sha256===measuredThru.sha256)throw Error('Phase estimate must not reuse raw Thru bytes');
  const verification=localVerify.checked?{verification:{reference:file('soltVerifyReference'),grid_policy:verifyGrid.value,max_abs_s_error:number(verifyLimit),characterization_evidence:localJobEvidence(verifyProof.value,'independent DUT characterization'),reference_plane_evidence:localJobEvidence(verifyPlaneProof.value,'matching DUT plane')}}:{};
  const job={...band,...verification,method:'solr',known_grid:knownGrid.value,reflect_input:'separate-s1p',n_thrus:1,dut:file('soltDut'),measured_reflect_pairs:pairs.map(p=>p.map(file)),known_reflect_pairs:knownPairs.map(p=>p.map(file)),measured_thrus:[measuredThru],thru_phase_estimate:phaseFile,isolation:{state:isoState},switch_terms:state==='indirect-reciprocal'?indirect.build(src,select('soltDut').value):state==='measured'?{state,forward:src(forward.value,1),reverse:src(reverse.value,1)}:{state},known_standard_evidence:localJobEvidence(knownProof.value,'characterized standard evidence'),reference_plane_evidence:localJobEvidence(planeProof.value,'reference plane evidence'),reciprocal_thru_evidence:localJobEvidence(reciprocalProof.value,'reciprocal Thru evidence'),thru_phase_estimate_evidence:localJobEvidence(phaseProof.value,'phase estimate evidence'),switch_term_evidence:localJobEvidence(switchProof.value,'switch state evidence'),maximum_thru_phase_estimate_error_deg:margin,maximum_thru_reciprocity_error:number(reciprocityLimit)};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'solr-local-job.json');solrStatus.textContent='已匯出 SOLR 工作檔；本機執行 calibration_engine.py，尚未驗收。';
 }catch(e){solrStatus.textContent=(e as Error).message;}};
 const consistencyLimit=localField('soltLocal12TermLimit','SOLT 12-Term 模型一致性最大殘差（選填；非 DUT 精度）');consistencyLimit.type='number';consistencyLimit.step='any';
 const buildNativeJob=()=>{
  if(buttons.some(b=>b.disabled)||standard.value!=='known')throw Error('本機 SOLT 需要完整已知標準件');
  const src=localJobSources(access.sources()),file=(id:string)=>src(select(id).value,oneIds.includes(id)?1:2),sep=reflect.value==='separate';
  if(!!bandStart.value.trim()!==!!bandStop.value.trim())throw Error('頻帶須同時提供起訖值');
  const band=bandStart.value.trim()?{band_hz:[Number(bandStart.value)*1e9,Number(bandStop.value)*1e9]}:{};
  if(band.band_hz&&(!band.band_hz.every(Number.isFinite)||band.band_hz[0]<0||band.band_hz[0]>band.band_hz[1]))throw Error('頻帶起訖值無效');
  const consistency=consistencyLimit.value.trim()?Number(consistencyLimit.value):undefined;
  if(consistency!==undefined&&(!Number.isFinite(consistency)||consistency<=0))throw Error('Explicit positive 12-term consistency tolerance required');
  const common={...band,...(consistency===undefined?{}:{maximum_12term_consistency_error:consistency}),method:'solt',known_grid:knownGrid.value,reflect_input:sep?'separate-s1p':'paired-s2p',n_thrus:1,dut:file('soltDut'),isolation:iso.value==='measured'?{state:'measured',path:file('soltIsolation')}:{state:'explicit-zero'},known_standard_evidence:localJobEvidence(knownProof.value,'characterized standard evidence'),reference_plane_evidence:localJobEvidence(planeProof.value,'reference plane evidence'),directional_measurement_evidence:localJobEvidence(rawProof.value,'directional measurement evidence')};
  const verification=localVerify.checked?{verification:{reference:file('soltVerifyReference'),grid_policy:verifyGrid.value,max_abs_s_error:Number(verifyLimit.value),characterization_evidence:localJobEvidence(verifyProof.value,'independent DUT characterization'),reference_plane_evidence:localJobEvidence(verifyPlaneProof.value,'matching DUT plane')}}:{};
  if(localVerify.checked&&(!verifyLimit.value.trim()||!Number.isFinite(Number(verifyLimit.value))||Number(verifyLimit.value)<=0))throw Error('Explicit DUT verification tolerance required');
  const job=sep?{...common,...verification,measured_reflect_pairs:pairs.map(p=>p.map(file)),known_reflect_pairs:knownPairs.map(p=>p.map(file)),measured_thrus:[file('soltMeasuredThru')],known_thrus:[file('soltKnownThru')]}:{...common,...verification,measured:measuredIds.slice(0,4).map(file),known:knownIds.map(file)};
  return job;
 };
 localExport.onclick=()=>{try{const job=buildNativeJob();download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'solt-local-job.json');status.textContent='本機 SOLT 工作檔已匯出；原始檔 SHA-256 將於求解前核對';}catch(e){status.textContent=(e as Error).message;}};
 const impactLimit=document.createElement('input');impactLimit.type='number';impactLimit.step='any';impactLimit.min='0';impactLimit.id='soltAutomaticImpactLimit';
 const impactLabel=document.createElement('label');impactLabel.textContent='候選模型造成的 DUT 最大複數 S 差異上限（選填；非物理精度）';impactLabel.append(impactLimit);local.append(impactLabel);
 const hybrid=document.createElement('input');hybrid.type='checkbox';hybrid.id='soltAutomaticHybrid';const hybridLabel=document.createElement('label');hybridLabel.textContent='允許混合模式：不合格模型保留原始 SnP 標準件';hybridLabel.append(hybrid);local.append(hybridLabel);
 const minimax=document.createElement('input');minimax.type='checkbox';minimax.id='soltAutomaticMinimax';const minimaxLabel=document.createElement('label');minimaxLabel.textContent='探索反射標準件 minimax 訓練（較慢；選模不使用 DUT）';minimaxLabel.append(minimax);local.append(minimaxLabel);
 const autoSolt=document.createElement('button');autoSolt.type='button';autoSolt.id='soltAutomaticJob';autoSolt.textContent='匯出自動 Cal Kit ＋ SOLT 比較工作檔';local.append(autoSolt);
 autoSolt.onclick=()=>{try{
  const c=buildNativeJob();if(c.reflect_input!=='separate-s1p'||!('known_reflect_pairs' in c)||!c.known_reflect_pairs||!c.measured_reflect_pairs)throw Error('需要獨立 S1P 反射標準件');
  // UI lists Short, Load, Open. The automatic engine explicitly consumes O,S,L.
  const limit=impactLimit.value.trim()?Number(impactLimit.value):undefined;if(limit!==undefined&&(!Number.isFinite(limit)||limit<=0))throw Error('模型影響上限須為正數');
  const order=[2,0,1],solt={...c,...(minimax.checked?{reflection_minimax:true}:{}),...(hybrid.checked?{allow_hybrid:true}:{}),...(limit===undefined?{}:{maximum_model_delta:limit}),known_reflect_pairs:order.map(i=>c.known_reflect_pairs![i]),measured_reflect_pairs:order.map(i=>c.measured_reflect_pairs![i]),candidate_reflect_order:['open','short','load']};
  download(new Blob([JSON.stringify({automatic_solt:true,solt},null,2)],{type:'application/json'}),'automatic-solt-job.json');
  status.textContent='已匯出；本機執行 python tools/run_rf_job.py automatic-solt-job.json。候選模型不取代原始資料基準。';
 }catch(e){status.textContent=(e as Error).message;}};
 // Explicit hybrid standard assignment; all entered values are evaluated
 // by the native comparison against the same source bytes, never refitted.
 const comparePanel=document.createElement('section');comparePanel.className='analysis-fields';
 const heading=document.createElement('h3');heading.textContent='SOLT 原廠係數／原始標準件比較（本機）';comparePanel.append(heading);
 const note=document.createElement('p');note.textContent='獨立 S1P 反射標準件模式；七個角色可分別保留原始 SnP 或指定輸入值工作檔。必須明示獨立 DUT 驗證，不能以同一 Thru 重測代替。';comparePanel.append(note);
 const entryRoles=[...knownPairs.flatMap((pair,i)=>pair.map((id,j)=>({id,role:'known_reflect_pairs_'+i+'_p'+(j+1),kind:['short','load','open'][i],ports:1 as const,label:['Short','Load','Open'][i]+' P'+(j+1)}))),{id:knownIds[3],role:'known_thru_0',kind:'thru',ports:2 as const,label:'Thru'}];
 const budgets=createStandardImpactFields(comparePanel,'soltImpact_');
 const entryJobs=new Map<string,Record<string,unknown>>(),entryMessages=new Map<string,HTMLElement>();
 let entryRevision=0;
 const resetEntries=()=>{entryRevision++;entryJobs.clear();budgets.reset();for(const msg of entryMessages.values())msg.textContent='保留原始資料';};
 for(const r of entryRoles){
  const label=document.createElement('label');label.textContent=r.label+'：VNA 輸入值工作檔（選填）';
  const file=document.createElement('input');file.type='file';file.accept='.json,application/json';file.id='soltEntryJob_'+r.role;label.append(file);comparePanel.append(label);
  const msg=document.createElement('p');msg.textContent='保留原始資料';entryMessages.set(r.role,msg);comparePanel.append(msg);
  const remove=document.createElement('button');remove.type='button';remove.textContent='保留原始 '+r.label;remove.onclick=()=>{entryRevision++;entryJobs.delete(r.role);budgets.reset(r.role);file.value='';msg.textContent='保留原始資料';};comparePanel.append(remove);
  file.onchange=()=>{const f=file.files?.[0];file.value='';if(!f)return;void access.run(async()=>{entryJobs.delete(r.role);budgets.reset(r.role);const token=++entryRevision;try{
   if(f.size>128*1024)throw Error('Entry job exceeds 128 KiB');
   const raw:unknown=JSON.parse(await f.text());if(token!==entryRevision)return;
   if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid entry job');
   const j=raw as Record<string,unknown>,src=j.source;
   if(j.kind!==r.kind||!src||typeof src!=='object'||Array.isArray(src)||!j.entries||typeof j.entries!=='object'||Array.isArray(j.entries))throw Error('Entry job standard kind or fields mismatch');
   const source=localJobSources(access.sources())(select(r.id).value,r.ports);
   if((src as Record<string,unknown>).sha256!==source.sha256||(src as Record<string,unknown>).path!==source.path)throw Error('Entry job original standard SHA or filename mismatch');
   entryJobs.set(r.role,j);budgets.enable(r.role);msg.textContent='已載入輸入值工作檔，尚未驗收';
  }catch(e){if(token===entryRevision)msg.textContent=(e as Error).message;}});};
  budgets.add(r.role,r.label);
 }
 const comparisonLimit=document.createElement('input');comparisonLimit.type='number';comparisonLimit.step='any';comparisonLimit.id='soltEntryComparisonLimit';const cl=document.createElement('label');cl.textContent='相較原始標準件校正最大複數差異門檻';cl.append(comparisonLimit);comparePanel.append(cl);
 const comparisonExport=document.createElement('button');comparisonExport.type='button';comparisonExport.id='soltEntryComparisonJob';comparisonExport.textContent='匯出 SOLT 校正比較工作檔';comparePanel.append(comparisonExport);
 const comparisonStatus=document.createElement('p');comparisonStatus.id='soltEntryComparisonStatus';comparisonStatus.className='notice';comparePanel.append(comparisonStatus);local.after(comparePanel);
 comparisonExport.onclick=()=>{try{
  if(reflect.value!=='separate'||standard.value!=='known'||!localVerify.checked)throw Error('需要獨立 S1P 已知標準件模式與獨立 DUT 驗證');
  if(!entryJobs.size)throw Error('至少選擇一個輸入值工作檔');
  const calibration=buildNativeJob(),limit=Number(comparisonLimit.value);
  if(!comparisonLimit.value.trim()||!Number.isFinite(limit)||limit<=0)throw Error('Invalid comparison tolerance');
  const fits:Record<string,unknown>={},retained:string[]=[];
  for(const r of entryRoles){const j=entryJobs.get(r.role);if(!j){retained.push(r.role);continue;}
   const source=localJobSources(access.sources())(select(r.id).value,r.ports),prior=j.source as Record<string,unknown>;
   if(prior.sha256!==source.sha256||prior.path!==source.path)throw Error('Entry job original source changed');
   fits[r.role]=j;
  }
  download(new Blob([JSON.stringify({calibration,fits,data_based_roles:retained,max_calibration_delta:limit,...budgets.build(fits)},null,2)],{type:'application/json'}),'solt-entry-comparison-job.json');
  comparisonStatus.textContent='已匯出；與原始 SnP 放在同一資料夾，執行 tools/compare_kit_calibration.py；尚未驗收。';
 }catch(e){comparisonStatus.textContent=(e as Error).message;}};

 let signature='',revision=0;const cache=new SoltResultCache();
 function ready(){
  const sep=reflect.value==='separate',validMode=sep||reflect.value==='paired';
  // Separate S1P mode deliberately requires characterized reference files.
  (standard.querySelector('option[value="ideal"]') as HTMLOptionElement).disabled=sep;
  if(sep&&standard.value==='ideal')standard.value='';
  const required=[...(sep?pairs.flat():measuredIds.slice(0,3)),...measuredIds.slice(3),...(standard.value==='known'?[...(sep?knownPairs.flat():knownIds.slice(0,3)),knownIds[3]]:[]),...(iso.value==='measured'?['soltIsolation']:[])];
  for(const id of measuredIds.slice(0,3))get(id+'Field').hidden=sep;
  for(const id of knownIds.slice(0,3))get(id+'Field').hidden=sep||standard.value!=='known';
  get(knownIds[3]+'Field').hidden=standard.value!=='known';
  for(const id of pairs.flat())get(id+'Field').hidden=!sep;
  for(const id of knownPairs.flat())get(id+'Field').hidden=!sep||standard.value!=='known';
  get('soltKnownGridField').hidden=standard.value!=='known';
  kitPanel.hidden=!sep;
  kitSave.disabled=kitIds.some(id=>access.sources().some(s=>s.id===select(id).value&&s.name.startsWith('CalKit-model-')))||!sep||standard.value!=='known'||!['exact','exact-subset'].includes(knownGrid.value)||!kitPlane.value.trim()||kitIds.some(id=>!select(id).value);
  get('soltIsolationField').hidden=iso.value!=='measured';
  for(const b of buttons)b.disabled=!validMode||(standard.value==='known'&&!['exact','exact-subset'].includes(knownGrid.value))||(sep?standard.value!=='known':!['ideal','known'].includes(standard.value))||!['measured','explicit-zero'].includes(iso.value)||required.some(id=>!select(id).value);
  calculate.disabled=buttons.some(b=>b.disabled);coverageCheck.disabled=calculate.disabled;batchRun.disabled=calculate.disabled||!batchSources.selectedOptions.length||batchSources.selectedOptions.length>15;
  localExport.disabled=measuredPolicy()!=='exact'||standard.value!=='known'||buttons.some(b=>b.disabled);
  solrReady();comparePanel.hidden=!sep||standard.value!=='known';comparisonExport.disabled=autoSolt.disabled=impactLimit.disabled=hybrid.disabled=minimax.disabled=localExport.disabled||!sep;
  verifyButton.disabled=buttons.some(b=>b.disabled)||!verifySource.value||!verifyLimit.value.trim()||!Number.isFinite(Number(verifyLimit.value))||Number(verifyLimit.value)<=0;
 }
 for(const s of [...sources,standard,iso,reflect,knownGrid,measuredGrid])s.onchange=()=>{revision++;cache.clear();invalidatePreview();coverageCreate.disabled=true;coverageStatus.textContent='設定已變更；請重新檢查涵蓋';if(kitIds.includes(s.id)||s===reflect||s===standard)resetEntries();status.textContent='設定已變更；匯出時重新校正';kitStatus.textContent='設定已變更；儲存前重新驗證標準件';ready();};
 batchSources.onchange=()=>{revision++;invalidatePreview();ready();};
 verifySource.onchange=verifyGrid.onchange=verifyLimit.oninput=()=>{revision++;verificationView.replaceChildren();ready();};
 kitPlane.oninput=()=>{revision++;cache.clear();invalidatePreview();kitStatus.textContent='參考平面註記已變更';ready();};
 const net=(id:string)=>{const n=access.lookup(select(id).value)?.net;if(!n||n.ports!==(oneIds.includes(id)?1:2))throw Error('請選擇有效來源：'+id);return n;};
 const coverageInputs=()=>{
  if(coverageCheck.disabled)throw Error('請完成 SOLT 設定');
  const sep=reflect.value==='separate';
  const fields=[...(sep?pairs.flat():measuredIds.slice(0,3)),measuredIds[3],...(standard.value==='known'?[...(sep?knownPairs.flat():knownIds.slice(0,3)),knownIds[3]]:[]),...(iso.value==='measured'?['soltIsolation']:[])];
  return {dut:net('soltDut'),standards:fields.map(role=>({role,network:net(role)}))};
 };
 let coverageKey='';
 const key=(q:ReturnType<typeof coverageInputs>)=>JSON.stringify([q.dut.sourceId,...q.standards.map(s=>[s.role,s.network.sourceId])]);
 coverageCheck.onclick=()=>{coverageCreate.disabled=true;try{const input=coverageInputs(),q=planSoltExactCoverage(input.dut,input.standards);coverageKey=key(input);coverageStatus.textContent='共同 '+q.covered+' / '+q.total+' 個精確頻點，未涵蓋 '+q.omitted+'。'+(q.covered?'範圍 '+(q.minHz!/1e9).toPrecision(8)+' – '+(q.maxHz!/1e9).toPrecision(8)+' GHz；':'')+q.roles.filter(r=>r.missing).map(r=>r.role+': '+r.missing+' 點').join('；');coverageCreate.disabled=!q.covered||!q.omitted||q.covered>50000;}catch(e){coverageStatus.textContent=String(e);}};
 coverageCreate.onclick=()=>void access.run(async()=>{try{
  if(coverageCreate.disabled)throw Error('請先檢查及確認部分涵蓋');
  const input=coverageInputs();if(key(input)!==coverageKey)throw Error('來源已變更；請重新檢查');const {network,coverage}=copySoltCoverageDut(input.dut,input.standards);coverageCreate.disabled=true;
  const text='! RF Studio original exact-frequency DUT subset; no interpolation: '+JSON.stringify({originalSourceSha256:input.dut.sourceId,originalPoints:coverage.total,retainedPoints:coverage.covered,omittedPoints:coverage.omitted,calibrationSources:coverage.roles.map(r=>({role:r.role,sha256:r.sourceId}))})+'\n'+writeTouchstone(network);
  const ids=await access.importKitModels([{name:'SOLT-exact-subset-'+input.dut.sourceId.slice(0,12)+'.s2p',text}]);if(ids.length!==1||!Array.from(select('soltDut').options).some(o=>o.value===ids[0]))throw Error('新 DUT 匯入未完整提交');
  select('soltDut').value=ids[0];measuredGrid.value='exact-subset';if(standard.value==='known')knownGrid.value='exact-subset';revision++;cache.clear();invalidatePreview();ready();coverageStatus.textContent='已選取 '+coverage.covered+' / '+coverage.total+' 個原始精確頻點的新 DUT；原始檔保留。請執行校正。';
 }catch(e){coverageStatus.textContent=String(e);}});
 kitSave.onclick=()=>void access.run(async()=>{
  try{
   if(kitSave.disabled||knownGrid.value!=='exact'&&knownGrid.value!=='exact-subset')throw Error('請完成 Data-based Cal Kit 設定');
   const q=createDataBasedKit(kitIds.map(id=>net(id)),knownGrid.value,kitPlane.value);
   download(new Blob([JSON.stringify(q,null,2)],{type:'application/json'}),'rf-studio-data-based-cal-kit.json');
   kitStatus.textContent='已儲存 7 個標準件角色；共通精確頻點 '+q.commonExactPoints+'；非校正資格認證';
  }catch(e){kitStatus.textContent=(e as Error).message;}
 });
 // Transfer a single characterized OSLT set to BOTH ports only after the
 // caller has obtained explicit confirmation. Measured inputs and isolation
 // are never populated or altered here.
 const modelSource=(id:string)=>access.sources().some(s=>s.id===id&&s.name.startsWith('CalKit-model-'));
 let mixedSources:ReadonlyMap<string,string>|undefined,mixedThru:string|undefined;
 const sourceKind=(id:string)=>modelSource(id)?'candidate-model':mixedSources?.get(id)===id?(id===mixedThru?'original-characterized-thru':'original-characterized-reflection'):'unclassified-data';
 const sourceOrigin=(id:string)=>mixedSources?.get(id)??null;
 const assignKit=(ids:readonly string[],plane:string,mode:"original"|"model"|"mixed"|"hybrid",originalIds?:readonly string[])=>{
  if(![4,7].includes(ids.length)||ids.length===4&&new Set(ids).size!==4||!plane.trim())throw Error('需要完整 OSLT 與參考平面');
  const [o,s,l,t]=ids,ordered=ids.length===7?[...ids]:[s,s,l,l,o,o,t],networks=ordered.map(id=>{const n=access.lookup(id)?.net;if(!n)throw Error('標準件已不存在');return n;});
  const note=(mode==='hybrid'?'混合：候選係數模型及原始表徵 SnP（非物理資格）｜':mode==='mixed'?'OSL 候選模型＋原始 Thru｜':mode==='model'?'候選係數模型（非原始量測）｜':'原始表徵 SnP｜')+plane.trim();
  const manifest=createDataBasedKit(networks,'exact-subset',note);
  if(mode==='mixed'&&(!ordered.slice(0,6).every(modelSource)||modelSource(ordered[6])||originalIds?.length!==4||originalIds[3]!==ordered[6]))throw Error('混合 SOLT 須保留原始 Thru');
  if(mode==='hybrid'&&(ids.length!==7||originalIds?.length!==7||originalIds.some(modelSource)||!ids.some(modelSource)||ids.every(modelSource)||ids.some((id,i)=>modelSource(id)?id===originalIds[i]:id!==originalIds[i])))throw Error('混合 SOLT 角色來源不一致');
  if(networks.some((n,i)=>!Array.from(select(kitIds[i]).options).some(option=>option.value===n.sourceId)))throw Error('未載入全部標準件');
  mixedSources=mode==='mixed'||mode==='hybrid'?new Map(ids.map((id,i)=>[id,originalIds![i]])):undefined;
  mixedThru=mixedSources?ordered[6]:undefined;
  reflect.value='separate';standard.value='known';knownGrid.value='exact-subset';kitPlane.value=note;
  for(let i=0;i<kitIds.length;i++)select(kitIds[i]).value=networks[i].sourceId;
  revision++;cache.clear();invalidatePreview();coverageCreate.disabled=true;coverageStatus.textContent='標準件已變更；請重新檢查涵蓋';resetEntries();ready();
  status.textContent='已套用'+(mode==='hybrid'?'混合標準件':mode==='mixed'?'OSL 候選模型＋原始 Thru':mode==='model'?'候選模型':'原始表徵')+'；請自行選擇兩埠原始量測、DUT 與 Isolation 後執行校正。';
  kitStatus.textContent='已指派 7 角色；共通精確頻點 '+manifest.commonExactPoints+'；物理資格未建立。';
 };
 kitRestore.onchange=()=>{
  const file=kitRestore.files?.[0];kitRestore.value='';if(!file)return;
  void access.run(async()=>{try{
   if(file.size>64*1024)throw Error('Cal Kit JSON exceeds 64 KiB');
   const {manifest:q,networks}=restoreDataBasedKit(JSON.parse(await file.text()),id=>access.lookup(id)?.net);
   // Validate every dropdown before changing any selection.
   if(networks.some((n,i)=>!Array.from(select(kitIds[i]).options).some(o=>o.value===n.sourceId)))throw Error('請先匯入全部原始已知標準件');
   mixedSources=undefined;mixedThru=undefined;reflect.value='separate';standard.value='known';knownGrid.value=q.knownGrid;kitPlane.value=q.referencePlane;
   for(let i=0;i<kitIds.length;i++)select(kitIds[i]).value=networks[i].sourceId;
   revision++;cache.clear();invalidatePreview();coverageCreate.disabled=true;coverageStatus.textContent='標準件已變更；請重新檢查涵蓋';resetEntries();ready();status.textContent='已還原已知特性；量測與 Isolation 未變更，請確認後重新校正';
   kitStatus.textContent='已還原 7 個標準件角色；共通精確頻點 '+q.commonExactPoints+'；已重新核對來源及網格';
  }catch(e){kitStatus.textContent=(e as Error).message;}});
 };
 async function run(format:'csv'|'s2p'|'compare'|'verify'|'preview'){
  try{
   const token=++revision;
   if(format==='verify'&&verifyButton.disabled)throw Error('Explicit independent reference and tolerance required');
   if(buttons.some(b=>b.disabled))throw Error('請完成 SOLT 設定');
   if(!['paired','separate'].includes(reflect.value)||standard.value!=='ideal'&&standard.value!=='known'||iso.value!=='measured'&&iso.value!=='explicit-zero')throw Error('SOLT 模式須明示');
   const verify=(dut:NonNullable<ParsedView['net']>,rows:readonly SoltRow[],provenance:string,calibrationIds:readonly string[])=>{const ref=access.lookup(verifySource.value)?.net;if(!ref||calibrationIds.includes(ref.sourceId))throw Error('Verification reference must be distinct from all calibration measurements and standards');const q=soltVerificationCsv(dut,rows,ref,Number(verifyLimit.value),provenance,verifyGrid.value as 'exact'|'exact-overlap');verificationView.replaceChildren();const table=document.createElement('table'),h=table.createTHead().insertRow();for(const name of ['S 參數','有效點數','最大 |ΔS|','RMS |ΔS|']){const th=document.createElement('th');th.textContent=name;h.append(th);}const body=table.createTBody();for(const a of q.elementStats){const row=body.insertRow();for(const v of [a.label,String(a.count),a.max?.toPrecision(8)??'—',a.rms?.toPrecision(8)??'—'])row.insertCell().textContent=v;}const errorPlot:Plot={id:'solt-independent-error',title:'SOLT 獨立參考誤差 |ΔS|',kind:'xy',grid:'z',traces:[],markers:[]};const curves:Curve[]=q.elementStats.map((a,j)=>({id:a.label,name:a.label,color:['#315d89','#b45309','#16835d','#8967b6'][j],xLabel:'Frequency (GHz)',yLabel:'|ΔS|',points:q.errorRows.map(p=>({x:p.hz/1e9,y:p.errors?.[j]??NaN}))}));curves.push({id:'limit',name:'容許誤差',color:'#777777',xLabel:'Frequency (GHz)',yLabel:'|ΔS|',points:q.errorRows.map(p=>({x:p.hz/1e9,y:Number(verifyLimit.value)}))});const host=document.createElement('div');host.innerHTML=renderPlot(errorPlot,curves);verificationView.append(table,host);download(new Blob(['\ufeff',q.csv],{type:'text/csv;charset=utf-8'}),'solt-independent-verification.csv');status.textContent=(q.accepted?'PASS':q.overlapAccepted?'PARTIAL PASS — exact overlap only':'FAIL')+' | independent reference comparison | '+q.valid+'/'+q.compared+' valid compared / '+rows.length+' total points | max |ΔS| '+(q.maxError??'—')+' | not uncertainty certification';};
   if(reflect.value==='separate'){
    if(knownGrid.value!=='exact'&&knownGrid.value!=='exact-subset')throw Error('請選擇有效已知標準頻率網格策略');
    if(standard.value!=='known')throw Error('Separate S1P requires characterized known standards');
    const dut=net('soltDut'),input:SeparateSoltSelection={measuredGrid:measuredPolicy(),knownGrid:knownGrid.value,known:knownPairs.map(p=>[net(p[0]),net(p[1])]),measured:pairs.map(p=>[net(p[0]),net(p[1])]),knownThru:net('soltKnownThru'),measuredThru:net('soltMeasuredThru'),duts:[dut],isolation:iso.value==='measured'?{kind:'measured',network:net('soltIsolation')}:{kind:'explicit-zero'}};
    const provenance=JSON.stringify({mode:'separate-s1p',standardMode:'known',knownGrid:input.knownGrid,measuredGrid:input.measuredGrid,measuredSourcePoints:input.measured.map(n=>n.map(q=>q.freqHz.length)),knownSourcePoints:input.known.map(p=>p.map(n=>n.freqHz.length)),knownThruSourcePoints:input.knownThru.freqHz.length,targetPoints:dut.freqHz.length,referencePlaneNote:kitPlane.value.trim()||null,order:['short','load','open'],portOrder:[1,2],known:input.known.map(p=>p.map(n=>n.sourceId)),measured:input.measured.map(p=>p.map(n=>n.sourceId)),knownThru:input.knownThru.sourceId,knownSourceKind:input.known.map(pair=>pair.map(n=>sourceKind(n.sourceId))),knownSourceOrigin:input.known.map(pair=>pair.map(n=>sourceOrigin(n.sourceId))),knownThruSourceKind:sourceKind(input.knownThru.sourceId),measuredThru:input.measuredThru.sourceId,dut:dut.sourceId,isolation:input.isolation.kind,isolationSource:input.isolation.kind==='measured'?input.isolation.network.sourceId:null,qualification:'engineering research; not physical accuracy certification'});
    let rows=cache.lookupSeparate(input);const reused=rows!==undefined;
    if(!rows){const fresh:SoltRow[]=[];let last=performance.now();for(const q of calibrateSeparateSoltBatch(input)){fresh.push(q.rows[0]);if(performance.now()-last>=16){status.textContent='SOLT '+fresh.length+' / '+dut.freqHz.length;await new Promise<void>(resolve=>setTimeout(resolve,0));if(token!==revision)return;last=performance.now();}}rows=cache.rememberSeparate(input,fresh);}
    if(token!==revision)return;if(format==='verify'){verify(dut,rows,provenance,[...input.known.flat(),...input.measured.flat(),input.knownThru,input.measuredThru,...(input.isolation.kind==='measured'?[input.isolation.network]:[])].map(n=>n.sourceId));return;}
    if(format==='preview'){showResult(dut,rows);status.textContent='SOLT 計算完成，可比較校正前後結果';return;}
    const invalid=rows.filter(q=>q.status==='invalid').length;
    const result=format==='s2p'?soltTouchstone(dut,rows,provenance):format==='csv'?soltDiagnosticCsv(dut,rows,provenance):soltComparisonCsv(dut,rows);
    download(new Blob([format==='s2p'?'':'\ufeff',result],{type:format==='s2p'?'text/plain':'text/csv;charset=utf-8'}),format==='s2p'?'solt-corrected.s2p':format==='csv'?'solt-diagnostics.csv':'solt-before-after.csv');
    status.textContent='Separate S1P SOLT 已匯出 '+rows.length+' 頻點；無效 '+invalid+' | '+(reused?'Result Cache hit':'Calculated');return;
   }
   const input:SoltInputs={measuredGrid:measuredPolicy(),standardMode:standard.value,knownGrid:standard.value==='known'?knownGrid.value as 'exact'|'exact-subset':'exact',measured:measuredIds.slice(0,3).map(id=>net(id)),measuredThru:net(measuredIds[3]),dut:net(measuredIds[4]),known:standard.value==='known'?knownIds.slice(0,3).map(id=>net(id)):undefined,knownThru:standard.value==='known'?net(knownIds[3]):undefined,isolation:iso.value==='measured'?{kind:'measured',network:net('soltIsolation')}:{kind:'explicit-zero'}};
   const provenance=JSON.stringify({mode:'two-port',standardMode:input.standardMode,knownGrid:input.knownGrid,measuredGrid:input.measuredGrid,measuredSourcePoints:input.measured.map(n=>n.freqHz.length),knownSourcePoints:input.known?.map(n=>n.freqHz.length)??null,knownThruSourcePoints:input.knownThru?.freqHz.length??null,targetPoints:input.dut.freqHz.length,isolation:input.isolation.kind,isolationSource:input.isolation.kind==='measured'?input.isolation.network.sourceId:null,measured:input.measured.map(n=>n.sourceId),measuredThru:input.measuredThru.sourceId,dut:input.dut.sourceId,known:input.known?.map(n=>n.sourceId)??null,knownThru:input.knownThru?.sourceId??null});
   // Reuse only exactly identical immutable inputs. A cache miss keeps the
   // existing chunked solve and all validation; a hit skips model allocation.
   let rows=cache.lookup(input);const reused=rows!==undefined;
   if(!rows){const selection=prepareSolt(input),fresh:SoltRow[]=[];let last=performance.now();for(const q of calibrateSolt(selection)){fresh.push(q);if(performance.now()-last>=16){status.textContent='SOLT '+fresh.length+' / '+selection.dut.freqHz.length;await new Promise<void>(resolve=>setTimeout(resolve,0));if(token!==revision)return;last=performance.now();}}rows=cache.remember(input,fresh);}
   if(token!==revision)return;if(format==='verify'){verify(input.dut,rows,provenance,[...input.measured,...(input.known??[]),input.measuredThru,...(input.knownThru?[input.knownThru]:[]),...(input.isolation.kind==='measured'?[input.isolation.network]:[])].map(n=>n.sourceId));return;}
   if(format==='preview'){showResult(input.dut,rows);status.textContent='SOLT 計算完成，可比較校正前後結果';return;}
   const invalid=rows.reduce((n,q)=>n+(q.status==='invalid'?1:0),0);
   const result=format==='s2p'?soltTouchstone(input.dut,rows,provenance):format==='csv'?soltDiagnosticCsv(input.dut,rows,provenance):soltComparisonCsv(input.dut,rows);
   download(new Blob([format==='s2p'?'':'\ufeff',result],{type:format==='s2p'?'text/plain':'text/csv;charset=utf-8'}),format==='s2p'?'solt-corrected.s2p':format==='csv'?'solt-diagnostics.csv':'solt-before-after.csv');
   status.textContent='SOLT 已匯出 '+rows.length+' 頻點；無效 '+invalid+'（未補值） | '+(reused?'Result Cache hit':'Calculated');
  }catch(e){status.textContent=(e as Error).message;}
 }
 batchRun.onclick=()=>void access.run(async()=>{const token=++revision;invalidatePreview();try{
  if(batchRun.disabled)throw Error('請選擇主 DUT 與至少一個額外 DUT');const primary=net('soltDut'),duts=[primary,...Array.from(batchSources.selectedOptions,o=>{const n=access.lookup(o.value)?.net;if(!n||n.ports!==2)throw Error('無效批次 DUT');return n;})];if(new Set(duts.map(n=>n.sourceId)).size!==duts.length||duts.length>16||duts.length*primary.freqHz.length>200000)throw Error('DUT 不可重複，批次最多 16 組及 200000 個 DUT 頻點');
  const isolation=iso.value==='measured'?{kind:'measured' as const,network:net('soltIsolation')}:{kind:'explicit-zero' as const};const grid=knownGrid.value as 'exact'|'exact-subset';
  const separate=reflect.value==='separate';const selection=separate?{measuredGrid:measuredPolicy(),knownGrid:grid,known:knownPairs.map(p=>[net(p[0]),net(p[1])] as const),measured:pairs.map(p=>[net(p[0]),net(p[1])] as const),knownThru:net('soltKnownThru'),measuredThru:net('soltMeasuredThru'),duts,isolation}:undefined;
  const paired=separate?undefined:prepareSolt({measuredGrid:measuredPolicy(),standardMode:standard.value as 'known'|'ideal',knownGrid:standard.value==='known'?grid:'exact',measured:measuredIds.slice(0,3).map(net),measuredThru:net('soltMeasuredThru'),dut:primary,known:standard.value==='known'?knownIds.slice(0,3).map(net):undefined,knownThru:standard.value==='known'?net('soltKnownThru'):undefined,isolation});
  const knownSources=selection?[...selection.known.flat(),selection.knownThru]:[...paired!.known,paired!.knownThru];if(duts.some(n=>knownSources.some(k=>k.sourceId===n.sourceId)))throw Error('已知校正標準不能當作批次 DUT');const rows=duts.map(()=>[] as SoltRow[]),iterator=selection?calibrateSeparateSoltBatch(selection):calibrateSoltBatch({...paired!,duts});let last=performance.now(),count=0;
  for(const q of iterator){q.rows.forEach((v,i)=>rows[i].push(v));count++;if(performance.now()-last>=16){status.textContent='批次 SOLT '+count+' / '+primary.freqHz.length;await new Promise<void>(r=>setTimeout(r,0));if(token!==revision)return;last=performance.now();}}
  if(token!==revision)return;const standards=selection??paired!;const provenanceBase={mode:separate?'separate-s1p':'paired',standardMode:standard.value,knownGrid:standards.knownGrid,measuredGrid:standards.measuredGrid,known:selection?selection.known.map(p=>p.map(n=>n.sourceId)):paired!.known.map(n=>n.sourceId),measured:selection?selection.measured.map(p=>p.map(n=>n.sourceId)):paired!.measured.map(n=>n.sourceId),knownThru:standards.knownThru.sourceId,knownSourceKind:selection?.known.map(pair=>pair.map(n=>sourceKind(n.sourceId))),knownSourceOrigin:selection?.known.map(pair=>pair.map(n=>sourceOrigin(n.sourceId))),knownThruSourceKind:sourceKind(standards.knownThru.sourceId),measuredThru:standards.measuredThru.sourceId,isolation:isolation.kind,isolationSource:isolation.kind==='measured'?isolation.network.sourceId:null,referencePlaneNote:kitPlane.value.trim()||null,scope:'same calibration, distinct DUT sources; numerical correction, not physical qualification'};
  const excluded=new Set([...duts.map(n=>n.sourceId),...knownSources.map(n=>n.sourceId),...standards.measured.flat().map(n=>n.sourceId),standards.measuredThru.sourceId,...(isolation.kind==='measured'?[isolation.network.sourceId]:[])]);
  const references:HTMLSelectElement[]=[],verdictCells:HTMLTableCellElement[]=[],details:HTMLButtonElement[]=[];
  const table=document.createElement('table'),head=table.createTHead().insertRow();for(const label of ['DUT','有效頻點','操作','獨立參考 S2P','驗證結果']){const th=document.createElement('th');th.textContent=label;head.append(th);}const body=table.createTBody();
  duts.forEach((dut,i)=>{const result=rows[i],valid=result.filter(q=>q.status==='ok').length,source=access.sources().find(s=>s.id===dut.sourceId),row=body.insertRow();row.insertCell().textContent=source?sourceLabel(source):dut.sourceId;row.insertCell().textContent=valid+' / '+result.length;const actions=row.insertCell(),provenance=JSON.stringify({...provenanceBase,dut:dut.sourceId,batchDuts:duts.map(n=>n.sourceId)});const action=(label:string,id:string,fn:()=>void)=>{const b=document.createElement('button');b.type='button';b.id=id;b.textContent=label;b.onclick=()=>{if(token!==revision)return;try{fn();}catch(e){status.textContent=String(e);}};actions.append(b);return b;};action('校正前後','soltBatchPlot'+i,()=>showResult(dut,result));action('CSV','soltBatchCsv'+i,()=>download(new Blob(['\ufeff',soltDiagnosticCsv(dut,result,provenance)],{type:'text/csv;charset=utf-8'}),'solt-batch-'+(i+1)+'.csv'));action('S2P','soltBatchS2p'+i,()=>download(new Blob([soltTouchstone(dut,result,provenance)],{type:'text/plain'}),'solt-batch-'+(i+1)+'.s2p')).disabled=valid!==result.length;
   const ref=document.createElement('select');ref.id='soltBatchReference'+i;ref.setAttribute('aria-label','DUT '+(i+1)+' 獨立參考');ref.append(new Option('選擇獨立參考',''));for(const s of access.sources().filter(s=>!excluded.has(s.id)&&access.lookup(s.id)?.net?.ports===2))ref.append(new Option(sourceLabel(s),s.id));references.push(ref);row.insertCell().append(ref);verdictCells.push(row.insertCell());
   const detail=action('驗證 CSV','soltBatchVerificationDetail'+i,()=>{const v=batchVerification?.results[i].comparison;if(!v)throw Error('請先驗證');download(new Blob(['\ufeff',v.csv],{type:'text/csv;charset=utf-8'}),'solt-batch-verification-'+(i+1)+'.csv');});detail.disabled=true;details.push(detail);
  });
  let batchVerification:ReturnType<typeof verifySoltBatch>|undefined;
  const verification=document.createElement('fieldset');verification.className='analysis-fields';const title=document.createElement('legend');title.textContent='批次獨立參考驗證';verification.append(title);
  const gridPolicy=document.createElement('select');gridPolicy.id='soltBatchVerifyGrid';gridPolicy.append(new Option('完整精確頻率','exact'),new Option('僅共同精確頻點（部分）','exact-overlap'));
  const tolerance=document.createElement('input');tolerance.id='soltBatchVerifyTolerance';tolerance.type='number';tolerance.step='any';const evidence=document.createElement('input');evidence.id='soltBatchVerifyEvidence';evidence.maxLength=500;
  for(const [label,el] of [['頻率比對策略',gridPolicy],['複數 S 參數最大容許差',tolerance],['獨立參考與相同參考面證據',evidence]] as const){const l=document.createElement('label');l.textContent=label;l.append(el);verification.append(l);}
  const verify=document.createElement('button'),exportSummary=document.createElement('button'),message=document.createElement('output');verify.type=exportSummary.type='button';verify.id='soltBatchVerifyRun';verify.textContent='驗證全部 DUT';exportSummary.id='soltBatchVerifySummary';exportSummary.textContent='匯出批次驗證摘要 CSV';exportSummary.disabled=true;message.id='soltBatchVerifyStatus';
  const matrix=document.createElement('table'),saveMatrix=document.createElement('button');
  matrix.id='soltResidualMatrix';saveMatrix.type='button';saveMatrix.textContent='逐項誤差 CSV';saveMatrix.disabled=true;
  const ranges=document.createElement('textarea'),bandTable=document.createElement('table'),saveBands=document.createElement('button');
  ranges.id='soltVerifyBands';ranges.placeholder='留白使用全頻段';bandTable.id='soltBandResults';
  const bandLabel=document.createElement('label');bandLabel.textContent='分頻段明細（Hz，每行起點,終點，含端點，最多 16 段）。依相鄰量測點統計，不改變整組判定。';bandLabel.append(ranges);verification.append(bandLabel);
  saveBands.type='button';saveBands.id='soltBandJson';saveBands.textContent='下載完整頻段 JSON';saveBands.disabled=true;
  const audit=document.createElement('details'),legend=document.createElement('summary'),findings=document.createElement('div');
  legend.textContent='獨立實體 DUT 證據檢查';audit.append(legend);findings.id='soltAuditFindings';
  const field=(parent:HTMLElement,id:string,title:string)=>{
   const label=document.createElement('label'),el=document.createElement('input');el.maxLength=200;el.id=id;
   label.textContent=title;label.append(el);parent.append(label);return el;
  };
  const plane=field(audit,'soltAuditPlane','校正參考面識別碼');
  plane.value=provenanceBase.referencePlaneNote??'';
  const records=duts.map((_,i)=>{
   const row=document.createElement('fieldset'),caption=document.createElement('legend'),kind=document.createElement('select');
   caption.textContent='DUT '+(i+1);kind.id='soltAuditKind'+i;kind.setAttribute('aria-label',caption.textContent+' 參考來源');
   kind.append(new Option('未分類','unknown'),new Option('數值解或同件重測','repeat'),new Option('獨立量測表徵','independent'));
   row.append(caption,kind);audit.append(row);
   const input=(key:string,name:string)=>field(row,'soltAudit'+key+i,name);
   const serial=input('Serial','DUT 實體編號'),referenceSerial=input('Reference','參考檔對應實體編號'),a=input('Plane','DUT 參考面'),b=input('RefPlane','獨立參考面'),record=input('Record','獨立量測紀錄編號');
   return ()=>({serial:serial.value.trim(),referenceSerial:referenceSerial.value.trim(),plane:a.value.trim(),referencePlane:b.value.trim(),record:record.value.trim(),kind:kind.value});
  });
  verification.append(audit,findings);
  const clearVerification=()=>{findings.replaceChildren();bandTable.replaceChildren();saveBands.disabled=true;saveBands.onclick=null;matrix.replaceChildren();saveMatrix.disabled=true;batchVerification=undefined;exportSummary.disabled=true;message.textContent='';verdictCells.forEach(c=>c.textContent='—');details.forEach(d=>d.disabled=true);};
  for(const f of [...references,gridPolicy,tolerance,evidence,ranges,audit])f.addEventListener('input',clearVerification);
  verify.onclick=()=>{clearVerification();if(token!==revision){message.textContent='校正已變更，請重新執行批次';return;}try{
   if(references.some(r=>!r.value)||!tolerance.value.trim())throw Error('請為所有 DUT 選擇參考及明示容許值');
   const entries=duts.map((dut,i)=>{const reference=access.lookup(references[i].value)?.net;if(!reference)throw Error('參考已不存在');return {dut,rows:rows[i],reference,provenance:JSON.stringify({...provenanceBase,dut:dut.sourceId,batchDuts:duts.map(n=>n.sourceId)})};});
   const requested=parseResidualBands(ranges.value,rows[0][0].frequencyHz,rows[0][rows[0].length-1].frequencyHz);
   batchVerification=verifySoltBatch(entries,[...excluded],tolerance.valueAsNumber,gridPolicy.value as 'exact'|'exact-overlap',evidence.value);
   batchVerification.results.forEach((r,i)=>{verdictCells[i].textContent=r.verdict+'｜'+(r.comparison?r.comparison.valid+'/'+r.total+'；Max '+(r.comparison.maxError?.toPrecision(7)??'—'):r.diagnostic);details[i].disabled=!r.comparison;});
   const header=['DUT','S 參數','有效點','總點數','最大 |ΔS|','最大誤差 Hz','RMS |ΔS|','超限點','容許值','整組判定'];
   const head=matrix.createTHead().insertRow(),lines=[header.join(',')],tbody=matrix.createTBody();
   for(const label of header){const th=document.createElement('th');th.textContent=label;head.append(th);}
   batchVerification.results.forEach((r,i)=>{
    const q=r.comparison;if(!q)return;
    q.elementStats.forEach((a,j)=>{
     let worst:number|null=null,failed=0;
     for(const sample of q.errorRows){if(!sample.errors)continue;
      if(worst===null&&sample.errors[j]===a.max)worst=sample.hz;
      if(sample.errors[j]>tolerance.valueAsNumber)failed++;
     }
     const values=[i+1,a.label,a.count,r.total,a.max,worst,a.rms,a.count?failed:null,tolerance.valueAsNumber,r.verdict];
     lines.push(values.join(','));const row=tbody.insertRow();
     for(const v of values)row.insertCell().textContent=v===null?'—':String(v);
    });
   });
   const bandBody=bandTable.createTBody(),bandHead=bandTable.createTHead().insertRow();
   for(const name of ['DUT','頻段 Hz','有效／總點','超限點','連續超限區段 Hz（前 5 段）','頻段判定']){
    const cell=document.createElement('th');cell.textContent=name;bandHead.append(cell);
   }
   const devices=batchVerification.results.map((r,i)=>{
    const bands=r.comparison?residualBands(r.comparison.errorRows,requested,tolerance.valueAsNumber):[];
    for(const b of bands){
     const tr=bandBody.insertRow();
     const runs=b.runs.slice(0,5).map(v=>v.startHz+'–'+v.endHz+' ('+v.parameter+' @ '+v.peakHz+')').join('、');
     for(const v of [i+1,b.startHz+'–'+b.endHz,b.valid+'/'+b.total,b.failed,runs||'—',b.verdict])tr.insertCell().textContent=String(v);
    }
    return {dut:r.dut,reference:r.reference,verdict:r.verdict,diagnostic:r.diagnostic,total:r.total,bands};
   });
   const physicalEvidence=screenSoltEvidence(entries,[...knownSources,...standards.measured.flat(),standards.measuredThru,...(isolation.kind==='measured'?[isolation.network]:[])],records.map(f=>f()),plane.value.trim(),gridPolicy.value,tolerance.valueAsNumber,devices.map(d=>d.verdict==='PASS'));
   findings.textContent=physicalEvidence.classification==='REVIEW_REQUIRED'?'證據欄位齊備，仍須人工查核來源及不確定度':'獨立實體證據不足';
   physicalEvidence.devices.forEach((d,i)=>{if(d.issues.length){const p=document.createElement('p');p.textContent='DUT '+(i+1)+'：'+d.issues.join('、');findings.append(p);}});
   const report={version:2,physicalEvidence,scope:'Numerical comparison only. Coverage counts sampled DUT points.',calibration:provenanceBase,
    evidence:evidence.value.trim(),gridPolicy:gridPolicy.value,tolerance:tolerance.valueAsNumber,requested,devices};
   saveBands.disabled=false;saveBands.onclick=()=>{
    if(token===revision&&batchVerification)download(new Blob([JSON.stringify(report)],{type:'application/json'}),'solt-verification-bands.json');
   };
   saveMatrix.disabled=lines.length===1;
   saveMatrix.onclick=()=>{if(token===revision&&batchVerification)download(new Blob(['\ufeff',lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),'solt-residuals.csv');};
   message.textContent=(batchVerification.accepted?'數值 PASS':'數值未全數通過')+'｜'+batchVerification.passed+'/'+duts.length+' 個完整通過；非物理資格認證';exportSummary.disabled=false;
  }catch(e){message.textContent=String(e);}};
  exportSummary.onclick=()=>{if(token!==revision||!batchVerification)return;download(new Blob(['\ufeff',batchVerification.csv],{type:'text/csv;charset=utf-8'}),'solt-batch-verification-summary.csv');};
  verification.append(verify,exportSummary,message,saveMatrix,matrix,saveBands,bandTable);batchResults.append(table,verification);status.textContent='批次 SOLT 完成：'+duts.length+' 組 DUT，'+count+' 共同頻點；無效資料禁止 S2P 匯出';
 }catch(e){if(token===revision)status.textContent=(e as Error).message;}});
 calculate.onclick=()=>void access.run(()=>run('preview'));
 verifyButton.onclick=()=>void access.run(()=>run('verify'));
 buttons[0].onclick=()=>void access.run(()=>run('csv'));buttons[1].onclick=()=>void access.run(()=>run('s2p'));buttons[2].onclick=()=>void access.run(()=>run('compare'));
 ready();
 return Object.assign(()=>{
  cache.retain(new Set(access.sources().map(s=>s.id)));
  const available=access.sources().filter(s=>[1,2].includes(access.lookup(s.id)?.net?.ports??0)),next=JSON.stringify(available.map(s=>[s.id,sourceLabel(s),access.lookup(s.id)?.net?.ports]));
  if(signature!==next){revision++;invalidatePreview();resetEntries();indirect.refresh();const batchPrior=new Set(Array.from(batchSources.selectedOptions,o=>o.value));batchSources.replaceChildren();for(const n of available.filter(s=>access.lookup(s.id)?.net?.ports===2)){const o=new Option(sourceLabel(n),n.id);o.selected=batchPrior.has(n.id);batchSources.append(o);}for(const [q,p] of [[phase,2],[forward,1],[reverse,1]] as const){const prior=q.value;q.replaceChildren(new Option('請選擇',''));for(const n of available.filter(s=>access.lookup(s.id)?.net?.ports===p))q.append(new Option(sourceLabel(n),n.id));q.value=Array.from(q.options).some(o=>o.value===prior)?prior:'';}const priorRef=verifySource.value;verifySource.replaceChildren(new Option('請選擇',''));for(const n of available.filter(s=>access.lookup(s.id)?.net?.ports===2))verifySource.append(new Option(sourceLabel(n),n.id));verifySource.value=Array.from(verifySource.options).some(o=>o.value===priorRef)?priorRef:'';for(const s of sources){const prior=s.value;s.replaceChildren(new Option('請選擇',''));const compatible=available.filter(n=>access.lookup(n.id)?.net?.ports===(oneIds.includes(s.id)?1:2));for(const n of compatible)s.append(new Option(sourceLabel(n),n.id));s.value=compatible.some(n=>n.id===prior)?prior:'';}signature=next;ready();}
 },{assignKit});
}

