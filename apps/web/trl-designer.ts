import {designTrlLines} from '../../packages/calibration/trl-line-design';
import {csvCell} from '../../packages/format/csv';
import {download} from './browser-export';
export function initTrlDesigner(){
 const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
 const eps=get<HTMLInputElement>('trlDesignEps'),thru=get<HTMLInputElement>('trlDesignThru'),lines=get<HTMLInputElement>('trlDesignLines'),start=get<HTMLInputElement>('trlDesignStart'),stop=get<HTMLInputElement>('trlDesignStop'),status=get('trlDesignStatus'),view=get('trlDesignTable'),run=get<HTMLButtonElement>('trlDesignRun'),out=get<HTMLButtonElement>('trlDesignExport');
 let csv:string|undefined;
 function reset(){csv=undefined;out.disabled=true;view.replaceChildren();status.textContent='Calculate after changing inputs.';}
 for(const q of [eps,thru,lines,start,stop])q.oninput=reset;
 run.onclick=()=>{reset();try{
  const nums=[eps,thru,start,stop];if(nums.some(q=>!q.value.trim()))throw Error('Explicit design parameters required');
  const tokens=lines.value.split(',');if(tokens.some(q=>!q.trim()))throw Error('Line lengths must be comma separated numbers');
  const q=designTrlLines({effectivePermittivity:Number(eps.value),thruLengthM:Number(thru.value)/1000,lineLengthsM:tokens.map(x=>Number(x)/1000),startHz:Number(start.value)*1e9,stopHz:Number(stop.value)*1e9});
  const table=document.createElement('table'),head=table.createTHead().insertRow(),body=table.createTBody();
  for(const name of ['Standard','Length (mm)','Delay (ps)','Min (GHz)','Max (GHz)']){const th=document.createElement('th');th.textContent=name;head.append(th);}
  const rows:(string|number)[][]=[['Thru',Number(thru.value),q.thruDelaySeconds*1e12,'',''],...q.bands.map((b,i)=>['Line '+(i+1),b.lengthM*1000,b.offsetDelaySeconds*1e12,b.firstMinHz/1e9,b.firstMaxHz/1e9])];
  for(const row of rows){const tr=body.insertRow();for(const x of row)tr.insertCell().textContent=typeof x==='number'?String(Number(x.toPrecision(8))):x;}
  view.append(table);
  const summary=document.createElement('p');summary.textContent='Covered GHz intervals: '+(q.coverage.map(g=>(g.minHz/1e9).toPrecision(6)+'–'+(g.maxHz/1e9).toPrecision(6)).join('; ')||'none');view.append(summary);
  status.textContent=q.fullyCovered?'First-band design coverage complete; not measured validity.':'Uncovered GHz intervals: '+q.gaps.map(g=>(g.minHz/1e9).toPrecision(6)+'–'+(g.maxHz/1e9).toPrecision(6)).join('; ');
  csv=[['scope','effective_permittivity','start_Hz','stop_Hz','standard','length_mm','delay_ps','min_GHz','max_GHz'],...rows.map(r=>[q.scope,Number(eps.value),Number(start.value)*1e9,Number(stop.value)*1e9,...r])].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';out.disabled=false;
 }catch(e){status.textContent=e instanceof Error?e.message:String(e);}};
 out.onclick=()=>{if(csv!==undefined)download(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),'trl-line-design.csv');};reset();
}
