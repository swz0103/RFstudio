import type {Source} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {svg} from '../../packages/chart/xy';
import {packLocalJob} from '../../packages/project/local-job-bundle';
import {download} from './browser-export';

interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
type RI=[number,number];
type Series={label:string;values:(number|null)[]};
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid calibration report object');return v as Record<string,unknown>;};
const finite=(v:unknown):number=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error('Invalid finite calibration report number');return v;};
const ri=(v:unknown):RI=>{if(!Array.isArray(v)||v.length!==2)throw Error('Invalid report complex value');return [finite(v[0]),finite(v[1])];};
const vec=(v:unknown,n:number):unknown[]=>{if(!Array.isArray(v)||v.length!==n)throw Error('Calibration report array size mismatch');return v;};
const hash=(v:unknown):string=>{if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))throw Error('Invalid calibration source SHA');return v;};
const close=(a:number,b:number)=>Math.abs(a-b)<=1e-12+1e-10*Math.abs(b);

/** A read-only native report inspector. Validates source identity and raw DUT
 * data, not a second calibration or a trusted certification. Never publishes
 * a corrected SnP from a report. Original verified CLI output remains separate. */
function inspect(raw:unknown,access:Access){
 const q=object(raw),method=String(q.method);
 if(q.engine!=='scikit-rf'||!['sol','solt','solr','trl','lrl','nist-mtrl','tug-mtrl'].includes(method))throw Error('Unsupported mature calibration report');
 const hashes=object(q.source_sha256),sourceIds=Object.values(hashes).map(hash),dutId=hash(hashes.dut);
 if(!sourceIds.length||sourceIds.length>100||sourceIds.some(id=>!access.lookup(id)?.net))throw Error('請先匯入報告所有原始 SnP 來源');
 const dut=access.lookup(dutId)?.net,p=method==='sol'?1:2;
 if(!dut||dut.ports!==p||q.original_points!==dut.freqHz.length)throw Error('Original DUT size mismatch');
 const target=finite(q.target_ohms);if(target<=0)throw Error('Invalid target reference');
 if(!Array.isArray(q.frequency_Hz)||!q.frequency_Hz.length||q.frequency_Hz.length>50000)throw Error('Report point limit exceeded');
 const f=q.frequency_Hz.map(finite),n=f.length,indices=vec(q.original_indices,n).map(finite),flags=vec(q.valid,n),reasons=vec(q.invalid_reasons,n);
 const rawRows=vec(q.raw_dut_ri,n),corrected=vec(q.corrected_ri,n),valid:boolean[]=[];
 const series:Series[]=[];
 const add=(label:string,values:(number|null)[])=>series.push({label,values});
 const rawMag=Array.from({length:p*p},()=>[] as (number|null)[]),correctedMag=Array.from({length:p*p},()=>[] as (number|null)[]);
 const matrix=(v:unknown):RI[]=>vec(v,p).flatMap(row=>vec(row,p).map(ri));
 for(let k=0;k<n;k++){
  const i=indices[k];
  if(!Number.isSafeInteger(i)||i<0||i>=dut.freqHz.length||(k>0&&i<=indices[k-1])||dut.freqHz.at(i)!==f[k])throw Error('Original DUT frequency/index mismatch');
  if(typeof flags[k]!=='boolean'||!Array.isArray(reasons[k])||(reasons[k] as unknown[]).some(v=>typeof v!=='string'||v.length>300)||flags[k]===true&&(reasons[k] as unknown[]).length||flags[k]===false&&!(reasons[k] as unknown[]).length)throw Error('Invalid frequency status');
  const ok=flags[k]===true;valid.push(ok);
  const a=matrix(rawRows[k]),b=ok?matrix(corrected[k]):null;
  if(!ok&&corrected[k]!==null)throw Error('Invalid frequency must not carry corrected S');
  for(let j=0;j<p*p;j++){
   const ix=i*p*p+j;
   if(!dut.mask.at(ix)||!close(a[j][0],dut.data.at(2*ix)!)||!close(a[j][1],dut.data.at(2*ix+1)!))throw Error('Raw DUT RI differs from source');
   rawMag[j].push(Math.hypot(...a[j]));correctedMag[j].push(b?Math.hypot(...b[j]):null);
  }
 }
 for(let j=0;j<p*p;j++){const name='S'+(Math.floor(j/p)+1)+(j%p+1);add('原始 '+name+' magnitude',rawMag[j]);add('校正 '+name+' magnitude',correctedMag[j]);}
 const complexSeries=(label:string,v:unknown)=>{
  const values=vec(v,n).map(x=>x===null?null:ri(x));
  add(label+' Real',values.map(x=>x?.[0]??null));add(label+' Imag',values.map(x=>x?.[1]??null));
 };
 const coefs=object(q.coefficients);const terms=Object.keys(coefs);
 if(!terms.length||terms.length>64||terms.some(k=>!k||k.length>100||!/^[a-zA-Z0-9 _()-]+$/.test(k)))throw Error('Invalid error term names');
 for(const k of terms)complexSeries('Error term '+k,coefs[k]);
 for(const [key,label] of [['gamma_per_m_ri','γ (1/m)'],['effective_permittivity_ri','εeff'],['characteristic_impedance_ri','Zc (Ω)']] as const)if(q[key]!==undefined)complexSeries(label,q[key]);
 if(q.distributed_line_model!==undefined){
  const model=object(q.distributed_line_model),rows=vec(model.rows,n).map(v=>v===null?null:object(v));
  if(model.available_points!==rows.filter(v=>v!==null).length)throw Error('RLGC report count mismatch');
  for(const [key,label] of [['R_ohm_per_m','R′ (Ω/m)'],['L_H_per_m','L′ (H/m)'],['G_S_per_m','G′ (S/m)'],['C_F_per_m','C′ (F/m)']] as const)add(label,rows.map(v=>v===null?null:finite(v[key])));
 }
 const diagnostic=(container:string,key:string,label:string)=>{if(q[container]!==undefined){const v=object(q[container])[key];if(v!==undefined)add(label,vec(v,n).map(x=>x===null?null:finite(x)));}};
 diagnostic('twelve_term_consistency','residual_magnitude','SOLT 12-term consistency residual');
 diagnostic('line_condition','solved_phase_distance_from_180_deg','Line phase margin (°)');
 diagnostic('multiline_conditioning','best_pair_phase_margin_deg','Best line pair phase margin (°)');
 diagnostic('multiline_conditioning','metric','Multiline conditioning metric');
 diagnostic('unknown_thru_diagnostics','phase_estimate_error_deg','SOLR phase estimate error (°)');
 diagnostic('unknown_thru_diagnostics','reciprocity_delta','SOLR reciprocity error');
 return {method,dutId,sourceIds,target,f,indices,valid,reasons:reasons as string[][],series,referenceMode:String(q.reference_mode??'unspecified')};
}

