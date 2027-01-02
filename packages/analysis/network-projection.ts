import {index,type NetworkView} from '../model/network';
import type {Point} from '../model/point';
import {rfModes,isAdvancedPhaseMode,isStabilityMode,isGainMode,type RfMode} from '../model/projection-version';
import {projectComponent,type ProjectionPolicy} from '../rf-core/projection';
import {unwrapDegrees,groupDelaySeconds} from '../rf-core/phase';
import {networkSweep} from './network-sweep';

/** Sample-index-preserving RF projection. Frequency stays in Hz until final X
 * conversion; group delay is in seconds regardless of the plotted X unit. */
export function networkTrace(n:NetworkView,i:number,j:number,mode:RfMode,xScale=1,policy:ProjectionPolicy='legacy-v1'):Point[]{
 if(!Number.isFinite(xScale)||xScale<=0)throw Error('頻率比例錯誤');
 if(!Number.isInteger(i)||!Number.isInteger(j)||i<0||j<0||i>=n.ports||j>=n.ports||!rfModes.includes(mode))throw Error('埠超出範圍');
 if(mode==='vswr'){
  if(policy!=='engineering-v2'||i!==j)throw Error('駐波比只適用於反射，例如 S11');
  // From |S| = 1 on, up to rounding, there is no finite ratio; the curve has a gap there.
  return Array.from({length:n.freqHz.length},(_,k)=>{const a=index(n,k,i,j),m=n.mask.at(a/2)!?projectComponent(n.data.at(a)!,n.data.at(a+1)!,'mag',policy):NaN;return {x:n.freqHz.at(k)!/xScale,y:m<1-1e-12?(1+m)/(1-m):NaN}});
 }
 if(isGainMode(mode)){
  if(policy!=='engineering-v2'||n.ports!==2||i!==0||j!==0)throw Error('增益需要工程 V2 與完整二埠資料');
  const key=mode==='gain-matched'?'matched':mode==='gain-mag'?'mag':'msg';
  return Array.from(networkSweep(n,'gain'),q=>{const v=q.status==='ok'?q.gain?.[key]:null;return {x:q.frequencyHz/xScale,y:v==null?NaN:10*Math.log10(v)};});
 }
 if(isStabilityMode(mode)){
  if(policy!=='engineering-v2'||n.ports!==2||i!==0||j!==0)throw Error('穩定度需要工程 V2 與完整二埠資料');
  const key=mode==='stability-k'?'k':mode==='stability-delta'?'absDelta':mode==='stability-mu'?'mu':'muPrime';
  return Array.from(networkSweep(n,'stability'),q=>{const v=q.status==='ok'?q.stability?.[key]??NaN:NaN;return {x:q.frequencyHz/xScale,y:Number.isFinite(v)?v:NaN}});
 }
 if(isAdvancedPhaseMode(mode)){
  if(policy!=='engineering-v2')throw Error('展相與群延遲需要工程 V2');
  const frequency=Array.from(n.freqHz),principal=frequency.map((_,k)=>{
   const a=index(n,k,i,j);return n.mask.at(a/2)!?projectComponent(n.data.at(a)!,n.data.at(a+1)!,'phase',policy):NaN;
  });
  const values=mode==='phase-unwrapped'?unwrapDegrees(principal):groupDelaySeconds(frequency,principal);
  return frequency.map((x,k)=>({x:x/xScale,y:values[k]}));
 }
 const count=n.freqHz.length,points:Point[]=new Array(count),stride=n.ports*n.ports,offset=i*n.ports+j;
 for(let k=0;k<count;k++){const a=k*stride+offset;points[k]={x:n.freqHz.at(k)!/xScale,y:!n.mask.at(a)!?NaN:projectComponent(n.data.at(2*a)!,n.data.at(2*a+1)!,mode as 'db'|'mag'|'phase'|'re'|'im',policy)};}
 return points;
}
