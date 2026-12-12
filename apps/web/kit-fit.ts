import type {ParsedView} from '../../packages/model/dataset';
import {type Source,sourceLabel} from '../../packages/model/source';
import {fitReflectionKit,fitThruKit,calibrationPlan,type KitKind} from '../../packages/calibration/kit-fit';
import {csvCell} from '../../packages/format/csv';
import {download} from './browser-export';
interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
export function initKitFit(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const source=get<HTMLSelectElement>('kitSource'),kind=get<HTMLSelectElement>('kitKind'),status=get('kitStatus'),result=get('kitResult'),button=get<HTMLButtonElement>('kitFit'),save=get<HTMLButtonElement>('kitExport'),comparison=get<HTMLButtonElement>('kitComparison');
 let report:ReturnType<typeof fitThruKit>|undefined,provenance='',signature='';
 const clear=()=>{report=undefined;result.replaceChildren();save.disabled=comparison.disabled=true;button.disabled=!source.value||!get<HTMLInputElement>('kitKnown').checked;};
 const refresh=()=>{const p=kind.value==='thru'?2:1,items=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===p),next=JSON.stringify(items.map(s=>[s.id,sourceLabel(s)]));if(next!==signature){const prior=source.value;source.replaceChildren(new Option('請選擇',''));for(const s of items)source.append(new Option(sourceLabel(s),s.id));source.value=items.some(s=>s.id===prior)?prior:'';signature=next;clear();}};
 kind.onchange=()=>{signature='';refresh();clear();};source.onchange=clear;
 for(const id of ['kitDelay','kitLoss','kitZ0','kitMin','kitMax','kitOrder','kitLimit','kitKnown'])get(id).onchange=clear;
 const num=(id:string)=>{const s=get<HTMLInputElement>(id).value;if(!s.trim()||!Number.isFinite(Number(s)))throw Error('Invalid '+id);return Number(s);};
 button.onclick=()=>void access.run(async()=>{try{clear();const n=access.lookup(source.value)?.net;if(!n||!get<HTMLInputElement>('kitKnown').checked)throw Error('Known standard and Reference Plane confirmation required');
 const k=kind.value as KitKind,o={delayPs:num('kitDelay'),lossGohmPerS:num('kitLoss'),offsetZ0:num('kitZ0')},min=num('kitMin')*1e9,max=num('kitMax')*1e9,limit=num('kitLimit');
 if(!['open','short','load','thru'].includes(k))throw Error('Invalid standard kind');report=k==='thru'?fitThruKit(n,o,min,max,limit):fitReflectionKit(n,k,o,num('kitOrder'),min,max,limit);provenance=n.sourceId;
 const units:Record<string,string>={C0:'F',C1:'F/Hz',C2:'F/Hz²',C3:'F/Hz³',L0:'H',L1:'H/Hz',L2:'H/Hz²',L3:'H/Hz³',loadRealOhm:'Ω',loadImagOhm:'Ω'};const labeled=Object.fromEntries(Object.entries(report.parametersSI).map(([k,v])=>[k+' ('+units[k]+')',v]));const values={...labeled,'Offset Delay (ps)':report.offset.delayPs,'Offset Loss (GΩ/s)':report.offset.lossGohmPerS,'Offset Z0 (Ω)':report.offset.offsetZ0,'Min Frequency (Hz)':report.minHz,'Max Frequency (Hz)':report.maxHz,'Max |ΔS|':report.maxError,'RMS |ΔS|':report.rmsError};
 const table=document.createElement('table');for(const [name,value] of Object.entries(values)){const tr=table.insertRow();tr.insertCell().textContent=name;tr.insertCell().textContent=String(value);}result.append(table);
 status.textContent=report.accepted?'Fit within selected tolerance；仍需獨立 Verification Standard。':'Fit exceeds tolerance；不建議填入 VNA，僅允許診斷匯出。';save.disabled=!report.accepted;comparison.disabled=false;
 }catch(e){status.textContent=(e as Error).message;}});
 save.onclick=()=>{if(!report?.accepted)return;const {rows,...summary}=report;download(new Blob([JSON.stringify({profile:'Keysight coaxial coefficient model; verify actual firmware field units',sourceSha256:provenance,...summary},null,2)],{type:'application/json'}),'vna-cal-kit-parameters.json');};
 comparison.onclick=()=>{if(!report)return;const lines=['frequency_Hz,element,observed_real,observed_imag,modeled_real,modeled_imag,abs_error'];for(const q of report.rows)q.observed.forEach((v,i)=>{const m=q.modeled[i];lines.push([q.frequencyHz,report!.kind==='thru'?['S11','S12','S21','S22'][i]:'S11',v.re,v.im,m.re,m.im,Math.hypot(v.re-m.re,v.im-m.im)].map(csvCell).join(','));});download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'cal-kit-fit-comparison.csv');};
 const ports=get<HTMLSelectElement>('kitPorts'),plan=get('kitPlan');const showPlan=()=>{const p=calibrationPlan(ports.value==='4'?4:2);plan.textContent=p.reflections.map(q=>'Port '+q.port+': O/S/L').join(' · ')+' | Thru pairs: '+p.pairs.map(q=>q.join('–')).join(', ')+' (measurement plan only)';};ports.onchange=showPlan;showPlan();clear();return refresh;
}