export function initNativeReport(parent:HTMLElement,access:Access):()=>void{
 const panel=document.createElement('section');panel.className='analysis-fields';panel.id='nativeCalibrationReport';
 const heading=document.createElement('h3');heading.textContent='成熟校正結果檢視（本機 calibration.json）';panel.append(heading);
 const note=document.createElement('p');note.textContent='支援 SOL / SOLT / SOLR / TRL / LRL / NIST / TUG。核對原始來源與 DUT RI；數值由本機報告提供，不重新求解、不認證物理精度、不直接輸出校正 SnP。無效點與拒絕原因保留。';panel.append(note);
 const launcher=document.createElement('p');launcher.textContent='統一本機執行方式：將 Web 工作檔 JSON 與原始 SnP 放在同一資料夾，於已安裝專案依賴的本機執行 python tools/run_rf_job.py <工作檔.json>。依工作檔自動選擇成熟引擎，結果存於同名 -output 資料夾；不覆蓋舊結果。';panel.append(launcher);
 const bundleLabel=document.createElement('label');bundleLabel.textContent='將已匯出的工作檔 JSON 與目前原始 SnP 封裝為 .rfjob';
 const bundleFile=document.createElement('input');bundleFile.id='nativeJobBundleFile';bundleFile.type='file';bundleFile.accept='.json,application/json';bundleLabel.append(bundleFile);panel.append(bundleLabel);
 const bundleStatus=document.createElement('p');bundleStatus.id='nativeJobBundleStatus';bundleStatus.className='notice';panel.append(bundleStatus);
 bundleFile.onchange=()=>{const f=bundleFile.files?.[0];bundleFile.value='';if(!f)return;void access.run(async()=>{try{
  if(f.size>128*1024)throw Error('Local job manifest too large');
  const job=JSON.parse(await f.text()),bundle=await packLocalJob(job,access.sources());
  download(bundle,'rf-studio-calibration.rfjob');bundleStatus.textContent='已封裝原始檔與工作檔；本機執行 python tools/run_rf_job.py rf-studio-calibration.rfjob。未上傳、未求解。';
 }catch(e){bundleStatus.textContent=(e as Error).message;}});};
 const label=document.createElement('label');label.textContent='匯入校正報告';const file=document.createElement('input');file.id='nativeReportFile';file.type='file';file.accept='.json,application/json';label.append(file);panel.append(label);
 const status=document.createElement('p');status.id='nativeReportStatus';status.className='notice';panel.append(status);
 const metric=document.createElement('select');metric.id='nativeReportMetric';const ml=document.createElement('label');ml.textContent='工程曲線';ml.append(metric);panel.append(ml);
 const index=document.createElement('input');index.id='nativeReportIndex';index.type='number';index.min='0';index.step='1';const il=document.createElement('label');il.textContent='選定頻點（報告索引）';il.append(index);panel.append(il);
 const sample=document.createElement('p');sample.id='nativeReportSample';panel.append(sample);
 const chart=document.createElement('div');chart.id='nativeReportPlot';panel.append(chart);parent.after(panel);
 let report:ReturnType<typeof inspect>|undefined,revision=0;
 const reset=()=>{revision++;report=undefined;metric.replaceChildren();metric.disabled=index.disabled=true;sample.textContent='';chart.replaceChildren();};
 const draw=()=>{chart.replaceChildren();if(!report)return;const s=report.series[Number(metric.value)];if(!s)return;chart.innerHTML=svg(report.f.map((x,i)=>({x,y:s.values[i]??NaN})),'native report','頻率 (GHz)',1e9,'Report value',true);showSample();};
 const showSample=()=>{if(!report)return;const i=Number(index.value),s=report.series[Number(metric.value)];if(!index.value.trim()||!Number.isInteger(i)||i<0||i>=report.f.length||!s){sample.textContent='Invalid report point';return;}sample.textContent='原始 index '+report.indices[i]+'｜'+report.f[i]+' Hz｜'+(report.valid[i]?'報告有效':'報告拒絕：'+report.reasons[i].join(', '))+'｜'+s.label+' = '+(s.values[i]??'無值');};
 metric.onchange=draw;index.oninput=showSample;
 file.onchange=()=>{const f=file.files?.[0];file.value='';if(!f)return;void access.run(async()=>{reset();const token=revision;try{if(f.size>32*1024*1024)throw Error('Calibration report exceeds 32 MiB');const raw=JSON.parse(await f.text());if(token!==revision)return;const checked=inspect(raw,access);if(token!==revision)return;report=checked;metric.replaceChildren(...checked.series.map((s,i)=>new Option(s.label,String(i))));metric.value='1';metric.disabled=index.disabled=false;index.max=String(checked.f.length-1);index.value='0';status.textContent='原始來源及 DUT RI 已核對｜'+checked.method+'｜有效 '+checked.valid.filter(Boolean).length+'/'+checked.f.length+'｜目標 '+checked.target+' Ω｜'+checked.referenceMode+'；報告數值未重新求解。';draw();}catch(e){if(token===revision){reset();status.textContent=(e as Error).message;}}});};
 reset();status.textContent='請先匯入所有原始量測與標準件 SnP，再匯入報告。';
 return ()=>{if(report&&report.sourceIds.some(id=>!access.lookup(id)?.net)){reset();status.textContent='原始來源已移除，報告檢視失效。';}};
}
