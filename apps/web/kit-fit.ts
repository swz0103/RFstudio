import {KitWorkspace} from '../../packages/calibration/kit-workspace';
import {kitFitPlot,type FitPlotMode} from '../../packages/chart/kit-fit-plot';
import {writeTouchstone} from '../../packages/project/touchstone-writer';
import type {ParsedView} from '../../packages/model/dataset';
import {type Source,sourceLabel} from '../../packages/model/source';
import {fitReflectionKit,fitThruKit,calibrationPlan,pnaEntryFields,kitModelNetwork,type KitKind} from '../../packages/calibration/kit-fit';
import {csvCell} from '../../packages/format/csv';
import {download} from './browser-export';
interface Access{sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
export function initKitFit(access:Access):()=>void{
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const source=get<HTMLSelectElement>('kitSource'),kind=get<HTMLSelectElement>('kitKind'),status=get('kitStatus'),result=get('kitResult'),button=get<HTMLButtonElement>('kitFit'),save=get<HTMLButtonElement>('kitExport'),comparison=get<HTMLButtonElement>('kitComparison'),model=get<HTMLButtonElement>('kitModelExport');
 const plot=get('kitPlot'),element=get<HTMLSelectElement>('kitPlotElement'),plotMode=get<HTMLSelectElement>('kitPlotMode');
 const slot=get<HTMLSelectElement>('kitSlot'),assign=get<HTMLButtonElement>('kitAssign'),workspaceExport=get<HTMLButtonElement>('kitWorkspaceExport'),workspaceStatus=get('kitWorkspaceStatus'),workspaceTable=get('kitWorkspaceTable');
 const workspaces={2:new KitWorkspace(2),4:new KitWorkspace(4)};
 const current=()=>workspaces[get<HTMLSelectElement>('kitPorts').value==='4'?4:2];
 let report:ReturnType<typeof fitThruKit>|undefined,provenance='',signature='';
 const draw=()=>{plot.replaceChildren();if(!report)return;const m=plotMode.value as FitPlotMode;if(!['db','smith','residual'].includes(m))return;try{plot.innerHTML=kitFitPlot(report.rows,Number(element.value),element.selectedOptions[0].textContent??'S11',m);}catch(e){status.textContent=(e as Error).message;}};
 element.onchange=plotMode.onchange=draw;
 const renderWorkspace=()=>{const w=current(),snap=w.snapshot(),prior=slot.value;slot.replaceChildren(...w.slots.filter(q=>q.kind===kind.value).map(q=>new Option(q.label,q.id)));if(Array.from(slot.options).some(o=>o.value===prior))slot.value=prior;assign.disabled=!report?.accepted||!slot.value;workspaceExport.disabled=!snap.assignedSlots;workspaceStatus.textContent=snap.assignedSlots+' / '+snap.expectedSlots+' assignments | '+(snap.commonBand?'Common band: '+snap.commonBand.minHz/1e9+'–'+snap.commonBand.maxHz/1e9+' GHz':'No common band')+' | '+(snap.completeAssignment?'Assignment set complete; independent verification required':'Draft assignment');workspaceTable.replaceChildren();const t=document.createElement('table');for(const q of w.slots){const row=t.insertRow();row.insertCell().textContent=q.label;const a=snap.assignments.find(v=>v.slot.id===q.id);row.insertCell().textContent=a?'Max |ΔS| '+a.maxError.toPrecision(4):'Not assigned';const cell=row.insertCell();if(a){const b=document.createElement('button');b.textContent='Remove';b.onclick=()=>{w.remove(q.id);renderWorkspace();};cell.append(b);}}workspaceTable.append(t);};
 assign.onclick=()=>{if(!report?.accepted)return;try{current().assign(slot.value,provenance,report);renderWorkspace();}catch(e){workspaceStatus.textContent=(e as Error).message;}};
 workspaceExport.onclick=()=>{const q=current().snapshot();if(q.assignedSlots)download(new Blob([JSON.stringify(q,null,2)],{type:'application/json'}),'vna-cal-kit-'+q.ports+'port-assignments.json');};
 const clear=()=>{report=undefined;result.replaceChildren();plot.replaceChildren();element.disabled=plotMode.disabled=true;save.disabled=comparison.disabled=model.disabled=true;button.disabled=!source.value||!get<HTMLInputElement>('kitKnown').checked;renderWorkspace();};
 const refresh=()=>{const ids=new Set(access.sources().map(s=>s.id));let removed=false;for(const w of Object.values(workspaces))if(w.retain(ids))removed=true;const p=kind.value==='thru'?2:1,items=access.sources().filter(s=>access.lookup(s.id)?.net?.ports===p),next=JSON.stringify(items.map(s=>[s.id,sourceLabel(s)]));if(next!==signature){const prior=source.value;source.replaceChildren(new Option('請選擇',''));for(const s of items)source.append(new Option(sourceLabel(s),s.id));source.value=items.some(s=>s.id===prior)?prior:'';signature=next;clear();}else if(removed)renderWorkspace();};
 kind.onchange=()=>{signature='';refresh();clear();};source.onchange=clear;
 for(const id of ['kitDelay','kitLoss','kitZ0','kitMin','kitMax','kitOrder','kitLimit','kitKnown'])get(id).onchange=clear;
 const num=(id:string)=>{const s=get<HTMLInputElement>(id).value;if(!s.trim()||!Number.isFinite(Number(s)))throw Error('Invalid '+id);return Number(s);};
 button.onclick=()=>void access.run(async()=>{try{clear();const n=access.lookup(source.value)?.net;if(!n||!get<HTMLInputElement>('kitKnown').checked)throw Error('Known standard and Reference Plane confirmation required');
 const k=kind.value as KitKind,o={delayPs:num('kitDelay'),lossGohmPerS:num('kitLoss'),offsetZ0:num('kitZ0')},min=num('kitMin')*1e9,max=num('kitMax')*1e9,limit=num('kitLimit');
 if(!['open','short','load','thru'].includes(k))throw Error('Invalid standard kind');report=k==='thru'?fitThruKit(n,o,min,max,limit):fitReflectionKit(n,k,o,num('kitOrder'),min,max,limit);provenance=n.sourceId;
 const table=document.createElement('table'),head=table.createTHead().insertRow();
 for(const label of ['PNA Field','Entry Value','Display Unit','SI Value']){const th=document.createElement('th');th.textContent=label;head.append(th);}
 for(const q of pnaEntryFields(report)){const tr=table.insertRow();for(const v of [q.field,q.value,q.unit,q.si])tr.insertCell().textContent=String(v);}result.append(table);
 const metrics=document.createElement('p');metrics.textContent='Fit points: '+report.points+' | Max |ΔS|: '+report.maxError+' | RMS |ΔS|: '+report.rmsError;result.append(metrics);
 status.textContent=report.accepted?'Fit within selected tolerance；仍需獨立 Verification Standard。':'Fit exceeds tolerance；不建議填入 VNA，僅允許診斷匯出。';save.disabled=model.disabled=!report.accepted;comparison.disabled=false;
 element.replaceChildren(...(report.kind==='thru'?['S11','S12','S21','S22']:['S11']).map((v,i)=>new Option(v,String(i))));element.disabled=plotMode.disabled=false;draw();renderWorkspace();
 }catch(e){status.textContent=(e as Error).message;}});
 save.onclick=()=>{if(!report?.accepted)return;const {rows,...summary}=report;download(new Blob([JSON.stringify({profile:'Keysight coaxial coefficient model; verify actual firmware field units',sourceSha256:provenance,pnaEntryFields:pnaEntryFields(report),...summary},null,2)],{type:'application/json'}),'vna-cal-kit-parameters.json');};
 comparison.onclick=()=>{if(!report)return;const lines=['frequency_Hz,element,observed_real,observed_imag,modeled_real,modeled_imag,abs_error'];for(const q of report.rows)q.observed.forEach((v,i)=>{const m=q.modeled[i];lines.push([q.frequencyHz,report!.kind==='thru'?['S11','S12','S21','S22'][i]:'S11',v.re,v.im,m.re,m.im,Math.hypot(v.re-m.re,v.im-m.im)].map(csvCell).join(','));});download(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}),'cal-kit-fit-comparison.csv');};
 model.onclick=()=>{if(!report?.accepted)return;try{const n=kitModelNetwork(report),meta=JSON.stringify({sourceSha256:provenance,kind:report.kind,offset:report.offset,parametersSI:report.parametersSI,maxError:report.maxError});download(new Blob(['! Fitted Cal Kit model; not measured data: '+meta+'\n',writeTouchstone(n)],{type:'text/plain'}),'fitted-'+report.kind+'.s'+n.ports+'p');}catch(e){status.textContent=(e as Error).message;}};
 const ports=get<HTMLSelectElement>('kitPorts'),plan=get('kitPlan');const showPlan=()=>{const p=calibrationPlan(ports.value==='4'?4:2);plan.textContent=p.reflections.map(q=>'Port '+q.port+': O/S/L').join(' · ')+' | Thru pairs: '+p.pairs.map(q=>q.join('–')).join(', ')+' (measurement plan only)';};ports.onchange=()=>{showPlan();renderWorkspace();};showPlan();clear();return refresh;
}
