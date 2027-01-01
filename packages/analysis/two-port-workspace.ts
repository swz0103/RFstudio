import {index as place,type Network,type NetworkView} from '../model/network';
import {sharedPoints} from '../model/frequency-grid';
import type {ComplexMatrix} from '../rf-core/matrix';
import {sampleScattering,cascadeFourPort,removeFixtures,renormalizeRealReferences} from '../rf-core/network-matrix';
import {cascadeScattering,splitEqualFixture} from '../rf-core/two-port';
/** Frequencies measured in every file, as the first one writes them. Values are compared, never interpolated. */
export function commonGrid(nets:readonly NetworkView[]):{hz:Float64Array;at:Int32Array[]}{
 if(!nets.length)throw Error('還沒有選檔案');const lists=nets.map(n=>Float64Array.from(n.freqHz)),at=sharedPoints(lists).map(v=>Int32Array.from(v));
 return {hz:Float64Array.from(at[0],k=>lists[0][k]),at};
}
/** The same network at another real reference impedance, or nothing when its own is not real. Some analysers write
 * 1 ohm for whatever the ports were normalised to, so a file with it, on either side, keeps its values. */
export function referredTo(n:NetworkView,ohms:number):NetworkView|undefined{
 const from=n.z0.map(z=>z.re);if(n.z0.some(z=>z.im!==0||!(z.re>0)))return undefined;if(ohms===1||from.every(z=>z===ohms)||from.every(z=>z===1))return n;
 const size=n.ports**2,data=new Float64Array(2*size*n.freqHz.length),mask=new Uint8Array(size*n.freqHz.length);
 // Every parameter at the new impedance needs all of them at the old one.
 for(let k=0;k<n.freqHz.length;k++){let whole=true;for(let q=0;q<size;q++)whole&&=!!n.mask.at(k*size+q);if(!whole)continue;const s=from.map((_,a)=>from.map((_,b)=>{const at=2*(k*size+a*n.ports+b);return {re:n.data.at(at)!,im:n.data.at(at+1)!}}));renormalizeRealReferences(s,from,ohms).value.forEach((r,a)=>r.forEach((c,b)=>{const at=k*size+a*n.ports+b;data[2*at]=c.re;data[2*at+1]=c.im;mask[at]=1}))}
 return {...n,z0:from.map(()=>({re:ohms,im:0})),data,mask};
}
/** The same, with that impedance written down at every port also where the values stay. */
export function sameReference(n:NetworkView,ohms:number):NetworkView{
 const r=referredTo(n,ohms);if(!r)throw Error('參考阻抗要是正的實數才能換算');return r.z0.every(z=>z.re===ohms)?r:{...r,z0:r.z0.map(()=>({re:ohms,im:0}))};
}
/** Networks as they can be joined or compared: at the frequencies that all of them have, relative to the impedance of the first
 * that does not say 1 ohm. */
export function alike(nets:readonly NetworkView[]):{readonly nets:readonly Network[];/** Of all of them now. */readonly ohms:number;/** Impedance that the file had, for those that were converted. */readonly from:readonly (number|undefined)[];/** Points that the longest file has beyond these. */readonly dropped:number}{
 const {hz,at}=commonGrid(nets),ohms=(nets.find(n=>n.z0[0]?.re!==1)??nets[0]).z0[0]?.re??NaN;if(!hz.length)throw Error('這些檔案沒有共同的頻率點');
 return {ohms,dropped:Math.max(...nets.map(n=>n.freqHz.length))-hz.length,from:nets.map(n=>n.z0.every(z=>z.re===ohms||z.re===1)?undefined:n.z0[0].re),nets:nets.map((n,q)=>{
  const r=sameReference(n,ohms),p=n.ports,data=new Float64Array(2*p*p*hz.length),mask=new Uint8Array(p*p*hz.length);
  for(let k=0;k<hz.length;k++)for(let i=0;i<p;i++)for(let j=0;j<p;j++){const a=place(r,at[q][k],i,j),b=2*((k*p+i)*p+j);data[b]=r.data.at(a)!;data[b+1]=r.data.at(a+1)!;mask[b/2]=r.mask.at(a/2)!}
  return {ports:p,waveDef:'power' as const,freqHz:hz,data,mask,z0:r.z0,sourceId:n.sourceId};
 })};
}
export type Operation='cascade'|'deembed'|'verify';
export type ConnectionRow={index:number;frequencyHz:number;status:'ok';value:ComplexMatrix;leftRcond?:number;rightRcond?:number;innerRcond?:number;reembedResidual?:number;maxError?:number;rmsError?:number}|{index:number;frequencyHz:number;status:'invalid';diagnostic:string};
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
   else if(mode==='deembed'){const c=sampleScattering(nets[2],index).value,q=removeFixtures(a,b,c);yield {index,frequencyHz,status:'ok',...q};}
   else{const value=a.map((r,i)=>r.map((v,j)=>({re:v.re-b[i][j].re,im:v.im-b[i][j].im}))),errors=value.flat().map(v=>Math.hypot(v.re,v.im));if(errors.some(e=>!Number.isFinite(e)))throw Error('Nonfinite verification residual');yield {index,frequencyHz,status:'ok',value,maxError:Math.max(...errors),rmsError:Math.sqrt(errors.reduce((s,v)=>s+v*v,0)/errors.length)};}
  }catch(e){yield {index,frequencyHz,status:'invalid',diagnostic:(e as Error).message};}
 }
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
   const q=splitEqualFixture(s,phase/2,symmetryTolerance),removed=measured?removeFixtures(sampleScattering(measured,index).value,q.fixture,q.fixture):undefined;
   yield {index,frequencyHz,status:'ok',value:removed?.value??q.fixture,fixture:q.fixture,splitResidual:q.residual,symmetry:q.symmetry,reciprocity:q.reciprocity,phaseAlignment:q.phaseAlignment,leftRcond:removed?.leftRcond,rightRcond:removed?.rightRcond,reembedResidual:removed?.reembedResidual};
  }catch(e){yield {index,frequencyHz,status:'invalid',diagnostic:e instanceof Error?e.message:String(e)};}
 }
}
