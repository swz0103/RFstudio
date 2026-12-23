import type {Network,NetworkView} from '../model/network';
import {calibrateOnePort,type OnePortRow} from './one-port';
/** Transient selection of committed source snapshots. No project mutation. */
export interface SolSelection {known:readonly NetworkView[];measured:readonly NetworkView[];dut:NetworkView}
export function solRows(s:SolSelection):Generator<OnePortRow>{
 if(s.known.length!==3||s.measured.length!==3)throw Error('SOL 需要三組已知及實測標準');
 const ids=s.measured.map(n=>n.sourceId);
 if(new Set(ids).size!==3||ids.includes(s.dut.sourceId))throw Error('三個實測標準及獨立 DUT 必須為不同來源');
 return calibrateOnePort(s.known,s.measured,s.dut);
}
/** Construct a derived network only after every original row is valid.
 * No masked or partial Touchstone output and no invented source hash. */
export function correctedNetwork(s:SolSelection,rows:readonly OnePortRow[]):Network{
 const n=s.dut,count=n.freqHz.length;
 if(rows.length!==count||!count)throw Error('校正結果頻點數不一致');
 const freqHz=new Float64Array(count),data=new Float64Array(count*2),mask=new Uint8Array(count);
 for(let i=0;i<count;i++){
  const q=rows[i];
  if(q.index!==i||q.frequencyHz!==n.freqHz.at(i)||q.status!=='ok'||!Number.isFinite(q.corrected.re)||!Number.isFinite(q.corrected.im))throw Error('校正含無效或不一致頻點；請匯出診斷 CSV');
  freqHz[i]=q.frequencyHz;data[2*i]=q.corrected.re;data[2*i+1]=q.corrected.im;mask[i]=1;
 }
 return {ports:1,freqHz,data,mask,z0:[{...n.z0[0]}],waveDef:'power',sourceId:''};
}
