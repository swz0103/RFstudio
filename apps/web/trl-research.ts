import {trlBandReview} from '../../packages/project/residual-bands';
import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {calibrateTrlSweep,calibrateTrlBatch,trlBandIndices,trlResidualExcess,type TrlSweepInput,type TrlSweepRow} from '../../packages/calibration/trl-sweep';
import {calibrateMultilineDutSweep,type MultilineDutSweepInput,type MultilineDutRow} from '../../packages/calibration/trl-multiline-sweep';
import {verifyTrlBatch,trlDiagnosticCsv,trlRenormalizedTouchstone,trlVerificationCsv,multilineVerificationCsv,multilineDutCsv,multilineRenormalizedTouchstone} from '../../packages/project/trl-export';
import {renderPlot,type Curve,type Plot} from '../../packages/chart/multi';
import {localJobSources,localJobEvidence} from '../../packages/project/local-calibration-job';
import {download} from './browser-export';
import {initIndirectSwitchFields} from './indirect-switch-fields';
/** Shared TRL/mTRL comparison; keep natural line reference distinct from raw DUT Z0. */
function comparisonControls(plot:HTMLElement){
 const controls=document.createElement('div');controls.className='analysis-fields';
 const element=document.createElement('select');element.setAttribute('aria-label','校正比較 S 參數');
 for(const [i,name] of ['S11','S12','S21','S22'].entries())element.append(new Option(name,String(i)));element.value='2';
 const mode=document.createElement('select');mode.setAttribute('aria-label','校正比較圖表');for(const [v,name] of [['db','Magnitude (dB)'],['phase','Phase (°)'],['smith','Smith Chart']])mode.append(new Option(name,v));
 const note=document.createElement('p');note.textContent='原始 DUT 為量測參考阻抗；校正後為自然線路參考阻抗，未重新正規化。';
 controls.append(element,mode,note);plot.before(controls);controls.hidden=true;
 type Row={index:number;frequencyHz:number;matrix?:readonly (readonly {re:number;im:number}[])[]};
 let data:{dut:NonNullable<ParsedView['net']>;rows:Row[];title:string}|undefined;
 const draw=()=>{if(!data)return;const {dut,rows,title}=data,j=Number(element.value),m=mode.value;
  const point=(f:number,re:number,im:number)=>{const ok=Number.isFinite(re)&&Number.isFinite(im);return m==='smith'?{x:ok?re:NaN,y:ok?im:NaN}:{x:f/1e9,y:!ok?NaN:m==='phase'?Math.atan2(im,re)*180/Math.PI:20*Math.log10(Math.hypot(re,im))};};
  const base={xLabel:'Frequency (GHz)',yLabel:m==='phase'?'Phase (°)':'Magnitude (dB)'};
  const curves:Curve[]=[{...base,id:'raw',name:'Raw DUT',color:'#315d89',points:rows.map(r=>point(r.frequencyHz,dut.mask.at(r.index*4+j)?dut.data.at(r.index*8+2*j)!:NaN,dut.mask.at(r.index*4+j)?dut.data.at(r.index*8+2*j+1)!:NaN))},{...base,id:'corrected',name:'Natural line reference',color:'#b45309',points:rows.map(r=>{const v=r.matrix?.[Math.floor(j/2)]?.[j%2];return point(r.frequencyHz,v?.re??NaN,v?.im??NaN);})}];
  const p:Plot={id:plot.id+'-comparison',title:title+' '+element.selectedOptions[0].textContent,kind:m==='smith'?'smith':'xy',grid:'z',traces:[],markers:[]};plot.innerHTML=renderPlot(p,curves);
 };
 element.onchange=mode.onchange=()=>{try{draw();}catch(e){plot.textContent=String(e);}};
 return {clear(){data=undefined;controls.hidden=true;plot.replaceChildren();},show(dut:NonNullable<ParsedView['net']>,rows:Row[],title:string){data={dut,rows,title};controls.hidden=false;draw();}};
}
function bandReview(host:HTMLElement,q:ReturnType<typeof trlVerificationCsv>,limit:number,context:{method:string;dut:string;reference:string;naturalOhms:number;targetOhms:number;plane:string;grid:string;lineEvidence:string}){
 const input=document.createElement('textarea'),label=document.createElement('label'),area=document.createElement('div');
 label.textContent='分段檢視（Hz，每行起點,終點；含端點，最多 16 段）';input.placeholder='留白檢視全頻';label.append(input);
 const inspect=document.createElement('button'),save=document.createElement('button');
 inspect.type=save.type='button';inspect.textContent='分析頻段';save.textContent='下載完整頻段 JSON';
 const reset=()=>{area.replaceChildren();save.disabled=true;save.onclick=null;};
 const run=()=>{reset();try{
  const bands=trlBandReview(q.errorRows,input.value,limit);
  const note=document.createElement('p');
  note.textContent='自然阻抗 '+context.naturalOhms+' Ω，目標 '+context.targetOhms+' Ω，參考面 '+context.plane+'。分段只統計原始取樣點，不變更全頻判定。';
  const table=document.createElement('table'),head=table.createTHead().insertRow(),body=table.createTBody();
  for(const title of ['頻段 Hz','有效／總點','超限點','最大複數誤差','最差參數與頻率 Hz','無效區段數','判定']){
   const th=document.createElement('th');th.textContent=title;head.append(th);
  }
  area.append(note,table);
  for(const b of bands){
   const r=body.insertRow(),p=b.peak;
   for(const x of [b.startHz+'–'+b.endHz,b.valid+'/'+b.total,b.failed,p?.error.toPrecision(7)??'—',p?p.parameter+' @ '+p.hz:'—',b.invalid.length,b.verdict])r.insertCell().textContent=String(x);
   for(const v of b.invalid.slice(0,5)){const info=document.createElement('p');info.textContent=v.fromHz+'–'+v.toHz+' Hz（'+v.count+' 點） '+v.reason;area.append(info);}
  }
  save.disabled=false;save.onclick=()=>download(new Blob([JSON.stringify({version:1,context,tolerance:limit,fullGridAccepted:q.accepted,physicalQualification:false,bands})],{type:'application/json'}),context.method+'-bands.json');
 }catch(e){area.textContent=String(e);}};
 input.oninput=reset;inspect.onclick=run;host.append(label,inspect,save,area);run();
}
function showVerification(host:HTMLElement,q:ReturnType<typeof trlVerificationCsv>,limit:number,title:string){host.replaceChildren();const table=document.createElement('table'),h=table.createTHead().insertRow();for(const name of ['S 參數','有效點數','最大 |ΔS|','RMS |ΔS|']){const th=document.createElement('th');th.textContent=name;h.append(th);}const body=table.createTBody();for(const a of q.elementStats){const row=body.insertRow();for(const v of [a.label,String(a.count),a.max?.toPrecision(8)??'—',a.rms?.toPrecision(8)??'—'])row.insertCell().textContent=v;}const p:Plot={id:'independent-trl-error',title,kind:'xy',grid:'z',traces:[],markers:[]};const curves:Curve[]=q.elementStats.map((a,j)=>({id:a.label,name:a.label,color:['#315d89','#b45309','#16835d','#8967b6'][j],xLabel:'Frequency (GHz)',yLabel:'|ΔS|',points:q.errorRows.map(v=>({x:v.hz/1e9,y:v.errors?.[j]??NaN}))}));curves.push({id:'limit',name:'容許誤差',color:'#777777',xLabel:'Frequency (GHz)',yLabel:'|ΔS|',points:q.errorRows.map(v=>({x:v.hz/1e9,y:limit}))});const chart=document.createElement('div');chart.innerHTML=renderPlot(p,curves);host.append(table,chart);}
/** Say how many points exceed the reminder level, and by how much at worst. */
function trlResidualNote(input:TrlSweepInput,rows:readonly TrlSweepRow[]){
 if(input.solver?.kind!=='measured-qr')return '';
 const over=trlResidualExcess(rows,input.solver.standardTolerance);if(!over.length)return '';
 const worst=Math.max(...over.map(q=>q.status==='ok'&&'standardFitResidual' in q.value?q.value.standardFitResidual:0));
 return ' | 注意：'+over.length+' 點的校正件殘差超過 '+input.solver.standardTolerance+'（最大 '+worst.toPrecision(3)+'），結果已保留，請檢查接頭與線長';
}
interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
export function initTrlResearch(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const selectors=['trlThru','trlLine','trlR1','trlR2','trlDut'].map(id=>get<HTMLSelectElement>(id));
 const mode=get<HTMLSelectElement>('trlSwitchMode'),forward=get<HTMLSelectElement>('trlForward'),reverse=get<HTMLSelectElement>('trlReverse');
 const nums=['trlThruM','trlLineM','trlMin','trlMax'].map(id=>get<HTMLInputElement>(id));
 const reflect=get<HTMLSelectElement>('trlReflect'),plane=get<HTMLSelectElement>('trlPlane'),attest=get<HTMLInputElement>('trlAttest'),run=get<HTMLButtonElement>('trlRun'),out=get<HTMLButtonElement>('trlCsv'),status=get('trlStatus'),plot=get('trlPlot');
 const comparison=comparisonControls(plot);
 const refFields=document.createElement('div');refFields.className='analysis-fields';
 const field=(name:string,el:HTMLElement)=>{const label=document.createElement('label');label.textContent=name;label.append(el);refFields.append(label);};
 const number=(id:string)=>{const q=document.createElement('input');q.type='number';q.step='any';q.id=id;return q;};
 const reflectInput=document.createElement('select');reflectInput.id='trlReflectInput';reflectInput.append(new Option('Separate isolated S1P','separate-s1p'),new Option('Paired raw S2P reflect','paired-s2p'));field('Reflect measurement format',reflectInput);
 const isoMode=document.createElement('select');isoMode.id='trlIsolationMode';isoMode.append(new Option('Resolved before import','resolved'),new Option('Explicit zero assumption','explicit-zero-assumption'),new Option('Measured matched ports S2P','measured'));field('Isolation state',isoMode);
 const isoSource=document.createElement('select');isoSource.id='trlIsolationSource';field('Matched-port isolation measurement',isoSource);
 const solver=document.createElement('select');solver.id='trlSolver';solver.append(new Option('最小平方（建議）','measured-qr'),new Option('零長 Thru TRL（公開量測比對通過）','approximate-flush'));field('TRL solver',solver);
 const fitTolerance=number('trlFitTolerance');fitTolerance.value='0.1';field('殘差提醒值 |ΔS|（超過只提醒，不刪資料）',fitTolerance);const lineEstimate=document.createElement('select');lineEstimate.id='trlLineEstimate';lineEstimate.append(new Option('固定相位','phase'),new Option('量測 S21 Line / Thru（誤差盒須匹配良好）','measured-ratio'),new Option('已知近似傳播延遲','delay'));field('Line 特徵根選擇方式',lineEstimate);const lineHint=number('trlLineHint');lineHint.value='-90';field('近似 Line 傳輸相位 (°)',lineHint);const lineDelay=number('trlLineDelayPs');field('近似單程傳播延遲 (ps)',lineDelay);
 const measuredGrid=document.createElement('select');measuredGrid.id='trlMeasuredGrid';measuredGrid.append(new Option('完全相同頻率網格','exact'),new Option('校正量測涵蓋 DUT 選定原始頻點（不插值）','exact-subset'));field('瀏覽器 TRL 實測頻率網格',measuredGrid);
 const startGHz=number('trlBandStartGHz'),stopGHz=number('trlBandStopGHz');field('Optional band start (GHz)',startGHz);field('Optional band stop (GHz)',stopGHz);
 const natural=number('trlNaturalZ'),target=number('trlTargetZ');target.value='50';field('獨立量測線路參考阻抗 Z0 (Ω)',natural);field('目標參考阻抗 Z0 (Ω)',target);
 const evidence=document.createElement('input');evidence.id='trlReferenceEvidence';evidence.maxLength=240;field('參考阻抗證據',evidence);
 const refAttest=document.createElement('input');refAttest.type='checkbox';refAttest.id='trlReferenceAttest';field('確認獨立表徵的固定實數線路參考阻抗',refAttest);
 const s2p=document.createElement('button');s2p.id='trlS2p';s2p.type='button';s2p.textContent='Export corrected S2P';refFields.append(s2p);
 const verifyRef=document.createElement('select');verifyRef.id='trlVerifyReference';field('Independent characterized DUT S2P',verifyRef);
 const verifyGrid=document.createElement('select');verifyGrid.id='trlVerifyGrid';verifyGrid.append(new Option('完整頻率網格','exact'),new Option('僅比較完全重疊頻點','exact-overlap'));field('驗證頻率網格',verifyGrid);
 const verifyTol=number('trlVerifyTolerance');field('獨立 DUT 最大複數誤差 |ΔS| 容差',verifyTol);
 const planeEvidence=document.createElement('input');planeEvidence.id='trlVerifyPlaneEvidence';planeEvidence.maxLength=240;field('Matching DUT reference plane evidence',planeEvidence);
 const verify=document.createElement('button');verify.id='trlVerifyRun';verify.type='button';verify.textContent='Export independent DUT verification';const verificationView=document.createElement('section');verificationView.id='trlVerificationView';refFields.append(verify,verificationView);status.after(refFields);
 const batchSources=document.createElement('select');batchSources.id='trlBatchSources';batchSources.multiple=true;batchSources.size=4;field('批次 TRL 額外 DUT（相同頻率網格）',batchSources);
 const batchRun=document.createElement('button');batchRun.id='trlBatchRun';batchRun.type='button';batchRun.textContent='批次 TRL 校正';const batchResults=document.createElement('section');batchResults.id='trlBatchResults';refFields.append(batchRun,batchResults);
 const selectedIds=()=>[...selectors.filter((_,i)=>i!==3||reflectInput.value!=='paired-s2p').map(q=>q.value),...(mode.value==='measured'?[forward.value,reverse.value]:[]),...(isoMode.value==='measured'?[isoSource.value]:[])].filter(Boolean);
 const hasDuplicates=(ids:readonly string[])=>ids.length!==new Set(ids).size;
 const nativeEr=number('trlLocalEr'),nativeOffset=number('trlLocalReflectOffset');nativeOffset.value='0';field('本機求解：獨立有效介電常數估值',nativeEr);field('本機 LRL Reflect offset (mm，相對短線兩端，負值朝 VNA)',nativeOffset);
 const nativeMargin=number('trlLocalPhaseMargin');nativeMargin.min='0';nativeMargin.max='90';nativeMargin.placeholder='建議 20';field('本機單線 TRL 最小相位裕度 (°；留空不啟用)',nativeMargin);
 const lrlMargin=number('lrlLocalPhaseMargin');lrlMargin.placeholder='建議 20';field('本機 LRL 最小相位裕度 (°；留空不啟用)',lrlMargin);
 const updateMargin=()=>{nativeMargin.disabled=Number(nums[0].value)!==0;lrlMargin.disabled=Number(nums[0].value)<=0;};nums[0].addEventListener('input',updateMargin);updateMargin();
 const nativeModel=document.createElement('select');nativeModel.id='trlLocalReferenceModel';nativeModel.append(new Option('獨立常數實數 Line Z0','characterized-constant-real'),new Option('LRL TEM 已知 C0／G=0','tem-capacitance-per-length'));field('本機參考阻抗模型',nativeModel);
 const nativeC0=number('trlLocalC0');field('LRL 獨立單位長度電容 C0 (pF/m)',nativeC0);
 const nativeC0Proof=document.createElement('input');nativeC0Proof.id='trlLocalC0Evidence';nativeC0Proof.maxLength=500;field('C0 特性與 TEM 模型證據',nativeC0Proof);
 const nativeC0Attest=document.createElement('input');nativeC0Attest.id='trlLocalC0Attest';nativeC0Attest.type='checkbox';field('確認 C0 已知、TEM 且 G=0 假設適用',nativeC0Attest);
 function updateNativeReference(){const lrl=Number(nums[0].value)>0;nativeModel.options[1].disabled=!lrl;if(!lrl)nativeModel.value='characterized-constant-real';const useC0=lrl&&nativeModel.value==='tem-capacitance-per-length';nativeC0.disabled=nativeC0Proof.disabled=nativeC0Attest.disabled=!useC0;nativeC0Attest.checked=false;}
 nativeModel.onchange=updateNativeReference;nums[0].addEventListener('input',updateNativeReference);nativeC0.oninput=nativeC0Proof.oninput=()=>{nativeC0Attest.checked=false;};updateNativeReference();
 const nativePlane=document.createElement('input');nativePlane.id='trlLocalPlane';nativePlane.maxLength=500;field('本機輸出參考平面證據',nativePlane);
 const nativeVerify=document.createElement('input');nativeVerify.type='checkbox';nativeVerify.id='trlLocalVerify';field('本機求解後要求獨立 DUT 全頻通過才輸出',nativeVerify);
 const nativeVerifyProof=document.createElement('input');nativeVerifyProof.id='trlLocalVerifyEvidence';nativeVerifyProof.maxLength=500;field('獨立 DUT 特性量測證據',nativeVerifyProof);
 mode.append(new Option('互易元件間接估算（本機）','indirect-reciprocal'));
 const indirect=initIndirectSwitchFields(refFields,'trl',access,()=>{attest.checked=false;invalidate();});
 const nativeJob=document.createElement('button');nativeJob.type='button';nativeJob.id='trlLocalJob';nativeJob.textContent='匯出 scikit-rf 本機 TRL／LRL 工作檔';refFields.append(nativeJob);
 const nativeNote=document.createElement('p');nativeNote.textContent='本機 TRL 使用零長 Thru；LRL 兩條有限長線以短線兩端為校正面。獨立設定 Reflect offset 與介電常數，不用研究求解結果調參。';refFields.append(nativeNote);
 nativeJob.onclick=()=>{try{
  if(measuredGrid.value!=='exact')throw Error('本機 TRL/LRL 工作檔目前僅支援完全相同實測網格；請切回完全相同頻率網格');
  const useC0=nativeModel.value==='tem-capacitance-per-length';
  if(!attest.checked||(useC0?!nativeC0Attest.checked:!refAttest.checked))throw Error('先確認量測條件及獨立參考阻抗模型');
  const read=(q:HTMLInputElement)=>{if(!q.value.trim()||!Number.isFinite(Number(q.value)))throw Error('Invalid '+q.id);return Number(q.value);};
  const src=localJobSources(access.sources()),short=read(nums[0])/1000,long=read(nums[1])/1000,off=read(nativeOffset)/1000,er=read(nativeEr),nZ=useC0?undefined:read(natural),tZ=read(target),paired=reflectInput.value==='paired-s2p';
  if(short<0||long<=short||er<=0||(nZ!==undefined&&nZ<=0)||tZ<=0||short===0&&off!==0||short>0&&plane.value!=='thru-ends')throw Error('本機 LRL 需選 Thru ends；零長 TRL 需零 Reflect offset；長度、阻抗與介電常數須有效');
  if(mode.value==='indirect-reciprocal'&&isoMode.value!=='explicit-zero-assumption')throw Error('Indirect switch estimation requires explicit zero isolation');
  if(isoMode.value==='measured'&&(!paired||mode.value!=='measured'))throw Error('Measured isolation requires raw paired Reflect and switch terms');
  if(!!startGHz.value.trim()!==!!stopGHz.value.trim())throw Error('Both band bounds required');
  const margin=short===0&&nativeMargin.value.trim()?read(nativeMargin):undefined;
  if(margin!==undefined&&(margin<=0||margin>=90))throw Error('單線 TRL 最小相位裕度必須大於 0° 且小於 90°');
  const finiteMargin=short>0&&lrlMargin.value.trim()?read(lrlMargin):undefined;
  if(finiteMargin!==undefined&&(finiteMargin<=0||finiteMargin>=90))throw Error('LRL 最小相位裕度必須大於 0° 且小於 90°');
  const verification=nativeVerify.checked?{verification:{reference:src(verifyRef.value,2),grid_policy:verifyGrid.value,max_abs_s_error:read(verifyTol),characterization_evidence:localJobEvidence(nativeVerifyProof.value,'independent DUT characterization'),reference_plane_evidence:localJobEvidence(planeEvidence.value,'matching DUT plane')}}:{};
  if(nativeVerify.checked&&read(verifyTol)<=0)throw Error('Explicit positive verification tolerance required');
  if(useC0&&short<=0)throw Error('TEM C0 模型僅適用有限長 LRL');
  const capacitance=useC0?read(nativeC0)*1e-12:undefined;
  if(capacitance!==undefined&&(!Number.isFinite(capacitance)||capacitance<=0))throw Error('C0 必須為正值');
  const reference=useC0?{kind:'tem-capacitance-per-length',capacitance_F_per_m:capacitance,assumption:'TEM-G-per-length-zero',target_ohms:tZ,evidence:localJobEvidence(nativeC0Proof.value,'independent TEM capacitance evidence')}:{ohms:nZ,target_ohms:tZ,evidence:localJobEvidence(evidence.value,'natural Z0 evidence')};
  const job={...verification,...(margin===undefined?{}:{minimum_line_phase_margin_deg:margin}),...(finiteMargin===undefined?{}:{minimum_lrl_phase_margin_deg:finiteMargin}),method:short===0?'trl':'lrl',dut:src(selectors[4].value,2),lines:[src(selectors[0].value,2),src(selectors[1].value,2)],lengths_m:[short,long],reflect_input:reflectInput.value,reflect:paired?src(selectors[2].value,2):[src(selectors[2].value,1),src(selectors[3].value,1)],reflect_sign:reflect.value==='short'?-1:1,reflect_offset_m:off,er_est:er,reference_plane_evidence:localJobEvidence(nativePlane.value,'reference plane evidence'),natural_reference:reference,isolation:isoMode.value==='measured'?{state:'measured',path:src(isoSource.value,2)}:{state:isoMode.value==='resolved'?'resolved-before-import':'explicit-zero'},switch_terms:mode.value==='indirect-reciprocal'?indirect.build(src,selectors[4].value):mode.value==='measured'?{state:'measured',forward:src(forward.value,1),reverse:src(reverse.value,1)}:{state:'resolved-before-import'},...(startGHz.value.trim()?{band_hz:[read(startGHz)*1e9,read(stopGHz)*1e9]}:{})};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'trl-local-job.json');status.textContent='已匯出本機 TRL／LRL 工作檔；原始檔 SHA-256 將於求解前核對';
 }catch(e){status.textContent=e instanceof Error?e.message:String(e);}};

 const refreshMulti=initMultilineResearch(access);
 let signature='',revision=0,result:{input:TrlSweepInput;rows:TrlSweepRow[]}|undefined;let batchVerificationExcluded=new Set<string>();
 let resetBatchReview=()=>{};
 function referenceReady(resetBatch=true){if(resetBatch)resetBatchReview();verificationView.replaceChildren();const missing=!result||!refAttest.checked||!natural.value.trim()||!target.value.trim()||![Number(natural.value),Number(target.value)].every(x=>Number.isFinite(x)&&x>0)||!evidence.value.trim();s2p.disabled=missing||!!result?.rows.some(q=>q.status!=='ok');verify.disabled=missing||!verifyRef.value||!verifyTol.value.trim()||!Number.isFinite(Number(verifyTol.value))||Number(verifyTol.value)<=0||!planeEvidence.value.trim();}
 for(const q of [natural,target,evidence])q.oninput=()=>{refAttest.checked=false;nativeC0Attest.checked=false;referenceReady();};refAttest.onchange=()=>referenceReady();verifyRef.onchange=planeEvidence.oninput=()=>referenceReady(false);verifyGrid.onchange=verifyTol.oninput=()=>referenceReady();
 function invalidate(){resetBatchReview=()=>{};nativeJob.disabled=measuredGrid.value!=='exact';revision++;result=undefined;batchVerificationExcluded.clear();batchResults.replaceChildren();refAttest.checked=false;nativeC0Attest.checked=false;referenceReady();out.disabled=true;comparison.clear();const measured=mode.value==='measured';indirect.show(mode.value==='indirect-reciprocal');const approximate=solver.value==='approximate-flush';lineEstimate.disabled=!approximate;lineHint.disabled=!approximate||lineEstimate.value!=='phase';lineDelay.disabled=!approximate||lineEstimate.value!=='delay';nums.forEach((n,i)=>n.disabled=approximate&&i>0);forward.disabled=reverse.disabled=!measured;selectors[3].disabled=reflectInput.value==='paired-s2p';isoSource.disabled=isoMode.value!=='measured';run.disabled=mode.value==='indirect-reciprocal'||!attest.checked||!!startGHz.value.trim()!==!!stopGHz.value.trim()||isoMode.value==='measured'&&(!measured||!isoSource.value)||(!fitTolerance.value.trim()||!Number.isFinite(Number(fitTolerance.value))||Number(fitTolerance.value)<=0||Number(fitTolerance.value)>=1)||approximate&&(reflectInput.value!=='paired-s2p'||!nums[0].value.trim()||Number(nums[0].value)!==0||(!lineHint.disabled&&(!lineHint.value.trim()||!Number.isFinite(lineHint.valueAsNumber)))||(!lineDelay.disabled&&(!lineDelay.value.trim()||!Number.isFinite(lineDelay.valueAsNumber)||lineDelay.valueAsNumber<=0)))||selectors.some((s,i)=>i!==3||reflectInput.value!=='paired-s2p'?!s.value:false)||measured&&(!forward.value||!reverse.value)||hasDuplicates(selectedIds());const extras=Array.from(batchSources.selectedOptions,o=>o.value);batchRun.disabled=run.disabled||!extras.length||extras.length>15||hasDuplicates([...selectedIds(),...extras]);status.textContent=hasDuplicates(selectedIds())?'TRL 原始校正量測、Switch 與 DUT 來源不可重複。':approximate?(lineEstimate.value==='measured-ratio'?'量測比值模式：僅適用於誤差盒傳輸遠大於反射；需驗證根選擇。':'零長 Thru TRL：固定相位公開案例數值驗證通過，需確認實際標準件與參考平面。'):'Research only: physical qualification pending.';}
 for(const q of [...selectors,reflect,plane,mode,forward,reverse,solver,isoMode,isoSource,lineEstimate,measuredGrid])q.onchange=()=>{attest.checked=false;invalidate();};
 for(const q of [nativeEr,nativeOffset,nativePlane])q.oninput=()=>{attest.checked=false;invalidate();};
 attest.onchange=invalidate;batchSources.onchange=()=>{attest.checked=false;invalidate();};
 for(const q of [...nums,lineHint,lineDelay,fitTolerance,startGHz,stopGHz])q.oninput=()=>{attest.checked=false;invalidate();};
 function buildInput():TrlSweepInput{
  if(run.disabled||!attest.checked||nums.some(n=>!n.disabled&&!n.value.trim()))throw Error('Explicit measurement conditions, lengths and velocity bounds required');
  const nets=selectors.map(s=>access.lookup(s.value)?.net),[thru,line,reflect1,r2,dut]=nets,reflect2=reflectInput.value==='paired-s2p'?reflect1:r2;
  if(!thru||!line||!reflect1||!reflect2||!dut)throw Error('Select all five sources');
  if(plane.value!=='thru-ends'&&plane.value!=='thru-midpoint')throw Error('Invalid output plane');
  const f=access.lookup(forward.value)?.net,r=access.lookup(reverse.value)?.net;
  if(mode.value==='measured'&&(!f||!r))throw Error('Select both measured switch terms');
  const input:TrlSweepInput={thru,line,reflect1,reflect2,dut,measuredGrid:measuredGrid.value as TrlSweepInput['measuredGrid'],thruLengthM:Number(nums[0].value)/1000,lineLengthM:solver.value==='approximate-flush'?0:Number(nums[1].value)/1000,phaseVelocityMin:solver.value==='approximate-flush'?0:Number(nums[2].value),phaseVelocityMax:solver.value==='approximate-flush'?0:Number(nums[3].value),expectedReflectPhaseRad:reflect.value==='short'?Math.PI:0,reflectPlane:'thru-midpoint',outputPlane:plane.value,band:startGHz.value.trim()&&stopGHz.value.trim()?{startHz:Number(startGHz.value)*1e9,stopHz:Number(stopGHz.value)*1e9}:undefined,isolation:isoMode.value as TrlSweepInput['isolation'],isolationNetwork:isoMode.value==='measured'?access.lookup(isoSource.value)?.net:undefined,reflectInput:reflectInput.value as TrlSweepInput['reflectInput'],solver:solver.value==='approximate-flush'?{kind:'approximate-flush',...(lineEstimate.value==='measured-ratio'?{lineEstimate:'measured-ratio' as const}:lineEstimate.value==='delay'?{lineDelayPs:lineDelay.valueAsNumber}:{linePhaseDeg:lineHint.valueAsNumber}),standardTolerance:Number(fitTolerance.value)}:{kind:'measured-qr',standardTolerance:Number(fitTolerance.value),excess:'report'},switchTerms:mode.value==='measured'&&f&&r?{kind:'measured',forward:f,reverse:r}:{kind:'resolved'}};
  return input;
 }
 run.onclick=()=>void access.run(async()=>{invalidate();const token=revision;try{
  const input=buildInput(),dut=input.dut;
  const {first,end}=trlBandIndices(dut,input.band),rows:TrlSweepRow[]=[];let invalid=0;
  for(const q of calibrateTrlSweep(input)){rows.push(q);if(q.status==='invalid')invalid++;if(rows.length%128===0){status.textContent=rows.length+' / '+(end-first);await new Promise<void>(r=>setTimeout(r,0));if(token!==revision)return;}}
  if(token!==revision)return;
  result={input,rows};out.disabled=false;referenceReady();
  comparison.show(dut,rows.map(q=>({index:q.index,frequencyHz:q.frequencyHz,matrix:q.status==='ok'?q.value.calibrated:undefined})),'TRL');
  status.textContent=rows.length+' selected / '+dut.freqHz.length+' original points | '+invalid+' invalid | '+(input.solver?.kind==='approximate-flush'?'零長 Thru TRL':'最小平方')+trlResidualNote(input,rows)+' | Research only; not a calibration certificate';
 }catch(e){if(token===revision)status.textContent=e instanceof Error?e.message:String(e);}});
 batchRun.onclick=()=>void access.run(async()=>{invalidate();const token=revision;try{
  if(batchRun.disabled)throw Error('需要獨立來源與額外 DUT');
  const input=buildInput(),duts=[input.dut,...Array.from(batchSources.selectedOptions,o=>{const n=access.lookup(o.value)?.net;if(!n||n.ports!==2)throw Error('需要額外雙埠 DUT');return n;})];
  const {first,end}=trlBandIndices(input.dut,input.band);
  if(duts.length>16||duts.length*(end-first)>200000)throw Error('批次最多 16 組 DUT 或 200000 個 DUT 頻點');
  const rows=duts.map(()=>[] as TrlSweepRow[]);let count=0,last=performance.now();
  for(const q of calibrateTrlBatch({...input,duts})){q.rows.forEach((v,i)=>rows[i].push(v));count++;if(performance.now()-last>=16){status.textContent='批次 TRL '+count+' / '+(end-first);await new Promise<void>(r=>setTimeout(r,0));if(token!==revision)return;last=performance.now();}}
  if(token!==revision)return;
  batchVerificationExcluded=new Set(duts.map(n=>n.sourceId));const table=document.createElement('section'),body=document.createElement('div'),navigation=document.createElement('div');navigation.setAttribute('role','group');navigation.setAttribute('aria-label','選擇待測件');table.append(navigation,body);const panels:HTMLElement[]=[],dutButtons:HTMLButtonElement[]=[];
  const choices:{ref:HTMLSelectElement;plane:HTMLInputElement;cell:HTMLElement}[]=[];
  duts.forEach((dut,i)=>{const perInput={...input,dut},data=rows[i],valid=data.filter(q=>q.status==='ok').length,source=access.sources().find(s=>s.id===dut.sourceId),row=document.createElement('section');body.append(row);panels.push(row);row.hidden=i!==0;const name=source?sourceLabel(source):dut.sourceId;const tab=document.createElement('button');tab.type='button';tab.textContent='DUT '+(i+1);tab.setAttribute('aria-pressed',String(i===0));dutButtons.push(tab);navigation.append(tab);tab.onclick=()=>{panels.forEach((p,k)=>p.hidden=k!==i);dutButtons.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));};const heading=document.createElement('h3');heading.textContent=name;const counts=document.createElement('p');counts.textContent='有效頻點 '+valid+' / '+data.length+'；無效 '+(data.length-valid);const actions=document.createElement('div');row.append(heading,counts,actions);
   const plotButton=document.createElement('button');plotButton.type='button';plotButton.id='trlBatchPlot'+i;plotButton.textContent='校正前後／參考驗證';plotButton.onclick=()=>{if(token!==revision)return;result={input:perInput,rows:data};verifyRef.value='';planeEvidence.value='';referenceReady(false);out.disabled=false;comparison.show(dut,data.map(q=>({index:q.index,frequencyHz:q.frequencyHz,matrix:q.status==='ok'?q.value.calibrated:undefined})),'TRL');status.textContent='批次 DUT '+(i+1)+trlResidualNote(perInput,data)+'；單件參考面須獨立確認，無效頻點禁止 S2P 匯出。';};
   const csvButton=document.createElement('button');csvButton.type='button';csvButton.id='trlBatchCsv'+i;csvButton.textContent='診斷 CSV';csvButton.onclick=()=>{if(token!==revision)return;try{download(new Blob(['\ufeff',trlDiagnosticCsv(perInput,data)],{type:'text/csv;charset=utf-8'}),'trl-batch-'+(i+1)+'.csv');}catch(e){status.textContent=String(e);}};actions.append(plotButton,csvButton);
   const ref=document.createElement('select'),plane=document.createElement('input');
   ref.id='trlBatchRef'+i;plane.id='trlBatchPlane'+i;plane.maxLength=240;ref.append(new Option('選擇參考',''));
   for(const o of Array.from(verifyRef.options))if(o.value&&!batchVerificationExcluded.has(o.value))ref.append(new Option(o.text,o.value));
   const refCell=document.createElement('div'),planeCell=document.createElement('div');row.append(refCell,planeCell);
   const picker=document.createElement('details'),caption=document.createElement('summary'),search=document.createElement('input'),matches=document.createElement('div');
   caption.textContent='指定參考 S2P';search.type='search';search.placeholder='搜尋已匯入的參考檔';search.setAttribute('aria-label','DUT '+(i+1)+' 參考檔搜尋');
   ref.hidden=true;picker.append(caption,search,matches);refCell.append(ref,picker);
   const refreshMatches=()=>{matches.replaceChildren();const query=search.value.trim().toLocaleLowerCase();const options=Array.from(ref.options).filter(o=>o.value&&o.text.toLocaleLowerCase().includes(query));
    for(const o of options.slice(0,8)){const b=document.createElement('button');b.type='button';b.textContent=o.text;b.onclick=()=>{ref.value=o.value;caption.textContent=o.text;picker.open=false;ref.dispatchEvent(new Event('input',{bubbles:true}));};matches.append(b);}
    if(!options.length)matches.textContent='沒有符合的獨立參考檔';
    else if(options.length>8){const p=document.createElement('p');p.textContent='請縮小搜尋範圍';matches.append(p);}
   };
   search.addEventListener('input',e=>{e.stopPropagation();refreshMatches();});picker.addEventListener('toggle',()=>{if(picker.open)refreshMatches();});
   const clear=document.createElement('button');clear.type='button';clear.textContent='清除參考';clear.onclick=()=>{ref.value='';caption.textContent='指定參考 S2P';ref.dispatchEvent(new Event('input',{bubbles:true}));};refCell.append(clear);
   plane.setAttribute('aria-label','DUT '+(i+1)+' 參考面證據');const planeLabel=document.createElement('label');planeLabel.htmlFor=plane.id;planeLabel.textContent='參考面證據';planeCell.append(planeLabel,plane);const cell=document.createElement('p');cell.setAttribute('role','status');row.append(cell);choices.push({ref,plane,cell});
  });
  const ranges=document.createElement('textarea'),checkBatch=document.createElement('button'),save=document.createElement('button'),summary=document.createElement('p');
  ranges.placeholder='每行起點,終點（Hz），空白使用全頻';ranges.setAttribute('aria-label','批次驗證頻段');
  checkBatch.type=save.type='button';checkBatch.textContent='驗證所有 TRL DUT';checkBatch.id='trlBatchVerify';save.textContent='下載批次頻段 JSON';save.disabled=true;
  const details=document.createElement('div');details.id='trlBatchDetails';
  const reset=()=>{details.replaceChildren();summary.textContent='';save.disabled=true;save.onclick=null;for(const v of choices)v.cell.textContent='—';};
  const note=document.createElement('p');note.textContent='沿用上方獨立線路阻抗、目標阻抗、驗證網格與容差。各 DUT 須指定不同參考 S2P 及相同參考面的證據。';
  batchResults.append(table,note,ranges,checkBatch,save,summary,details);
  batchResults.oninput=reset;resetBatchReview=reset;
  checkBatch.onclick=()=>{reset();try{
   if(token!==revision||!refAttest.checked||!evidence.value.trim())throw Error('請確認獨立線路參考阻抗與證據');
   const report=verifyTrlBatch(duts.map((dut,i)=>({input:{...input,dut},rows:rows[i],reference:choices[i].ref.value?access.lookup(choices[i].ref.value)?.net:undefined,plane:choices[i].plane.value})),
    {kind:'user-attested-independent-constant-real-line-reference',naturalOhms:Number(natural.value),targetOhms:Number(target.value),evidence:evidence.value},Number(verifyTol.value),verifyGrid.value as 'exact'|'exact-overlap',ranges.value);
   report.devices.forEach((d,i)=>{choices[i].cell.textContent=d.reason??(d.verdict+'，有效 '+d.valid+'/'+d.points+'，超限 '+d.failed+'，分段超限區間 '+d.bands.reduce((n,b)=>n+b.runs.length,0));});
   summary.textContent='完整數值通過 '+report.devices.filter(d=>d.verdict==='PASS').length+' / '+duts.length+'，部分覆蓋 '+report.devices.filter(d=>d.verdict==='PARTIAL').length+'，尚未確認獨立硬體精度';
   report.devices.forEach((d,i)=>{
    const panel=document.createElement('details'),heading=document.createElement('summary');heading.textContent='DUT '+(i+1)+'：'+({PASS:'完整通過',PARTIAL:'部分覆蓋',FAIL:'不通過',REJECTED:'拒絕驗證'}[d.verdict]??d.verdict);panel.append(heading);details.append(panel);panel.open=i===0;panel.addEventListener('toggle',()=>{if(panel.open)for(const other of Array.from(details.querySelectorAll('details')))if(other!==panel)other.open=false;});
    if(d.reason){const p=document.createElement('p');p.textContent=d.reason;panel.append(p);return;}
    const tabs=document.createElement('div'),view=document.createElement('div');
    tabs.setAttribute('role','group');tabs.setAttribute('aria-label','選擇 S 參數');panel.append(tabs,view);
    const buttons:HTMLButtonElement[]=[];
    const showParameter=(j:number,label:string)=>{
     view.replaceChildren();buttons.forEach((button,k)=>button.setAttribute('aria-pressed',String(k===j)));
     const peak=d.samples.reduce<{hz:number;error:number}|null>((a,v)=>v.errors&&(!a||v.errors[j]>a.error)?{hz:v.hz,error:v.errors[j]}:a,null);
     const p=document.createElement('p');p.textContent=label+' 峰值 '+(peak?peak.error.toPrecision(8)+' @ '+peak.hz/1e9+' GHz':'無有效點');view.append(p);
     const plot:Plot={id:'trl-batch-'+i+'-'+label,title:label+' 複數疊圖',kind:'xy',grid:'z',traces:[],markers:[]};
     const curves:Curve[]=[0,1,2,3].map(k=>({id:plot.id+'-'+k,name:['參考實部','參考虛部','校正實部','校正虛部'][k],color:['#315d89','#16835d','#b45309','#8967b6'][k],xLabel:'頻率 (GHz)',yLabel:'S 參數',points:d.samples.map(v=>({x:v.hz/1e9,y:v.values?.[j*5+k]??NaN}))}));
     const chart=document.createElement('div');chart.innerHTML=renderPlot(plot,curves);view.append(chart);
    };
    for(const [j,label] of ['S11','S12','S21','S22'].entries()){
     const button=document.createElement('button');button.type='button';button.textContent=label;button.onclick=()=>showParameter(j,label);buttons.push(button);tabs.append(button);
    }
    showParameter(0,'S11');
    for(const b of d.bands)for(const g of b.invalid){const p=document.createElement('p');p.textContent='缺測 '+g.fromHz/1e9+'–'+g.toHz/1e9+' GHz，'+g.count+' 點：'+g.reason;panel.append(p);}
   });
   save.disabled=false;save.onclick=()=>{if(token===revision)download(new Blob([JSON.stringify(report)],{type:'application/json'}),'trl-batch-review.json');};
  }catch(e){summary.textContent=String(e);}};
  status.textContent='批次 TRL 完成：'+duts.length+' 組 DUT，'+count+' 共同原始頻點；未補值，非物理校正認證。';
 }catch(e){if(token===revision)status.textContent=e instanceof Error?e.message:String(e);}});
 out.onclick=()=>{try{if(result)download(new Blob(['\ufeff',trlDiagnosticCsv(result.input,result.rows)],{type:'text/csv;charset=utf-8'}),'trl-research-diagnostics.csv');}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 s2p.onclick=()=>{try{if(!result||s2p.disabled)throw Error('Independent reference evidence required');const text=trlRenormalizedTouchstone(result.input,result.rows,{kind:'user-attested-independent-constant-real-line-reference',naturalOhms:Number(natural.value),targetOhms:Number(target.value),evidence:evidence.value});download(new Blob([text],{type:'text/plain'}),'trl-corrected-renormalized.s2p');status.textContent='Research S2P exported; physical qualification pending';}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 verify.onclick=()=>{verificationView.replaceChildren();try{if(!result||verify.disabled)throw Error('Independent reference and plane evidence required');const reference=access.lookup(verifyRef.value)?.net;if(!reference||batchVerificationExcluded.has(reference.sourceId))throw Error('Independent DUT reference must not reuse a measured batch DUT');const q=trlVerificationCsv(result.input,result.rows,reference,{kind:'user-attested-independent-constant-real-line-reference',naturalOhms:Number(natural.value),targetOhms:Number(target.value),evidence:evidence.value},Number(verifyTol.value),planeEvidence.value,verifyGrid.value as 'exact'|'exact-overlap');showVerification(verificationView,q,Number(verifyTol.value),'TRL 獨立參考誤差');bandReview(verificationView,q,Number(verifyTol.value),{method:'trl',dut:result.input.dut.sourceId,reference:reference.sourceId,naturalOhms:Number(natural.value),targetOhms:Number(target.value),plane:planeEvidence.value,grid:verifyGrid.value,lineEvidence:evidence.value});download(new Blob(['\ufeff',q.csv],{type:'text/csv;charset=utf-8'}),'trl-independent-verification.csv');status.textContent=(q.accepted?'PASS':q.overlapAccepted?'PARTIAL PASS — exact overlap only':'FAIL')+' | '+q.valid+'/'+q.compared+' valid compared / '+result.rows.length+' selected | max |ΔS| '+(q.maxError??'—')+' | not uncertainty certification';}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 reflectInput.onchange=()=>{signature='';attest.checked=false;refresh();};
 invalidate();
 function refresh(){refreshMulti();const available=access.sources().filter(s=>[1,2].includes(access.lookup(s.id)?.net?.ports??0)),next=JSON.stringify(available.map(s=>[s.id,sourceLabel(s),access.lookup(s.id)?.net?.ports]));if(next===signature)return;signature=next;indirect.refresh();[...selectors,forward,reverse,isoSource,verifyRef].forEach((q,i)=>{const prev=q.value,eligible=available.filter(s=>access.lookup(s.id)?.net?.ports===(i===2&&reflectInput.value==='paired-s2p'?2:i===2||i===3||i===5||i===6?1:2));q.replaceChildren(new Option('請選擇',''));for(const s of eligible)q.append(new Option(sourceLabel(s),s.id));q.value=eligible.some(s=>s.id===prev)?prev:'';});const priorBatch=new Set(Array.from(batchSources.selectedOptions,o=>o.value));batchSources.replaceChildren(...available.filter(s=>access.lookup(s.id)?.net?.ports===2).map(s=>{const o=new Option(sourceLabel(s),s.id);o.selected=priorBatch.has(s.id);return o;}));attest.checked=false;invalidate();}return refresh;
}

function initMultilineResearch(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const sel=(id:string)=>get<HTMLSelectElement>(id),num=(id:string)=>get<HTMLInputElement>(id);
 const count=num('mtrlCount'),sources=Array.from({length:16},(_,i)=>sel('mtrlSource'+i)),lengths=Array.from({length:16},(_,i)=>num('mtrlLength'+i));
 const r1=sel('mtrlR1'),r2=sel('mtrlR2'),dut=sel('mtrlDut'),forward=sel('mtrlForward'),reverse=sel('mtrlReverse'),sw=sel('mtrlSwitch'),iso=sel('mtrlIso'),plane=sel('mtrlPlane'),reflect=sel('mtrlReflect'),offset=num('mtrlOffset'),min=num('mtrlMin'),max=num('mtrlMax'),attest=num('mtrlAttest'),run=get<HTMLButtonElement>('mtrlRun'),out=get<HTMLButtonElement>('mtrlCsv'),status=get('mtrlStatus'),plot=get('mtrlPlot');
 const comparison=comparisonControls(plot);
 const workspace=count.closest('section')!;
 const nav=document.createElement('div');nav.className='analysis-fields';nav.setAttribute('aria-label','多線 TRL 操作步驟');
 const importPanel=document.createElement('div'),rolePanel=document.createElement('div'),resultPanel=document.createElement('div');
 const summary=document.createElement('p');summary.setAttribute('role','status');importPanel.append(summary);
 const hint=document.createElement('p');hint.textContent='請先使用 RF Engineering 的檔案匯入功能加入量測 SNP，再指定校正角色。';importPanel.append(hint);
 const steps=['01 匯入','02 指定角色','03 檢視結果'].map((name,i)=>{const button=document.createElement('button');button.type='button';button.textContent=name;button.onclick=()=>showStep(i);nav.append(button);return button;});
 function showStep(i:number){[importPanel,rolePanel,resultPanel].forEach((panel,j)=>{panel.hidden=i!==j;});steps.forEach((button,j)=>button.setAttribute('aria-pressed',String(i===j)));}
 const original=Array.from(workspace.children);workspace.append(nav,importPanel,rolePanel,resultPanel);
 for(const child of original.slice(2)){if(child===status||child===plot||child.tagName==='H4'||child===get('mtrlReferenceStatus')||child.classList.contains('notice'))resultPanel.append(child);else rolePanel.append(child);}
 resultPanel.prepend(out);showStep(0);

 const natural=num('mtrlNaturalZ'),target=num('mtrlTargetZ'),evidence=num('mtrlReferenceEvidence'),refAttest=num('mtrlReferenceAttest'),s2p=get<HTMLButtonElement>('mtrlS2p'),refStatus=get('mtrlReferenceStatus');
 const browserVerify=document.createElement('section'),browserRef=document.createElement('select'),browserGrid=document.createElement('select'),browserTol=document.createElement('input'),browserPlane=document.createElement('input'),browserRun=document.createElement('button'),browserView=document.createElement('div');browserGrid.append(new Option('完整頻率網格','exact'),new Option('僅精確交集','exact-overlap'));browserTol.type='number';browserTol.step='any';browserTol.max='0.01';browserRun.type='button';browserRun.textContent='比較研究版 mTRL 與獨立參考';for(const [name,el] of [['獨立 DUT S2P',browserRef],['頻率比對政策',browserGrid],['最大 |ΔS|',browserTol],['相同參考平面證據',browserPlane]] as const){const label=document.createElement('label');label.textContent=name;label.append(el);browserVerify.append(label);}browserVerify.append(browserRun,browserView);refStatus.after(browserVerify);
 const local=document.createElement('div');local.className='analysis-fields';
 const localField=(id:string,label:string,type='text')=>{const l=document.createElement('label'),q=document.createElement('input');q.type=type;if(type==='number')q.step='any';q.id=id;l.textContent=label;l.append(q);local.append(l);return q;};
 const nativeMethod=document.createElement('select');nativeMethod.id='mtrlLocalMethod';nativeMethod.append(new Option('NIST Multiline TRL','nist-mtrl'),new Option('TUG Multiline TRL','tug-mtrl'));const methodLabel=document.createElement('label');methodLabel.textContent='本機成熟求解器';methodLabel.append(nativeMethod);local.append(methodLabel);
 const nativeReflectFormat=document.createElement('select');nativeReflectFormat.id='mtrlLocalReflectFormat';nativeReflectFormat.append(new Option('完整雙埠 Reflect S2P','paired-s2p'),new Option('兩個獨立 Reflect S1P','separate-s1p'));const formatLabel=document.createElement('label');formatLabel.textContent='本機 Reflect 量測格式';formatLabel.append(nativeReflectFormat);local.append(formatLabel);
 const nativePaired=document.createElement('select');nativePaired.id='mtrlLocalPairedReflect';const pairedLabel=document.createElement('label');pairedLabel.textContent='本機完整雙埠 Reflect 原始檔';pairedLabel.append(nativePaired);local.append(pairedLabel);
 const nativeEr=localField('mtrlLocalEr','獨立有效介電常數估值','number'),nativeOffset=localField('mtrlLocalReflectOffset','Reflect offset (mm，相對最短線兩端，負值朝 VNA)','number'),nativePlane=localField('mtrlLocalPlane','本機輸出參考平面證據');nativeOffset.placeholder='請明確輸入（含 0）';nativePlane.maxLength=500;
 const nativeModel=document.createElement('select');nativeModel.id='mtrlLocalReferenceModel';nativeModel.append(new Option('獨立常數實數 Line Z0','characterized-constant-real'),new Option('NIST／TUG TEM 已知 C0／G=0','tem-capacitance-per-length'));const modelLabel=document.createElement('label');modelLabel.textContent='本機參考阻抗模型';modelLabel.append(nativeModel);local.append(modelLabel);
 const nativeC0=localField('mtrlLocalC0','獨立單位長度電容 C0 (pF/m)','number'),nativeC0Evidence=localField('mtrlLocalC0Evidence','C0 特性與 TEM 模型證據'),nativeC0Attest=localField('mtrlLocalC0Attest','確認 C0 已知、TEM 且 G=0 假設適用','checkbox');nativeC0Evidence.maxLength=500;
 const nativeStart=localField('mtrlLocalBandStartGHz','本機選定頻帶起點 (GHz；選填)','number'),nativeStop=localField('mtrlLocalBandStopGHz','本機選定頻帶終點 (GHz；選填)','number');
 const nistStd=localField('mtrlLocalMaximumNstd','NIST 最大 normalized standard deviation（選填）','number');
 const tugPhase=localField('mtrlLocalMinimumEffectivePhase','TUG 最小有效相位 (°；選填)','number');
 const shift1=localField('mtrlLocalShiftP1','NIST Port 1 參考面位移 (mm；選填)','number'),shift2=localField('mtrlLocalShiftP2','NIST Port 2 參考面位移 (mm；選填)','number');
 const shiftProof=localField('mtrlLocalShiftEvidence','NIST 參考面位移物理依據');shiftProof.maxLength=500;
 function updateNativeReference(){const useC0=nativeModel.value==='tem-capacitance-per-length',nist=nativeMethod.value==='nist-mtrl';nativeC0.disabled=nativeC0Evidence.disabled=nativeC0Attest.disabled=!useC0;nativeC0Attest.checked=false;nistStd.disabled=shift1.disabled=shift2.disabled=shiftProof.disabled=!nist;tugPhase.disabled=nist;for(const q of [nativeC0,nativeC0Evidence,nativeC0Attest,nistStd,shift1,shift2,shiftProof,tugPhase])q.closest('label')!.hidden=q.disabled;}
 nativeMethod.onchange=()=>{refAttest.checked=false;updateNativeReference();};
 nativeModel.onchange=updateNativeReference;nativeC0.oninput=nativeC0Evidence.oninput=()=>{nativeC0Attest.checked=false;};updateNativeReference();
 const nativeVerify=localField('mtrlLocalVerify','本機求解後要求獨立 DUT 全頻通過才輸出','checkbox');
 const nativeVerifyRef=document.createElement('select');nativeVerifyRef.id='mtrlLocalVerifyReference';const verifyLabel=document.createElement('label');verifyLabel.textContent='獨立表徵 DUT S2P';verifyLabel.append(nativeVerifyRef);local.append(verifyLabel);
 const nativeVerifyGrid=document.createElement('select');nativeVerifyGrid.id='mtrlLocalVerifyGrid';nativeVerifyGrid.append(new Option('完整選定頻帶精確頻點','exact'),new Option('僅比較精確交集（仍須全頻通過才輸出）','exact-overlap'));const gridLabel=document.createElement('label');gridLabel.textContent='驗證頻率網格';gridLabel.append(nativeVerifyGrid);local.append(gridLabel);
 const nativeVerifyTol=localField('mtrlLocalVerifyTolerance','獨立 DUT 最大複數 |ΔS|','number'),nativeVerifyProof=localField('mtrlLocalVerifyEvidence','獨立 DUT 特性量測證據'),nativeVerifyPlane=localField('mtrlLocalVerifyPlane','獨立 DUT 參考平面一致證據');nativeVerifyProof.maxLength=nativeVerifyPlane.maxLength=500;nativeVerifyTol.max='0.01';
 function updateNativeVerification(){for(const q of [nativeVerifyRef,nativeVerifyGrid,nativeVerifyTol,nativeVerifyProof,nativeVerifyPlane]){q.disabled=!nativeVerify.checked;q.closest('label')!.hidden=q.disabled;}}
 nativeVerify.onchange=updateNativeVerification;updateNativeVerification();
 sw.append(new Option('互易元件間接估算（本機）','indirect-reciprocal'));
 const indirect=initIndirectSwitchFields(local,'mtrl',access,()=>invalidate());
 const nativeJob=document.createElement('button');nativeJob.type='button';nativeJob.id='mtrlLocalJob';nativeJob.textContent='匯出 scikit-rf 本機 mTRL 工作檔';local.append(nativeJob);const note=document.createElement('p');note.textContent='條件門檻只控制頻點有效性，不會調整解或選擇 DUT 最小誤差。C0 必須獨立取得，NIST 位移需明示證據；TUG 不接受此位移設定。';local.append(note);rolePanel.append(local);
 nativeJob.onclick=()=>{try{
  const useC0=nativeModel.value==='tem-capacitance-per-length';
  if(!attest.checked||!n()||!['short','open'].includes(reflect.value)||!['thru-ends','thru-midpoint'].includes(plane.value)||(useC0?!nativeC0Attest.checked:!refAttest.checked))throw Error('先確認量測條件及所選獨立參考阻抗模型');
  if(!['nist-mtrl','tug-mtrl'].includes(nativeMethod.value))throw Error('Invalid mature multiline method');
  const read=(q:HTMLInputElement)=>{if(!q.value.trim()||!Number.isFinite(Number(q.value)))throw Error('Invalid '+q.id);return Number(q.value);};
  const src=localJobSources(access.sources()),ls=lengths.slice(0,n()).map(q=>read(q)/1000),er=read(nativeEr),off=read(nativeOffset)/1000,nZ=useC0?undefined:read(natural),tZ=read(target);
  if(ls[0]<0||ls.some((x,i)=>i>0&&x<=ls[i-1])||er<=0||(nZ!==undefined&&nZ<=0)||tZ<=0||ls[0]>0&&plane.value!=='thru-ends')throw Error('Line 須依實體長度遞增；非零短線須選 Thru ends；阻抗與介電常數須有效');
  if(!['resolved','explicit-zero-assumption'].includes(iso.value)||!['resolved','measured','indirect-reciprocal'].includes(sw.value))throw Error('Explicit measurement state required');
  if(sw.value==='indirect-reciprocal'&&iso.value!=='explicit-zero-assumption')throw Error('Indirect switch estimation requires explicit zero isolation');
  const capacitance=useC0?read(nativeC0)*1e-12:undefined;
  if(capacitance!==undefined&&(!Number.isFinite(capacitance)||capacitance<=0))throw Error('C0 必須為正值');
  const reference=useC0?{kind:'tem-capacitance-per-length',capacitance_F_per_m:capacitance,assumption:'TEM-G-per-length-zero',target_ohms:tZ,evidence:localJobEvidence(nativeC0Evidence.value,'independent TEM capacitance evidence')}:{ohms:nZ,target_ohms:tZ,evidence:localJobEvidence(evidence.value,'natural Z0 evidence')};
  if(!!nativeStart.value.trim()!==!!nativeStop.value.trim())throw Error('本機頻帶必須同時提供起訖值');
  const band=nativeStart.value.trim()?{band_hz:[read(nativeStart)*1e9,read(nativeStop)*1e9]}:{};
  if(band.band_hz&&(!band.band_hz.every(Number.isFinite)||band.band_hz[0]<0||band.band_hz[1]<band.band_hz[0]))throw Error('本機頻帶起訖值無效');
  if(nativeVerify.checked&&(read(nativeVerifyTol)<=0||read(nativeVerifyTol)>0.01))throw Error('獨立 DUT 複數誤差門檻須大於 0 且不超過 0.01');
  const verification=nativeVerify.checked?{verification:{reference:src(nativeVerifyRef.value,2),grid_policy:nativeVerifyGrid.value,max_abs_s_error:read(nativeVerifyTol),characterization_evidence:localJobEvidence(nativeVerifyProof.value,'independent DUT characterization'),reference_plane_evidence:localJobEvidence(nativeVerifyPlane.value,'matching DUT plane')}}:{};
  const nist=nativeMethod.value==='nist-mtrl';
  const maxStd=nist&&nistStd.value.trim()?read(nistStd):undefined,minPhase=!nist&&tugPhase.value.trim()?read(tugPhase):undefined;
  if(maxStd!==undefined&&maxStd<=0)throw Error('NIST normalized standard deviation threshold must be positive');
  if(minPhase!==undefined&&(minPhase<=0||minPhase>90))throw Error('TUG effective phase threshold must be in (0,90]');
  if(nist&&!!shift1.value.trim()!==!!shift2.value.trim())throw Error('參考面位移須同時提供兩埠數值');
  const shift=nist&&shift1.value.trim()?[read(shift1)/1000,read(shift2)/1000]:undefined;
  const conditioning={...(maxStd===undefined?{}:{maximum_normalized_std:maxStd}),...(minPhase===undefined?{}:{minimum_effective_phase_deg:minPhase})};
  const shiftSettings=shift?{reference_plane_shift_m:shift,...(shift.some(v=>v!==0)?{reference_plane_shift_evidence:localJobEvidence(shiftProof.value,'independent reference plane shift evidence')}:{})}:{};
  const job={...verification,...conditioning,...shiftSettings,method:nativeMethod.value,dut:src(dut.value,2),lines:sources.slice(0,n()).map(q=>src(q.value,2)),lengths_m:ls,reflect_input:nativeReflectFormat.value,reflect:nativeReflectFormat.value==='paired-s2p'?src(nativePaired.value,2):[src(r1.value,1),src(r2.value,1)],reflect_sign:reflect.value==='short'?-1:1,reflect_offset_m:off,er_est:er,reference_plane_evidence:localJobEvidence(nativePlane.value,'reference plane evidence'),natural_reference:reference,...band,isolation:{state:iso.value==='resolved'?'resolved-before-import':'explicit-zero'},switch_terms:sw.value==='indirect-reciprocal'?indirect.build(src,dut.value):sw.value==='measured'?{state:'measured',forward:src(forward.value,1),reverse:src(reverse.value,1)}:{state:'resolved-before-import'}};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'mtrl-local-job.json');refStatus.textContent='已匯出本機 mTRL 工作檔；不依賴研究版求解器結果';showStep(2);
 }catch(e){refStatus.textContent=e instanceof Error?e.message:String(e);showStep(2);}};
 let signature='',revision=0,result:{input:MultilineDutSweepInput;rows:MultilineDutRow[]}|undefined;
 const n=()=>{const v=Number(count.value);return Number.isInteger(v)&&v>=3&&v<=16?v:0;};
 function referenceReady(){browserView.replaceChildren();const missing=!result||!refAttest.checked||!natural.value.trim()||!target.value.trim()||![Number(natural.value),Number(target.value)].every(x=>Number.isFinite(x)&&x>0)||!evidence.value.trim();s2p.disabled=missing||!!result?.rows.some(q=>q.status!=='ok');browserRun.disabled=missing||!browserRef.value||!browserTol.value.trim()||!Number.isFinite(Number(browserTol.value))||Number(browserTol.value)<=0||Number(browserTol.value)>0.01||!browserPlane.value.trim();}
 for(const q of [natural,target,evidence])q.oninput=()=>{refAttest.checked=false;nativeC0Attest.checked=false;refStatus.textContent='參考條件已變更';referenceReady();};
 refAttest.onchange=referenceReady;browserRef.onchange=browserGrid.onchange=browserTol.oninput=browserPlane.oninput=referenceReady;
 browserRun.onclick=()=>{browserView.replaceChildren();try{if(!result||browserRun.disabled)throw Error('請確認獨立參考');const ref=access.lookup(browserRef.value)?.net;if(!ref)throw Error('缺少獨立 DUT');const q=multilineVerificationCsv(result.input,result.rows,ref,{kind:'user-attested-independent-constant-real-line-reference',naturalOhms:Number(natural.value),targetOhms:Number(target.value),evidence:evidence.value},Number(browserTol.value),browserPlane.value,browserGrid.value as 'exact'|'exact-overlap');showVerification(browserView,q,Number(browserTol.value),'mTRL 獨立參考誤差');bandReview(browserView,q,Number(browserTol.value),{method:'mtrl',dut:result.input.dut.sourceId,reference:ref.sourceId,naturalOhms:Number(natural.value),targetOhms:Number(target.value),plane:browserPlane.value,grid:browserGrid.value,lineEvidence:evidence.value});download(new Blob(['\ufeff',q.csv],{type:'text/csv;charset=utf-8'}),'mtrl-independent-verification.csv');refStatus.textContent=(q.accepted?'PASS':q.overlapAccepted?'PARTIAL PASS':'FAIL')+' | '+q.valid+'/'+q.compared+' valid / '+result.rows.length+' total | 研究版數值比對，非精度認證';}catch(e){refStatus.textContent=String(e);}};
 function invalidate(reset=true){if(reset)attest.checked=false;indirect.show(sw.value==='indirect-reciprocal');refAttest.checked=false;nativeC0Attest.checked=false;revision++;result=undefined;out.disabled=true;referenceReady();refStatus.textContent='請先完成校正及確認獨立參考證據';comparison.clear();
  const k=n(),measured=sw.value==='measured';forward.disabled=reverse.disabled=!measured;nativePaired.disabled=nativeReflectFormat.value!=='paired-s2p';
  for(let i=0;i<16;i++){get('mtrlSourceField'+i).hidden=get('mtrlLengthField'+i).hidden=i>=k;}
  run.disabled=sw.value==='indirect-reciprocal'||!k||!attest.checked||!iso.value||!sw.value||!plane.value||!reflect.value||[...sources.slice(0,k),r1,r2,dut,...(measured?[forward,reverse]:[])].some(q=>!q.value)||[...lengths.slice(0,k),offset,min,max].some(q=>!q.value.trim());
  status.textContent='研究版：自然參考阻抗，尚未取得物理精度驗證。';
 }
 for(const q of [...sources,r1,r2,dut,forward,reverse,sw,iso,plane,reflect,nativeReflectFormat,nativePaired])q.onchange=()=>invalidate();
 for(const q of [count,...lengths,offset,min,max])q.oninput=()=>invalidate();
 for(const q of [nativeEr,nativeOffset,nativePlane])q.oninput=()=>invalidate();
 attest.onchange=()=>invalidate(false);
 run.onclick=()=>void access.run(async()=>{invalidate(false);const token=revision;try{
  if(run.disabled)throw Error('請完成並確認所有校正條件');
  const net=(q:HTMLSelectElement)=>{const a=access.lookup(q.value)?.net;if(!a)throw Error('Missing source: '+q.id);return a;};
  if(!['short','open'].includes(reflect.value)||!['resolved','measured'].includes(sw.value)||!['resolved','explicit-zero-assumption'].includes(iso.value)||!['thru-ends','thru-midpoint'].includes(plane.value))throw Error('Invalid measurement state');
  const input:MultilineDutSweepInput={lines:sources.slice(0,n()).map((q,i)=>({network:net(q),lengthM:Number(lengths[i].value)/1000})),reflect1:net(r1),reflect2:net(r2),dut:net(dut),reflectOffsetM:Number(offset.value)/1000,phaseVelocityMin:Number(min.value),phaseVelocityMax:Number(max.value),expectedReflectPhaseRad:reflect.value==='short'?Math.PI:0,isolation:iso.value as MultilineDutSweepInput['isolation'],outputPlane:plane.value as MultilineDutSweepInput['outputPlane'],switchTerms:sw.value==='measured'?{kind:'measured',forward:net(forward),reverse:net(reverse)}:{kind:'resolved'}};
  const rows:MultilineDutRow[]=[];let invalid=0,last=performance.now();
  for(const q of calibrateMultilineDutSweep(input)){rows.push(q);if(q.status==='invalid')invalid++;if(performance.now()-last>=16){status.textContent=rows.length+' / '+input.dut.freqHz.length;await new Promise<void>(r=>setTimeout(r,0));if(token!==revision)return;last=performance.now();}}
  if(token!==revision)return;result={input,rows};out.disabled=false;showStep(2);
  comparison.show(input.dut,rows.map(q=>({index:q.index,frequencyHz:q.frequencyHz,matrix:q.status==='ok'?q.calibrated:undefined})),'Multiline TRL');
  status.textContent=rows.length+' points | '+invalid+' invalid | Research only';referenceReady();
 }catch(e){if(token===revision)status.textContent=e instanceof Error?e.message:String(e);}});
 out.onclick=()=>{try{if(result)download(new Blob(['\ufeff',multilineDutCsv(result.input,result.rows)],{type:'text/csv;charset=utf-8'}),'multiline-trl-research.csv');}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 s2p.onclick=()=>{try{if(!result||s2p.disabled)throw Error('獨立參考阻抗證據不足');const text=multilineRenormalizedTouchstone(result.input,result.rows,{kind:'user-attested-independent-constant-real-line-reference',naturalOhms:Number(natural.value),targetOhms:Number(target.value),evidence:evidence.value});download(new Blob([text],{type:'text/plain'}),'multiline-trl-research-renormalized.s2p');refStatus.textContent='已輸出研究版 S2P；非物理精度認證';}catch(e){refStatus.textContent=e instanceof Error?e.message:String(e);}};
 invalidate();return ()=>{const available=access.sources().filter(s=>[1,2].includes(access.lookup(s.id)?.net?.ports??0)),next=JSON.stringify(available.map(s=>[s.id,sourceLabel(s),access.lookup(s.id)?.net?.ports]));summary.textContent='已匯入 '+available.length+' 個可用 S1P／S2P 檔案';if(next===signature)return;signature=next;indirect.refresh();
 for(const q of [...sources,dut,r1,r2,forward,reverse,nativePaired,nativeVerifyRef,browserRef]){const previous=q.value,ports=sources.includes(q)||q===dut||q===nativePaired||q===nativeVerifyRef||q===browserRef?2:1,eligible=available.filter(s=>access.lookup(s.id)?.net?.ports===ports);q.replaceChildren(new Option('請選擇',''));for(const s of eligible)q.append(new Option(sourceLabel(s),s.id));q.value=eligible.some(s=>s.id===previous)?previous:'';}invalidate();};
}
