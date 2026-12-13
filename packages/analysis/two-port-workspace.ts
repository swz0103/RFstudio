import type {Network,NetworkView} from '../model/network';
import type {ComplexMatrix} from '../rf-core/matrix';
import {sampleScattering,cascadeFourPort,deembedFourPort} from '../rf-core/network-matrix';
import {cascadeScattering,deembedScattering,splitEqualFixture} from '../rf-core/two-port';
export type Operation='cascade'|'deembed'|'verify';
export type ConnectionRow={index:number;frequencyHz:number;status:'ok';value:ComplexMatrix;leftRcond?:number;rightRcond?:number;transmissionRcond?:number;reembedResidual?:number;maxError?:number;rmsError?:number}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
export function checkConnectionInputs(mode:Operation,nets:readonly NetworkView[]){
 if(!['cascade','deembed','verify'].includes(mode)||nets.length!==(mode==='deembed'?3:2))throw Error('Invalid network operation');
 const ref=nets[0],count=ref.freqHz.length,z=ref.z0[0]?.re,ports=ref.ports;
 if(mode==='verify'?![1,2,4].includes(ports):![2,4].includes(ports))throw Error('Unsupported port count for operation');
 if(!count||count>50000||count*ports*ports>200000||!Number.isFinite(z)||z<=0)throw Error('Operation requires 1–50000 points and positive real Z0');
 for(const n of nets){
  if(n.ports!==ports||n.waveDef!=='power'||n.z0.length!==ports||n.z0.some(v=>v.re!==z||v.im!==0)||n.freqHz.length!==count||n.data.length!==2*ports*ports*count||n.mask.length!==ports*ports*count)throw Error('Port count, dimensions or Z0 mismatch');
  let prev=-Infinity;for(let i=0;i<count;i++){const hz=n.freqHz.at(i)!;if(!Number.isFinite(hz)||hz<0||hz<=prev||hz!==ref.freqHz.at(i))throw Error('Frequency Grid mismatch');prev=hz;}
 }
 if(mode==='verify'&&(!nets[0].sourceId||!nets[1].sourceId||nets[0].sourceId===nets[1].sourceId))throw Error('Verification requires distinct reference and measured sources');
 return {count,z,ports};
}
/** Cascade oriented L→R; deembed [measured,left,right], fixtures oriented P1→P2.
 * Verify compares distinct networks, not a calibration certificate. */
export function* connectionRows(mode:Operation,nets:readonly NetworkView[]):Generator<ConnectionRow>{
 const {count,ports}=checkConnectionInputs(mode,nets);
 for(let index=0;index<count;index++){
  const frequencyHz=nets[0].freqHz.at(index)!;
  try{
   const a=sampleScattering(nets[0],index).value,b=sampleScattering(nets[1],index).value;
   if(mode==='cascade')yield {index,frequencyHz,status:'ok',value:ports===4?cascadeFourPort(a,b).value:cascadeScattering(a,b)};
   else if(mode==='deembed'){const c=sampleScattering(nets[2],index).value,q=ports===4?deembedFourPort(a,b,c):deembedScattering(a,b,c);yield {index,frequencyHz,status:'ok',...q};}
   else{const value=a.map((r,i)=>r.map((v,j)=>({re:v.re-b[i][j].re,im:v.im-b[i][j].im}))),errors=value.flat().map(v=>Math.hypot(v.re,v.im));if(errors.some(e=>!Number.isFinite(e)))throw Error('Nonfinite verification residual');yield {index,frequencyHz,status:'ok',value,maxError:Math.max(...errors),rmsError:Math.sqrt(errors.reduce((s,v)=>s+v*v,0)/errors.length)};}
  }catch(e){yield {index,frequencyHz,status:'invalid',diagnostic:(e as Error).message};}
 }
}
export function checkConnectionRows(ref:NetworkView,rows:readonly ConnectionRow[]){
 if(!rows.length||rows.length!==ref.freqHz.length||rows.some((q,i)=>q.index!==i||q.frequencyHz!==ref.freqHz.at(i)))throw Error('Result grid mismatch');
}
export function connectionNetwork(mode:Operation,ref:NetworkView,rows:readonly ConnectionRow[]):Network{
 if(mode==='verify')throw Error('Verification residual is not a physical network');
 checkConnectionRows(ref,rows);const count=rows.length,ports=ref.ports,width=ports*ports;if(![2,4].includes(ports)||count*width>200000)throw Error('Unsupported result dimensions');const freqHz=new Float64Array(count),data=new Float64Array(count*width*2),mask=new Uint8Array(count*width).fill(1);
 for(const q of rows){if(q.status!=='ok')throw Error('Invalid points: export diagnostic CSV instead');if(q.value.length!==ports||q.value.some(r=>r.length!==ports))throw Error('Result port count mismatch');freqHz[q.index]=q.frequencyHz;for(let i=0;i<ports;i++)for(let j=0;j<ports;j++){const v=q.value[i][j];if(!Number.isFinite(v.re)||!Number.isFinite(v.im))throw Error('Invalid result');const k=2*(q.index*width+i*ports+j);data[k]=v.re;data[k+1]=v.im;}}
 return {ports,waveDef:'power',freqHz,data,mask,z0:ref.z0.map(v=>({...v})),sourceId:''};
}
export function verificationSummary(rows:readonly ConnectionRow[],limit:number){
 if(!rows.length||!Number.isFinite(limit)||limit<=0)throw Error('Explicit positive verification tolerance required');
 let invalid=0,maxError=0,sum=0,valid=0;for(const q of rows){if(q.status!=='ok'){invalid++;continue;}if(q.maxError===undefined||q.rmsError===undefined||!Number.isFinite(q.maxError)||!Number.isFinite(q.rmsError))throw Error('Not verification rows');valid++;maxError=Math.max(maxError,q.maxError);sum+=q.rmsError*q.rmsError;}
 return {points:rows.length,invalid,maxError:valid?maxError:null,rmsError:valid?Math.sqrt(sum/valid):null,limit,accepted:invalid===0&&maxError<=limit};
}

