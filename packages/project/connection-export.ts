import type {NetworkView} from '../model/network';
import {checkConnectionRows,type Operation,type ConnectionRow} from '../analysis/two-port-workspace';
import {csvCell} from '../format/csv';
export function connectionCsv(mode:Operation,ref:NetworkView,rows:readonly ConnectionRow[],provenance:string){
 checkConnectionRows(ref,rows);const ports=ref.ports,four=ports===4&&mode!=='verify',labels=Array.from({length:ports*ports},(_,k)=>'S'+(Math.floor(k/ports)+1)+(k%ports+1));const lines=[['operation','sources','index','frequency_Hz','status','diagnostic','left_rcond','right_rcond',...(four?['transmission_rcond']:[]),'reembed_residual','max_error','rms_error',...labels.flatMap(k=>[k+'_real',k+'_imag'])].join(',')];
 for(const q of rows){const a:(string|number)[]=[mode,provenance,q.index,q.frequencyHz,q.status];if(q.status==='invalid')a.push(q.diagnostic,...Array(5+(four?1:0)+2*ports*ports).fill(''));else a.push('',q.leftRcond??'',q.rightRcond??'',...(four?[q.transmissionRcond??'']:[]),q.reembedResidual??'',q.maxError??'',q.rmsError??'',...q.value.flat().flatMap(v=>[v.re,v.im]));lines.push(a.map(csvCell).join(','));}return lines.join('\r\n')+'\r\n';
}
