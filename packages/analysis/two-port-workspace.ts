import type {Network,NetworkView} from '../model/network';
import type {ComplexMatrix} from '../rf-core/matrix';
import {sampleScattering} from '../rf-core/network-matrix';
import {cascadeScattering,deembedScattering} from '../rf-core/two-port';
import {csvCell} from '../format/csv';
export type Operation='cascade'|'deembed'|'verify';
export type ConnectionRow={index:number;frequencyHz:number;status:'ok';value:ComplexMatrix;leftRcond?:number;rightRcond?:number;reembedResidual?:number;maxError?:number;rmsError?:number}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
export function checkConnectionInputs(mode:Operation,nets:readonly NetworkView[]){
 if(!['cascade','deembed','verify'].includes(mode)||nets.length!==(mode==='deembed'?3:2))throw Error('Invalid network operation');
 const ref=nets[0],count=ref.freqHz.length,z=ref.z0[0]?.re,ports=ref.ports;
 if(mode==='verify'?![1,2,4].includes(ports):ports!==2)throw Error('Unsupported port count for operation');
 if(!count||count>50000||!Number.isFinite(z)||z<=0)throw Error('Operation requires 1–50000 points and positive real Z0');
 for(const n of nets){
  if(n.ports!==ports||n.waveDef!=='power'||n.z0.length!==ports||n.z0.some(v=>v.re!==z||v.im!==0)||n.freqHz.length!==count||n.data.length!==2*ports*ports*count||n.mask.length!==ports*ports*count)throw Error('Port count, dimensions or Z0 mismatch');
  let prev=-Infinity;for(let i=0;i<count;i++){const hz=n.freqHz.at(i)!;if(!Number.isFinite(hz)||hz<0||hz<=prev||hz!==ref.freqHz.at(i))throw Error('Frequency Grid mismatch');prev=hz;}
 }
 if(mode==='verify'&&(!nets[0].sourceId||!nets[1].sourceId||nets[0].sourceId===nets[1].sourceId))throw Error('Verification requires distinct reference and measured sources');
 return {count,z};
}
/** Cascade oriented L→R; deembed [measured,left,right], fixtures oriented P1→P2.
 * Verify compares distinct networks, not a calibration certificate. */
export function* connectionRows(mode:Operation,nets:readonly NetworkView[]):Generator<ConnectionRow>{
 const {count}=checkConnectionInputs(mode,nets);
 for(let index=0;index<count;index++){
  const frequencyHz=nets[0].freqHz.at(index)!;
  try{
   const a=sampleScattering(nets[0],index).value,b=sampleScattering(nets[1],index).value;
   if(mode==='cascade')yield {index,frequencyHz,status:'ok',value:cascadeScattering(a,b)};
   else if(mode==='deembed'){const q=deembedScattering(a,b,sampleScattering(nets[2],index).value);yield {index,frequencyHz,status:'ok',...q};}
   else{const value=a.map((r,i)=>r.map((v,j)=>({re:v.re-b[i][j].re,im:v.im-b[i][j].im}))),errors=value.flat().map(v=>Math.hypot(v.re,v.im));if(errors.some(e=>!Number.isFinite(e)))throw Error('Nonfinite verification residual');yield {index,frequencyHz,status:'ok',value,maxError:Math.max(...errors),rmsError:Math.sqrt(errors.reduce((s,v)=>s+v*v,0)/errors.length)};}
  }catch(e){yield {index,frequencyHz,status:'invalid',diagnostic:(e as Error).message};}
 }
}
function checkRows(ref:NetworkView,rows:readonly ConnectionRow[]){
 if(!rows.length||rows.length!==ref.freqHz.length||rows.some((q,i)=>q.index!==i||q.frequencyHz!==ref.freqHz.at(i)))throw Error('Result grid mismatch');
}
export function connectionNetwork(mode:Operation,ref:NetworkView,rows:readonly ConnectionRow[]):Network{
 if(mode==='verify')throw Error('Verification residual is not a physical network');
 checkRows(ref,rows);const count=rows.length,freqHz=new Float64Array(count),data=new Float64Array(count*8),mask=new Uint8Array(count*4).fill(1);
 for(const q of rows){if(q.status!=='ok')throw Error('Invalid points: export diagnostic CSV instead');freqHz[q.index]=q.frequencyHz;for(let i=0;i<2;i++)for(let j=0;j<2;j++){const v=q.value[i][j];if(!Number.isFinite(v.re)||!Number.isFinite(v.im))throw Error('Invalid result');const k=q.index*8+4*i+2*j;data[k]=v.re;data[k+1]=v.im;}}
 return {ports:2,waveDef:'power',freqHz,data,mask,z0:ref.z0.map(v=>({...v})),sourceId:''};
}
export function connectionCsv(mode:Operation,ref:NetworkView,rows:readonly ConnectionRow[],provenance:string){
 checkRows(ref,rows);const ports=ref.ports,labels=Array.from({length:ports*ports},(_,k)=>'S'+(Math.floor(k/ports)+1)+(k%ports+1));const lines=[['operation','sources','index','frequency_Hz','status','diagnostic','left_rcond','right_rcond','reembed_residual','max_error','rms_error',...labels.flatMap(k=>[k+'_real',k+'_imag'])].join(',')];
 for(const q of rows){const a:(string|number)[]=[mode,provenance,q.index,q.frequencyHz,q.status];if(q.status==='invalid')a.push(q.diagnostic,...Array(5+2*ports*ports).fill(''));else a.push('',q.leftRcond??'',q.rightRcond??'',q.reembedResidual??'',q.maxError??'',q.rmsError??'',...q.value.flat().flatMap(v=>[v.re,v.im]));lines.push(a.map(csvCell).join(','));}return lines.join('\r\n')+'\r\n';
}
export function verificationSummary(rows:readonly ConnectionRow[],limit:number){
 if(!rows.length||!Number.isFinite(limit)||limit<=0)throw Error('Explicit positive verification tolerance required');
 let invalid=0,maxError=0,sum=0,valid=0;for(const q of rows){if(q.status!=='ok'){invalid++;continue;}if(q.maxError===undefined||q.rmsError===undefined||!Number.isFinite(q.maxError)||!Number.isFinite(q.rmsError))throw Error('Not verification rows');valid++;maxError=Math.max(maxError,q.maxError);sum+=q.rmsError*q.rmsError;}
 return {points:rows.length,invalid,maxError:valid?maxError:null,rmsError:valid?Math.sqrt(sum/valid):null,limit,accepted:invalid===0&&maxError<=limit};
}
