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

/** Explicit opt-in coverage planning. Retain only DUT original knots present
 * in every supplied standard (and measured isolation). No interpolation,
 * extrapolation, tolerance-based matching or rejection by residual/mask. */
export function planSoltExactCoverage(dut:NetworkView,standards:readonly {role:string;network:NetworkView}[]){
 if(dut.ports!==2||standards.length<4||standards.length>15||!dut.sourceId||standards.some(s=>!s.network.sourceId||s.network.sourceId===dut.sourceId)||new Set(standards.map(s=>s.role)).size!==standards.length)throw Error('DUT 與標準件須獨立且角色完整');
 const z=dut.z0[0]?.re;
 const validate=(n:NetworkView)=>{
  const count=n.freqHz.length,cells=n.ports*n.ports;
  if(![1,2].includes(n.ports)||!count||count>200000||n.waveDef!=='power'||!Number.isFinite(z)||z<=0||n.z0.length!==n.ports||n.z0.some(v=>v.re!==z||v.im!==0)||n.data.length!==2*count*cells||n.mask.length!==count*cells)throw Error('頻點涵蓋檢查需要完整同實數 Z0 網路結構');
  let prior=-Infinity;for(const f of n.freqHz){if(!Number.isFinite(f)||f<0||f<=prior)throw Error('頻率網格須嚴格遞增');prior=f;}
 };
 validate(dut);for(const s of standards)validate(s.network);
 const cursors=new Int32Array(standards.length),missing=new Uint32Array(standards.length),indices:number[]=[];
 for(let i=0;i<dut.freqHz.length;i++){
  const hz=dut.freqHz.at(i)!;let common=true;
  for(let j=0;j<standards.length;j++){const grid=standards[j].network.freqHz;while(cursors[j]<grid.length&&grid.at(cursors[j])!<hz)cursors[j]++;if(cursors[j]===grid.length||grid.at(cursors[j])!==hz){missing[j]++;common=false;}}
  if(common)indices.push(i);
 }
 return {indices,total:dut.freqHz.length,covered:indices.length,omitted:dut.freqHz.length-indices.length,minHz:indices.length?dut.freqHz.at(indices[0])!:null,maxHz:indices.length?dut.freqHz.at(indices[indices.length-1])!:null,roles:standards.map((s,i)=>({role:s.role,sourceId:s.network.sourceId,missing:missing[i]}))};
}
/** Copy only explicitly selected original raw RI samples; caller reimports
 * serialized bytes under a new content hash before use by the solver/cache. */
export function copySoltCoverageDut(dut:NetworkView,standards:readonly {role:string;network:NetworkView}[]):{network:Network;coverage:ReturnType<typeof planSoltExactCoverage>}{
 const coverage=planSoltExactCoverage(dut,standards);
 if(!coverage.covered||!coverage.omitted||coverage.covered>50000)throw Error('需有 1–50000 個共同精確頻點且為部分涵蓋；完整涵蓋時直接校正');
 const freqHz=new Float64Array(coverage.covered),data=new Float64Array(coverage.covered*8),mask=new Uint8Array(coverage.covered*4);
 coverage.indices.forEach((k,i)=>{freqHz[i]=dut.freqHz.at(k)!;for(let j=0;j<4;j++){const a=dut.data.at(k*8+2*j)!,b=dut.data.at(k*8+2*j+1)!;if(dut.mask.at(k*4+j)!==1||!Number.isFinite(a)||!Number.isFinite(b))throw Error('共同頻點的 DUT 有無效原始樣本；拒絕匯出，不刪除或補值');data[i*8+2*j]=a;data[i*8+2*j+1]=b;mask[i*4+j]=1;}});
 return {network:{ports:2,waveDef:'power',z0:dut.z0,freqHz,data,mask,sourceId:'exact-subset-of:'+dut.sourceId},coverage};
}
