import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {localJobSources,localJobEvidence} from '../../packages/project/local-calibration-job';
import {download} from './browser-export';

interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined}
export function initMultiportLine(parent:HTMLElement,access:Access):()=>void{
 const panel=document.createElement('section');panel.id='multiportLinePanel';panel.className='analysis-fields';
 const h=document.createElement('h3');h.textContent='四埠 TRL／LRL／Multiline TRL（本機）';panel.append(h);
 const note=document.createElement('p');note.textContent='三組實體埠對各自求解，必須使用已獨立表徵的共同固定實數線路阻抗。原始 S4P 與線路參考阻抗須相同。輸出可整體轉換阻抗，非獨立物理認證。';panel.append(note);
 const label=(p:HTMLElement,id:string,name:string,q:HTMLInputElement|HTMLSelectElement)=>{const l=document.createElement('label');l.textContent=name;q.id=id;l.append(q);p.append(l);return l;};
 const input=(p:HTMLElement,id:string,name:string,type='text')=>{const q=document.createElement('input');q.type=type;if(type==='number')q.step='any';q.maxLength=500;label(p,id,name,q);return q;};
 const choice=(p:HTMLElement,id:string,name:string,opts:[string,string][])=>{const q=document.createElement('select');for(const [v,t] of opts)q.append(new Option(t,v));label(p,id,name,q);return q;};
 const fields:{q:HTMLSelectElement;ports:()=>1|2|4}[]=[];
 const source=(p:HTMLElement,id:string,name:string,ports:()=>1|2|4)=>{const q=choice(p,id,name,[['','請選擇']]);fields.push({q,ports});return q;};
 const method=choice(panel,'multiportLineMethod','校正方法',[['trl','TRL'],['lrl','LRL'],['nist-mtrl','NIST mTRL'],['tug-mtrl','TUG mTRL']]);
 const measured=choice(panel,'multiportLineMeasuredPorts','標準件格式',[['2','S2P 各埠對'],['4','原始 S4P']]);const ports=()=>measured.value==='4'?4 as const:2 as const;
 const dut=source(panel,'multiportLineDut','原始 DUT S4P',()=>4);
 const switches=Array.from({length:4},(_,i)=>source(panel,'multiportLineSwitch'+(i+1),'Port '+(i+1)+' Switch Term S1P',()=>1));
 const iso=choice(panel,'multiportLineIsolationMode','Isolation',[['','請明示'],['explicit-zero','明示零假設'],['measured','實測 S4P']]);
 const isolation=source(panel,'multiportLineIsolation','Isolation S4P',()=>4);
 const natural=input(panel,'multiportLineNatural','共同特徵阻抗 Ω','number'),target=input(panel,'multiportLineTarget','輸出參考阻抗 Ω（選填）','number');
 const anchor=input(panel,'multiportLineNaturalEvidence','獨立特徵阻抗表徵證據'),plane=input(panel,'multiportLinePlane','共同參考平面證據'),acq=input(panel,'multiportLineAcquisition','原始量測、實際埠序、未使用埠終端證據');
 const phase=input(panel,'multiportLinePhase','最小線路相位間隔 °','number'),common=input(panel,'multiportLineCommon','最大共用埠複數係數差異','number');
 const pairFields=['1-2','1-3','1-4'].map(pair=>{
  const g=document.createElement('fieldset'),l=document.createElement('legend');l.textContent='Port '+pair;g.append(l);panel.append(g);
  const count=input(g,'multiportLineCount'+pair,'線數 2–16','number');count.min='2';count.max='16';count.step='1';count.value='2';
  const sign=choice(g,'multiportLineSign'+pair,'Reflect',[['-1','Short'],['1','Open']]);
  const er=input(g,'multiportLineEr'+pair,'有效介電常數初估','number'),reflect=source(g,'multiportLineReflect'+pair,'對稱 Reflect',ports);
  const rows=Array.from({length:16},(_,i)=>{const div=document.createElement('div');g.append(div);return {div,q:source(div,'multiportLineSource'+pair+'-'+i,'Line '+(i+1),ports),length:input(div,'multiportLineLength'+pair+'-'+i,'線長 mm','number')};});
  return {pair,count,sign,er,reflect,rows};
 });
 const verify=input(panel,'multiportLineVerify','獨立 DUT 全頻驗收','checkbox');verify.checked=true;
 const reference=source(panel,'multiportLineReference','獨立表徵 DUT S4P',()=>4),tol=input(panel,'multiportLineTolerance','最大複數 S 誤差','number'),proof=input(panel,'multiportLineVerificationEvidence','獨立 DUT 表徵證據'),refPlane=input(panel,'multiportLineVerificationPlane','相同參考平面證據');
 const attest=input(panel,'multiportLineAttest','確認共同自然阻抗與全部實際量測條件','checkbox');
 const status=document.createElement('p');status.id='multiportLineStatus';status.className='notice';
 const button=document.createElement('button');button.type='button';button.id='multiportLineJob';button.textContent='匯出四埠線校正工作檔';panel.append(button,status);parent.after(panel);
 const multiline=()=>method.value.endsWith('mtrl');
 const ready=()=>{isolation.disabled=iso.value!=='measured';for(const q of [reference,tol,proof,refPlane])q.disabled=!verify.checked;for(const p of pairFields){p.count.disabled=!multiline();const k=multiline()?Number(p.count.value):2;p.rows.forEach((r,i)=>r.div.hidden=i>=k);}};
 const invalidate=()=>{attest.checked=false;status.textContent='設定已變更，請重新確認';ready();};
 for(const {q} of fields)q.onchange=invalidate;
 for(const q of [natural,target,anchor,plane,acq,phase,common,tol,proof,refPlane])q.oninput=invalidate;
 for(const p of pairFields){p.count.oninput=p.er.oninput=invalidate;p.sign.onchange=invalidate;for(const r of p.rows)r.length.oninput=invalidate;}
 iso.onchange=verify.onchange=invalidate;method.onchange=()=>{for(const p of pairFields)p.count.value=multiline()?'3':'2';invalidate();};
 button.onclick=()=>{try{
  if(!attest.checked)throw Error('請確認實際量測條件');if(!['explicit-zero','measured'].includes(iso.value))throw Error('Explicit isolation required');
  const src=localJobSources(access.sources()),file=(q:HTMLSelectElement,p:1|2|4)=>{if(access.lookup(q.value)?.net?.ports!==p)throw Error('Select '+q.id);return src(q.value,p);};
  const num=(q:HTMLInputElement,zero=false)=>{const v=Number(q.value);if(!q.value.trim()||!Number.isFinite(v)||(zero?v<0:v<=0))throw Error('Invalid '+q.id);return v;};
  const z=num(natural),m=num(phase);if(m>=90)throw Error('Phase margin must be below 90 degrees');
  const original=file(dut,4),network=access.lookup(dut.value)!.net!;
  if(network.z0.some(v=>v.re!==z||v.im!==0))throw Error('Common natural reference must equal original S4P impedance');
  if(new Set(switches.map(q=>q.value)).size!==4)throw Error('Four distinct measured switch sources required');
  const seen=new Set<string>();
  const pairs=Object.fromEntries(pairFields.map(p=>{const n=multiline()?Number(p.count.value):2;if(!Number.isInteger(n)||n<(multiline()?3:2)||n>16)throw Error('Invalid line count');
   const rows=p.rows.slice(0,n),lengths=rows.map(r=>num(r.length,true)/1000);
   if(lengths.some((v,i)=>i>0&&v<=lengths[i-1])||method.value==='trl'&&lengths[0]!==0||method.value==='lrl'&&lengths[0]===0)throw Error('Invalid physical line lengths for '+method.value);
   const lines=rows.map(r=>{const v=file(r.q,ports());if(seen.has(v.sha256)||v.sha256===original.sha256)throw Error('Distinct line acquisitions per physical pair required');seen.add(v.sha256);return v;});
   const reflect=file(p.reflect,ports());if(lines.some(v=>v.sha256===reflect.sha256)||reflect.sha256===original.sha256)throw Error('Reflect must be a separate acquisition');
   return [p.pair,{lines,lengths_m:lengths,reflect,reflect_sign:Number(p.sign.value),er_est:num(p.er)}];}));
  const verification=verify.checked?{verification:{reference:file(reference,4),grid_policy:'exact',max_abs_s_error:num(tol),characterization_evidence:localJobEvidence(proof.value,'independent characterization'),reference_plane_evidence:localJobEvidence(refPlane.value,'reference plane')}}:{};
  if(verification.verification?.reference.sha256===original.sha256)throw Error('Independent DUT reference must differ');
  const job={line_pair_method:method.value,dut:original,line_pairs:pairs,measured_standard_ports:ports(),switch_terms_by_port:Object.fromEntries(switches.map((q,i)=>[String(i+1),file(q,1)])),
   isolation:iso.value==='measured'?{state:'measured',source:file(isolation,4)}:{state:'explicit-zero'},
   natural_reference:{ohms:z,evidence:localJobEvidence(anchor.value,'independent natural reference')},...(target.value.trim()?{target_ohms:num(target)}:{}),
   reference_plane_evidence:localJobEvidence(plane.value,'common reference plane'),acquisition_evidence:localJobEvidence(acq.value,'raw acquisition evidence'),
   minimum_line_phase_margin_deg:m,maximum_common_port_delta:num(common),...verification};
  download(new Blob([JSON.stringify(job,null,2)],{type:'application/json'}),'multiport-line-local-job.json');status.textContent='已匯出；python tools/run_rf_job.py multiport-line-local-job.json。尚未完成實體精度驗收。';
 }catch(e){status.textContent=(e as Error).message;}};
 let signature='';
 const refresh=()=>{const available=access.sources().filter(s=>[1,2,4].includes(access.lookup(s.id)?.net?.ports??0));const next=JSON.stringify([ports(),available.map(s=>[s.id,sourceLabel(s),access.lookup(s.id)?.net?.ports])]);if(next===signature)return;signature=next;for(const field of fields){const q=field.q,prior=q.value,eligible=available.filter(s=>access.lookup(s.id)?.net?.ports===field.ports());q.replaceChildren(new Option('請選擇',''));for(const s of eligible)q.append(new Option(sourceLabel(s),s.id));q.value=eligible.some(s=>s.id===prior)?prior:'';}invalidate();};
 measured.onchange=refresh;ready();return refresh;
}
