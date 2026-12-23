import type {Network,NetworkView} from '../model/network';
import {standardReflection,type ReflectionStandard,type MatchedOffset} from './standards';
/** Model-generated standard on the exact reference grid; not a measured source.
 * No interpolation, hidden normalization or fabricated source hash. */
export function modeledStandard(reference:NetworkView,standard:ReflectionStandard,offset?:MatchedOffset):Network{
 const count=reference.freqHz.length,z=reference.z0[0]?.re;
 if(reference.ports!==1||reference.waveDef!=='power'||reference.z0.length!==1||!Number.isFinite(z)||z<=0||reference.z0[0].im!==0||count<1||count>50000)throw Error('標準模型需要有效的一埠參考網格');
 const freqHz=new Float64Array(count),data=new Float64Array(2*count),mask=new Uint8Array(count);
 let previous=-Infinity;
 for(let k=0;k<count;k++){
  const hz=reference.freqHz.at(k)!;
  if(!Number.isFinite(hz)||hz<0||hz<=previous)throw Error('標準模型頻率網格錯誤');
  previous=hz;const g=standardReflection(standard,hz,z,offset);
  freqHz[k]=hz;data[2*k]=g.re;data[2*k+1]=g.im;mask[k]=1;
 }
 return {ports:1,freqHz,data,mask,z0:[{re:z,im:0}],waveDef:'power',sourceId:''};
}
