import type {NetworkView,Network} from '../model/network';
/** A switchless three-receiver VNA measures only S11 and S21. Build a
 * composite from two physical orientations; never use the stored S12/S22
 * placeholders. This adapter does not assert the DUT is reciprocal. */
export function combineOnePath(forward:NetworkView,reverse:NetworkView,sourceId:string):Network{
 const n=forward.freqHz.length,z=forward.z0[0]?.re;
 for(const v of [forward,reverse]){
  if(v.ports!==2||v.waveDef!=='power'||v.z0.length!==2||!Number.isFinite(z)||z<=0||v.z0.some(q=>q.re!==z||q.im!==0)||v.freqHz.length!==n||v.data.length!==8*n||v.mask.length!==4*n||!n||n>50000)throw Error('單向校正資料尺寸或阻抗錯誤');
 }
 const freqHz=new Float64Array(n),data=new Float64Array(n*8),mask=new Uint8Array(n*4);
 for(let k=0;k<n;k++){
  const hz=forward.freqHz.at(k)!;
  if(!Number.isFinite(hz)||hz<0||(k&&hz<=freqHz[k-1])||hz!==reverse.freqHz.at(k))throw Error('單向校正頻率網格不一致');
  freqHz[k]=hz;
  // Row-major: S11,S12,S21,S22. Reverse physical S21 becomes S12.
  for(const [to,from,net] of [[0,0,forward],[1,2,reverse],[2,2,forward],[3,0,reverse]] as const){
   const re=net.data.at(k*8+2*from)!,im=net.data.at(k*8+2*from+1)!;
   data[k*8+2*to]=re;data[k*8+2*to+1]=im;mask[k*4+to]=net.mask.at(k*4+from)&&Number.isFinite(re)&&Number.isFinite(im)?1:0;
  }
 }
 return {ports:2,waveDef:'power',freqHz,data,mask,z0:[{re:z,im:0},{re:z,im:0}],sourceId};
}
