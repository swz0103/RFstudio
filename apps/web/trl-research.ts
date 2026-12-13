import {type Source,sourceLabel} from '../../packages/model/source';
import type {ParsedView} from '../../packages/model/dataset';
import {calibrateTrlSweep,type TrlSweepInput,type TrlSweepRow} from '../../packages/calibration/trl-sweep';
import {trlDiagnosticCsv} from '../../packages/project/trl-export';
import {svg} from '../../packages/chart/xy';
import {download} from './browser-export';
interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
export function initTrlResearch(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const selectors=['trlThru','trlLine','trlR1','trlR2','trlDut'].map(id=>get<HTMLSelectElement>(id));
 const mode=get<HTMLSelectElement>('trlSwitchMode'),forward=get<HTMLSelectElement>('trlForward'),reverse=get<HTMLSelectElement>('trlReverse');
 const nums=['trlThruM','trlLineM','trlMin','trlMax'].map(id=>get<HTMLInputElement>(id));
 const reflect=get<HTMLSelectElement>('trlReflect'),plane=get<HTMLSelectElement>('trlPlane'),attest=get<HTMLInputElement>('trlAttest'),run=get<HTMLButtonElement>('trlRun'),out=get<HTMLButtonElement>('trlCsv'),status=get('trlStatus'),plot=get('trlPlot');
 let signature='',revision=0,result:{input:TrlSweepInput;rows:TrlSweepRow[]}|undefined;
 function invalidate(){revision++;result=undefined;out.disabled=true;plot.replaceChildren();const measured=mode.value==='measured';forward.disabled=reverse.disabled=!measured;run.disabled=!attest.checked||selectors.some(s=>!s.value)||measured&&(!forward.value||!reverse.value);status.textContent='Research only: public DUT qualification has not passed.';}
 for(const q of [...selectors,reflect,plane,attest,mode,forward,reverse])q.onchange=invalidate;
 for(const q of nums)q.oninput=invalidate;
 run.onclick=()=>void access.run(async()=>{invalidate();const token=revision;try{
  if(!attest.checked||nums.some(n=>!n.value.trim()))throw Error('Explicit measurement conditions, lengths and velocity bounds required');
  const nets=selectors.map(s=>access.lookup(s.value)?.net),[thru,line,reflect1,reflect2,dut]=nets;
  if(!thru||!line||!reflect1||!reflect2||!dut)throw Error('Select all five sources');
  if(plane.value!=='thru-ends'&&plane.value!=='thru-midpoint')throw Error('Invalid output plane');
  const f=access.lookup(forward.value)?.net,r=access.lookup(reverse.value)?.net;
  if(mode.value==='measured'&&(!f||!r))throw Error('Select both measured switch terms');
  const input:TrlSweepInput={thru,line,reflect1,reflect2,dut,thruLengthM:Number(nums[0].value)/1000,lineLengthM:Number(nums[1].value)/1000,phaseVelocityMin:Number(nums[2].value),phaseVelocityMax:Number(nums[3].value),expectedReflectPhaseRad:reflect.value==='short'?Math.PI:0,reflectPlane:'thru-midpoint',outputPlane:plane.value,isolation:'resolved',switchTerms:mode.value==='measured'&&f&&r?{kind:'measured',forward:f,reverse:r}:{kind:'resolved'}};
  const rows:TrlSweepRow[]=[];let invalid=0;
  for(const q of calibrateTrlSweep(input)){rows.push(q);if(q.status==='invalid')invalid++;if(rows.length%128===0){status.textContent=rows.length+' / '+dut.freqHz.length;await new Promise<void>(r=>setTimeout(r,0));if(token!==revision)return;}}
  if(token!==revision)return;
  result={input,rows};out.disabled=false;
  const points=rows.map(q=>({x:q.frequencyHz,y:q.status==='ok'?Math.hypot(q.value.calibrated[1][0].re,q.value.calibrated[1][0].im):NaN}));
  if(invalid<rows.length)plot.innerHTML=svg(points,'TRL research','頻率 (GHz)',1e9,'|S21| (natural line reference)',true);
  status.textContent=rows.length+' points | '+invalid+' invalid | Research only; not a calibration certificate';
 }catch(e){if(token===revision)status.textContent=e instanceof Error?e.message:String(e);}});
 out.onclick=()=>{try{if(result)download(new Blob(['\ufeff',trlDiagnosticCsv(result.input,result.rows)],{type:'text/csv;charset=utf-8'}),'trl-research-diagnostics.csv');}catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 invalidate();
 return ()=>{const available=access.sources().filter(s=>[1,2].includes(access.lookup(s.id)?.net?.ports??0)),next=JSON.stringify(available.map(s=>[s.id,sourceLabel(s),access.lookup(s.id)?.net?.ports]));if(next===signature)return;signature=next;[...selectors,forward,reverse].forEach((q,i)=>{const prev=q.value,eligible=available.filter(s=>access.lookup(s.id)?.net?.ports===(i===2||i===3||i>=5?1:2));q.replaceChildren(new Option('請選擇',''));for(const s of eligible)q.append(new Option(sourceLabel(s),s.id));q.value=eligible.some(s=>s.id===prev)?prev:'';});attest.checked=false;invalidate();};
}
