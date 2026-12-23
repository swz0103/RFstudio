import {index,type NetworkView} from '../model/network';
import {projectComponent,reflectionImpedance} from '../rf-core/projection';
/** A marker is a real sample, identified by frequency index. No interpolation or inferred Z0. */
export function rfMarkerDetails(n:NetworkView,i:number,j:number,k:number){
 if(![i,j,k].every(Number.isSafeInteger)||i<0||j<0||i>=n.ports||j>=n.ports||k<0||k>=n.freqHz.length)throw Error('RF 標記索引錯誤');
 const offset=index(n,k,i,j),re=n.data.at(offset)!,im=n.data.at(offset+1)!,frequencyHz=n.freqHz.at(k)!;
 if(!n.mask.at(offset/2)!||![re,im,frequencyHz].every(Number.isFinite))throw Error('RF 標記無有效資料');
 const magnitude=projectComponent(re,im,'mag'),phase=projectComponent(re,im,'phase'),dbValue=projectComponent(re,im,'db');
 const phaseDeg=Number.isFinite(phase)?phase:null,db=Number.isFinite(dbValue)?dbValue:null;
 const ref=n.z0[i];let impedance:{re:number;im:number}|null=null;
 let impedanceStatus:'finite'|'open'|'not-reflection'|'out-of-range'='not-reflection';
 const z0=i===j&&ref&&ref.im===0&&Number.isFinite(ref.re)&&ref.re>0&&n.waveDef==='power'?ref.re:null;
 if(i===j){impedanceStatus='out-of-range';if(z0!==null){const result=reflectionImpedance(re,im,z0);impedance=result.value;impedanceStatus=result.status;}}
 return {frequencyHz,re,im,magnitude:Number.isFinite(magnitude)?magnitude:null,db,phaseDeg,z0,impedance,impedanceStatus};
}
/** Nearest valid sampled frequency, ties resolve to the earlier index. */
export function nearestRfFrequency(n:NetworkView,i:number,j:number,frequencyHz:number):number{
 if(!Number.isFinite(frequencyHz)||frequencyHz<0||![i,j].every(Number.isSafeInteger)||i<0||j<0||i>=n.ports||j>=n.ports)throw Error('RF 頻率或埠號錯誤');
 let best=-1,distance=Infinity;for(let k=0;k<n.freqHz.length;k++){const a=index(n,k,i,j),d=Math.abs(n.freqHz.at(k)!-frequencyHz);if(n.mask.at(a/2)!&&Number.isFinite(n.data.at(a)!)&&Number.isFinite(n.data.at(a+1)!)&&d<distance){best=k;distance=d}}return best;
}
