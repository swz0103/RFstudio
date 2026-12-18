import type {Network,NetworkView} from '../model/network';
import type {Isolation,SoltSelection} from './solt-sweep';
export interface SoltInputs{
 standardMode:'ideal'|'known';
 knownGrid?:'exact'|'exact-subset';
 measuredGrid?:'exact'|'exact-subset';
 measured:readonly NetworkView[];measuredThru:NetworkView;dut:NetworkView;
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
/** Full two-port measurements only. No inferred reverse data. */
export function prepareSolt(input:SoltInputs):SoltSelection{
 if(input.measuredGrid!==undefined&&!['exact','exact-subset'].includes(input.measuredGrid))throw Error('Invalid measured standard grid policy');
 if(input.knownGrid!==undefined&&!['exact','exact-subset'].includes(input.knownGrid))throw Error('Invalid known standard grid policy');
 if(input.measured.length!==3||!['ideal','known'].includes(input.standardMode))throw Error('SOLT 標準選擇錯誤');
 const {dut,measured,measuredThru,isolation}=input;
 const ids=[...measured,measuredThru,dut].map(n=>n.sourceId);
 if(ids.some(id=>!id)||new Set(ids).size!==ids.length)throw Error('SOLT 實測標準及 DUT 必須為不同來源');
 if(isolation.kind==='measured'&&(!isolation.network.sourceId||isolation.network.sourceId===dut.sourceId||isolation.network.sourceId===measuredThru.sourceId))throw Error('SOLT isolation 來源不合法');
 let known:readonly NetworkView[],knownThru:NetworkView;
 if(input.standardMode==='ideal'){known=(['short','load','open'] as const).map(k=>idealSoltStandard(dut,k));knownThru=idealSoltStandard(dut,'thru');}
 else {if(!input.known||input.known.length!==3||!input.knownThru)throw Error('請選擇四組已知雙埠標準');known=input.known;knownThru=input.knownThru;}
 return {measuredGrid:input.measuredGrid,knownGrid:input.standardMode==='known'?input.knownGrid:'exact',known,measured,knownThru,measuredThru,isolation,dut};
}
