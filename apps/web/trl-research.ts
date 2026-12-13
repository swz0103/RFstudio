import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {calibrateTrlSweep,trlBandIndices,type TrlSweepInput,type TrlSweepRow} from '../../packages/calibration/trl-sweep';
import {calibrateMultilineDutSweep,type MultilineDutSweepInput,type MultilineDutRow} from '../../packages/calibration/trl-multiline-sweep';
import {trlDiagnosticCsv,trlRenormalizedTouchstone,trlVerificationCsv,multilineDutCsv,multilineRenormalizedTouchstone} from '../../packages/project/trl-export';
import {svg} from '../../packages/chart/xy';
import {download} from './browser-export';
interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
export function initTrlResearch(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const selectors=['trlThru','trlLine','trlR1','trlR2','trlDut'].map(id=>get<HTMLSelectElement>(id));
 const mode=get<HTMLSelectElement>('trlSwitchMode'),forward=get<HTMLSelectElement>('trlForward'),reverse=get<HTMLSelectElement>('trlReverse');
 const nums=['trlThruM','trlLineM','trlMin','trlMax'].map(id=>get<HTMLInputElement>(id));
 const reflect=get<HTMLSelectElement>('trlReflect'),plane=get<HTMLSelectElement>('trlPlane'),attest=get<HTMLInputElement>('trlAttest'),run=get<HTMLButtonElement>('trlRun'),out=get<HTMLButtonElement>('trlCsv'),status=get('trlStatus'),plot=get('trlPlot');
 const refFields=document.createElement('div');refFields.className='analysis-fields';
 const field=(name:string,el:HTMLElement)=>{const label=document.createElement('label');label.textContent=name;label.append(el);refFields.append(label);};
 const number=(id:string)=>{const q=document.createElement('input');q.type='number';q.step='any';q.id=id;return q;};
 const reflectInput=document.createElement('select');reflectInput.id='trlReflectInput';reflectInput.append(new Option('Separate isolated S1P','separate-s1p'),new Option('Paired raw S2P reflect','paired-s2p'));field('Reflect measurement format',reflectInput);
 const isoMode=document.createElement('select');isoMode.id='trlIsolationMode';isoMode.append(new Option('Resolved before import','resolved'),new Option('Explicit zero assumption','explicit-zero-assumption'),new Option('Measured matched ports S2P','measured'));field('Isolation state',isoMode);
 const isoSource=document.createElement('select');isoSource.id='trlIsolationSource';field('Matched-port isolation measurement',isoSource);
 const solver=document.createElement('select');solver.id='trlSolver';solver.append(new Option('Strict ideal consistency (legacy)','strict'),new Option('Measured eight-term QR (experimental)','measured-qr'));field('TRL solver',solver);
 const fitTolerance=number('trlFitTolerance');field('Measured standard fit max |ΔS| (explicit)',fitTolerance);
 const startGHz=number('trlBandStartGHz'),stopGHz=number('trlBandStopGHz');field('Optional band start (GHz)',startGHz);field('Optional band stop (GHz)',stopGHz);
 const natural=number('trlNaturalZ'),target=number('trlTargetZ');target.value='50';field('Independent natural line Z0 (Ω)',natural);field('Target Z0 (Ω)',target);
 const evidence=document.createElement('input');evidence.id='trlReferenceEvidence';evidence.maxLength=240;field('Reference evidence',evidence);
 const refAttest=document.createElement('input');refAttest.type='checkbox';refAttest.id='trlReferenceAttest';field('Confirm independently characterized constant real line reference',refAttest);
 const s2p=document.createElement('button');s2p.id='trlS2p';s2p.type='button';s2p.textContent='Export corrected S2P';refFields.append(s2p);
 const verifyRef=document.createElement('select');verifyRef.id='trlVerifyReference';field('Independent characterized DUT S2P',verifyRef);
 const verifyGrid=document.createElement('select');verifyGrid.id='trlVerifyGrid';verifyGrid.append(new Option('Exact full selected grid','exact'),new Option('Exact overlap only','exact-overlap'));field('Verification grid',verifyGrid);
 const verifyTol=number('trlVerifyTolerance');field('Independent DUT max |ΔS| tolerance',verifyTol);
 const planeEvidence=document.createElement('input');planeEvidence.id='trlVerifyPlaneEvidence';planeEvidence.maxLength=240;field('Matching DUT reference plane evidence',planeEvidence);
 const verify=document.createElement('button');verify.id='trlVerifyRun';verify.type='button';verify.textContent='Export independent DUT verification';refFields.append(verify);status.after(refFields);
 const refreshMulti=initMultilineResearch(access);
 let signature='',revision=0,result:{input:TrlSweepInput;rows:TrlSweepRow[]}|undefined;
 function referenceReady(){const missing=!result||!refAttest.checked||!natural.value.trim()||!target.value.trim()||![Number(natural.value),Number(target.value)].every(x=>Number.isFinite(x)&&x>0)||!evidence.value.trim();s2p.disabled=missing||!!result?.rows.some(q=>q.status!=='ok');verify.disabled=missing||!verifyRef.value||!verifyTol.value.trim()||!Number.isFinite(Number(verifyTol.value))||Number(verifyTol.value)<=0||!planeEvidence.value.trim();}
 for(const q of [natural,target,evidence])q.oninput=()=>{refAttest.checked=false;referenceReady();};refAttest.onchange=referenceReady;verifyRef.onchange=verifyGrid.onchange=verifyTol.oninput=planeEvidence.oninput=referenceReady;
 function invalidate(){revision++;result=undefined;refAttest.checked=false;referenceReady();out.disabled=true;plot.replaceChildren();const measured=mode.value==='measured';fitTolerance.disabled=solver.value!=='measured-qr';forward.disabled=reverse.disabled=!measured;selectors[3].disabled=reflectInput.value==='paired-s2p';isoSource.disabled=isoMode.value!=='measured';run.disabled=!attest.checked||!!startGHz.value.trim()!==!!stopGHz.value.trim()||isoMode.value==='measured'&&(!measured||!isoSource.value)||solver.value==='measured-qr'&&(!fitTolerance.value.trim()||!Number.isFinite(Number(fitTolerance.value))||Number(fitTolerance.value)<=0||Number(fitTolerance.value)>=1)||selectors.some((s,i)=>i!==3||reflectInput.value!=='paired-s2p'?!s.value:false)||measured&&(!forward.value||!reverse.value);status.textContent='Research only: public DUT qualification has not passed.';}
 for(const q of [...selectors,reflect,plane,mode,forward,reverse,solver,isoMode,isoSource])q.onchange=()=>{attest.checked=false;invalidate();};
 attest.onchange=invalidate;
 for(const q of [...nums,fitTolerance,startGHz,stopGHz])q.oninput=()=>{attest.checked=false;invalidate();};
 run.onclick=()=>void access.run(async()=>{invalidate();const token=revision;try{
  if(run.disabled||!attest.checked||nums.some(n=>!n.value.trim()))throw Error('Explicit measurement conditions, lengths and velocity bounds required');
  const nets=selectors.map(s=>access.lookup(s.value)?.net),[thru,line,reflect1,r2,dut]=nets,reflect2=reflectInput.value==='paired-s2p'?reflect1:r2;
  if(!thru||!line||!reflect1||!reflect2||!dut)throw Error('Select all five sources');
  if(plane.value!=='thru-ends'&&plane.value!=='thru-midpoint')throw Error('Invalid output plane');
  const f=access.lookup(forward.value)?.net,r=access.lookup(reverse.value)?.net;
  if(mode.value==='measured'&&(!f||!r))throw Error('Select both measured switch terms');
  const input:TrlSweepInput={thru,line,reflect1,reflect2,dut,thruLengthM:Number(nums[0].value)/1000,lineLengthM:Number(nums[1].value)/1000,phaseVelocityMin:Number(nums[2].value),phaseVelocityMax:Number(nums[3].value),expectedReflectPhaseRad:reflect.value==='short'?Math.PI:0,reflectPlane:'thru-midpoint',outputPlane:plane.value,band:startGHz.value.trim()&&stopGHz.value.trim()?{startHz:Number(startGHz.value)*1e9,stopHz:Number(stopGHz.value)*1e9}:undefined,isolation:isoMode.value as TrlSweepInput['isolation'],isolationNetwork:isoMode.value==='measured'?access.lookup(isoSource.value)?.net:undefined,reflectInput:reflectInput.value as TrlSweepInput['reflectInput'],solver:solver.value==='measured-qr'?{kind:'measured-qr',standardTolerance:Number(fitTolerance.value)}:{kind:'strict'},switchTerms:mode.value==='measured'&&f&&r?{kind:'measured',forward:f,reverse:r}:{kind:'resolved'}};
  const {first,end}=trlBandIndices(dut,input.band),rows:TrlSweepRow[]=[];let invalid=0;
  for(const q of calibrateTrlSweep(input)){rows.push(q);if(q.status==='invalid')invalid++;if(rows.length%128===0){status.textContent=rows.length+' / '+(end-first);await new Promise<void>(r=>setTimeout(r,0));if(token!==revision)return;}}
  if(token!==revision)return;
  result={input,rows};out.disabled=false;referenceReady();
  const points=rows.map(q=>({x:q.frequencyHz,y:q.status==='ok'?Math.hypot(q.value.calibrated[1][0].re,q.value.calibrated[1][0].im):NaN}));
  if(invalid<rows.length)plot.innerHTML=svg(points,'TRL research','頻率 (GHz)',1e9,'|S21| (natural line reference)',true);
  status.textContent=rows.length+' selected / '+dut.freqHz.length+' original points | '+invalid+' invalid | '+(input.solver?.kind==='measured-qr'?'Experimental measured QR':'Strict ideal')+' | Research only; not a calibration certificate';
 }catch(e){if(token===revision)status.textContent=e instanceof Error?e.message:String(e);}});
 out.onclick=()=>{try{if(result)download(new Blob(['\ufeff',trlDiagnosticCsv(result.input,result.rows)],{type:'text/csv;charset=utf-8'}),'trl-research-diagnostics.csv');}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 s2p.onclick=()=>{try{if(!result||s2p.disabled)throw Error('Independent reference evidence required');const text=trlRenormalizedTouchstone(result.input,result.rows,{kind:'user-attested-independent-constant-real-line-reference',naturalOhms:Number(natural.value),targetOhms:Number(target.value),evidence:evidence.value});download(new Blob([text],{type:'text/plain'}),'trl-corrected-renormalized.s2p');status.textContent='Research S2P exported; physical qualification pending';}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 verify.onclick=()=>{try{if(!result||verify.disabled)throw Error('Independent reference and plane evidence required');const reference=access.lookup(verifyRef.value)?.net;if(!reference)throw Error('Independent DUT reference required');const q=trlVerificationCsv(result.input,result.rows,reference,{kind:'user-attested-independent-constant-real-line-reference',naturalOhms:Number(natural.value),targetOhms:Number(target.value),evidence:evidence.value},Number(verifyTol.value),planeEvidence.value,verifyGrid.value as 'exact'|'exact-overlap');download(new Blob(['\ufeff',q.csv],{type:'text/csv;charset=utf-8'}),'trl-independent-verification.csv');status.textContent=(q.accepted?'PASS':q.overlapAccepted?'PARTIAL PASS — exact overlap only':'FAIL')+' | '+q.valid+'/'+q.compared+' valid compared / '+result.rows.length+' selected | max |ΔS| '+(q.maxError??'—')+' | not uncertainty certification';}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 reflectInput.onchange=()=>{signature='';attest.checked=false;refresh();};
 invalidate();
 function refresh(){refreshMulti();const available=access.sources().filter(s=>[1,2].includes(access.lookup(s.id)?.net?.ports??0)),next=JSON.stringify(available.map(s=>[s.id,sourceLabel(s),access.lookup(s.id)?.net?.ports]));if(next===signature)return;signature=next;[...selectors,forward,reverse,isoSource,verifyRef].forEach((q,i)=>{const prev=q.value,eligible=available.filter(s=>access.lookup(s.id)?.net?.ports===(i===2&&reflectInput.value==='paired-s2p'?2:i===2||i===3||i===5||i===6?1:2));q.replaceChildren(new Option('請選擇',''));for(const s of eligible)q.append(new Option(sourceLabel(s),s.id));q.value=eligible.some(s=>s.id===prev)?prev:'';});attest.checked=false;invalidate();}return refresh;
}

function initMultilineResearch(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const sel=(id:string)=>get<HTMLSelectElement>(id),num=(id:string)=>get<HTMLInputElement>(id);
 const count=num('mtrlCount'),sources=Array.from({length:16},(_,i)=>sel('mtrlSource'+i)),lengths=Array.from({length:16},(_,i)=>num('mtrlLength'+i));
 const r1=sel('mtrlR1'),r2=sel('mtrlR2'),dut=sel('mtrlDut'),forward=sel('mtrlForward'),reverse=sel('mtrlReverse'),sw=sel('mtrlSwitch'),iso=sel('mtrlIso'),plane=sel('mtrlPlane'),reflect=sel('mtrlReflect'),offset=num('mtrlOffset'),min=num('mtrlMin'),max=num('mtrlMax'),attest=num('mtrlAttest'),run=get<HTMLButtonElement>('mtrlRun'),out=get<HTMLButtonElement>('mtrlCsv'),status=get('mtrlStatus'),plot=get('mtrlPlot');
 const natural=num('mtrlNaturalZ'),target=num('mtrlTargetZ'),evidence=num('mtrlReferenceEvidence'),refAttest=num('mtrlReferenceAttest'),s2p=get<HTMLButtonElement>('mtrlS2p'),refStatus=get('mtrlReferenceStatus');
 let signature='',revision=0,result:{input:MultilineDutSweepInput;rows:MultilineDutRow[]}|undefined;
 const n=()=>{const v=Number(count.value);return Number.isInteger(v)&&v>=3&&v<=16?v:0;};
 function referenceReady(){s2p.disabled=!result||result.rows.some(q=>q.status!=='ok')||!refAttest.checked||!natural.value.trim()||!target.value.trim()||![Number(natural.value),Number(target.value)].every(x=>Number.isFinite(x)&&x>0)||!evidence.value.trim();}
 for(const q of [natural,target,evidence])q.oninput=()=>{refAttest.checked=false;refStatus.textContent='參考條件已變更';referenceReady();};
 refAttest.onchange=referenceReady;
 function invalidate(reset=true){if(reset)attest.checked=false;refAttest.checked=false;revision++;result=undefined;out.disabled=true;referenceReady();refStatus.textContent='請先完成校正及確認獨立參考證據';plot.replaceChildren();
  const k=n(),measured=sw.value==='measured';forward.disabled=reverse.disabled=!measured;
  for(let i=0;i<16;i++){get('mtrlSourceField'+i).hidden=get('mtrlLengthField'+i).hidden=i>=k;}
  run.disabled=!k||!attest.checked||!iso.value||[...sources.slice(0,k),r1,r2,dut,...(measured?[forward,reverse]:[])].some(q=>!q.value)||[...lengths.slice(0,k),offset,min,max].some(q=>!q.value.trim());
  status.textContent='Research only — natural reference, no physical accuracy certificate.';
 }
 for(const q of [...sources,r1,r2,dut,forward,reverse,sw,iso,plane,reflect])q.onchange=()=>invalidate();
 for(const q of [count,...lengths,offset,min,max])q.oninput=()=>invalidate();
 attest.onchange=()=>invalidate(false);
 run.onclick=()=>void access.run(async()=>{invalidate(false);const token=revision;try{
  if(run.disabled)throw Error('請完成並確認所有校正條件');
  const net=(q:HTMLSelectElement)=>{const a=access.lookup(q.value)?.net;if(!a)throw Error('Missing source: '+q.id);return a;};
  if(!['short','open'].includes(reflect.value)||!['resolved','measured'].includes(sw.value)||!['resolved','explicit-zero-assumption'].includes(iso.value)||!['thru-ends','thru-midpoint'].includes(plane.value))throw Error('Invalid measurement state');
  const input:MultilineDutSweepInput={lines:sources.slice(0,n()).map((q,i)=>({network:net(q),lengthM:Number(lengths[i].value)/1000})),reflect1:net(r1),reflect2:net(r2),dut:net(dut),reflectOffsetM:Number(offset.value)/1000,phaseVelocityMin:Number(min.value),phaseVelocityMax:Number(max.value),expectedReflectPhaseRad:reflect.value==='short'?Math.PI:0,isolation:iso.value as MultilineDutSweepInput['isolation'],outputPlane:plane.value as MultilineDutSweepInput['outputPlane'],switchTerms:sw.value==='measured'?{kind:'measured',forward:net(forward),reverse:net(reverse)}:{kind:'resolved'}};
  const rows:MultilineDutRow[]=[];let invalid=0,last=performance.now();
  for(const q of calibrateMultilineDutSweep(input)){rows.push(q);if(q.status==='invalid')invalid++;if(performance.now()-last>=16){status.textContent=rows.length+' / '+input.dut.freqHz.length;await new Promise<void>(r=>setTimeout(r,0));if(token!==revision)return;last=performance.now();}}
  if(token!==revision)return;result={input,rows};out.disabled=false;
  if(invalid<rows.length)plot.innerHTML=svg(rows.map(q=>({x:q.frequencyHz,y:q.status==='ok'?Math.hypot(q.calibrated[1][0].re,q.calibrated[1][0].im):NaN})),'Multiline TRL research','頻率 (GHz)',1e9,'|S21| (natural line reference)',true);
  status.textContent=rows.length+' points | '+invalid+' invalid | Research only';referenceReady();
 }catch(e){if(token===revision)status.textContent=e instanceof Error?e.message:String(e);}});
 out.onclick=()=>{try{if(result)download(new Blob(['\ufeff',multilineDutCsv(result.input,result.rows)],{type:'text/csv;charset=utf-8'}),'multiline-trl-research.csv');}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 s2p.onclick=()=>{try{if(!result||s2p.disabled)throw Error('獨立參考阻抗證據不足');const text=multilineRenormalizedTouchstone(result.input,result.rows,{kind:'user-attested-independent-constant-real-line-reference',naturalOhms:Number(natural.value),targetOhms:Number(target.value),evidence:evidence.value});download(new Blob([text],{type:'text/plain'}),'multiline-trl-research-renormalized.s2p');refStatus.textContent='已輸出研究版 S2P；非物理精度認證';}catch(e){refStatus.textContent=e instanceof Error?e.message:String(e);}};
 invalidate();return ()=>{const available=access.sources().filter(s=>[1,2].includes(access.lookup(s.id)?.net?.ports??0)),next=JSON.stringify(available.map(s=>[s.id,sourceLabel(s),access.lookup(s.id)?.net?.ports]));if(next===signature)return;signature=next;
 for(const q of [...sources,dut,r1,r2,forward,reverse]){const previous=q.value,ports=sources.includes(q)||q===dut?2:1,eligible=available.filter(s=>access.lookup(s.id)?.net?.ports===ports);q.replaceChildren(new Option('請選擇',''));for(const s of eligible)q.append(new Option(sourceLabel(s),s.id));q.value=eligible.some(s=>s.id===previous)?previous:'';}invalidate();};
}
