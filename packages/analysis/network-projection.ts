import {index,type NetworkView} from '../model/network';
import type {Point} from '../model/point';
import {rfModes,isAdvancedPhaseMode,type RfMode} from '../model/projection-version';
import {projectComponent,type ProjectionPolicy} from '../rf-core/projection';
import {unwrapDegrees,groupDelaySeconds} from '../rf-core/phase';

/** Sample-index-preserving RF projection. Frequency stays in Hz until final X
 * conversion; group delay is in seconds regardless of the plotted X unit. */
export function networkTrace(n:NetworkView,i:number,j:number,mode:RfMode,xScale=1,policy:ProjectionPolicy='legacy-v1'):Point[]{
 if(!Number.isFinite(xScale)||xScale<=0)throw Error('頻率比例錯誤');
 if(!Number.isInteger(i)||!Number.isInteger(j)||i<0||j<0||i>=n.ports||j>=n.ports||!rfModes.includes(mode))throw Error('埠超出範圍');
 if(isAdvancedPhaseMode(mode)){
  if(policy!=='engineering-v2')throw Error('展相與群延遲需要工程 V2');
  const frequency=Array.from(n.freqHz),principal=frequency.map((_,k)=>{
   const a=index(n,k,i,j);return n.mask.at(a/2)!?projectComponent(n.data.at(a)!,n.data.at(a+1)!,'phase',policy):NaN;
  });
  const values=mode==='phase-unwrapped'?unwrapDegrees(principal):groupDelaySeconds(frequency,principal);
  return frequency.map((x,k)=>({x:x/xScale,y:values[k]}));
 }
 return Array.from(n.freqHz,(x,k)=>{const a=index(n,k,i,j);return {x:x/xScale,y:!n.mask.at(a/2)!?NaN:projectComponent(n.data.at(a)!,n.data.at(a+1)!,mode as 'db'|'mag'|'phase'|'re'|'im',policy)}});
}