export interface EqualFixtureInput{
 readonly thru:NetworkView;readonly measured?:NetworkView;
 readonly symmetryTolerance:number;readonly maxTotalDelayPs:number;
 readonly model:'identical-oriented-halves';
}
export type EqualFixtureRow=ConnectionRow&{fixture?:ComplexMatrix;splitResidual?:number;symmetry?:number;reciprocity?:number;phaseAlignment?:number};
export function* equalFixtureRows(input:EqualFixtureInput):Generator<EqualFixtureRow>{
 const {thru,measured,symmetryTolerance,maxTotalDelayPs}=input;
 if(input.model!=='identical-oriented-halves'||!Number.isFinite(symmetryTolerance)||symmetryTolerance<=0||symmetryTolerance>=1||!Number.isFinite(maxTotalDelayPs)||maxTotalDelayPs<=0)throw Error('Explicit model, tolerance and maximum total delay required');
 if(thru.ports!==2)throw Error('Equal-half model requires a two-port network');
 const {count}=checkConnectionInputs('cascade',[thru,measured??thru]);
 if(measured&&(!measured.sourceId||measured.sourceId===thru.sourceId))throw Error('Independent fixture-DUT-fixture source required');
 const phaseBound=2*Math.PI*maxTotalDelayPs*1e-12;
 if(thru.freqHz.at(0)!*phaseBound>=Math.PI/2)throw Error('First frequency too high for anchored half-phase branch');
 for(let i=1;i<count;i++)if((thru.freqHz.at(i)!-thru.freqHz.at(i-1)!)*phaseBound>=Math.PI/2)throw Error('Frequency interval too large for attested delay bound');
 let phase=0,previous=0,branchValid=true;
 for(let index=0;index<count;index++){
  const frequencyHz=thru.freqHz.at(index)!;
  try{
   if(!branchValid)throw Error('Phase continuity lost at earlier frequency');
   let s:ComplexMatrix;
   try{s=sampleScattering(thru,index).value;if(Math.hypot(s[1][0].re,s[1][0].im)<1e-12)throw Error('2xThru transmission too small');}
   catch(e){branchValid=false;throw e;}
   const angle=Math.atan2(s[1][0].im,s[1][0].re);
   if(index===0){if(Math.abs(angle)>=Math.PI/2){branchValid=false;throw Error('Initial measured phase cannot anchor the sign');}phase=angle;}
   else{let delta=angle-previous;while(delta>Math.PI)delta-=2*Math.PI;while(delta< -Math.PI)delta+=2*Math.PI;
    if(Math.abs(delta)>=Math.PI/2){branchValid=false;throw Error('Measured phase step exceeds continuity guard');}phase+=delta;}
   previous=angle;
   const q=splitEqualFixture(s,phase/2,symmetryTolerance),removed=measured?deembedScattering(sampleScattering(measured,index).value,q.fixture,q.fixture):undefined;
   yield {index,frequencyHz,status:'ok',value:removed?.value??q.fixture,fixture:q.fixture,splitResidual:q.residual,symmetry:q.symmetry,reciprocity:q.reciprocity,phaseAlignment:q.phaseAlignment,leftRcond:removed?.leftRcond,rightRcond:removed?.rightRcond,reembedResidual:removed?.reembedResidual};
  }catch(e){yield {index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}
 }
}
