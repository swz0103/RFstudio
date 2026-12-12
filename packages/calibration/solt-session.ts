import type {Network,NetworkView} from '../model/network';
import {combineOnePath} from './one-path';
import type {Isolation,SoltSelection} from './solt-sweep';
export interface SoltInputs{
 mode:'two-port'|'one-path';standardMode:'ideal'|'known';
 measured:readonly NetworkView[];measuredThru:NetworkView;dut:NetworkView;reverseDut?:NetworkView;
 known?:readonly NetworkView[];knownThru?:NetworkView;isolation:Isolation;
}
/** Explicitly selected ideal standards on the DUT grid. Values are models,
 * not measured source bytes. SOL order is short, load, open. */
export function idealSoltStandard(reference:NetworkView,kind:'short'|'load'|'open'|'thru'):Network{
 const n=reference.freqHz.length,z=reference.z0[0]?.re;
 if(reference.ports!==2||!n||n>50000||reference.waveDef!=='power'||reference.z0.length!==2||!Number.isFinite(z)||z<=0||reference.z0.some(v=>v.re!==z||v.im!==0))throw Error('SOLT 理想標準需要有效二埠參考網格');
 const freqHz=new Float64Array(n),data=new Float64Array(n*8),mask=new Uint8Array(n*4).fill(1);
 const g=kind==='short'?-1:kind==='open'?1:0;
 for(let i=0;i<n;i++){const hz=reference.freqHz.at(i)!;if(!Number.isFinite(hz)||hz<0||(i>0&&hz<=freqHz[i-1]))throw Error('SOLT 頻率網格不一致');freqHz[i]=hz;data[8*i]=data[8*i+6]=g;if(kind==='thru')data[8*i+2]=data[8*i+4]=1;}
 return {ports:2,waveDef:'power',freqHz,data,mask,z0:[{re:z,im:0},{re:z,im:0}],sourceId:'ideal-model:'+kind};
}
/** Compose transient calibration inputs. Validate raw identity before creating
 * derived orientation IDs; these IDs are labels, not claimed SHA-256 hashes. */
export function prepareSolt(input:SoltInputs):SoltSelection{
 if(input.measured.length!==3||!['two-port','one-path'].includes(input.mode)||!['ideal','known'].includes(input.standardMode))throw Error('SOLT 模式或標準選擇錯誤');
 const raw=[...input.measured,input.measuredThru,input.dut,...(input.mode==='one-path'&&input.reverseDut?[input.reverseDut]:[])];
 const ids=raw.map(n=>n.sourceId);if(ids.some(id=>!id)||new Set(ids).size!==ids.length)throw Error('SOLT 實測標準及兩方向 DUT 必須為不同來源');
 if(input.isolation.kind==='measured'&&(!input.isolation.network.sourceId||input.isolation.network.sourceId===input.dut.sourceId||input.isolation.network.sourceId===input.reverseDut?.sourceId||input.isolation.network.sourceId===input.measuredThru.sourceId))throw Error('SOLT isolation 來源不合法');
 let {dut,measured,measuredThru,isolation}=input;
 if(input.mode==='one-path'){
  if(!input.reverseDut)throw Error('One-path VNA 需要第二次物理換向量測');
  const mirror=(n:NetworkView)=>combineOnePath(n,n,'one-path-standard:'+n.sourceId);
  measured=measured.map(mirror);measuredThru=mirror(measuredThru);
  dut=combineOnePath(dut,input.reverseDut,'one-path-dut:'+dut.sourceId+':'+input.reverseDut.sourceId);
  if(isolation.kind==='measured')isolation={kind:'measured',network:mirror(isolation.network)};
 }
 let known:readonly NetworkView[],knownThru:NetworkView;
 if(input.standardMode==='ideal'){known=(['short','load','open'] as const).map(k=>idealSoltStandard(dut,k));knownThru=idealSoltStandard(dut,'thru');}
 else {if(!input.known||input.known.length!==3||!input.knownThru)throw Error('請選擇四組已知雙埠標準');known=input.known;knownThru=input.knownThru;}
 // A single measured orientation of a standard is mirrored only if its
 // known network is port-symmetric. Asymmetric known standards require
 // separate directional measurements, not inferred reverse coefficients.
 if(input.mode==='one-path'&&input.standardMode==='known'){
  for(const n of [...known,knownThru]){
   if(n.ports!==2||n.data.length!==8*n.freqHz.length||n.mask.length!==4*n.freqHz.length)throw Error('One-path VNA 已知標準尺寸錯誤');
   for(let i=0;i<n.freqHz.length;i++){
    const o=i*8;
    if(n.data.at(o)!==n.data.at(o+6)||n.data.at(o+1)!==n.data.at(o+7)||n.data.at(o+2)!==n.data.at(o+4)||n.data.at(o+3)!==n.data.at(o+5))throw Error('One-path VNA 的單次標準量測需要對稱已知標準；非對稱請使用完整雙向量測');
   }
  }
 }
 return {known,measured,knownThru,measuredThru,isolation,dut};
}
