import type {NetworkView} from '../model/network';
import {fitThruKit,type KitKind} from './kit-fit';
import {searchReflectionOffset} from './offset-search';

/** Only a trial seed, not a physical offset-delay measurement. Reject weak
 * reflections and near-Nyquist increments rather than guessing a branch. */
export function phaseDelaySeed(n:NetworkView,kind:KitKind,min:number,max:number):number|null{
 const p=n.ports,j=kind==='thru'?2:0;
 if(p!==(kind==='thru'?2:1))return null;
 let count=0,meanX=0,meanY=0,cov=0,varX=0,prev=0,unwrapped=0;
 for(let i=0;i<n.freqHz.length;i++){
  const f=n.freqHz.at(i)!;if(f<=0||f<min||f>max)continue;
  const k=i*p*p+j,re=n.data.at(2*k)!,im=n.data.at(2*k+1)!;
  if(!n.mask.at(k)||!Number.isFinite(re)||!Number.isFinite(im)||Math.hypot(re,im)<.1)return null;
  const phase=Math.atan2(im,re);
  if(count===0)unwrapped=phase;
  else{const delta=Math.atan2(Math.sin(phase-prev),Math.cos(phase-prev));if(Math.abs(delta)>.9*Math.PI)return null;unwrapped+=delta;}
  prev=phase;count++;
  const x=f/1e9,dx=x-meanX,dy=unwrapped-meanY;meanX+=dx/count;meanY+=dy/count;
  varX+=dx*(x-meanX);cov+=dx*(unwrapped-meanY);
 }
 const delay=-(cov/varX)*1000/(kind==='thru'?2*Math.PI:4*Math.PI);
 return count>=4&&Number.isFinite(delay)&&delay>=0&&delay<=500?delay:null;
}
/** Same established coefficient model and residual gate as the direct path.
 * Rank candidates using training maximum only; never select on held-out data. */
export function fitAutomaticKit(n:NetworkView,kind:KitKind,order:number,min:number,max:number,limit:number){
 const z=n.z0[0]?.re;
 if(!Number.isFinite(z)||z<=0||n.z0.some(v=>v.im!==0||v.re!==z))throw Error('需要一致的正實數參考阻抗');
 const seed={delayPs:0,lossGohmPerS:0,offsetZ0:z};
 const bounds={minDelayPs:0,maxDelayPs:500,minLoss:0,maxLoss:20,offsetZ0:z};
 const baseline=kind==='thru'?fitThruKit(n,seed,min,max,limit):searchReflectionOffset(n,kind,seed,bounds,order,min,max,limit).best;
 const hint=phaseDelaySeed(n,kind,min,max);
 let best=baseline,selected='baseline',alternativeError:number|null=null,alternativeDiagnostic:string|null=null;
 try{
  const center=hint??Math.min(500,baseline.offset.delayPs);
  const trial={delayPs:center,lossGohmPerS:baseline.offset.lossGohmPerS||.5,offsetZ0:z};
  const q=kind==='thru'?fitThruKit(n,trial,min,max,limit):searchReflectionOffset(n,kind,trial,{...bounds,minDelayPs:Math.max(0,center-40),maxDelayPs:Math.min(500,center+40),minZ0:.7*z,maxZ0:1.5*z},order,min,max,limit).best;
  alternativeError=q.maxError;
  if(q.maxError<best.maxError){best=q;selected='additional-seed';}
 }catch(e){alternativeDiagnostic=String(e);}
 return {best,baseline,hintDelayPs:hint,selected,alternativeError,alternativeDiagnostic};
}
