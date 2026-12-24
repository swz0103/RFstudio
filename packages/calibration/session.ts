import type {NetworkView} from '../model/network';
import {calibrateOnePort,type OnePortRow} from './one-port';
/** Transient selection of committed source snapshots. No project mutation. */
export interface SolSelection {known:readonly NetworkView[];measured:readonly NetworkView[];dut:NetworkView}
export function solRows(s:SolSelection):Generator<OnePortRow>{
 if(s.known.length!==3||s.measured.length!==3)throw Error('SOL 需要三組已知及實測標準');
 const ids=s.measured.map(n=>n.sourceId);
 if(new Set(ids).size!==3||ids.includes(s.dut.sourceId))throw Error('三個實測標準及獨立 DUT 必須為不同來源');
 return calibrateOnePort(s.known,s.measured,s.dut);
}
