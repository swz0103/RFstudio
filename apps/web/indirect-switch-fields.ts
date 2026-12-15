import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {localJobEvidence,localJobSources} from '../../packages/project/local-calibration-job';

interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined}
/** Native-only indirect switch estimation controls. Never manufacture a
 * measured S1P, and never allow the research browser solver to treat this
 * state as already-resolved switch terms. */
export function initIndirectSwitchFields(parent:HTMLElement,prefix:string,access:Access,onChange:()=>void){
 const panel=document.createElement('fieldset');panel.id=prefix+'IndirectPanel';panel.className='analysis-fields';panel.hidden=true;
 const title=document.createElement('legend');title.textContent='互易元件間接估算 Switch Terms（本機）';panel.append(title);
 const note=document.createElement('p');note.textContent='至少三個不同的原始互易二埠元件；需具足夠傳輸及不同反射特性，與校正資料相同量測條件。僅本機成熟求解器支援，非直接量測。';panel.append(note);
 const input=(key:string,label:string,type='text')=>{const l=document.createElement('label'),q=document.createElement('input');q.id=prefix+key;q.type=type;if(type==='number')q.step='any';q.maxLength=500;l.textContent=label;l.append(q);panel.append(l);return q;};
 const count=input('IndirectCount','互易元件數量 (3–16)','number');count.min='3';count.max='16';count.step='1';count.value='3';
 const rows=Array.from({length:16},(_,i)=>{const label=document.createElement('label'),q=document.createElement('select');q.id=prefix+'IndirectDevice'+i;label.textContent='互易元件 '+(i+1)+' S2P';label.append(q);panel.append(label);q.onchange=onChange;return {label,q};});
 const reciprocal=input('IndirectReciprocity','物理互易性證據'),acq=input('IndirectAcquisition','相同原始量測條件證據'),tx=input('IndirectMinTransmission','最小原始傳輸幅值','number'),rank=input('IndirectMinRcond','最小 rank-3 reciprocal condition','number'),nullspace=input('IndirectMaxNullRatio','最大零空間奇異值比例（四件以上選填）','number');
 const verify=input('IndirectDirectVerify','要求直接接收器參考全頻通過才使用估算','checkbox');
 const directSelect=(key:string,label:string)=>{const l=document.createElement('label'),q=document.createElement('select');q.id=prefix+key;l.textContent=label;l.append(q);panel.append(l);q.onchange=onChange;return q;};
 const directForward=directSelect('IndirectDirectForward','直接量測 Forward S1P'),directReverse=directSelect('IndirectDirectReverse','直接量測 Reverse S1P');
 const directLimit=input('IndirectDirectTolerance','直接量測最大複數誤差','number'),directProof=input('IndirectDirectEvidence','獨立直接接收器量測證據');
 const directReady=()=>{for(const q of [directForward,directReverse,directLimit,directProof])q.disabled=!verify.checked;};
 verify.onchange=()=>{directReady();onChange();};directLimit.oninput=directProof.oninput=onChange;directReady();
 const n=()=>{const v=Number(count.value);return Number.isInteger(v)&&v>=3&&v<=16?v:0;};
 const showRows=()=>{rows.forEach(({label},i)=>label.hidden=i>=n());nullspace.disabled=n()<4;};
 count.oninput=()=>{showRows();onChange();};for(const q of [reciprocal,acq,tx,rank,nullspace])q.oninput=onChange;
 showRows();parent.append(panel);
 const refresh=()=>{const available=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===2);for(const {q} of rows){const prior=q.value;q.replaceChildren(new Option('請選擇',''));for(const s of available)q.append(new Option(sourceLabel(s),s.id));q.value=available.some(s=>s.id===prior)?prior:'';}const directSources=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===1);for(const q of [directForward,directReverse]){const prior=q.value;q.replaceChildren(new Option('請選擇',''));for(const s of directSources)q.append(new Option(sourceLabel(s),s.id));q.value=directSources.some(s=>s.id===prior)?prior:'';}};
 const build=(src:ReturnType<typeof localJobSources>,dutId:string)=>{
  const k=n();if(!k)throw Error('Three to sixteen reciprocal devices required');
  const ids=rows.slice(0,k).map(({q})=>q.value);
  if(ids.some(id=>!id||id===dutId||access.lookup(id)?.net?.ports!==2)||new Set(ids).size!==k)throw Error('Select distinct original reciprocal S2P devices; DUT must be excluded');
  const read=(q:HTMLInputElement)=>{const v=Number(q.value);if(!q.value.trim()||!Number.isFinite(v)||v<=0)throw Error('Explicit positive '+q.id+' required');return v;};
  const r=read(rank),ratio=k>=4&&nullspace.value.trim()?read(nullspace):undefined;if(r>=1||ratio!==undefined&&ratio>=1)throw Error('Conditioning ratios must be below one');
  if(verify.checked&&(!directForward.value||!directReverse.value||directForward.value===directReverse.value||[directForward,directReverse].some(q=>access.lookup(q.value)?.net?.ports!==1)))throw Error('Select distinct original direct receiver S1P files');
  const verification=verify.checked?{direct_verification:{forward:src(directForward.value,1),reverse:src(directReverse.value,1),max_abs_error:read(directLimit),acquisition_evidence:localJobEvidence(directProof.value,'direct receiver acquisition evidence')}}:{};
  return {state:'indirect-reciprocal',estimation:{...verification,reciprocal_devices:ids.map(id=>src(id,2)),reciprocity_evidence:localJobEvidence(reciprocal.value,'reciprocity evidence'),acquisition_evidence:localJobEvidence(acq.value,'same acquisition evidence'),minimum_transmission:read(tx),minimum_rank3_rcond:r,...(ratio===undefined?{}:{maximum_nullspace_ratio:ratio})}};
 };
 return {refresh,show:(active:boolean)=>{panel.hidden=!active;},build};
}
