import type {NetworkView} from '../model/network';
import type {OnePortRow} from './one-port';
import {csvCell} from '../project/csv';
/** Plot-ready full-grid comparison; invalid corrections stay blank. */
export function comparisonCsv(dut:NetworkView,rows:readonly OnePortRow[]):string{
 if(dut.ports!==1||rows.length!==dut.freqHz.length||dut.data.length!==2*rows.length||dut.mask.length!==rows.length)throw Error('校正比較資料尺寸錯誤');
 const header=['frequency_Hz','measured_real','measured_imag','corrected_real','corrected_imag','measured_magnitude','corrected_magnitude','status','diagnostic'];
 const lines=[header.map(csvCell).join(',')];
 for(let i=0;i<rows.length;i++){
  const q=rows[i];if(q.index!==i||q.frequencyHz!==dut.freqHz.at(i))throw Error('校正比較頻率網格錯誤');
  const re=dut.data.at(i*2)!,im=dut.data.at(i*2+1)!,valid=!!dut.mask.at(i)&&Number.isFinite(re)&&Number.isFinite(im);
  const a=q.status==='ok'?q.corrected:undefined;
  const row=[q.frequencyHz,valid?re:'',valid?im:'',a?.re??'',a?.im??'',valid?Math.hypot(re,im):'',a?Math.hypot(a.re,a.im):'',q.status,q.status==='invalid'?q.diagnostic:''];
  lines.push(row.map(csvCell).join(','));
 }
 return lines.join('\r\n')+'\r\n';
}
